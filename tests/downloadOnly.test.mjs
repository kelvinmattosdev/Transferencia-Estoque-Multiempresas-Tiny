import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import xlsx from 'xlsx';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const fixtureEnv = () => ({
    SOMENTE_DOWNLOAD: 'true', ACTIVE_COMPANIES: 'JP, LT, SC',
    JP_IS_MASTER: 'true', SC_SALDO_POSITIVO: 'false', SC_SALDO_NEGATIVO: 'false',
    ...Object.fromEntries(['JP', 'LT', 'SC'].flatMap(code => [
        [`${code}_NOME`, `Empresa ${code}`], [`${code}_ID_DEPOSITO`, '123'],
        [`${code}_USER_TINY`, `secret-user-${code}`], [`${code}_PASS_TINY`, `secret-password-${code}`],
    ])),
    REGISTRAR_HISTORICO_DB: 'true', ACTIVE_TELS: 'ON',
    JP_TOKEN_SOURCE: 'db', LT_TOKEN_SOURCE: 'api', SC_TOKEN_SOURCE: 'env',
});

function validWorkbook(output) {
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet([
        ['id', 'codigo_sku', 'descricao', 'unidade', 'preco', 'estoque_atual'],
        [1, 'fixture-SKU', 'Fixture', 'UN', 1, 0],
    ]), 'Inventario');
    fs.writeFileSync(output, xlsx.write(workbook, { bookType: 'biff8', type: 'buffer' }));
    return output;
}

