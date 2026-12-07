const {test,expect}=require("@playwright/test");const fs=require("fs");
test("official public and auth headers, assets and visual evidence",async({page,request},info)=>{
 await page.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 const home=await page.goto("/");expect(home.status()).toBe(200);expect(home.headers()["x-robots-tag"]).toBeUndefined();
 await expect(page.locator("main h2").first()).toBeVisible({timeout:30000});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 fs.mkdirSync("official-visual",{recursive:true});await page.screenshot({path:"official-visual/"+info.project.name+"-home.png",fullPage:true});
 const auth=await page.goto("/auth-dev.html");expect(auth.status()).toBe(200);expect(auth.headers()["x-robots-tag"]).toContain("noindex");
 await expect(page.locator("#login")).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:"official-visual/"+info.project.name+"-auth.png",fullPage:true});
 const alias=await page.goto("/auth-dev");expect(alias.status()).toBe(200);expect(alias.headers()["x-robots-tag"]).toContain("noindex");
 for(const path of ["/data_access.json","/js/main.js","/js/views.js","/js/researcher_area.js","/researcher_area.js","/CNAME","/package-lock.json","/supabase/config.toml","/data_projects.json","/.git/config"])expect((await request.head(path)).status(),path).toBe(404);
 expect(errors).toEqual([]);
});
