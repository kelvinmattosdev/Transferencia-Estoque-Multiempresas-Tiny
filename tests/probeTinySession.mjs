// Diagnostic only: never clicks session replacement or imports production.
import dotenv from 'dotenv';
import extra from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import {browserLaunchOptions} from '../build/services/browserConfig.service.js';
import {autenticarTiny} from '../build/services/tinyLogin.service.js';
import {sanitizarTexto,sanitizarErro} from '../build/services/downloadDiagnostics.service.js';
dotenv.config({quiet:true});
if(process.env.SOMENTE_DOWNLOAD!=='true')throw new Error('Requires SOMENTE_DOWNLOAD=true');
const company=process.argv[2]??'LT';
if(!(process.env.ACTIVE_COMPANIES??'').split(',').includes(company))throw new Error('Inactive company');
extra.use(StealthPlugin());
const browser=await extra.launch(browserLaunchOptions());
try {
 const context=await browser.createBrowserContext(); const page=await context.newPage();
 await page.goto('https://erp.tiny.com.br/login',{waitUntil:'domcontentloaded',timeout:90000});
 await autenticarTiny(page,process.env[company+'_USER_TINY'],process.env[company+'_PASS_TINY'],company).catch(e=>console.log(sanitizarErro(e)));
 await page.waitForSelector('#bs-modal-ui-popup button.btn-primary',{visible:true,timeout:20000}).catch(()=>{});
 console.log(sanitizarTexto(JSON.stringify({company,title:await page.title(),cookies:(await context.cookies()).length,modal:await page.evaluate(()=>document.querySelector('#bs-modal-ui-popup')?.textContent?.trim().slice(0,1500)??'absent')})));
}finally {await browser.close();}
