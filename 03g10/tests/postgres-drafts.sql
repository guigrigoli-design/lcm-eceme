-- Disposable CI only; synthetic signatures and payloads.
begin;
create function public.test_draft(p jsonb, good boolean default true) returns jsonb language sql as $$
 select public.lcm_prod_draft_v1(p::text, case when good then encode(extensions.hmac(convert_to(p::text,'UTF8'),convert_to(repeat('c',64),'UTF8'),'sha256'),'hex') else repeat('0',64) end);
$$;
create function public.test_assert(actual text, expected text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'expected %, got %',expected,actual; end if; end$$;
select public.test_assert(has_function_privilege('anon','public.lcm_prod_draft_v1(text,text)','EXECUTE')::text,'false');
select public.test_assert(has_function_privilege('service_role','public.lcm_prod_draft_v1(text,text)','EXECUTE')::text,'false');
select public.test_assert(has_table_privilege('authenticated','lcm_prod_drafts.drafts','SELECT')::text,'false');
select public.test_assert(has_table_privilege('authenticated','lcm_prod_drafts.versions','INSERT')::text,'false');
select public.test_assert(has_table_privilege('authenticated','vault.decrypted_secrets','SELECT')::text,'false');
set role authenticated;
select set_config('test.uid','11111111-1111-4111-8111-111111111111',true),set_config('test.sid','22222222-2222-4222-8222-222222222222',true),set_config('test.aal','aal2',true),set_config('test.valid','yes',true);
select public.test_assert(public.test_draft(jsonb_build_object('op','list'))->>'status','forbidden'); -- key not configured
reset role;
-- DEV key alone never unlocks PROD.
insert into vault.decrypted_secrets values('lcm_dev_drafts_hmac_v1',repeat('c',64));
set role authenticated;
select public.test_assert(public.test_draft(jsonb_build_object('op','list'))->>'status','forbidden');
reset role;
insert into vault.decrypted_secrets values('lcm_prod_drafts_hmac_v1',repeat('c',64));
set role authenticated;
do $$
declare
 a jsonb:=jsonb_build_object('kind','lcm-prod-draft-v1','actor',current_setting('test.uid'),'session',current_setting('test.sid'),'issuedAt',extract(epoch from clock_timestamp())::bigint,'baseRevision',repeat('a',40),'snapshotDigest',repeat('b',64));
 did text:='33333333-3333-4333-8333-333333333333'; c text:='{"pt":"synthetic"}'; save jsonb; r jsonb;
begin
 save:=a||jsonb_build_object('op','save','id',did,'expectedVersion',0,'path','data_intro.json','content',c,'contentDigest',encode(sha256(convert_to(c,'UTF8')),'hex'));
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','list'),false)->>'status','forbidden');
 perform public.test_assert(public.test_draft(a||jsonb_build_object('kind','lcm-dev-draft-v1','op','list'))->>'status','forbidden');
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
select public.test_assert((select count(*)::text from lcm_prod_drafts.versions),'2');
select public.test_assert((select count(*)::text from lcm_prod_drafts.archive_events),'2');
-- Separate synthetic actor: archived items no longer consume active capacity.
set role authenticated;
select set_config('test.uid','55555555-5555-4555-8555-555555555555',true);
do $$
declare
 a jsonb:=jsonb_build_object('kind','lcm-prod-draft-v1','actor',current_setting('test.uid'),'session',current_setting('test.sid'),'issuedAt',extract(epoch from clock_timestamp())::bigint,'baseRevision',repeat('a',40),'snapshotDigest',repeat('b',64));
 c text:='{"pt":"quota synthetic"}'; save jsonb; did text; i integer; first_archived text;
begin
 for i in 1..100 loop
  did:='60000000-0000-4000-8000-'||lpad(i::text,12,'0');
  save:=a||jsonb_build_object('op','save','id',did,'expectedVersion',0,'path','data_intro.json','content',c,'contentDigest',encode(sha256(convert_to(c,'UTF8')),'hex'));
  perform public.test_assert(public.test_draft(save)->>'status','saved');
  if i<=80 then
   if i=1 then first_archived:=did; end if;
   perform public.test_assert(public.test_draft(a||jsonb_build_object('op','archive','id',did,'expectedVersion',1,'expectedArchived',false,'archived',true))->>'status','changed');
  end if;
  if i=99 then
   -- 19 active; at this point a reactivation is possible. Archive again to restore 19.
   perform public.test_assert(public.test_draft(a||jsonb_build_object('op','archive','id',first_archived,'expectedVersion',1,'expectedArchived',true,'archived',false))->>'status','changed');
   perform public.test_assert(public.test_draft(a||jsonb_build_object('op','archive','id',first_archived,'expectedVersion',1,'expectedArchived',false,'archived',true))->>'status','changed');
  end if;
 end loop;
 perform public.test_assert((jsonb_array_length(public.test_draft(a||jsonb_build_object('op','list'))->'drafts'))::text,'100');
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','archive','id',first_archived,'expectedVersion',1,'expectedArchived',true,'archived',false))->>'status','limit');
 perform public.test_assert(public.test_draft(save||jsonb_build_object('id','60000000-0000-4000-8000-000000000101'))->>'status','limit');
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','archive','id',did,'expectedVersion',1,'expectedArchived',false,'archived',true))->>'status','changed');
 perform public.test_assert(public.test_draft(save||jsonb_build_object('id','60000000-0000-4000-8000-000000000101'))->>'status','limit'); -- total capacity still applies
end $$;
-- Third synthetic actor: active capacity and byte budget checked locally under actor lock.
select set_config('test.uid','77777777-7777-4777-8777-777777777777',true);
do $$
declare
 a jsonb:=jsonb_build_object('kind','lcm-prod-draft-v1','actor',current_setting('test.uid'),'session',current_setting('test.sid'),'issuedAt',extract(epoch from clock_timestamp())::bigint,'baseRevision',repeat('a',40),'snapshotDigest',repeat('b',64));
 c text:='{"pt":"quota synthetic"}'; save jsonb; did text; i integer;
begin
 for i in 1..21 loop
  did:='80000000-0000-4000-8000-'||lpad(i::text,12,'0');
  save:=a||jsonb_build_object('op','save','id',did,'expectedVersion',0,'path','data_intro.json','content',c,'contentDigest',encode(sha256(convert_to(c,'UTF8')),'hex'));
  perform public.test_assert(public.test_draft(save)->>'status',case when i<=20 then 'saved' else 'limit' end);
 end loop;
 perform public.test_assert(public.test_draft(a||jsonb_build_object('op','archive','id','80000000-0000-4000-8000-000000000001','expectedVersion',1,'expectedArchived',false,'archived',true))->>'status','changed');
 perform public.test_assert(public.test_draft(save)->>'status','saved');
end $$;
select set_config('test.uid','99999999-9999-4999-8999-999999999999',true);
do $$
declare
 a jsonb:=jsonb_build_object('kind','lcm-prod-draft-v1','actor',current_setting('test.uid'),'session',current_setting('test.sid'),'issuedAt',extract(epoch from clock_timestamp())::bigint,'baseRevision',repeat('a',40),'snapshotDigest',repeat('b',64));
 c text:=repeat('x',250000); save jsonb; did text; i integer; v integer;
begin
 for i in 1..6 loop
  did:='a0000000-0000-4000-8000-'||lpad(i::text,12,'0');
  for v in 0..(case when i=6 then 4 else 19 end) loop
   a:=a||jsonb_build_object('issuedAt',extract(epoch from clock_timestamp())::bigint);
   save:=a||jsonb_build_object('op','save','id',did,'expectedVersion',v,'path','data_intro.json','content',c,'contentDigest',encode(sha256(convert_to(c,'UTF8')),'hex'));
   perform public.test_assert(public.test_draft(save)->>'status',case when i=6 and v=4 then 'limit' else 'saved' end);
  end loop;
 end loop;
 -- Reject a new row at byte limit without leaving an orphan draft.
 perform public.test_assert(public.test_draft(save||jsonb_build_object('id','a0000000-0000-4000-8000-000000000007','expectedVersion',0))->>'status','limit');
 perform public.test_assert((jsonb_array_length(public.test_draft(a||jsonb_build_object('op','list'))->'drafts'))::text,'6');
end $$;
reset role;
select public.test_assert((select count(*)::text from lcm_prod_drafts.drafts where actor_id='99999999-9999-4999-8999-999999999999'),'6');
select public.test_assert((select sum(octet_length(content))::text from lcm_prod_drafts.versions where actor_id='99999999-9999-4999-8999-999999999999'),'26000000');
rollback;
