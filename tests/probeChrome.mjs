// Read-only, unauthenticated Chrome/Tiny diagnostic. Never imports the app.
import {browserLaunchOptions} from '../build/services/browserConfig.service.js';
import extra from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
extra.use(StealthPlugin());
const browser = await extra.launch(browserLaunchOptions());
try {
 console.log('Chrome:',await browser.version());
 const page=await browser.newPage();
 const response=await page.goto('https://erp.tiny.com.br/login',{waitUntil:'networkidle2',timeout:60000});
 const u=new URL(page.url());console.log('Tiny:',JSON.stringify({status:response.status(),origin:u.origin,path:u.pathname}));
 console.log('Login DOM:',JSON.stringify(await page.evaluate(()=>({inputs:[...document.querySelectorAll('input')].map(e=>({id:e.id,name:e.name,type:e.type})),buttons:[...document.querySelectorAll('button')].map(e=>({id:e.id,type:e.type,text:e.textContent?.trim()}))}))));
 console.log('Legacy selector exists:',!!await page.$('#kc-content-wrapper > react-login-wc > section > div > main > aside.sc-eeDRCY.gRREyd > div > form > button'));
} finally {await browser.close();}
