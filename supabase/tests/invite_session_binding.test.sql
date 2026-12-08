begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(14);
insert into auth.users(id,email,aud,role) values
('51000000-0000-4000-8000-000000000001','admin-invite-test@example.invalid','authenticated','authenticated'),
('51000000-0000-4000-8000-000000000002','researcher-invite-test@example.invalid','authenticated','authenticated'),
('51000000-0000-4000-8000-000000000003','subject-invite-test@example.invalid','authenticated','authenticated');
insert into public.lcm_profiles(user_id,display_name,role,domain_id,active) values
('51000000-0000-4000-8000-000000000001','Synthetic admin','administrator',null,true),
('51000000-0000-4000-8000-000000000002','Synthetic researcher','researcher',1,true);
insert into auth.sessions(id,user_id,created_at,updated_at,aal,not_after) values
('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001',now(),now(),'aal2',null),
('52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000001',now(),now(),'aal2',null),
('52000000-0000-4000-8000-000000000003','51000000-0000-4000-8000-000000000001',now(),now(),'aal1',null),
('52000000-0000-4000-8000-000000000004','51000000-0000-4000-8000-000000000002',now(),now(),'aal2',null),
('52000000-0000-4000-8000-000000000005','51000000-0000-4000-8000-000000000001',now()-interval '2 hours',now(),'aal2',now()-interval '1 hour');
select ok(not has_function_privilege('anon','public.lcm_reserve_invite_v2(uuid,uuid)','EXECUTE'),'anonymous cannot reserve');
select ok(not has_function_privilege('authenticated','public.lcm_complete_invite_v2(uuid,uuid,uuid,uuid,text,text,smallint)','EXECUTE'),'browser cannot complete');
select ok(not has_function_privilege('anon','lcm_private.lock_invite_admin_session(uuid,uuid)','EXECUTE'),'anonymous cannot call helper');
select ok(not has_function_privilege('authenticated','lcm_private.lock_invite_admin_session(uuid,uuid)','EXECUTE'),'authenticated cannot call helper');
select ok(not has_table_privilege('service_role','auth.sessions','SELECT'),'no new service SELECT on Auth sessions');
select ok(not has_table_privilege('service_role','auth.sessions','UPDATE'),'no new service UPDATE on Auth sessions');
set local role service_role;
set local request.jwt.claims='{"role":"service_role"}';
select ok(set_config('lcm.test_attempt',public.lcm_reserve_invite_v2('51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000001')::text,true) is not null,'valid AAL2 reservation');
select throws_ok($q$select public.lcm_complete_invite_v2(current_setting('lcm.test_attempt')::uuid,'51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000003','Synthetic','researcher',1::smallint)$q$,'22023','invalid attempt/session','another valid session cannot complete reservation');
select throws_ok($q$select public.lcm_reserve_invite_v2('51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000003')$q$,'42501','administrator session required','AAL1 denied');
select throws_ok($q$select public.lcm_reserve_invite_v2('51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000004')$q$,'42501','administrator session required','session of another user denied');
select throws_ok($q$select public.lcm_reserve_invite_v2('51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000005')$q$,'42501','administrator session required','expired session denied');
reset role;
delete from auth.sessions where id='52000000-0000-4000-8000-000000000001';
set local role service_role;
select throws_ok($q$select public.lcm_complete_invite_v2(current_setting('lcm.test_attempt')::uuid,'51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000003','Synthetic','researcher',1::smallint)$q$,'42501','administrator session required','deleted session cannot complete reservation');
select ok(set_config('lcm.test_attempt2',public.lcm_reserve_invite_v2('51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000002')::text,true) is not null,'new valid AAL2 reservation');
select lives_ok($q$select public.lcm_complete_invite_v2(current_setting('lcm.test_attempt2')::uuid,'51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000003','Synthetic','researcher',1::smallint)$q$,'valid same-session completion');
reset role;
select * from finish();
rollback;
