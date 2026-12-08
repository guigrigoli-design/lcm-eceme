"""Concurrency smoke test. Runs only on an ephemeral Supabase CLI Docker stack."""
import os
import subprocess
import select

DB = "supabase_db_lcm-security-local"
if os.environ.get("LCM_LOCAL_CONCURRENCY_TEST") != "1":
    raise SystemExit("Refusing to run outside explicitly enabled local CI")
CMD = ["docker", "exec", "-i", DB, "psql", "-X", "-qAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]
ADMIN = "61000000-0000-4000-8000-000000000001"
SUBJECT = "61000000-0000-4000-8000-000000000002"
SESSION = "62000000-0000-4000-8000-000000000001"
ROLE = """set local role service_role; set local request.jwt.claims='{"role":"service_role"}';"""
def run(sql, expected=None):
    r = subprocess.run(CMD, input=sql, text=True, capture_output=True, timeout=20)
    if expected:
        assert r.returncode and expected in r.stderr, "Expected SQLSTATE " + expected + " was not returned"
    else:
        assert r.returncode == 0, r.stderr[-1000:]
    return r.stdout.strip()

run(f"""insert into auth.users(id,email,aud,role) values ('{ADMIN}','admin-concurrency@example.invalid','authenticated','authenticated'),('{SUBJECT}','subject-concurrency@example.invalid','authenticated','authenticated');
insert into public.lcm_profiles(user_id,display_name,role,active) values ('{ADMIN}','Synthetic concurrency administrator','administrator',true);
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values ('{SESSION}','{ADMIN}',now(),now(),'aal2');""")
a = subprocess.Popen(CMD, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)
try:
    a.stdin.write(f"begin; {ROLE} select public.lcm_reserve_invite_v2('{ADMIN}','{SESSION}');\n")
    a.stdin.flush()
    readable, _, _ = select.select([a.stdout], [], [], 10)
    assert readable, "Reservation did not respond"
    attempt = a.stdout.readline().strip()
    assert len(attempt) == 36 and all(c in "0123456789abcdef-" for c in attempt), "Reservation not created"
    # A holds FOR SHARE row locks. B must not be able to delete the session until A finishes.
    run(f"begin; set local lock_timeout='700ms'; delete from auth.sessions where id='{SESSION}'; commit;", "55P03")
    print("PASS: concurrent revocation waits on reservation row lock", flush=True)
    a.stdin.write("commit;\n\\q\n")
    a.stdin.flush()
    assert a.wait(timeout=10) == 0, "Reservation transaction failed"
    run(f"delete from auth.sessions where id='{SESSION}';")
    run(f"begin; {ROLE} select public.lcm_complete_invite_v2('{attempt}','{ADMIN}','{SESSION}','{SUBJECT}','Synthetic','researcher',1::smallint); commit;", "42501")
    state = run(f"select status || ':' || (select count(*) from public.lcm_profiles where user_id='{SUBJECT}')::text from public.lcm_invite_attempts where id='{attempt}';")
    assert state == "reserved:0", "Failed completion must not grant a profile or mark success"
    print("PASS: committed revocation denies completion without granting profile", flush=True)
finally:
    if a.poll() is None:
        a.kill()
        a.wait(timeout=10)
# Fixture exists only in ephemeral local stack, destroyed by workflow stop --no-backup.
