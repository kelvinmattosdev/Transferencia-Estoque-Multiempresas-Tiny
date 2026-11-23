import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';
import { loadCompanyToken } from '../build/services/tokenProvider.service.js';
import { getTokenManagerConfig, usesTokenDatabase } from '../build/config/tokenSource.config.js';

const id = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';
const env = { JP_API_KEY: 'fixed-test-key', JP_JP_INTEGRATION_ID: id, SC_JP_INTEGRATION_ID: secondId };
const company = (empresa = 'JP', tokenSource = 'api') => ({ empresa, tokenSource, empresaToken: null, tokenQuery: null, accessToken: null });
const queryForbidden = async () => { throw new Error('SQL não deveria ser executado'); };
const response = (token = 'tiny-test-token', integrationId = id) => ({ id: integrationId, access_token: token, token_type: 'Bearer', expires_at: '2099-01-01T00:00:00Z', version: 7 });
function client(handler) {
    return axios.create({ adapter: async config => ({ config, headers: {}, statusText: '', status: 200, ...await handler(config) }) });
}

test('API envia Bearer fixo ao endpoint e ID corretos sem consultar SQL; cache evita nova leitura', async () => {
    let calls = 0;
    const http = client(config => {
        calls++;
        assert.equal(config.url, `https://jp-token-manager-api.jaupesca.com.br/api/v1/integrations/${id}/access-token`);
        assert.equal(config.headers.get('Authorization'), 'Bearer fixed-test-key');
        assert.equal(config.timeout, 10000);
        assert.equal(config.maxRedirects, 0);
        assert.equal(config.method, 'get');
        return { data: response() };
    });
    const jp = company();
    const deps = { env, http, query: queryForbidden };
    assert.equal(await loadCompanyToken(jp, deps), 'tiny-test-token');
    assert.equal(await loadCompanyToken(jp, deps), 'tiny-test-token');
    assert.equal(calls, 1);
});

test('revalidação atualiza somente a empresa correta e usa a nova credencial na próxima leitura', async () => {
    let calls = 0;
    const http = client(() => ({ data: response(`token-${++calls}`) }));
    const jp = company();
    const sc = { ...company('SC'), accessToken: 'token-sc' };
    const deps = { env, http, query: queryForbidden };
    await loadCompanyToken(jp, deps);
    assert.equal(await loadCompanyToken(jp, deps, true), 'token-2');
    assert.equal(jp.accessToken, 'token-2');
    assert.equal(await loadCompanyToken(jp, deps), 'token-2');
    assert.equal(sc.accessToken, 'token-sc');
    assert.equal(calls, 2);
});

test('empresas API distintas usam seus respectivos IDs', async () => {
    const http = client(config => ({ data: response('token-sc', config.url.split('/').at(-2)) }));
    assert.equal(await loadCompanyToken(company('SC'), { env, http, query: queryForbidden }), 'token-sc');
});

test('fontes db e env continuam disponíveis sem configuração do gerenciador', async () => {
    let queries = 0;
    const db = { ...company('JP', 'db'), tokenQuery: 'SELECT access_token FROM fixture' };
    assert.equal(await loadCompanyToken(db, { env: {}, query: async sql => {
        assert.equal(sql, db.tokenQuery);
        queries++;
        return [{ access_token: `db-token-${queries}` }];
    } }), 'db-token-1');
    assert.equal(await loadCompanyToken(db, { query: async () => [{ access_token: 'db-token-2' }] }, true), 'db-token-2');
    assert.equal(db.accessToken, 'db-token-2');
    const direct = { ...company('JP', 'env'), empresaToken: 'env-token' };
    assert.equal(await loadCompanyToken(direct, { env: {}, query: queryForbidden }), 'env-token');
});

for (const status of [301, 401, 403, 404, 409, 429, 500, 502, 503]) {
    test(`HTTP ${status} encerra sem vazar chave/corpo e invalida cache antigo`, async () => {
        const jp = { ...company(), accessToken: 'old-token' };
        let calls = 0;
        const http = client(() => {
            calls++;
            return { status, data: { error: 'fixed-test-key tiny-secret' } };
        });
        await assert.rejects(loadCompanyToken(jp, { env, http, query: queryForbidden }, true), error => {
            assert.match(error.message, new RegExp(`HTTP ${status}`));
            assert.doesNotMatch(JSON.stringify(error) + error.stack, /fixed-test-key|tiny-secret|old-token/);
            return true;
        });
        assert.equal(jp.accessToken, null);
        assert.equal(calls, 1);
    });
}

