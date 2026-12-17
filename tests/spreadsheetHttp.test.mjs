import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import xlsx from "xlsx";

const httpService = await import("../build/services/spreadsheetHttp.service.js").catch(error => {
    if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
    return {};
});

const headers = ["Produto", "codigo_sku", "Preco", "UN", "Local", "estoque_atual"];
function workbookBuffer(bookType = "xls") {
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet([headers, ["Teste", "SKU1", 10, "UN", "A1", 2]]), "Inventario");
    return Buffer.from(xlsx.write(workbook, { bookType, type: "buffer" }));
}

async function fixture(t, handler) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spreadsheet-https-"));
    const keyFile = path.join(dir, "key.pem");
    const certFile = path.join(dir, "cert.pem");
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-keyout", keyFile, "-out", certFile, "-subj", "/CN=erp.tiny.com.br", "-addext", "subjectAltName=DNS:erp.tiny.com.br,DNS:erp.olist.com"], { stdio: "ignore" });
    const cert = fs.readFileSync(certFile);
    const seen = [];
    const server = https.createServer({ key: fs.readFileSync(keyFile), cert }, (req, res) => {
        seen.push({ url: req.url, headers: req.headers });
        handler(req, res);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
        fs.rmSync(dir, { recursive: true, force: true });
    });
    const request = (url, options, callback) => https.request({
        ...options, hostname: "127.0.0.1", port: server.address().port,
        servername: url.hostname, ca: cert, path: url.pathname + url.search,
        headers: { ...options.headers, host: url.host },
    }, callback);
    return { dir, seen, request, port: server.address().port, outputPath: path.join(dir, "inventario.xls") };
}

const base = { url: "https://erp.tiny.com.br/export", empresa: "SC", cookies: [], userAgent: "offline-test", log: () => {} };

test("allowlist rejeita destinos iniciais inseguros antes de criar request ou arquivo", async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "https-allowlist-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    let requests = 0;
    const baixar = httpService.criarDownloaderHttps({ request: () => { requests++; throw new Error("request proibido"); } });
    for (const url of [
        "http://erp.tiny.com.br/export", "https://evil.example/export", "https://erp.tiny.com.br.evil.example/export",
        "https://sub.erp.tiny.com.br/export", "https://erp.tiny.com.br:444/export", "https://user:password@erp.tiny.com.br/export",
        "https://erp.tiny.com.br./export", "https://erp.tiny.com.br/login.php", "https://erp.olist.com/auth/callback",
        "https://erp.tiny.com.br/index.php?action=login", "not a url",
    ]) {
        await assert.rejects(baixar({ ...base, url, outputPath: path.join(dir, "out.xls") }), /URL|HTTPS|permitido|autenticação/);
    }
    assert.equal(requests, 0);
    assert.deepEqual(fs.readdirSync(dir), []);
});

test("redirects HTTPS limitados reselecionam cookies por domínio/path e nunca enviam em outra origem", async t => {
    const body = workbookBuffer();
    const f = await fixture(t, (req, res) => {
        if (req.url === "/export") { res.writeHead(302, { location: "/restricted/file", "set-cookie": "injetado=nao" }); res.end(); }
        else if (req.url === "/restricted/file") { res.writeHead(307, { location: "https://erp.olist.com/final" }); res.end(); }
        else res.end(body);
    });
    const cookie = (name, extra = {}) => ({ name, value: `${name}-value`, domain: "erp.tiny.com.br", path: "/", secure: true, expires: -1, ...extra });
    const cookies = [cookie("sessao"), cookie("restrito", { path: "/restricted" }), cookie("incompativel", { path: "/exportacao" }),
        cookie("expirado", { expires: 1 }), cookie("zero", { expires: 0 }), cookie("alheio", { domain: "evil.example" }),
        cookie("dominio", { domain: ".tiny.com.br" }), cookie("superdominio", { domain: ".com.br" }),
        cookie("olist", { domain: "erp.olist.com" }), cookie("injecao", { value: "x\r\nBad: valor" })];
    await httpService.criarDownloaderHttps({ request: f.request })({ ...base, cookies, outputPath: f.outputPath });
    assert.equal(f.seen.length, 3);
    assert.equal(f.seen[0].headers.cookie, "sessao=sessao-value; dominio=dominio-value");
    assert.equal(f.seen[1].headers.cookie, "restrito=restrito-value; sessao=sessao-value; dominio=dominio-value");
    assert.equal(f.seen[2].headers.cookie, undefined);
    assert.equal(f.seen[2].headers.authorization, undefined);
    assert.equal(f.seen[2].headers.referer, undefined);
});

