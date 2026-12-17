-- Disposable CI only; synthetic signatures and payloads.
begin;
create function public.test_draft(p jsonb, good boolean default true) returns jsonb language sql as $$
 select public.lcm_dev_draft_v1(p::text, case when good then encode(extensions.hmac(convert_to(p::text,'UTF8'),convert_to(repeat('c',64),'UTF8'),'sha256'),'hex') else repeat('0',64) end);
$$;
create function public.test_assert(actual text, expected text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'expected %, got %',expected,actual; end if; end$$;
select public.test_assert(has_function_privilege('anon','public.lcm_dev_draft_v1(text,text)','EXECUTE')::text,'false');
select public.test_assert(has_function_privilege('service_role','public.lcm_dev_draft_v1(text,text)','EXECUTE')::text,'false');
select public.test_assert(has_table_privilege('authenticated','lcm_dev_drafts.drafts','SELECT')::text,'false');
select public.test_assert(has_table_privilege('authenticated','lcm_dev_drafts.versions','INSERT')::text,'false');
select public.test_assert(has_table_privilege('authenticated','vault.decrypted_secrets','SELECT')::text,'false');
set role authenticated;
select set_config('test.uid','11111111-1111-4111-8111-111111111111',true),set_config('test.sid','22222222-2222-4222-8222-222222222222',true),set_config('test.aal','aal2',true),set_config('test.valid','yes',true);
select public.test_assert(public.test_draft(jsonb_build_object('op','list'))->>'status','forbidden'); -- key not configured
reset role;
insert into vault.decrypted_secrets values('lcm_dev_drafts_hmac_v1',repeat('c',64));
set role authenticated;
do $$
declare
 a jsonb:=jsonb_build_object('kind','lcm-dev-draft-v1','actor',current_setting('test.uid'),'session',current_setting('test.sid'),'issuedAt',extract(epoch from clock_timestamp())::bigint,'baseRevision',repeat('a',40),'snapshotDigest',repeat('b',64));
 did text:='33333333-3333-4333-8333-333333333333'; c text:='{"pt":"synthetic"}'; save jsonb; r jsonb;
begin
 save:=a||jsonb_build_object('op','save','id',did,'expectedVersion',0,'path','data_intro.json','content',c,'contentDigest',encode(sha256(convert_to(c,'UTF8')),'hex'));
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','list'),false)->>'status','forbidden');
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','list','issuedAt',0))->>'status','forbidden');
 perform public.test_assert(public.test_draft(save||jsonb_build_object('contentDigest',repeat('0',64)))->>'status','invalid');
 perform public.test_assert(public.test_draft(save)->>'status','saved');
 perform public.test_assert(public.test_draft(save)->>'status','conflict');
 r:=public.test_draft(a||jsonb_build_object('op','list'));
 perform public.test_assert((jsonb_array_length(r->'drafts'))::text,'1');
 perform public.test_assert((r->'drafts'->0 ? 'content')::text,'false');
 r:=public.test_draft(a||jsonb_build_object('op','load','id',did));
 perform public.test_assert(r->>'content',c);
 perform public.test_assert(public.test_draft(save||jsonb_build_object('expectedVersion',1))->>'version','2');
 -- AAL1 and revoked live session denied at storage layer.
 perform set_config('test.aal','aal1',true);perform public.test_assert(public.test_draft(a||jsonb_build_object('op','list'))->>'status','forbidden');
 perform set_config('test.aal','aal2',true);perform set_config('test.valid','no',true);perform public.test_assert(public.test_draft(a||jsonb_build_object('op','list'))->>'status','forbidden');perform set_config('test.valid','yes',true);
 -- Different authenticated actor cannot read the first actor's draft.
 perform set_config('test.uid','44444444-4444-4444-8444-444444444444',true);
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','load','id',did))->>'status','forbidden');
 perform public.test_assert(public.test_draft(a||jsonb_build_object('actor',current_setting('test.uid'),'op','load','id',did))->>'status','not_found');
 perform set_config('test.uid','11111111-1111-4111-8111-111111111111',true);
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','archive','id',did,'expectedVersion',2,'expectedArchived',false,'archived',true))->>'status','changed');
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','load','id',did))->>'status','not_found');
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','archive','id',did,'expectedVersion',2,'expectedArchived',true,'archived',false))->>'status','changed');
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','load','id',did))->>'content',c);
end $$;
reset role;
select public.test_assert((select count(*)::text from lcm_dev_drafts.versions),'2');
select public.test_assert((select count(*)::text from lcm_dev_drafts.archive_events),'2');
rollback;
