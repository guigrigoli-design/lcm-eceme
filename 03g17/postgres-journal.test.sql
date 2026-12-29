-- Synthetic roles and test cases; execute only in disposable PostgreSQL.
\set ON_ERROR_STOP on
do $$ begin
 if exists (select 1 from pg_roles where rolname in ('anon','authenticated','service_role')) then
  raise exception 'not a clean fixture';
 end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
\ir postgres-journal.sql
begin;
do $$
declare
 a uuid:='11111111-1111-4111-8111-111111111111';
 r uuid:='22222222-2222-4222-8222-222222222222';
 d uuid:='33333333-3333-4333-8333-333333333333';
 x text:=repeat('a',64);
 role_name text;
 n int;
begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
  if has_schema_privilege(role_name,'lcm_publication_candidate','USAGE') or
     has_table_privilege(role_name,'lcm_publication_candidate.proposals','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') or
     has_table_privilege(role_name,'lcm_publication_candidate.audit','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') or
     has_function_privilege(role_name,'lcm_publication_candidate.decide(text,uuid,text)','EXECUTE') or
     has_function_privilege(role_name,'lcm_publication_candidate.submit_proposal(text,text,uuid,integer,text,text,text,uuid)','EXECUTE') or
     has_function_privilege(role_name,'lcm_publication_candidate.advance(text,uuid,text,text)','EXECUTE') then raise exception 'unexpected grant: %',role_name; end if;
 end loop;
 select count(*) into n from pg_class c join pg_namespace s on s.oid=c.relnamespace
 where s.nspname='lcm_publication_candidate' and c.relkind='r' and c.relrowsecurity;
 if n<>2 then raise exception 'RLS not enabled'; end if;
 if lcm_publication_candidate.submit_proposal(x,repeat('b',64),d,1,repeat('c',64),'data_news.json',repeat('d',40),a)<>'submitted' then raise exception 'submit'; end if;
 begin
  perform lcm_publication_candidate.submit_proposal(repeat('e',64),repeat('f',64),d,1,repeat('c',64),'data_news.json',repeat('d',40),a);
  raise exception 'duplicate accepted';
 exception when unique_violation then null; end;
 begin
  perform lcm_publication_candidate.decide(x,a,'approve'); raise exception 'self-approved';
 exception when sqlstate '55000' then null; end;
 begin
  perform lcm_publication_candidate.advance(x,r,'approved','simulation_pending'); raise exception 'pre-approval advance';
 exception when sqlstate '55000' then null; end;
 if lcm_publication_candidate.decide(x,r,'approve')<>'approved' then raise exception 'approve'; end if;
 begin
  perform lcm_publication_candidate.decide(x,r,'reject'); raise exception 'duplicate decision';
 exception when sqlstate '55000' then null; end;
 begin
  perform lcm_publication_candidate.advance(x,a,'approved','simulation_pending'); raise exception 'author advanced';
 exception when sqlstate '55000' then null; end;
 if lcm_publication_candidate.advance(x,r,'approved','simulation_pending')<>'simulation_pending' then raise exception 'pending'; end if;
 if lcm_publication_candidate.advance(x,r,'simulation_pending','reconciliation_required')<>'reconciliation_required' then raise exception 'reconciliation'; end if;
 begin
  perform lcm_publication_candidate.advance(x,r,'approved','simulation_pending'); raise exception 'retry accepted';
 exception when sqlstate '55000' then null; end;
 begin
  perform lcm_publication_candidate.advance(x,r,'reconciliation_required','simulation_complete'); raise exception 'invalid transition';
 exception when invalid_parameter_value then null; end;
 select count(*) into n from lcm_publication_candidate.audit where digest=x;
 if n<>4 then raise exception 'unexpected event count %',n; end if;
 begin
  update lcm_publication_candidate.audit set operation='rejected'; raise exception 'audit update allowed';
 exception when sqlstate '55000' then null; end;
 begin
  delete from lcm_publication_candidate.audit; raise exception 'audit delete allowed';
 exception when sqlstate '55000' then null; end;
 begin
  truncate lcm_publication_candidate.audit; raise exception 'audit truncate allowed';
 exception when sqlstate '55000' then null; end;
 if lcm_publication_candidate.submit_proposal(repeat('e',64),repeat('f',64),d,2,repeat('c',64),'data_events.json',repeat('d',40),a)<>'submitted' then raise exception 'submit events'; end if;
 if lcm_publication_candidate.decide(repeat('e',64),r,'reject')<>'rejected' then raise exception 'reject'; end if;
 begin
  perform lcm_publication_candidate.advance(repeat('e',64),r,'approved','simulation_pending'); raise exception 'rejected advanced';
 exception when sqlstate '55000' then null; end;
 raise notice 'POSTGRES_JOURNAL_CONTRACT_OK';
end $$;
-- Exercise actual role denial rather than only ACL inspection.
set local role authenticated;
do $$ begin
 begin
  perform count(*) from lcm_publication_candidate.proposals;
  raise exception 'authenticated read accepted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