test("rejeita redirect externo, downgrade, login, sem Location e loops sem publicar", async t => {
    const f = await fixture(t, (req, res) => {
        const locations = { "/external": "https://evil.example/file", "/http": "http://erp.tiny.com.br/file", "/authbounce": "/%6Cogin.php", "/loop": "/loop" };
        res.writeHead(302, locations[req.url] ? { location: locations[req.url] } : {}); res.end();
    });
    const baixar = httpService.criarDownloaderHttps({ request: f.request });
    for (const [route, expected, count] of [["external", /HTTPS permitidos/, 1], ["http", /HTTPS permitidos/, 1], ["authbounce", /autenticação/, 1], ["missing", /Location/, 1], ["loop", /redirects/, 4]]) {
        const before = f.seen.length;
        await assert.rejects(baixar({ ...base, url: `https://erp.tiny.com.br/${route}`, outputPath: f.outputPath }), expected);
        assert.equal(f.seen.length - before, count);
        assert.equal(fs.existsSync(f.outputPath), false);
    }
});

test("limita tamanho declarado e bytes chunked, preservando arquivo anterior", async t => {
    const body = workbookBuffer();
    const f = await fixture(t, (req, res) => {
        if (req.url === "/declared") res.writeHead(200, { "content-length": body.length });
        else res.writeHead(200, { "transfer-encoding": "chunked" });
        res.end(body);
    });
    const baixar = httpService.criarDownloaderHttps({ request: f.request });
    fs.writeFileSync(f.outputPath, "anterior");
    for (const route of ["declared", "chunked"]) {
        await assert.rejects(baixar({ ...base, url: `https://erp.tiny.com.br/${route}`, outputPath: f.outputPath, maxBytes: 128 }), /limite.*bytes|tamanho.*limite/);
        assert.equal(fs.readFileSync(f.outputPath, "utf8"), "anterior");
        assert.deepEqual(fs.readdirSync(f.dir).sort(), ["cert.pem", "inventario.xls", "key.pem"]);
    }
});

test("timeout global inclui espera de headers e a cadeia inteira de redirects", async t => {
    const body = workbookBuffer();
    const timers = [];
    t.after(() => timers.forEach(clearTimeout));
    const f = await fixture(t, (req, res) => {
        const n = Number(req.url.slice(1));
        timers.push(setTimeout(() => {
            if (Number.isFinite(n) && n < 2) { res.writeHead(302, { location: `/${n + 1}` }); res.end(); }
            else res.end(body);
        }, req.url === "/slow" ? 300 : 50));
    });
    const baixar = httpService.criarDownloaderHttps({ request: f.request });
    for (const route of ["slow", "0"]) {
        await assert.rejects(baixar({ ...base, url: `https://erp.tiny.com.br/${route}`, outputPath: f.outputPath, timeoutMs: 110 }), /timeout global/);
        assert.equal(fs.existsSync(f.outputPath), false);
    }
});

test("rejeita Content-Encoding inesperado antes do parser", async t => {
    const f = await fixture(t, (_req, res) => { res.writeHead(200, { "content-encoding": "gzip" }); res.end(workbookBuffer()); });
    await assert.rejects(httpService.criarDownloaderHttps({ request: f.request })({ ...base, outputPath: f.outputPath }), /Content-Encoding/);
});

test("streams abortados/truncados não publicam arquivo parcial", async t => {
    const body = workbookBuffer();
    const f = await fixture(t, (req, res) => {
        if (req.url === "/truncated") res.writeHead(200, { "content-length": body.length + 100 });
        else res.writeHead(200, { "transfer-encoding": "chunked" });
        res.write(body.subarray(0, 128));
        setImmediate(() => res.destroy());
    });
    const baixar = httpService.criarDownloaderHttps({ request: f.request });
    fs.writeFileSync(f.outputPath, "anterior");
    for (const route of ["truncated", "aborted"]) {
        await assert.rejects(baixar({ ...base, url: `https://erp.tiny.com.br/${route}`, outputPath: f.outputPath }), error => {
            assert.ok(error.cause);
            assert.match(error.message, /aborted|premature|reset|hang up|truncad/i);
            return true;
        });
        assert.equal(fs.readFileSync(f.outputPath, "utf8"), "anterior");
        assert.deepEqual(fs.readdirSync(f.dir).sort(), ["cert.pem", "inventario.xls", "key.pem"]);
    }
});

