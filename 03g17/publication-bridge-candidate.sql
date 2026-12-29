-- DEV candidate only; NOT applied. Do not deploy or grant execution without separate authorization.
-- Requires an independent DEV-only Vault secret lcm_dev_publication_hmac_v1.
begin;
create function lcm_publication_candidate.invoke(p_request text,p_proof text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 q jsonb; actor uuid; sid uuid; key text; expected text; issued bigint;
 op text; pd text; aid uuid; did uuid; ver integer; base text; h text; p text;
 historic text; snap text; current_draft lcm_dev_drafts.drafts%rowtype;
 current_version lcm_dev_drafts.versions%rowtype;
 proposal lcm_publication_candidate.proposals%rowtype; result text; eligible boolean; history jsonb;
begin
 actor:=auth.uid();
 if actor is null or auth.jwt()->>'aal' is distinct from 'aal2' or
    public.lcm_admin_session_valid() is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 sid:=(auth.jwt()->>'session_id')::uuid;
 if sid is null or p_request is null or octet_length(p_request)>4096 or p_proof is null or p_proof !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','forbidden'); end if;
 select decrypted_secret into key from vault.decrypted_secrets where name='lcm_dev_publication_hmac_v1';
 if key is null or key !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','forbidden'); end if;
 expected:=encode(extensions.hmac(convert_to(p_request,'UTF8'),convert_to(key,'UTF8'),'sha256'),'hex');
 if extensions.hmac(convert_to(p_proof,'UTF8'),convert_to(key,'UTF8'),'sha256') is distinct from
    extensions.hmac(convert_to(expected,'UTF8'),convert_to(key,'UTF8'),'sha256') then return jsonb_build_object('status','forbidden'); end if;
 q:=p_request::jsonb;
 if jsonb_typeof(q) is distinct from 'object' or q->>'kind' is distinct from 'lcm-dev-publication-v1' or
    q->>'actor' is distinct from actor::text or q->>'session' is distinct from sid::text then return jsonb_build_object('status','forbidden'); end if;
 issued:=(q->>'issuedAt')::bigint;
 if issued is null or abs(extract(epoch from clock_timestamp())-issued)>45 then return jsonb_build_object('status','forbidden'); end if;
 op:=q->>'op'; pd:=q->>'digest'; base:=q->>'baseSha';
 if pd is null or pd !~ '^[a-f0-9]{64}$' or base is null or base !~ '^[a-f0-9]{40}$' then return jsonb_build_object('status','invalid'); end if;
 if op='submit' then
  if (select count(*) from jsonb_object_keys(q))<>14 then return jsonb_build_object('status','invalid'); end if;
  aid:=actor; did:=(q->>'draftId')::uuid; ver:=(q->>'version')::integer;
  h:=q->>'contentDigest'; p:=q->>'path'; historic:=q->>'historicalRevision'; snap:=q->>'historicalDigest';
  if did is null or ver is null or ver not between 1 and 20 or h is null or h !~ '^[a-f0-9]{64}$' or
     p is null or p not in ('data_news.json','data_events.json') or historic is null or historic !~ '^[a-f0-9]{40}$' or
     historic=base or snap is null or snap !~ '^[a-f0-9]{64}$' or q->>'planDigest' is null or q->>'planDigest' !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','invalid'); end if;
 elsif op in ('review','inspect') then
  if op='review' and ((select count(*) from jsonb_object_keys(q))<>9 or q->>'decision' is null or q->>'decision' not in ('approve','reject') or q->>'planDigest' is null) then return jsonb_build_object('status','invalid'); end if;
  if op='inspect' and (select count(*) from jsonb_object_keys(q))<>7 then return jsonb_build_object('status','invalid'); end if;
  select * into proposal from lcm_publication_candidate.proposals where digest=pd;
  if not found then return jsonb_build_object('status','not_found'); end if;
  if op='review' and proposal.author=actor then return jsonb_build_object('status','forbidden'); end if;
  if proposal.state<>'submitted' and actor<>proposal.author and actor is distinct from proposal.reviewer then return jsonb_build_object('status','forbidden'); end if;
  if proposal.base_sha<>base then return jsonb_build_object('status','conflict'); end if;
  if op='review' and (proposal.state<>'submitted' or proposal.plan_digest is distinct from q->>'planDigest') then return jsonb_build_object('status','conflict'); end if;
  aid:=proposal.author; did:=proposal.draft_id; ver:=proposal.version; h:=proposal.content_digest; p:=proposal.path;
 else return jsonb_build_object('status','invalid'); end if;
 -- Same serialization key as existing DEV draft write operations.
 perform pg_advisory_xact_lock(hashtextextended('lcm-dev-drafts:'||aid::text,0));
 if public.lcm_admin_session_valid() is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 if op='inspect' then
  -- Re-read after acquiring the same draft lock used by decisions.
  select * into proposal from lcm_publication_candidate.proposals where digest=pd;
  if not found then return jsonb_build_object('status','not_found'); end if;
  if proposal.state<>'submitted' and actor<>proposal.author and actor is distinct from proposal.reviewer then return jsonb_build_object('status','forbidden'); end if;
  select * into current_version from lcm_dev_drafts.versions where actor_id=aid and id=did and version=ver;
  if not found or current_version.content_digest<>h or encode(sha256(convert_to(current_version.content,'UTF8')),'hex')<>h then return jsonb_build_object('status','stale'); end if;
  select exists(select 1 from lcm_dev_drafts.drafts d where d.actor_id=aid and d.id=did and not d.archived and d.path=p)
   and not exists(select 1 from lcm_dev_drafts.versions v where v.actor_id=aid and v.id=did and v.version>ver)
   and exists(select 1 from public.lcm_profiles where user_id=aid and role='administrator' and active) into eligible;
  select coalesce(jsonb_agg(jsonb_build_object('operation',a.operation,'at',a.occurred_at,'actorRole',case when a.actor=aid then 'author' else 'reviewer' end) order by a.seq),'[]'::jsonb) into history from lcm_publication_candidate.audit a where a.digest=pd;
  return jsonb_build_object('status','inspected','digest',pd,'planDigest',proposal.plan_digest,'contentDigest',h,'path',p,'baseSha',base,'version',ver,'state',proposal.state,'own',actor=aid,'eligible',eligible,'content',current_version.content,'history',history);
 end if;
 if op in ('submit','review') then
  select * into current_draft from lcm_dev_drafts.drafts where actor_id=aid and id=did;
  if not found or current_draft.archived or current_draft.path<>p then return jsonb_build_object('status','stale'); end if;
  if op='submit' and (current_draft.base_revision<>historic or current_draft.snapshot_digest<>snap) then return jsonb_build_object('status','stale'); end if;
  select * into current_version from lcm_dev_drafts.versions where actor_id=aid and id=did order by version desc limit 1;
  if not found or current_version.version<>ver or current_version.content_digest<>h or encode(sha256(convert_to(current_version.content,'UTF8')),'hex')<>h then return jsonb_build_object('status','stale'); end if;
  if not exists(select 1 from public.lcm_profiles where user_id=aid and role='administrator' and active) then return jsonb_build_object('status','forbidden'); end if;
 end if;
 if op='submit' then result:=lcm_publication_candidate.submit_proposal(pd,q->>'planDigest',did,ver,h,p,base,actor);
 else result:=lcm_publication_candidate.decide(pd,actor,q->>'decision'); end if;
 return jsonb_build_object('status',result,'digest',pd);
exception when unique_violation or sqlstate '55000' then return jsonb_build_object('status','conflict');
 when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then return jsonb_build_object('status','invalid');
end $$;
revoke all on function lcm_publication_candidate.invoke(text,text) from public,anon,authenticated,service_role;
create function public.lcm_dev_publication_v1(p_request text,p_proof text) returns jsonb
language sql security invoker set search_path='' as $$
 select lcm_publication_candidate.invoke(p_request,p_proof)
$$;
revoke all on function public.lcm_dev_publication_v1(text,text) from public,anon,authenticated,service_role;
-- Intentionally no grants, no secret creation, no actual publish/advance operation.
commit;