test('erro de transporte não propaga objeto Axios com credenciais', async () => {
    const http = client(() => { throw Object.assign(new Error('fixed-test-key'), { config: { secret: 'tiny-secret' } }); });
    await assert.rejects(loadCompanyToken(company(), { env, http, query: queryForbidden }), error => {
        assert.match(error.message, /rede ou timeout/);
        assert.doesNotMatch(error.stack + JSON.stringify(error), /fixed-test-key|tiny-secret/);
        return true;
    });
});

test('429 respeita Retry-After e limita a uma retentativa', async () => {
    let calls = 0;
    const delays = [];
    const http = client(() => ++calls === 1
        ? { status: 429, headers: { 'retry-after': '2' } }
        : { data: response() });
    const deps = { env, http, query: queryForbidden, wait: async ms => { delays.push(ms); } };
    assert.equal(await loadCompanyToken(company(), deps), 'tiny-test-token');
    assert.deepEqual(delays, [2000]);
    assert.equal(calls, 2);
    calls = 0;
    deps.http = client(() => { calls++; return { status: 429, headers: { 'retry-after': '1' } }; });
    await assert.rejects(loadCompanyToken(company(), deps), /HTTP 429/);
    assert.equal(calls, 2);
});

test('Retry-After longo não é antecipado e não repete requisição', async () => {
    let calls = 0;
    const http = client(() => { calls++; return { status: 429, headers: { 'retry-after': '60' } }; });
    await assert.rejects(loadCompanyToken(company(), { env, http, query: queryForbidden, wait: async () => assert.fail('não deve esperar') }), /HTTP 429/);
    assert.equal(calls, 1);
});

test('rejeita respostas malformadas, ID divergente e token expirado', async () => {
    for (const data of [null, {}, { ...response(), id: secondId }, { ...response(), access_token: '' }, { ...response(), access_token: 'x\r\ny' }, { ...response(), token_type: 'Other' }, { ...response(), expires_at: '2000-01-01T00:00:00Z' }, { ...response(), expires_at: 'inválido' }]) {
        const jp = company();
        await assert.rejects(loadCompanyToken(jp, { env, http: client(() => ({ data })), query: queryForbidden }), /inválid|expirado/);
        assert.equal(jp.accessToken, null);
    }
});

test('configuração API exige chave e UUID e protege o destino HTTPS', () => {
    assert.equal(getTokenManagerConfig('JP', env).integrationId, id);
    for (const overrides of [{ JP_API_KEY: '' }, { JP_JP_INTEGRATION_ID: '' }, { JP_JP_INTEGRATION_ID: 'nome-empresa' }, { JP_API_KEY: 'key\nheader' }, ...['http://example.com', 'https://user:password@example.com', 'https://example.com/?key=secret', 'https://example.com/path', 'invalid'].map(JP_BASE_URL => ({ JP_BASE_URL }))]) {
        assert.throws(() => getTokenManagerConfig('JP', { ...env, ...overrides }));
    }
});

test('banco de tokens só é necessário com ao menos uma fonte db ativa', () => {
    assert.equal(usesTokenDatabase({ ACTIVE_COMPANIES: 'JP, SC', JP_TOKEN_SOURCE: 'api', SC_TOKEN_SOURCE: 'env' }), false);
    assert.equal(usesTokenDatabase({ ACTIVE_COMPANIES: 'JP, SC', JP_TOKEN_SOURCE: 'api', SC_TOKEN_SOURCE: 'db' }), true);
});


test('UUIDs não dependem de maiúsculas/minúsculas na configuração ou resposta', async () => {
    const alphaId = 'abcdefab-abcd-4abc-8abc-abcdefabcdef';
    const mixedEnv = { ...env, JP_JP_INTEGRATION_ID: alphaId.toUpperCase() };
    const http = client(config => {
        assert.ok(config.url.includes(alphaId));
        return { data: response('token-case', alphaId.toUpperCase()) };
    });
    assert.equal(await loadCompanyToken(company(), { env: mixedEnv, http, query: queryForbidden }), 'token-case');
});
