-- PROD storage rehearsal only. Apply solely after explicit authorization to LCM-ECEME-PROD.
-- Fail-closed until independent PROD-only Vault secret exists.
begin;
create schema lcm_prod_drafts;
revoke all on schema lcm_prod_drafts from public, anon, authenticated, service_role;
grant usage on schema lcm_prod_drafts to authenticated;
create table lcm_prod_drafts.drafts (
 actor_id uuid not null, id uuid not null,
 snapshot_digest text not null check(snapshot_digest ~ '^[a-f0-9]{64}$'),
 base_revision text not null check(base_revision ~ '^[a-f0-9]{40}$'),
 path text not null check(path in ('data_intro.json','data_news.json','data_events.json','data_domains.json','data_researchers.json','data_coordinators.json','data_emeriti.json','data_publications.json','data_theses.json','data_ic.json')),
 archived boolean not null default false,
 created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,id)
);
create table lcm_prod_drafts.versions (
 actor_id uuid not null, id uuid not null, version integer not null check(version between 1 and 20),
 session_id uuid not null,
 content text not null check(octet_length(content) between 1 and 250000),
 content_digest text not null check(content_digest=encode(sha256(convert_to(content,'UTF8')),'hex')),
 saved_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,id,version),
 foreign key(actor_id,id) references lcm_prod_drafts.drafts(actor_id,id)
);
create table lcm_prod_drafts.archive_events (
 actor_id uuid not null, id uuid not null, revision bigint generated always as identity,
 session_id uuid not null, version integer not null, archived boolean not null,
 changed_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,id,revision),
 foreign key(actor_id,id,version) references lcm_prod_drafts.versions(actor_id,id,version)
);
alter table lcm_prod_drafts.drafts enable row level security;
alter table lcm_prod_drafts.versions enable row level security;
alter table lcm_prod_drafts.archive_events enable row level security;
revoke all on all tables in schema lcm_prod_drafts from public,anon,authenticated,service_role;
revoke all on all sequences in schema lcm_prod_drafts from public,anon,authenticated,service_role;
-- Only this narrow private function can access the draft tables. Exposed wrapper is invoker.
create function lcm_prod_drafts.invoke(p_request text,p_proof text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 q jsonb; op text; actor uuid; sid uuid; key text; expected text; issued bigint;
 did uuid; current_draft lcm_prod_drafts.drafts%rowtype; v integer; r jsonb;
 p text; b text; s text; c text; h text; exp integer; old_arch boolean; new_arch boolean;
begin
 actor:=auth.uid();
 if actor is null or auth.jwt()->>'aal' is distinct from 'aal2' or public.lcm_admin_session_valid() is distinct from true then
  return jsonb_build_object('status','forbidden');
 end if;
 sid:=(auth.jwt()->>'session_id')::uuid;
 if sid is null or p_request is null or octet_length(p_request)>300000 or p_proof is null or p_proof !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','forbidden'); end if;
 select decrypted_secret into key from vault.decrypted_secrets where name='lcm_prod_drafts_hmac_v1';
 if key is null or key !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','forbidden'); end if;
 expected:=encode(extensions.hmac(convert_to(p_request,'UTF8'),convert_to(key,'UTF8'),'sha256'),'hex');
 -- Double-HMAC comparison avoids comparing chosen proof prefixes directly.
 if extensions.hmac(convert_to(p_proof,'UTF8'),convert_to(key,'UTF8'),'sha256') is distinct from
    extensions.hmac(convert_to(expected,'UTF8'),convert_to(key,'UTF8'),'sha256') then return jsonb_build_object('status','forbidden'); end if;
 q:=p_request::jsonb;
 if jsonb_typeof(q) is distinct from 'object' or q->>'kind' is distinct from 'lcm-prod-draft-v1' or q->>'actor' is distinct from actor::text or q->>'session' is distinct from sid::text then return jsonb_build_object('status','forbidden'); end if;
 issued:=(q->>'issuedAt')::bigint;
 if issued is null or abs(extract(epoch from clock_timestamp())-issued)>45 then return jsonb_build_object('status','forbidden'); end if;
 op:=q->>'op';
 b:=q->>'baseRevision'; s:=q->>'snapshotDigest';
 if b is null or b !~ '^[a-f0-9]{40}$' or s is null or s !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','invalid'); end if;
 -- Authenticated, live session and a current Worker signature are mandatory for every operation.
 if op='list' then
  if (select count(*) from jsonb_object_keys(q))<>7 then return jsonb_build_object('status','invalid'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'path',d.path,'baseRevision',d.base_revision,'snapshotDigest',d.snapshot_digest,'version',vv.version,'contentDigest',vv.content_digest,'savedAt',vv.saved_at,'archived',d.archived) order by vv.saved_at desc,d.id),'[]'::jsonb) into r
  from lcm_prod_drafts.drafts d cross join lateral(
   select version,content_digest,saved_at from lcm_prod_drafts.versions x where x.actor_id=d.actor_id and x.id=d.id order by version desc limit 1
  ) vv where d.actor_id=actor;
  return jsonb_build_object('status','listed','drafts',r);
 end if;
 did:=(q->>'id')::uuid;
 if did is null then return jsonb_build_object('status','invalid'); end if;
 if op='load' then
  if (select count(*) from jsonb_object_keys(q))<>8 then return jsonb_build_object('status','invalid'); end if;
  select jsonb_build_object('status','found','id',d.id,'path',d.path,'baseRevision',d.base_revision,'snapshotDigest',d.snapshot_digest,'version',vv.version,'contentDigest',vv.content_digest,'savedAt',vv.saved_at,'archived',d.archived,'content',vv.content) into r
  from lcm_prod_drafts.drafts d join lcm_prod_drafts.versions vv using(actor_id,id)
  where d.actor_id=actor and d.id=did and not d.archived order by vv.version desc limit 1;
  return coalesce(r,jsonb_build_object('status','not_found'));
 end if;
 -- All writes serialize by actor: both quota and optimistic version checks are atomic.
 perform pg_advisory_xact_lock(hashtextextended('lcm-prod-drafts:'||actor::text,0));
 if public.lcm_admin_session_valid() is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select * into current_draft from lcm_prod_drafts.drafts where actor_id=actor and id=did;
 if op='save' then
  p:=q->>'path'; c:=q->>'content'; h:=q->>'contentDigest'; exp:=(q->>'expectedVersion')::integer;
  if (select count(*) from jsonb_object_keys(q))<>12 or exp is null or exp not between 0 and 19 or p is null or p not in ('data_intro.json','data_news.json','data_events.json','data_domains.json','data_researchers.json','data_coordinators.json','data_emeriti.json','data_publications.json','data_theses.json','data_ic.json') or c is null or octet_length(c) not between 1 and 250000 or h is distinct from encode(sha256(convert_to(c,'UTF8')),'hex') then return jsonb_build_object('status','invalid'); end if;
  if coalesce((select sum(octet_length(content)) from lcm_prod_drafts.versions where actor_id=actor),0)+octet_length(c)>26214400 then return jsonb_build_object('status','limit'); end if;
  if current_draft.id is null then
   if exp<>0 then return jsonb_build_object('status','conflict'); end if;
   if (select count(*) from lcm_prod_drafts.drafts where actor_id=actor)>=100 or (select count(*) from lcm_prod_drafts.drafts where actor_id=actor and not archived)>=20 then return jsonb_build_object('status','limit'); end if;
   insert into lcm_prod_drafts.drafts(actor_id,id,snapshot_digest,base_revision,path) values(actor,did,s,b,p);
   v:=0;
  else
   if current_draft.archived then return jsonb_build_object('status','archived'); end if;
   if current_draft.path<>p or current_draft.snapshot_digest<>s or current_draft.base_revision<>b then return jsonb_build_object('status','conflict'); end if;
   select max(version) into v from lcm_prod_drafts.versions where actor_id=actor and id=did;
  end if;
  if v is distinct from exp then return jsonb_build_object('status','conflict'); end if;
  insert into lcm_prod_drafts.versions(actor_id,id,version,session_id,content,content_digest)
  values(actor,did,v+1,sid,c,h)
  returning jsonb_build_object('status','saved','id',id,'version',version,'contentDigest',content_digest,'savedAt',saved_at) into r;
  return r;
 elsif op='archive' then
  exp:=(q->>'expectedVersion')::integer; old_arch:=(q->>'expectedArchived')::boolean; new_arch:=(q->>'archived')::boolean;
  if (select count(*) from jsonb_object_keys(q))<>11 or exp is null or exp not between 1 and 20 or old_arch is null or new_arch is null or old_arch=new_arch then return jsonb_build_object('status','invalid'); end if;
  if current_draft.id is null then return jsonb_build_object('status','not_found'); end if;
  select max(version) into v from lcm_prod_drafts.versions where actor_id=actor and id=did;
  if exp is distinct from v or current_draft.archived is distinct from old_arch then return jsonb_build_object('status','conflict'); end if;
  if not new_arch and (select count(*) from lcm_prod_drafts.drafts where actor_id=actor and not archived)>=20 then return jsonb_build_object('status','limit'); end if;
  if (select count(*) from lcm_prod_drafts.archive_events where actor_id=actor and id=did)>=100 then return jsonb_build_object('status','limit'); end if;
  insert into lcm_prod_drafts.archive_events(actor_id,id,session_id,version,archived) values(actor,did,sid,v,new_arch);
  update lcm_prod_drafts.drafts set archived=new_arch where actor_id=actor and id=did;
  return jsonb_build_object('status','changed','id',did,'version',v,'archived',new_arch);
 end if;
 return jsonb_build_object('status','invalid');
exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
 return jsonb_build_object('status','invalid');
end $$;
revoke all on function lcm_prod_drafts.invoke(text,text) from public,anon,authenticated,service_role;
grant execute on function lcm_prod_drafts.invoke(text,text) to authenticated;
create function public.lcm_prod_draft_v1(p_request text,p_proof text) returns jsonb
language sql security invoker set search_path='' as $$
 select lcm_prod_drafts.invoke(p_request,p_proof)
$$;
revoke all on function public.lcm_prod_draft_v1(text,text) from public,anon,authenticated,service_role;
grant execute on function public.lcm_prod_draft_v1(text,text) to authenticated;
commit;
