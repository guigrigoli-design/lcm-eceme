begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(17);
insert into auth.users(id,email,aud,role) values
('10000000-0000-4000-8000-000000000001','researcher@example.invalid','authenticated','authenticated'),
('10000000-0000-4000-8000-000000000002','admin@example.invalid','authenticated','authenticated'),
('10000000-0000-4000-8000-000000000003','coordinator@example.invalid','authenticated','authenticated'),
('10000000-0000-4000-8000-000000000004','disabled@example.invalid','authenticated','authenticated'),
('10000000-0000-4000-8000-000000000005','uninvited@example.invalid','authenticated','authenticated');
insert into auth.sessions(id,user_id,created_at,updated_at) values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',now(),now()),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002',now(),now()),
('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003',now(),now()),
('20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004',now(),now()),
('20000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000005',now(),now());
insert into public.lcm_profiles(user_id,display_name,role,domain_id,active) values
('10000000-0000-4000-8000-000000000001','Researcher','researcher',1,true),
('10000000-0000-4000-8000-000000000002','Admin','administrator',null,true),
('10000000-0000-4000-8000-000000000003','Coordinator','coordinator',2,true),
('10000000-0000-4000-8000-000000000004','Disabled','researcher',1,false);
select ok(not has_table_privilege('anon','public.lcm_profiles','SELECT'),'anonymous cannot read profiles');
select ok(not has_function_privilege('anon','public.lcm_access_context()','EXECUTE'),'anonymous cannot call access context');
select ok(not has_table_privilege('authenticated','public.lcm_profiles','UPDATE'),'client cannot change roles or activation');
select ok(not has_table_privilege('authenticated','public.lcm_profiles','INSERT'),'client cannot self-register profile');
select ok(not has_table_privilege('authenticated','public.lcm_access_audit','INSERT'),'client cannot fabricate audit records');
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1","user_metadata":{"role":"administrator"}}';
select is((select count(*) from public.lcm_profiles),1::bigint,'researcher sees only self');
select is((select role from public.lcm_access_context()),'researcher'::text,'user metadata cannot elevate role');
select is((select access_granted from public.lcm_access_context()),true,'researcher does not require MFA');
select is((select count(*) from public.lcm_access_audit),0::bigint,'researcher cannot see audit');
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is((select mfa_required from public.lcm_access_context()),true,'admin AAL1 requires MFA');
select is((select access_granted from public.lcm_access_context()),false,'admin AAL1 denied');
select is((select count(*) from public.lcm_profiles),1::bigint,'admin AAL1 cannot see other profiles');
select is((select count(*) from public.lcm_access_audit),0::bigint,'admin AAL1 cannot see audit');
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
select is((select access_granted from public.lcm_access_context()),true,'admin AAL2 granted');
select is((select count(*) from public.lcm_profiles),4::bigint,'admin AAL2 sees accounts');
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000004","session_id":"20000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}';
select is((select count(*) from public.lcm_access_context()),0::bigint,'disabled profile denied');
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000005","session_id":"20000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}';
select is((select count(*) from public.lcm_access_context()),0::bigint,'account without approved profile denied');
reset role;
select * from finish();
rollback;
