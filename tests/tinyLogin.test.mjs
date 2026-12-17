import {test} from 'node:test';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer';
import {autenticarTiny} from '../build/services/tinyLogin.service.js';
const loginHtml=`<form action="https://erp.tiny.com.br/inicio" method="post"><input id="username" name="username"><input id="password" name="password" type="password"><button type="submit">Entrar</button></form>`;
async function fixture(fn,{accepted=true,modal=false,delayedModal=false,popup}={}) {
 const browser=await puppeteer.launch({headless:true,args:['--no-sandbox','--disable-setuid-sandbox']});
 try {
  const page=await browser.newPage();
  await page.setRequestInterception(true);
  const modalHtml=popup??'<div id="bs-modal-ui-popup"><button class="btn-primary" onclick="window.wasClicked=true">Entrar assim mesmo</button></div>';
  const acceptedHtml=delayedModal?`<title>ERP da Olist - Login</title><script>setTimeout(()=>document.body.innerHTML=${JSON.stringify(modalHtml)},500)</script>`:modal?modalHtml:'<title>ERP</title><h1>ERP</h1>';
  page.on('request',req=>{ const url=new URL(req.url());void req.respond({status:200,contentType:'text/html; charset=utf-8',body:url.pathname==='/inicio'&&accepted?acceptedHtml:loginHtml}); });
  await page.goto('https://accounts.tiny.com.br/login');
  await fn(page);
 } finally {await browser.close();}
}
test('login aceita formulário sem classes geradas e aguarda ERP',async()=>{
 await fixture(async page=>{
  await autenticarTiny(page,'fixture-user','fixture-pass','TEST',{timeoutMs:3000,log:()=>{}});
  assert.equal(new URL(page.url()).pathname,'/inicio');
 });
});
test('não considera login concluído enquanto formulário persiste',async()=>{
 await fixture(async page=>{
  await assert.rejects(autenticarTiny(page,'fixture-user','fixture-pass','TEST',{timeoutMs:800,log:()=>{}}),error=>{
   assert.match(error.message,/autenticação|autenticado/i);
   assert.equal(error.retryable,false,'não repetir login quando exige ação manual');
   return true;
  });
 },{accepted:false});
});
test('não encerra uma sessão ativa anterior sem autorização',async()=>{
 await fixture(async page=>{
  await assert.rejects(autenticarTiny(page,'fixture-user','fixture-pass','TEST',{timeoutMs:3000,log:()=>{}}),/Sessão Tiny ativa/);
  assert.equal(await page.evaluate(()=>window.wasClicked),undefined);
 },{modal:true});
});
test('modal atrasado na raiz do ERP não é confundido com autenticação concluída',async()=>{
 await fixture(async page=>{
  await assert.rejects(autenticarTiny(page,'fixture-user','fixture-pass','TEST',{timeoutMs:3000,log:()=>{}}),/Sessão Tiny ativa/);
  assert.equal(await page.evaluate(()=>window.wasClicked),undefined);
 },{delayedModal:true});
});

const limiteHtml=`<div id="bs-modal-ui-popup"><div class="modal-dialog"><div class="modal-content">
<div class="modal-header"><h3 class="modal-title">Este usuário atingiu o limite de acessos simultâneos</h3></div>
<div class="modal-body">Seu plano permite até 2 acessos simultâneos por usuário.</div>
<div class="modal-footer"><button type="button" class="btn btn-primary" onclick="window.clicks=(window.clicks||0)+1;setTimeout(()=>{document.title='ERP';document.body.innerHTML='Início'},150)">login</button><button type="button" class="btn btn-default">cancelar</button></div></div></div></div>`;
test('confirma login apenas no aviso de limite autorizado e aguarda o ERP',async()=>{
 await fixture(async page=>{
  await autenticarTiny(page,'fixture-user','fixture-pass','TEST',{timeoutMs:3000,confirmarLimite:true,log:()=>{}});
  assert.equal(await page.title(),'ERP');
  assert.equal(await page.evaluate(()=>window.clicks),1);
 },{delayedModal:true,popup:limiteHtml});
});
for(const [caso,popup,confirmarLimite] of [
 ['sem autorização',limiteHtml,false],
 ['título diferente',limiteHtml.replace('Este usuário atingiu o limite de acessos simultâneos','Outra operação'),true],
 ['botão diferente',limiteHtml.replace('>login<','>Excluir<'),true],
]) test(`não confirma modal: ${caso}`,async()=>{
 await fixture(async page=>{
  await assert.rejects(autenticarTiny(page,'fixture-user','fixture-pass','TEST',{timeoutMs:3000,confirmarLimite,log:()=>{}}),/Sessão Tiny ativa/);
  assert.equal(await page.evaluate(()=>window.clicks),undefined);
 },{modal:true,popup});
});
