const {defineConfig}=require("@playwright/test");
module.exports=defineConfig({testDir:"./tests/browser",timeout:60000,retries:0,reporter:[["list"],["html",{open:"never"}]],use:{baseURL:"http://127.0.0.1:4173",trace:"retain-on-failure",screenshot:"only-on-failure"},webServer:{command:"npm run build && python3 -m http.server 4173 --bind 127.0.0.1 --directory dist",url:"http://127.0.0.1:4173",reuseExistingServer:false},projects:[
...["chromium","firefox","webkit"].map(browserName=>({name:browserName+"-desktop",use:{browserName,viewport:{width:1440,height:900}}})),
...[360,390,430,768,1280].map(width=>({name:"chromium-"+width,use:{browserName:"chromium",viewport:{width,height:800},hasTouch:width<=768}})),
{name:"webkit-mobile",use:{browserName:"webkit",viewport:{width:390,height:844},isMobile:true,hasTouch:true}}
]});
