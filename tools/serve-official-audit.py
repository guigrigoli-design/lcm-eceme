from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
import os
root=Path("official").resolve()
rules={}
for line in (root/"_headers").read_text().splitlines():
    if not line.strip():continue
    if not line.startswith(" "):
        route=line.strip();rules[route]={}
    else:
        k,v=line.strip().split(":",1);rules[route][k]=v.strip()
class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        path=urlsplit(self.path).path
        for k,v in {**rules.get("/*",{}),**rules.get(path,{})}.items():self.send_header(k,v)
        super().end_headers()
    def do_GET(self):
        if urlsplit(self.path).path=="/auth-dev":self.path="/auth-dev.html"
        super().do_GET()
os.chdir(root)
ThreadingHTTPServer(("127.0.0.1",4173),Handler).serve_forever()
