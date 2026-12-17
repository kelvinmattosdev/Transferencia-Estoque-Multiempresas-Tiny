import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('importar downloader não importa main nem envia notificações',()=>{
 const source=fs.readFileSync(new URL('../src/services/tinyPuppeteer.service.ts',import.meta.url),'utf8');
 assert.doesNotMatch(source,/from\s+["']\.\.\/main\.js["']/);
 assert.doesNotMatch(source,/sendMessage/);
 const legacy=fs.readFileSync(new URL('../src/automations/puppeteer-api.ts',import.meta.url),'utf8');
 assert.ok(legacy.includes('from "../services/tinyPuppeteer.service.js"'), 'entrada legada precisa delegar ao downloader validado');
});