function scratch(t) {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'download-only-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

async function downloadService() {
    return import('../build/services/downloadOnly.service.js');
}

async function safety() {
    return import('../build/services/safety.service.js');
}

test('baixa todas as habilitadas inclusive master, valida arquivos e preserva dados anteriores', async t => {
    const { runDownloadOnly } = await downloadService();
    assert.equal(typeof runDownloadOnly, 'function', 'falta fluxo de download isolado');
    const dataDir = scratch(t);
    const oldFile = path.join(dataDir, 'inventario-lt.xls');
    fs.writeFileSync(oldFile, 'preservar');
    const calls = [];
    const result = await runDownloadOnly({ env: fixtureEnv(), dataDir, download: async (user, pass, deposito, output, empresa) => {
        calls.push(empresa);
        assert.equal(user, `secret-user-${empresa}`);
        assert.equal(pass, `secret-password-${empresa}`);
        assert.equal(deposito, '123');
        return validWorkbook(output);
    } });
    assert.deepEqual(calls, ['JP', 'LT', 'SC']);
    assert.equal(result.exitCode, 0);
    assert.deepEqual(result.report.companies.map(c => c.status), ['downloaded', 'downloaded', 'downloaded']);
    assert.deepEqual(result.report.companies[0].contagem, {totalProdutos:1, comSku:1, semSku:0, skusDistintos:1, semSkuComSaldo:0});
    assert.deepEqual(JSON.parse(fs.readFileSync(result.reportPath, 'utf8')), result.report);
    assert.equal(fs.readFileSync(oldFile, 'utf8'), 'preservar');
    assert.doesNotMatch(JSON.stringify(result.report), /secret-|fixture-SKU|password|token|cookie/i);
    assert.equal(fs.statSync(result.reportPath).mode & 0o777, 0o600);
});

test('falha de autenticação não vaza segredo e não impede download das próximas empresas', async t => {
    const { runDownloadOnly } = await downloadService();
    const calls = [];
    const result = await runDownloadOnly({ env: fixtureEnv(), dataDir: scratch(t), download: async (_u, _p, _d, output, empresa) => {
        calls.push(empresa);
        if (empresa === 'LT') throw Object.assign(new Error('secret-password-LT Cookie=secret-cookie'), { response: 'secret-token' });
        return validWorkbook(output);
    } });
    assert.deepEqual(calls, ['JP', 'LT', 'SC']);
    assert.equal(result.exitCode, 1);
    assert.equal(result.report.complete, false);
    assert.deepEqual(result.report.companies.map(c => c.status), ['downloaded', 'failed', 'downloaded']);
    assert.doesNotMatch(fs.readFileSync(result.reportPath, 'utf8'), /secret-|Cookie|response|stack/);
});

test('relatório conserva causa sanitizada do erro por empresa', async t => {
    const { runDownloadOnly } = await downloadService();
    const result = await runDownloadOnly({ env: fixtureEnv(), dataDir: scratch(t), download: async (_u,_p,_d,output,empresa) => {
        if(empresa==='LT') throw new Error('HTTP 401: secret-password-LT Cookie=private-session');
        return validWorkbook(output);
    }});
    assert.match(result.report.companies.find(c=>c.company==='LT').reason,/HTTP 401/);
    assert.doesNotMatch(JSON.stringify(result.report),/secret-password-LT|private-session/);
});

test('validação independente por empresa: master ausente é explícita, credencial parcial e depósito inválido falham', async t => {
    const { runDownloadOnly } = await downloadService();
    const cases = [
        [{ JP_USER_TINY: '', JP_PASS_TINY: '' }, ['not_required_current_flow', 'downloaded', 'downloaded'], ['LT', 'SC']],
        [{ JP_PASS_TINY: '' }, ['failed', 'downloaded', 'downloaded'], ['LT', 'SC']],
        [{ LT_USER_TINY: '' }, ['downloaded', 'failed', 'downloaded'], ['JP', 'SC']],
        [{ LT_ID_DEPOSITO: '12bad' }, ['downloaded', 'failed', 'downloaded'], ['JP', 'SC']],
        [{ LT_ID_DEPOSITO: '' }, ['downloaded', 'failed', 'downloaded'], ['JP', 'SC']],
        [{ LT_NOME: '' }, ['downloaded', 'failed', 'downloaded'], ['JP', 'SC']],
        [{ LT_IS_MASTER: 'TRUE' }, ['downloaded', 'failed', 'downloaded'], ['JP', 'SC']],
    ];
    for (const [overrides, statuses, expectedCalls] of cases) {
        const calls = [];
        const result = await runDownloadOnly({ env: { ...fixtureEnv(), ...overrides }, dataDir: scratch(t), download: async (_u, _p, _d, output, empresa) => {
            calls.push(empresa);
            return validWorkbook(output);
        } });
        assert.deepEqual(result.report.companies.map(c => c.status), statuses);
        assert.deepEqual(calls, expectedCalls);
        assert.equal(result.exitCode, 1, 'não declarar todas concluídas quando master não foi baixada');
        if (statuses[0] === 'not_required_current_flow') assert.match(result.report.companies[0].reason, /não necessária no fluxo atual.*credenciais/i);
    }
});

test('lista inválida, duplicação e master ambígua abortam antes de baixar e geram relatório seguro', async t => {
    const { runDownloadOnly } = await downloadService();
    for (const overrides of [
        { ACTIVE_COMPANIES: '' }, { ACTIVE_COMPANIES: 'JP,LT,LT' },
        { ACTIVE_COMPANIES: 'JP,../../secret-escape' }, { ACTIVE_COMPANIES: 'JP,lt' },
        { ACTIVE_COMPANIES: 'JP,LT,' }, { JP_IS_MASTER: 'false' }, { LT_IS_MASTER: 'true' },
    ]) {
        let calls = 0;
        const result = await runDownloadOnly({ env: { ...fixtureEnv(), ...overrides }, dataDir: scratch(t),
            download: async () => { calls++; throw new Error('download proibido'); } });
        assert.equal(calls, 0);
        assert.equal(result.exitCode, 1);
        assert.equal(result.report.complete, false);
        assert.ok(result.report.errors.length > 0);
        assert.doesNotMatch(JSON.stringify(result.report), /secret-escape/);
    }
});

test('bootstrap carrega dotenv quiet, isola o grafo e termina após downloads mesmo com falha individual', async t => {
    const bootstrap = fileURLToPath(new URL('../build/bootstrap.js', import.meta.url));
    assert.ok(fs.existsSync(bootstrap), 'falta entrypoint seguro');
    const dir = scratch(t);
    const fixture = validWorkbook(path.join(dir, 'fixture.xls'));
    const env = fixtureEnv();
    fs.writeFileSync(path.join(dir, '.env'), Object.entries(env).map(([key, value]) => `${key}=${value}`).join('\n'));
    const hook = `
        import { registerHooks } from 'node:module';
        const forbidden = [];
        registerHooks({ load(url, context, nextLoad) {
            if (url.includes('/build/') && (/(?:main|tinyApi\\.service|database\\.service|transferenciasDb\\.service|session\\.service|tokenProvider\\.service|sendMessage\\.service|sheet\\.service|duplicateSku\\.service)\\.js$/.test(url) || /\\/config\\/index\\.js$/.test(url))) {
                forbidden.push(url); throw new Error('FORBIDDEN_IMPORT');
            }
            if (url.endsWith('/tinyPuppeteer.service.js')) return { format: 'module', shortCircuit: true, source:
                'import fs from "node:fs"; export async function baixarPlanilhaDeposito(u,p,d,out,company) { if(company === "LT") throw new Error("secret-password-LT"); fs.copyFileSync(process.env.FIXTURE_FILE,out); return out; }' };
            return nextLoad(url, context);
        } });
        process.on('exit', () => console.log('FORBIDDEN_IMPORTS=' + JSON.stringify(forbidden)));
    `;
    const child = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, bootstrap], {
        cwd: dir, env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, FIXTURE_FILE: fixture }, encoding: 'utf8', timeout: 15000,
    });
    assert.equal(child.status, 1, child.stdout + child.stderr);
    assert.match(child.stdout, /FORBIDDEN_IMPORTS=\[\]/);
    assert.doesNotMatch(child.stdout + child.stderr, /secret-|injecting env|dotenv@/);
    const runs = fs.readdirSync(path.join(dir, 'data', 'runs'));
    assert.equal(runs.length, 1);
    const report = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'runs', runs[0], 'download-report.json'), 'utf8'));
    assert.deepEqual(report.companies.map(c => c.status), ['downloaded', 'failed', 'downloaded']);
});

