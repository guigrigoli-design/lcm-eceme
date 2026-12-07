"""Loopback-only test server; use actual deploy CSP, allow isolated local Auth in tests."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from pathlib import Path
import os
rules={}
route=None
for line in Path("tools/cloudflare-headers.txt").read_text().splitlines():
    if not line.strip():continue
    if not line.startswith(" "):
        route=line.strip()
        rules[route]={}
    else:
        key,value=line.strip().split(":",1)
        rules[route][key]=value.strip()
class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        route=urlsplit(self.path).path
        headers={**rules.get("/*",{}),**rules.get(route,{})}
        if os.environ.get("LCM_LOCAL_AUTH_TEST")=="1" and "Content-Security-Policy" in headers:
            headers["Content-Security-Policy"]=headers["Content-Security-Policy"].replace("connect-src 'self'","connect-src 'self' http://127.0.0.1:54321 http://localhost:54321 ws://127.0.0.1:54321 ws://localhost:54321")
        for key,value in headers.items():self.send_header(key,value)
        super().end_headers()
ThreadingHTTPServer(("127.0.0.1",4173),Handler).serve_forever()
