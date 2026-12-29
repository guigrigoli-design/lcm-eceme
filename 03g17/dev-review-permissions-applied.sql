-- Applied only to DEV, migration 20261228033602. Never run in PROD.\nbegin;
do $verify$
begin
 if encode(sha256(convert_to(pg_get_functiondef('lcm_publication_candidate.invoke(text,text)'::regprocedure),'UTF8')),'hex') <> '3b000a68dc5a86d78fbfe3679857a882a06d59017588471601716c422f319fbb'
 or encode(sha256(convert_to(pg_get_functiondef('public.lcm_dev_publication_v1(text,text)'::regprocedure),'UTF8')),'hex') <> '6330f37d9a3a50efb10c5ec16726466346b0277efb84450761e1cce7bea5087e'
 or exists(select 1 from vault.secrets where name='lcm_dev_publication_hmac_v1')
 or (select count(*) from vault.secrets where name='lcm_dev_drafts_hmac_v1')<>1
 or exists(select 1 from lcm_publication_candidate.proposals)
 or exists(select 1 from lcm_publication_candidate.audit)
 or has_schema_privilege('authenticated','lcm_publication_candidate','USAGE')
 or has_function_privilege('authenticated','public.lcm_dev_publication_v1(text,text)','EXECUTE')
 or has_function_privilege('authenticated','lcm_publication_candidate.invoke(text,text)','EXECUTE')
 or has_table_privilege('authenticated','vault.decrypted_secrets','SELECT')
 or has_table_privilege('anon','vault.decrypted_secrets','SELECT') then raise exception 'DEV_PUBLICATION_PREFLIGHT_MISMATCH'; end if;
 perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'lcm_dev_publication_hmac_v1','LCM 03G.17N dedicated DEV publication review HMAC; never PROD');
 if not exists(select 1 from vault.decrypted_secrets p join vault.decrypted_secrets d on d.name='lcm_dev_drafts_hmac_v1' where p.name='lcm_dev_publication_hmac_v1' and p.decrypted_secret ~ '^[a-f0-9]{64}$' and p.decrypted_secret is distinct from d.decrypted_secret) then raise exception 'DEV_PUBLICATION_SECRET_INVALID'; end if;
end $verify$;
grant usage on schema lcm_publication_candidate to authenticated;
grant execute on function lcm_publication_candidate.invoke(text,text) to authenticated;
grant execute on function public.lcm_dev_publication_v1(text,text) to authenticated;
do $verify$
begin
 if not has_schema_privilege('authenticated','lcm_publication_candidate','USAGE')
 or has_schema_privilege('authenticated','lcm_publication_candidate','CREATE')
 or not has_function_privilege('authenticated','lcm_publication_candidate.invoke(text,text)','EXECUTE')
 or not has_function_privilege('authenticated','public.lcm_dev_publication_v1(text,text)','EXECUTE')
 or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='lcm_publication_candidate' and p.proname<>'invoke' and has_function_privilege('authenticated',p.oid,'EXECUTE'))
 or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='lcm_publication_candidate' or p.oid='public.lcm_dev_publication_v1(text,text)'::regprocedure) and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('service_role',p.oid,'EXECUTE') or exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE')))
 or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='lcm_publication_candidate' and c.relkind='r' and (not c.relrowsecurity or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')))
 then raise exception 'DEV_PUBLICATION_GRANT_CHECK_FAILED'; end if;
end $verify$;
commit;\n