test('importar main não inicia produção, não instala handlers e não limpa data', t => {
    const mainPath = fileURLToPath(new URL('../build/main.js', import.meta.url));
    const source = fs.readFileSync(mainPath, 'utf8');
    const stubs = {};
    for (const match of source.matchAll(/import\s+\{([^}]+)\}\s+from\s+["']([^"']+)["']/g)) {
        if (!match[2].startsWith('./') || match[2].includes('safety.service')) continue;
        stubs[new URL(match[2], new URL('../build/main.js', import.meta.url)).href] = match[1].split(',').filter(name => name.trim()).map(name => {
            const exported = name.trim().split(/\s+as\s+/)[0];
            return `export const ${exported} = (...args) => { globalThis.__calls.push(${JSON.stringify(exported)}); throw new Error('offline boundary'); };`;
        }).join('\n');
    }
    const hook = `import { registerHooks } from 'node:module';
        globalThis.__calls = [];
        const stubs = ${JSON.stringify(stubs)};
        registerHooks({ load(url, context, next) { if(stubs[url]) return { format: 'module', shortCircuit: true, source: stubs[url] }; return next(url, context); } });
        const before = [process.listenerCount('uncaughtException'),process.listenerCount('unhandledRejection')];
        process.on('exit', () => console.log('AUDIT=' + JSON.stringify({ calls: globalThis.__calls, handlers: [process.listenerCount('uncaughtException'),process.listenerCount('unhandledRejection')].map((n,i)=>n-before[i]) })));
    `;
    const child = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, '--input-type=module', '-e', `await import(${JSON.stringify(new URL('../build/main.js', import.meta.url).href)});`], {
        cwd: scratch(t), env: { PATH: process.env.PATH, SOMENTE_DOWNLOAD: 'true' }, encoding: 'utf8', timeout: 15000,
    });
    assert.equal(child.status, 0, child.stdout + child.stderr);
    assert.match(child.stdout, /AUDIT=\{"calls":\[\],"handlers":\[0,0\]\}/);
    assert.doesNotMatch(source, /limparArquivosPorExtensao/);
    assert.match(source, /objPathPlanilhas\[empresa\.empresa\]/);
});

test('trava download-only é irreversível no processo e fronteiras rejeitam mesmo após alteração do ambiente', async () => {
    const { lockDownloadOnly, assertProductionAllowed } = await safety();
    assert.equal(typeof lockDownloadOnly, 'function');
    assert.equal(typeof assertProductionAllowed, 'function');
    lockDownloadOnly();
    const previous = process.env.SOMENTE_DOWNLOAD;
    process.env.SOMENTE_DOWNLOAD = 'false';
    try { assert.throws(() => assertProductionAllowed(), /SOMENTE_DOWNLOAD/); }
    finally { if (previous === undefined) delete process.env.SOMENTE_DOWNLOAD; else process.env.SOMENTE_DOWNLOAD = previous; }
});

