from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
root=Path(__file__).resolve().parents[1]/"dist-auth-preview"
if os.environ.get("LCM_LOCAL_AUTH_TEST")!="1": raise SystemExit("Local CI flag required")
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory=str(root),**k)
    def end_headers(self):
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Robots-Tag","noindex, nofollow, noarchive")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("X-Frame-Options","DENY")
        if self.path.split("?",1)[0]=="/auth-dev.html":
            self.send_header("Content-Security-Policy","default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self' http://127.0.0.1:54321; script-src 'self'; script-src-attr 'none'; style-src 'self'; img-src 'self' data:; font-src 'self'; frame-src 'none';")
        super().end_headers()
ThreadingHTTPServer(("127.0.0.1",4173),Handler).serve_forever()
