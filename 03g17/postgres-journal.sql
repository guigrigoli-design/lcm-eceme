-- 03G.17E: candidate only. Apply in disposable PostgreSQL or explicitly authorized DEV.
-- Intentionally non-exposed schema, no API grants, no production role or credential.
begin;
create schema lcm_publication_candidate;
revoke all on schema lcm_publication_candidate from public, anon, authenticated, service_role;
create table lcm_publication_candidate.proposals (
 digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
 plan_digest text not null unique check(plan_digest ~ '^[a-f0-9]{64}$'),
 draft_id uuid not null,
 version integer not null check(version between 1 and 20),
 content_digest text not null check(content_digest ~ '^[a-f0-9]{64}$'),
 path text not null check(path in ('data_news.json','data_events.json')),
 base_sha text not null check(base_sha ~ '^[a-f0-9]{40}$'),
 author uuid not null,
 reviewer uuid,
 state text not null default 'submitted' check(state in ('submitted','approved','rejected','simulation_pending','simulation_complete','reconciliation_required')),
 created_at timestamptz not null default clock_timestamp(),
 unique(draft_id,version),
 check(reviewer is null or reviewer<>author),
 check((state='submitted')=(reviewer is null))
);
create table lcm_publication_candidate.audit (
 seq bigint generated always as identity primary key,
 digest text not null references lcm_publication_candidate.proposals(digest),
 operation text not null check(operation in ('submitted','approved','rejected','simulation_pending','simulation_complete','reconciliation_required')),
 actor uuid not null,
 occurred_at timestamptz not null default clock_timestamp()
);
create index audit_digest_seq on lcm_publication_candidate.audit(digest,seq);
alter table lcm_publication_candidate.proposals enable row level security;
alter table lcm_publication_candidate.audit enable row level security;
revoke all on all tables in schema lcm_publication_candidate from public, anon, authenticated, service_role;
revoke all on all sequences in schema lcm_publication_candidate from public, anon, authenticated, service_role;

create function lcm_publication_candidate.block_audit_mutation() returns trigger
language plpgsql security invoker set search_path='' as $$
begin raise exception 'AUDIT_APPEND_ONLY' using errcode='55000'; end;
$$;
create trigger audit_no_change before update or delete or truncate on lcm_publication_candidate.audit
for each statement execute function lcm_publication_candidate.block_audit_mutation();

-- Owner-only candidate procedures. Inputs are not trusted merely because they are UUIDs;
-- future server adapter must verify JWT, active profile, AAL2, session, content and head.
create function lcm_publication_candidate.submit_proposal(
 p_digest text,p_plan_digest text,p_draft uuid,p_version integer,p_content_digest text,
 p_path text,p_base_sha text,p_author uuid
) returns text language plpgsql security invoker set search_path='' as $$
begin
 insert into lcm_publication_candidate.proposals(digest,plan_digest,draft_id,version,content_digest,path,base_sha,author)
 values(p_digest,p_plan_digest,p_draft,p_version,p_content_digest,p_path,p_base_sha,p_author);
 insert into lcm_publication_candidate.audit(digest,operation,actor) values(p_digest,'submitted',p_author);
 return 'submitted';
end;
$$;
create function lcm_publication_candidate.decide(p_digest text,p_actor uuid,p_decision text)
returns text language plpgsql security invoker set search_path='' as $$
declare next_state text;
begin
 if p_actor is null or p_decision is null or p_decision not in ('approve','reject') then
  raise exception 'INVALID_DECISION' using errcode='22023';
 end if;
 next_state:=case p_decision when 'approve' then 'approved' else 'rejected' end;
 update lcm_publication_candidate.proposals set reviewer=p_actor,state=next_state
 where digest=p_digest and state='submitted' and author<>p_actor;
 if not found then raise exception 'STATE_OR_ACTOR_CONFLICT' using errcode='55000'; end if;
 insert into lcm_publication_candidate.audit(digest,operation,actor) values(p_digest,next_state,p_actor);
 return next_state;
end;
$$;
create function lcm_publication_candidate.advance(p_digest text,p_actor uuid,p_from text,p_to text)
returns text language plpgsql security invoker set search_path='' as $$
begin
 if p_actor is null or p_from is null or p_to is null or not ((p_from='approved' and p_to='simulation_pending') or
   (p_from='simulation_pending' and p_to in ('simulation_complete','reconciliation_required'))) then
  raise exception 'INVALID_TRANSITION' using errcode='22023';
 end if;
 update lcm_publication_candidate.proposals set state=p_to
 where digest=p_digest and state=p_from and reviewer=p_actor and author<>p_actor;
 if not found then raise exception 'STATE_OR_ACTOR_CONFLICT' using errcode='55000'; end if;
 insert into lcm_publication_candidate.audit(digest,operation,actor) values(p_digest,p_to,p_actor);
 return p_to;
end;
$$;
revoke all on all functions in schema lcm_publication_candidate from public, anon, authenticated, service_role;
commit;