test('fronteiras reais bloqueiam API, SQL e notificações antes de qualquer transporte', t => {
    const dir = scratch(t);
    const base = new URL('../build/services/', import.meta.url).href;
    const hook = `import { registerHooks } from 'node:module';
        globalThis.__effects = [];
        const forbidden = 'const fail = () => { globalThis.__effects.push("external-call"); throw new Error("FORBIDDEN_TRANSPORT"); };';
        registerHooks({
            resolve(specifier, context, next) {
                if (specifier === 'axios') return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(forbidden + 'export default { create: () => ({post: fail}), get: fail, post: fail, isAxiosError: () => false };') };
                return next(specifier, context);
            },
            load(url, context, next) {
                let source;
                if(url.endsWith('/build/main.js')) source = forbidden + 'export const listaEmpresasDefinidas = []; export const sendMessageMain = fail;';
                if(url.endsWith('/database.service.js')) source = forbidden + 'export const executarQueryInDb = fail; export const executarTransacaoInDb = fail;';
                if(url.endsWith('/session.service.js')) source = forbidden + 'export const revalidarToken = fail;';
                if(url.endsWith('/historyDb.config.js')) source = forbidden + 'export const buildHistoryDbConfig = () => ({enabled:true,pool:{connect:fail}});';
                return source ? { format: 'module', shortCircuit: true, source } : next(url, context);
            }
        });`;
    const script = `import assert from 'node:assert/strict';
        const api = await import(${JSON.stringify(base + 'tinyApi.service.js')});
        const db = await import(${JSON.stringify(base + 'transferenciasDb.service.js')});
        const messages = await import(${JSON.stringify(base + 'sendMessage.service.js')});
        for (const call of [
            () => api.buscarNovoTokenDaAPI('SELECT offline'),
            () => api.getProdTiny('codigo', 'fixture', 'LT'),
            () => api.editEstoqueProdTiny('LT',1,'S',1,1,'JP'),
            () => api.getEstoqueProdTiny('LT'),
            () => db.registrarTransferenciaParNoDb({},{}),
            () => messages.sendMessage({number:'5511999999999',text:'fixture'})
        ]) await assert.rejects(call, /SOMENTE_DOWNLOAD/);
        assert.deepEqual(globalThis.__effects, []);
        console.log('BOUNDARIES_BLOCKED');`;
    for (const value of ['true', 'invalid', '']) {
        const child = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, '--input-type=module', '-e', script], {
            cwd: dir, env: { PATH: process.env.PATH, SOMENTE_DOWNLOAD: value }, encoding: 'utf8', timeout: 15000,
        });
        assert.equal(child.status, 0, child.stdout + child.stderr);
        assert.match(child.stdout, /BOUNDARIES_BLOCKED/);
    }
});

test('download HTML inválido é rejeitado e a próxima empresa ainda é validada', async t => {
    const { runDownloadOnly } = await downloadService();
    const result = await runDownloadOnly({ env: fixtureEnv(), dataDir: scratch(t), download: async (_u, _p, _d, output, company) => {
        if (company === 'LT') { fs.writeFileSync(output, '<html>login secret-content</html>'); return output; }
        return validWorkbook(output);
    } });
    assert.equal(result.exitCode, 1);
    assert.deepEqual(result.report.companies.map(c => c.status), ['downloaded', 'failed', 'downloaded']);
    assert.doesNotMatch(JSON.stringify(result.report), /secret-content|<html>/);
});

test('bootstrap inválido não importa nenhum fluxo nem cria dados', t => {
    const dir = scratch(t);
    const hook = `import { registerHooks } from 'node:module';
        const attempts=[];
        registerHooks({load(url,context,next){
            if(url.includes('/build/') && !url.endsWith('/bootstrap.js') && !url.endsWith('/safety.service.js')) { attempts.push(url); throw new Error('forbidden flow'); }
            return next(url,context);
        }});
        process.on('exit',()=>console.log('ATTEMPTS='+JSON.stringify(attempts)));`;
    for (const value of ['invalid-secret', '', 'TRUE', ' true ', '1']) {
        const child = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, fileURLToPath(new URL('../build/bootstrap.js', import.meta.url))], {
            cwd: dir, env: { PATH: process.env.PATH, SOMENTE_DOWNLOAD: value }, encoding: 'utf8', timeout: 15000,
        });
        assert.equal(child.status, 1, child.stdout + child.stderr);
        assert.match(child.stdout, /ATTEMPTS=\[\]/);
        assert.match(child.stderr, /SOMENTE_DOWNLOAD/);
        assert.doesNotMatch(child.stdout + child.stderr, /invalid-secret/);
        assert.equal(fs.existsSync(path.join(dir, 'data')), false);
    }
});