test("timeout global encerra corpo lento mesmo recebendo bytes continuamente", async t => {
    const body = workbookBuffer();
    let interval;
    t.after(() => clearInterval(interval));
    const f = await fixture(t, (_req, res) => {
        res.writeHead(200, { "content-length": body.length });
        let offset = 0;
        interval = setInterval(() => { res.write(body.subarray(offset, offset + 16)); offset += 16; }, 15);
    });
    await assert.rejects(httpService.criarDownloaderHttps({ request: f.request })({ ...base, outputPath: f.outputPath, timeoutMs: 100 }), /timeout global/);
    assert.equal(fs.existsSync(f.outputPath), false);
});

test("TLS rejeita certificado não confiável; nunca desabilita verificação", async t => {
    const f = await fixture(t, (_req, res) => res.end(workbookBuffer()));
    const untrusted = (url, options, callback) => {
        assert.equal(options.rejectUnauthorized, true);
        return https.request({ ...options, hostname: "127.0.0.1", port: f.port, servername: url.hostname, path: url.pathname }, callback);
    };
    await assert.rejects(httpService.criarDownloaderHttps({ request: untrusted })({ ...base, outputPath: f.outputPath }), /SELF_SIGNED|self-signed|certificate/i);
    // A TLS hostname not present in the fixture cert must be rejected too.
    const wrongHost = (url, options, callback) => f.request(new URL("https://untrusted.example/export"), options, callback);
    await assert.rejects(httpService.criarDownloaderHttps({ request: wrongHost })({ ...base, outputPath: f.outputPath }), /CERT_ALTNAME_INVALID|altnames|certificate/i);
    assert.equal(f.seen.length, 0);
});

test("valida conteúdo independentemente da extensão/MIME e aceita XLSX e HTML real", async t => {
    const table = '<table><tr>' + headers.map(h => `<td>${h}</td>`).join('') + '</tr><tr><td>Teste</td><td>SKU1</td><td>10</td><td>UN</td><td>A1</td><td>2</td></tr></table>';
    const f = await fixture(t, (req, res) => {
        res.setHeader("content-type", "application/vnd.ms-excel");
        if (req.url === "/xlsx") res.end(workbookBuffer("xlsx"));
        else if (req.url === "/table") res.end(table);
        else if (req.url === "/loginbody") res.end(`<html><form><input type=password></form>${table}</html>`);
        else if (req.url === "/csv") res.end(headers.join(',') + '\nTeste,SKU1,10,UN,A1,2');
        else if (req.url === "/status") { res.statusCode = 403; res.end(workbookBuffer()); }
        else res.end();
    });
    const baixar = httpService.criarDownloaderHttps({ request: f.request });
    for (const route of ["xlsx", "table"]) assert.equal(await baixar({ ...base, url: `https://erp.tiny.com.br/${route}`, outputPath: f.outputPath }), f.outputPath);
    const previous = fs.readFileSync(f.outputPath);
    for (const route of ["loginbody", "csv", "status", "empty"]) {
        await assert.rejects(baixar({ ...base, url: `https://erp.tiny.com.br/${route}`, outputPath: f.outputPath }));
        assert.deepEqual(fs.readFileSync(f.outputPath), previous);
    }
});

test("download HTTPS valida XLS, publica atomicamente com 0600 e registra metadados", async t => {
    assert.equal(typeof httpService.criarDownloaderHttps, "function");
    assert.equal(typeof httpService.baixarPlanilhaHttps, "function");
    const body = workbookBuffer();
    const f = await fixture(t, (_req, res) => {
        assert.equal(fs.readFileSync(f.outputPath, "utf8"), "anterior");
        res.writeHead(200, { "Content-Type": "application/vnd.ms-excel", "Content-Length": body.length });
        res.end(body);
    });
    fs.writeFileSync(f.outputPath, "anterior");
    const logs = [];
    const result = await httpService.criarDownloaderHttps({ request: f.request })({ ...base, outputPath: f.outputPath, log: message => logs.push(message) });
    assert.equal(result, f.outputPath);
    assert.deepEqual(fs.readFileSync(result), body);
    assert.equal(fs.statSync(result).mode & 0o777, 0o600);
    for (const text of ["SC", "status=200", "content-type=application/vnd.ms-excel", `length=${body.length}`, "url=https://erp.tiny.com.br/export", "destino=", `tamanho=${body.length}`, "tipo=excel-binario"]) assert.ok(logs.some(line => line.includes(text)), text);
    assert.deepEqual(fs.readdirSync(f.dir).sort(), ["cert.pem", "inventario.xls", "key.pem"]);
});
