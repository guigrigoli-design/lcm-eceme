"""Chromium integration test. Intercept every browser request before network access."""
import json, subprocess, urllib.request, urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parent
ORIGIN="https://lcm-eceme-dev.guigrigoli.workers.dev"
ROUTE="/api/admin/publication/observe"
process=subprocess.Popen(["node",str(ROOT/"browser-fixture.cjs")],stdout=subprocess.PIPE,text=True)
try:
    port=int(process.stdout.readline().strip())
    deny=False
    posts=[]
    unexpected=[]
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path="/usr/bin/chromium",headless=True,args=["--no-sandbox"])
        context=browser.new_context()
        page=context.new_page()
        errors=[]
        page.on("pageerror",lambda error: errors.append(str(error)))
        def route(r):
            req=r.request
            if not req.url.startswith(ORIGIN+"/"):
                unexpected.append(req.url);r.abort();return
            suffix=req.url[len(ORIGIN):]
            if suffix=="/favicon.ico":
                r.fulfill(status=404,body="");return
            if suffix not in ["/fixture","/observer-browser.js","/driver.js",ROUTE]:
                unexpected.append(suffix);r.abort();return
            headers={}
            if req.method=="POST":
                assert suffix==ROUTE
                posts.append(json.loads(req.post_data))
                raw=req.all_headers()
                assert raw.get("origin")==ORIGIN
                assert raw.get("authorization","").startswith("Bearer ")
                assert "cf-access-jwt-assertion" not in raw
                headers={k:raw[k] for k in ["origin","authorization","content-type"]}
                if deny: headers["X-Fixture-Deny"]="yes"
            request=urllib.request.Request("http://127.0.0.1:"+str(port)+suffix,data=req.post_data_buffer if req.method=="POST" else None,headers=headers,method=req.method)
            try: rr=urllib.request.urlopen(request,timeout=15)
            except urllib.error.HTTPError as e: rr=e
            rh={k:v for k,v in rr.headers.items() if k.lower() not in ["transfer-encoding","content-length","connection","date","keep-alive"]}
            r.fulfill(status=rr.status,headers=rh,body=rr.read())
        context.route("**/*",route)
        page.goto(ORIGIN+"/fixture")
        field=page.get_by_label("Identificador da proposta")
        button=page.get_by_role("button",name="Consultar proposta")
        expect(button).to_be_disabled()
        field.fill("invalido");expect(button).to_be_disabled()
        field.fill("a"*64);expect(button).to_be_enabled()
        button.click();expect(page.get_by_role("status")).to_have_text("Observação verificada.")
        expect(page.get_by_text("Publicação bloqueada.")).to_be_visible()
        expect(page.get_by_text("Rascunho não ativo.")).to_be_visible()
        assert page.get_by_role("button").count()==1
        assert posts==[{"proposalDigest":"a"*64}]
        deny=True
        button.click();expect(page.get_by_role("status")).to_have_text("Não foi possível confirmar a observação. Verifique a sessão e o identificador.")
        expect(page.get_by_text("Publicação bloqueada.")).to_have_count(0)
        deny=False
        button.click();expect(page.get_by_role("status")).to_have_text("Observação verificada.")
        page.evaluate("testMount.invalidate()")
        expect(field).to_have_value("");expect(button).to_be_disabled()
        expect(page.get_by_text("Publicação bloqueada.")).to_have_count(0)
        assert page.evaluate("localStorage.length+sessionStorage.length")==0
        assert len(posts)==3 and not errors and not unexpected
        browser.close()
        print("BROWSER_PASS: valid observation, invalid input, no decision controls, Access denial, recovery, session invalidation, no storage or external network")
finally:
    process.terminate();process.wait(timeout=10)
