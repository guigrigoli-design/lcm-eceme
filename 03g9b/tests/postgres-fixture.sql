-- Disposable CI database only. No real profile, Vault or institutional data.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create schema extensions;
create extension pgcrypto with schema extensions;
create schema vault;
create table vault.decrypted_secrets(name text primary key,decrypted_secret text);
revoke all on schema vault from public,anon,authenticated,service_role;
revoke all on vault.decrypted_secrets from public,anon,authenticated,service_role;
grant usage on schema auth,extensions to authenticated;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('test.sid',true),'aal',current_setting('test.aal',true))$$;
create function public.lcm_admin_session_valid() returns boolean language sql stable as $$select current_setting('test.valid',true)='yes'$$;
