import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import xlsx from 'xlsx';

// Intercepta as dependências externas; mantém a validação e as retentativas reais.
test('timeout repete só o GET; cada empresa autentica e encerra uma vez', async t => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tiny-session-'));
 const events=[];
 const book=xlsx.utils.book_new();
 xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([
  ['Produto','codigo_sku','Preco','UN','Local','estoque_atual'],['Teste','SKU1',10,'UN','A1',2]
 ]),'Inventario');
 globalThis.fixtureTiny={events, save: file=>fs.writeFileSync(file,xlsx.write(book,{bookType:'xls',type:'buffer'}))};
 const modules={
  'puppeteer-extra':`export default {use(){}, async launch(){
   const events=globalThis.fixtureTiny.events;
   const page={setDefaultTimeout(){},setDefaultNavigationTimeout(){},async goto(){return {status:()=>200}},url:()=> 'https://erp.tiny.com.br/',evaluate:async()=> 'fixture'};
   return {createBrowserContext:async()=>({newPage:async()=>page,cookies:async()=>[{}],close:async()=>events.push('context.close')}),close:async()=>events.push('close')};
  }}`,
  './tinyLogin.service.js':`export async function autenticarTiny(p,u,s,empresa){globalThis.fixtureTiny.events.push('login '+empresa)}`,
  './spreadsheetHttp.service.js':`export async function baixarPlanilhaHttps({empresa,outputPath,timeoutMs}){
   const {events,save}=globalThis.fixtureTiny;
   const retry=events.includes('GET '+empresa);
   events.push('GET '+empresa);
   if(!retry || empresa==='B') throw new Error('timeout global do download excedido');
   save(outputPath);return outputPath;
  }`,
 };
 const hooks=registerHooks({resolve(id,ctx,next){
  if(ctx.parentURL?.endsWith('/tinyPuppeteer.service.js') && Object.hasOwn(modules,id)) return {url:'data:text/javascript,'+encodeURIComponent(modules[id]),shortCircuit:true};
  return next(id,ctx);
 }});
 t.after(()=>{hooks.deregister();delete globalThis.fixtureTiny;fs.rmSync(dir,{recursive:true,force:true});});
 const {baixarPlanilhaDeposito}=await import('../build/services/tinyPuppeteer.service.js');
 const download=empresa=>baixarPlanilhaDeposito('fixture','fixture',1,path.join(dir,empresa+'.xls'),empresa);
 await download('A');
 await assert.rejects(download('B'),/timeout global/);
 assert.deepEqual(events,['login A','GET A','GET A','context.close','close','login B','GET B','GET B','GET B','context.close','close']);
});