test('grafo real do downloader não importa produção e sua importação não faz rede nem inicia browser', t => {
    const hook = `import { registerHooks, syncBuiltinESMExports } from 'node:module';
        import http from 'node:http'; import https from 'node:https'; import net from 'node:net'; import child from 'node:child_process';
        const attempts=[];
        const deny=()=>{attempts.push('transport'); throw new Error('transport forbidden');};
        http.request=deny; http.get=deny; https.request=deny; https.get=deny; net.connect=deny; net.createConnection=deny; net.Socket.prototype.connect=deny;
        child.spawn=deny; child.exec=deny; child.execFile=deny; child.spawnSync=deny; child.execSync=deny; child.execFileSync=deny;
        syncBuiltinESMExports();
        registerHooks({load(url,context,next){
            if(url.includes('/build/') && (url.endsWith('/main.js') || /(?:tinyApi|database|transferenciasDb|session|tokenProvider|sendMessage)\\.service\\.js$/.test(url) || url.endsWith('/config/index.js'))) { attempts.push(url); throw new Error('forbidden graph'); }
            return next(url,context);
        }});
        process.on('exit',()=>console.log('ATTEMPTS='+JSON.stringify(attempts)));`;
    const child = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, '--input-type=module', '-e', `await import(${JSON.stringify(new URL('../build/services/tinyPuppeteer.service.js', import.meta.url).href)});`], {
        cwd: scratch(t), env: { PATH: process.env.PATH, SOMENTE_DOWNLOAD: 'true' }, encoding: 'utf8', timeout: 15000,
    });
    assert.equal(child.status, 0, child.stdout + child.stderr);
    assert.match(child.stdout, /ATTEMPTS=\[\]/);
});

test('DB/token/histórico independentes bloqueiam leituras, cache e conexão no modo seguro', t => {
    const base = new URL('../build/', import.meta.url).href;
    const hook = `import {registerHooks} from 'node:module';
        globalThis.__effects=[]; globalThis.__pools=[];
        registerHooks({resolve(s,c,n){
            if(s==='pg') return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent('const fail=()=>{globalThis.__effects.push("pg");throw new Error("external pg");}; class Pool { constructor(){globalThis.__pools.push("pool");} on(){return this;} connect=fail; query=fail; } export default {Pool};')};
            if(s==='axios') return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent('const fail=()=>{globalThis.__effects.push("http");throw new Error("external http");}; export default {create:()=>({get:fail})};')};
            return n(s,c);
        },load(u,c,n){if(u.endsWith('/build/main.js'))return {format:'module',shortCircuit:true,source:'export const sendMessageMain=()=>{globalThis.__effects.push("notification");throw new Error("external notification");};'};return n(u,c);}});`;
    const script = `import assert from 'node:assert/strict';
        const db=await import(${JSON.stringify(base + 'services/database.service.js')});
        const tokens=await import(${JSON.stringify(base + 'services/tokenProvider.service.js')});
        const history=await import(${JSON.stringify(base + 'config/historyDb.config.js')});
        assert.deepEqual(globalThis.__pools, [], 'import não deve construir pool');
        const deps={query:()=>{globalThis.__effects.push('query');throw new Error('external query');}};
        for(const call of [()=>db.conectarAoBanco(),()=>db.executarQueryInDb('fixture'),()=>db.executarTransacaoInDb(async()=>{}),
            ...['env','db','api'].flatMap(tokenSource=>[null,'cached-secret'].map(accessToken=>()=>tokens.loadCompanyToken({empresa:'JP',tokenSource,accessToken,empresaToken:'env-secret',tokenQuery:'fixture'},deps)))
        ]) await assert.rejects(call,/SOMENTE_DOWNLOAD/);
        assert.throws(()=>history.buildHistoryDbConfig(),/SOMENTE_DOWNLOAD/);
        for(const lookup of ['true','false']) {
            process.env.SOMENTE_DOWNLOAD='false'; process.env.BUSCAR_ID_EMPRESA_DB=lookup;
            const config=history.buildHistoryDbConfig();
            process.env.SOMENTE_DOWNLOAD='true';
            await assert.rejects(()=>config.resolveCompanyId('JP'),/SOMENTE_DOWNLOAD/);
            assert.throws(()=>config.pool.connect(),/SOMENTE_DOWNLOAD/);
        }
        assert.deepEqual(globalThis.__effects,[]);
        assert.deepEqual(globalThis.__pools,[]);
        process.env.SOMENTE_DOWNLOAD='false';
        const cachedPool=history.buildHistoryDbConfig().pool;
        process.env.SOMENTE_DOWNLOAD='true';
        assert.throws(()=>cachedPool.connect(),/SOMENTE_DOWNLOAD/);
        assert.throws(()=>cachedPool.query('fixture'),/SOMENTE_DOWNLOAD/);
        assert.deepEqual(globalThis.__effects,[]);
        console.log('INDEPENDENT_BOUNDARIES_BLOCKED');`;
    const child = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, '--input-type=module', '-e', script], {
        cwd: scratch(t), env: { PATH: process.env.PATH, SOMENTE_DOWNLOAD: 'true', REGISTRAR_HISTORICO_DB: 'true', HIST_DB_SCHEMA: 'fixture', HIST_DB_TABLE: 'fixture', BUSCAR_ID_EMPRESA_DB: 'true', BUSCAR_ID_EMPRESA_DB_DEFAULT: 'true', DB_HOST: 'fixture', DB_PORT: '5432', DB_USER: 'fixture', DB_PASSWORD: 'fixture', DB_DATABASE: 'fixture', JP_ID_DB: '1' }, encoding: 'utf8', timeout: 15000,
    });
    assert.equal(child.status, 0, child.stdout + child.stderr);
    assert.match(child.stdout, /INDEPENDENT_BOUNDARIES_BLOCKED/);
});

