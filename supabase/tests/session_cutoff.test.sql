begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(5);
insert into auth.users(id,email,aud,role) values
('30000000-0000-4000-8000-000000000001','session-test@example.invalid','authenticated','authenticated');
insert into public.lcm_profiles(user_id,display_name,role,domain_id,active) values
('30000000-0000-4000-8000-000000000001','Synthetic','researcher',1,true);
insert into auth.sessions(id,user_id,created_at,updated_at) values
('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',now()-interval '1 minute',now());
set local role authenticated;
set local request.jwt.claims='{"sub":"30000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1","session_id":"40000000-0000-4000-8000-000000000001"}';
select is((select count(*) from public.lcm_access_context()),1::bigint,'live session grants own profile');
reset role;
update public.lcm_profiles set active=false where user_id='30000000-0000-4000-8000-000000000001';
update public.lcm_profiles set active=true where user_id='30000000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*) from public.lcm_access_context()),0::bigint,'old session stays denied after reactivation');
select is((select count(*) from public.lcm_profiles),0::bigint,'old session cannot read own profile');
reset role;
insert into auth.sessions(id,user_id,created_at,updated_at) values
('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001',clock_timestamp()+interval '1 second',clock_timestamp());
set local role authenticated;
set local request.jwt.claims='{"sub":"30000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1","session_id":"40000000-0000-4000-8000-000000000002"}';
select is((select count(*) from public.lcm_access_context()),1::bigint,'fresh session grants access');
set local request.jwt.claims='{"sub":"30000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is((select count(*) from public.lcm_access_context()),0::bigint,'missing session id denied');
reset role;
select * from finish();
rollback;
