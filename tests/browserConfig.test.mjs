import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as config from '../build/services/browserConfig.service.js';
test('headless boolean e sandbox habilitado por padrão',()=>{
 assert.equal(typeof config.browserLaunchOptions,'function');
 const options=config.browserLaunchOptions({});
 assert.equal(options.headless,true);
 assert.ok(!options.args.includes('--no-sandbox'));
});
test('modo visível explícito mantém a sandbox e rejeita configuração ambígua',()=>{
 const options=config.browserLaunchOptions({PUPPETEER_HEADLESS:'false'});
 assert.equal(options.headless,false);
 assert.ok(!options.args.includes('--no-sandbox'));
 assert.throws(()=>config.browserLaunchOptions({PUPPETEER_HEADLESS:'nao'}),/PUPPETEER_HEADLESS/);
});

test('sandbox desabilitado somente com opção explícita',()=>{
 const options=config.browserLaunchOptions({PUPPETEER_NO_SANDBOX:'true'});
 assert.ok(options.args.includes('--no-sandbox'));
 assert.ok(options.args.includes('--disable-setuid-sandbox'));
 assert.throws(()=>config.browserLaunchOptions({PUPPETEER_NO_SANDBOX:'tru'}),/true.*false/);
});
test('override de Chrome inválido não usa fallback silencioso',()=>{
 assert.throws(()=>config.browserLaunchOptions({PUPPETEER_EXECUTABLE_PATH:'/nonexistent/chrome'}),/PUPPETEER_EXECUTABLE_PATH/);
});