test('entrypoint main direto é recusado antes da configuração mesmo quando só .env declara modo seguro', t => {
    const dir = scratch(t);
    fs.writeFileSync(path.join(dir, '.env'), 'SOMENTE_DOWNLOAD=true\nDB_PASSWORD=secret-env-test\n');
    const hook = `import { registerHooks } from 'node:module';
        const effects=[];
        registerHooks({resolve(s,c,n){if(['pg','axios','puppeteer','puppeteer-extra','puppeteer-extra-plugin-stealth'].includes(s)) {
            const source=s==='pg'?'export default {Pool:class{constructor(){throw new Error("POOL_FORBIDDEN");}}};':s==='axios'?'export default {create:()=>({})};':s==='puppeteer-extra'?'export default {use:()=>{}};':'export default function(){return {}};';
            return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(source)};
        }return n(s,c);}});
        process.on('exit',()=>console.log('ENTRY_AUDIT'));`;
    const child = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, fileURLToPath(new URL('../build/main.js', import.meta.url))], {
        cwd: dir, env: { PATH: process.env.PATH }, encoding: 'utf8', timeout: 15000,
    });
    assert.equal(child.status, 1, child.stdout + child.stderr);
    assert.match(child.stderr, /entrypoint bootstrap/);
    assert.doesNotMatch(child.stdout + child.stderr, /secret-env-test|POOL_FORBIDDEN/);
    assert.equal(fs.existsSync(path.join(dir, 'data')), false);
});

test('SOMENTE_DOWNLOAD aceita somente true, false ou ausência; inválidos abortam sem ecoar entrada', async () => {
    const { parseExecutionMode } = await safety();
    assert.equal(typeof parseExecutionMode, 'function', 'falta parser fail-closed');
    assert.equal(parseExecutionMode(undefined), 'production');
    assert.equal(parseExecutionMode('false'), 'production');
    assert.equal(parseExecutionMode('true'), 'download-only');
    for (const value of ['', 'TRUE', ' true ', '1', 'yes', 'secret-invalid']) {
        assert.throws(() => parseExecutionMode(value), error => {
            assert.match(error.message, /SOMENTE_DOWNLOAD/);
            assert.ok(!error.message.includes('secret-invalid'));
            return true;
        });
    }
});
