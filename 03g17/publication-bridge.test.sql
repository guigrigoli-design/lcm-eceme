-- Disposable PostgreSQL only, synthetic auth and Vault; never run in DEV/PROD.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema extensions;
create extension pgcrypto with schema extensions;
create schema vault;
create table vault.decrypted_secrets(name text primary key,decrypted_secret text);
insert into vault.decrypted_secrets values('lcm_dev_publication_hmac_v1',repeat('a',64));
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(current_setting('fixture.jwt',true),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
create table public.lcm_profiles(user_id uuid primary key,role text,active boolean);
insert into public.lcm_profiles values ('11111111-1111-4111-8111-111111111111','administrator',true),('22222222-2222-4222-8222-222222222222','administrator',true);
create function public.lcm_admin_session_valid() returns boolean language sql stable as $$ select exists(select 1 from public.lcm_profiles where user_id=auth.uid() and role='administrator' and active) and auth.jwt()->>'valid'='true' $$;
create schema lcm_dev_drafts;
create table lcm_dev_drafts.drafts(actor_id uuid,id uuid,snapshot_digest text,base_revision text,path text,archived boolean,primary key(actor_id,id));
create table lcm_dev_drafts.versions(actor_id uuid,id uuid,version integer,content text,content_digest text,primary key(actor_id,id,version));
\ir postgres-journal.sql
\ir publication-bridge-candidate.sql
-- Bridge applies without granting any API privileges.
do $$ begin
 if has_function_privilege('authenticated','public.lcm_dev_publication_v1(text,text)','EXECUTE') or has_function_privilege('authenticated','lcm_publication_candidate.invoke(text,text)','EXECUTE') then raise exception 'unexpected API grant'; end if;
end $$;
insert into lcm_dev_drafts.drafts values('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333',repeat('b',64),repeat('c',40),'data_news.json',false);
insert into lcm_dev_drafts.versions values('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333',1,'[]',encode(sha256(convert_to('[]','UTF8')),'hex'));
create function public.fixture_call(q jsonb,expected text,valid_proof boolean default true) returns void language plpgsql as $$
declare payload text; proof text; r jsonb;
begin
 payload:=(q || jsonb_build_object('kind','lcm-dev-publication-v1','actor',auth.uid()::text,'session',auth.jwt()->>'session_id','issuedAt',floor(extract(epoch from clock_timestamp()))::bigint,'baseSha',repeat('d',40)))::text;
 proof:=case when valid_proof then encode(extensions.hmac(convert_to(payload,'UTF8'),convert_to(repeat('a',64),'UTF8'),'sha256'),'hex') else repeat('0',64) end;
 r:=public.lcm_dev_publication_v1(payload,proof);
 if r->>'status' is distinct from expected then raise exception 'expected %, got %',expected,r; end if;
end $$;
select set_config('fixture.jwt','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"44444444-4444-4444-8444-444444444444","aal":"aal2","valid":"true"}',false);
select public.fixture_call(jsonb_build_object('op','submit','digest',repeat('e',64),'planDigest',repeat('f',64),'draftId','33333333-3333-4333-8333-333333333333','version',1,'contentDigest',encode(sha256(convert_to('[]','UTF8')),'hex'),'path','data_news.json','historicalRevision',repeat('c',40),'historicalDigest',repeat('b',64)),'submitted');
select public.fixture_call(jsonb_build_object('op','inspect','digest',repeat('e',64)),'inspected');
select public.fixture_call(jsonb_build_object('op','review','digest',repeat('e',64),'decision','approve','planDigest',repeat('f',64)),'forbidden');
select set_config('fixture.jwt','{"sub":"22222222-2222-4222-8222-222222222222","session_id":"55555555-5555-4555-8555-555555555555","aal":"aal1","valid":"true"}',false);
select public.fixture_call(jsonb_build_object('op','review','digest',repeat('e',64),'decision','approve','planDigest',repeat('f',64)),'forbidden');
select set_config('fixture.jwt','{"sub":"22222222-2222-4222-8222-222222222222","session_id":"55555555-5555-4555-8555-555555555555","aal":"aal2","valid":"true"}',false);
select public.fixture_call(jsonb_build_object('op','review','digest',repeat('e',64),'decision','approve','planDigest',repeat('f',64)),'forbidden',false);
select public.fixture_call(jsonb_build_object('op','inspect','digest',repeat('e',64)),'inspected');
select public.fixture_call(jsonb_build_object('op','review','digest',repeat('e',64),'decision','approve','planDigest',repeat('0',64)),'conflict');
update lcm_dev_drafts.drafts set archived=true;
select public.fixture_call(jsonb_build_object('op','review','digest',repeat('e',64),'decision','approve','planDigest',repeat('f',64)),'stale');
update lcm_dev_drafts.drafts set archived=false;
select public.fixture_call(jsonb_build_object('op','review','digest',repeat('e',64),'decision','approve','planDigest',repeat('f',64)),'approved');
select public.fixture_call(jsonb_build_object('op','review','digest',repeat('e',64),'decision','approve','planDigest',repeat('f',64)),'conflict');
do $$ begin
 if (select count(*) from lcm_publication_candidate.proposals where state='approved')<>1 or (select count(*) from lcm_publication_candidate.audit)<>2 then raise exception 'unexpected persistence'; end if;
end $$;
select public.fixture_call(jsonb_build_object('op','inspect','digest',repeat('e',64)),'inspected');
insert into public.lcm_profiles values ('66666666-6666-4666-8666-666666666666','administrator',true);
select set_config('fixture.jwt','{"sub":"66666666-6666-4666-8666-666666666666","session_id":"77777777-7777-4777-8777-777777777777","aal":"aal2","valid":"true"}',false);
select public.fixture_call(jsonb_build_object('op','inspect','digest',repeat('e',64)),'forbidden');
do $$ begin
 if (select count(*) from lcm_publication_candidate.audit)<>2 then raise exception 'inspection changed audit'; end if;
end $$;
select 'PUBLICATION_BRIDGE_CONTRACT_OK';
