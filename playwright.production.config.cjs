const base=require("./playwright.config.cjs");
const {webServer,...config}=base;
module.exports={...config,use:{...config.use,baseURL:"https://cienciasmilitares.org"},workers:2};
