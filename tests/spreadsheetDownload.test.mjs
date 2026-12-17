import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import xlsx from "xlsx";
import { filtrarPlanilha } from "../build/services/sheet.service.js";
import {
    PlanilhaDownloadInvalidaError,
    baixarPlanilhaComValidacao,
    validarPlanilhaInventario,
} from "../build/services/spreadsheetDownload.service.js";

function criarPlanilhaValida(destino, estoque = 2) {
    const worksheet = xlsx.utils.aoa_to_sheet([
        ["Produto", "Código (SKU)", "Preço", "UN", "Localização", "Estoque atual"],
        ["Produto teste", "SKU-1", 10, "UN", "A1", estoque],
    ]);
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, "Inventário de Estoque");
    fs.writeFileSync(destino, xlsx.write(workbook, { bookType: "xls", type: "buffer" }));
}

function arquivoTemporario(nome) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tiny-planilha-test-"));
    return { dir, arquivo: path.join(dir, nome) };
}

test('leitura de produção abre o XLS validado e filtra saldo', t => {
    const {dir, arquivo} = arquivoTemporario('inventario.xls');
    t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
    criarPlanilhaValida(arquivo, -3);
    assert.equal(filtrarPlanilha(arquivo, 'F', '<0')[0].codigo_sku, 'SKU-1');
    assert.equal(filtrarPlanilha(arquivo, 'F', '>0').length, 0);
});

test('informa total antes dos filtros, sem contar cabeçalho ou linhas vazias', async t => {
    const {dir, arquivo} = arquivoTemporario('inventario.xls');
    t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([
        ['Produto','Código (SKU)','Preço','UN','Local','Estoque atual'],
        ['A','SKU-1',10,'UN','',0], [], ['B','  ',10,'UN','',-1],
        ['C','SKU-1',10,'UN','',2], ['D','SKU-2',10,'UN','',0],
    ]), 'Inventário');
    const logs = [];
    await baixarPlanilhaComValidacao({empresa:'TEST', outputPath:arquivo, log:msg=>logs.push(msg), baixar:async tmp=>{
        fs.writeFileSync(tmp, xlsx.write(wb,{type:'buffer',bookType:'xls'}));
        return tmp;
    }});
    assert.match(logs.join('\n'), /Total de produtos na planilha: 4.*com SKU: 3.*sem SKU: 1.*SKUs distintos: 2.*sem SKU com saldo não zero: 1/);
    assert.equal(filtrarPlanilha(arquivo,'F','').length,4);
});

test("aceita arquivo Excel/XLS válido com a estrutura de inventário", () => {
    const { dir, arquivo } = arquivoTemporario("inventario.xls");
    try {
        criarPlanilhaValida(arquivo);
        const resultado = validarPlanilhaInventario(arquivo);
        assert.equal(resultado.aba, "Inventário de Estoque");
        assert.ok(resultado.tamanhoBytes > 0);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rejeita CSV disfarçado de XLS mesmo com cabeçalhos válidos", () => {
    const { dir, arquivo } = arquivoTemporario("csv.xls");
    try {
        fs.writeFileSync(arquivo, "Produto,codigo_sku,Preco,UN,Localizacao,estoque_atual\nTeste,SKU-1,10,UN,A1,2\n");
        assert.throws(() => validarPlanilhaInventario(arquivo), /formato desconhecido/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rejeita arquivo vazio", () => {
    const { dir, arquivo } = arquivoTemporario("vazio.xls");
    try {
        fs.writeFileSync(arquivo, "");
        assert.throws(() => validarPlanilhaInventario(arquivo), PlanilhaDownloadInvalidaError);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rejeita HTML sem tabela", () => {
    const { dir, arquivo } = arquivoTemporario("html.xls");
    try {
        fs.writeFileSync(arquivo, "<html><script>location.href='/login'</script></html>");
        assert.throws(() => validarPlanilhaInventario(arquivo), /HTML sem tabela/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rejeita página de login ou erro salva como .xls", () => {
    const { dir, arquivo } = arquivoTemporario("login.xls");
    try {
        fs.writeFileSync(arquivo, "<!doctype html><html><body>Login Tiny: sessão expirada</body></html>");
        assert.throws(() => validarPlanilhaInventario(arquivo), PlanilhaDownloadInvalidaError);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const tabelaInventario = '<table><tr><td>Produto</td><td>codigo_sku</td><td>Preco</td><td>UN</td><td>Local</td><td>estoque_atual</td></tr><tr><td>Teste</td><td>SKU-1</td><td>10</td><td>UN</td><td>A1</td><td>2</td></tr></table>';

test("rejeita HTML de autenticação mesmo contendo tabela de inventário", () => {
    const { dir, arquivo } = arquivoTemporario("login-tabela.xls");
    try {
        fs.writeFileSync(arquivo, `<html><form action='/login'><input type='password'></form>${tabelaInventario}</html>`);
        assert.throws(() => validarPlanilhaInventario(arquivo), /autenticação/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("aceita exportação HTML real e identifica como HTML, inclusive tabela após 4 KB", () => {
    const { dir, arquivo } = arquivoTemporario("export.xls");
    try {
        for (const html of [tabelaInventario, `<html><head><!--${'x'.repeat(5000)}--></head><body>${tabelaInventario}</body></html>`]) {
            fs.writeFileSync(arquivo, html);
            const resultado = validarPlanilhaInventario(arquivo);
            assert.equal(resultado.tipoDetectado, "html-com-tabela");
            assert.equal(resultado.quantidadeItens, 1);
        }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("aceita XLSX real e mantém rejeição de inventário só com cabeçalho", () => {
    const { dir, arquivo } = arquivoTemporario("export.xlsx");
    try {
        const wb = xlsx.utils.book_new();
        const rows = [["Produto", "codigo_sku", "Preco", "UN", "Local", "estoque_atual"]];
        xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet(rows), "Inventario");
        fs.writeFileSync(arquivo, xlsx.write(wb, { bookType: "xlsx", type: "buffer" }));
        assert.throws(() => validarPlanilhaInventario(arquivo), /sem linhas/);
        xlsx.utils.sheet_add_aoa(wb.Sheets.Inventario, [["Teste", "SKU1", 1, "UN", "A", 3]], { origin: "A2" });
        fs.writeFileSync(arquivo, xlsx.write(wb, { bookType: "xlsx", type: "buffer" }));
        assert.equal(validarPlanilhaInventario(arquivo).tipoDetectado, "excel-xml");
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rejeita ODS/ZIP não XLSX e XLSX truncado apesar do prefixo PK", () => {
    const { dir, arquivo } = arquivoTemporario("nao-xlsx.xls");
    try {
        const wb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([
            ["Produto", "codigo_sku", "Preco", "UN", "Local", "estoque_atual"],
            ["Teste", "SKU1", 10, "UN", "A1", 2],
        ]), "Inventario");
        fs.writeFileSync(arquivo, xlsx.write(wb, { bookType: "ods", type: "buffer" }));
        assert.throws(() => validarPlanilhaInventario(arquivo), /XLSX/);
        const zip = xlsx.write(wb, { bookType: "xlsx", type: "buffer" });
        fs.writeFileSync(arquivo, zip.subarray(0, zip.length - 22));
        assert.throws(() => validarPlanilhaInventario(arquivo), /XLSX/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rejeita XLSX com expansão declarada acima de 100 MiB antes de descompactar", () => {
    const { dir, arquivo } = arquivoTemporario("expansao.xlsx");
    try {
        const wb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([["Produto", "codigo_sku", "Preco", "UN", "Local", "estoque_atual"], ["Teste", "SKU1", 10, "UN", "A1", 2]]), "Inventario");
        const zip = Buffer.from(xlsx.write(wb, { bookType: "xlsx", type: "buffer" }));
        const central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
        assert.ok(central > 0);
        zip.writeUInt32LE(101 * 1024 * 1024, central + 24);
        fs.writeFileSync(arquivo, zip);
        assert.throws(() => validarPlanilhaInventario(arquivo), /expansão.*limite/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rejeita estoque não numérico, booleano ou vazio em linha com SKU", () => {
    const { dir, arquivo } = arquivoTemporario("estoque-invalido.xls");
    try {
        for (const estoque of ["", "desconhecido", "NaN", "Infinity", "0x10", true, "1,2,3"]) {
            criarPlanilhaValida(arquivo, estoque);
            assert.throws(() => validarPlanilhaInventario(arquivo), /estoque.*inválido/i, String(estoque));
        }
        for (const estoque of [0, -2, "0,00", "1.234,56", "2.5"]) {
            criarPlanilhaValida(arquivo, estoque);
            assert.equal(validarPlanilhaInventario(arquivo).quantidadeItens, 1);
        }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rejeita inventário sem qualquer SKU utilizável em vez de sucesso vazio", () => {
    const { dir, arquivo } = arquivoTemporario("sem-sku.xls");
    try {
        fs.writeFileSync(arquivo, tabelaInventario.replace("SKU-1", " "));
        assert.throws(() => validarPlanilhaInventario(arquivo), /sem SKU utilizável/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("repete após a primeira tentativa inválida e aceita a segunda", async () => {
    const { dir, arquivo } = arquivoTemporario("inventario.xls");
    let tentativas = 0;
    try {
        const retorno = await baixarPlanilhaComValidacao({
            empresa: "SC",
            outputPath: arquivo,
            log: () => {},
            baixar: async () => {
                tentativas++;
                if (tentativas === 1) fs.writeFileSync(arquivo, "<script>login</script>");
                else criarPlanilhaValida(arquivo);
                return arquivo;
            },
        });
        assert.equal(retorno, arquivo);
        assert.equal(tentativas, 2);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("aceita relatório válido com todos os estoques zerados e emite alerta sanitizado", async () => {
    const { dir, arquivo } = arquivoTemporario("inventario-zerado.xls");
    const logs = [];
    try {
        const retorno = await baixarPlanilhaComValidacao({
            empresa: "SC",
            outputPath: arquivo,
            log: (mensagem) => logs.push(mensagem),
            baixar: async () => {
                criarPlanilhaValida(arquivo, 0);
                return arquivo;
            },
        });
        assert.equal(retorno, arquivo);
        assert.ok(logs.some((mensagem) => /SC.*1 item.*todos os estoques zerados/i.test(mensagem)));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("preserva arquivo anterior quando callback legado sobrescreve com HTML inválido", async () => {
    const { dir, arquivo } = arquivoTemporario("anterior.xls");
    try {
        criarPlanilhaValida(arquivo);
        const anterior = fs.readFileSync(arquivo);
        await assert.rejects(baixarPlanilhaComValidacao({
            empresa: "SC", outputPath: arquivo, maxTentativas: 1, log: () => {},
            baixar: async () => { fs.writeFileSync(arquivo, "<html>login</html>"); return arquivo; },
        }), PlanilhaDownloadInvalidaError);
        assert.deepEqual(fs.readFileSync(arquivo), anterior);
        assert.deepEqual(fs.readdirSync(dir), ["anterior.xls"]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("não aceita callback no-op usando arquivo válido anterior como download novo", async () => {
    const { dir, arquivo } = arquivoTemporario("anterior.xls");
    try {
        criarPlanilhaValida(arquivo);
        const anterior = fs.readFileSync(arquivo);
        await assert.rejects(baixarPlanilhaComValidacao({
            empresa: "SC", outputPath: arquivo, maxTentativas: 1, log: () => {}, baixar: async () => arquivo,
        }), /não produziu/);
        assert.deepEqual(fs.readFileSync(arquivo), anterior);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("preserva cause original internamente e sanitiza erros e logs sem serializar Axios", async () => {
    const { dir, arquivo } = arquivoTemporario("falha.xls");
    const logs = [];
    process.env.TINY_PASSWORD_TEST = "senha-super-secreta";
    const original = new Error("ECONNRESET senha-super-secreta https://erp.tiny.com.br/export?token=token-oculto&x=ok Cookie: session=cookie-oculto; other=outro-oculto");
    original.config = { password: "axios-oculto" };
    try {
        await assert.rejects(baixarPlanilhaComValidacao({
            empresa: "SC", outputPath: arquivo, maxTentativas: 1, log: message => logs.push(message),
            baixar: async () => { throw original; },
        }), error => {
            assert.equal(error.cause, original);
            assert.match(error.message, /ECONNRESET/);
            assert.doesNotMatch(error.message, /senha-super-secreta|token-oculto|cookie-oculto|outro-oculto|axios-oculto/);
            return true;
        });
        assert.match(logs.join("\n"), /ECONNRESET/);
        assert.doesNotMatch(logs.join("\n"), /senha-super-secreta|token-oculto|cookie-oculto|outro-oculto|axios-oculto/);
    } finally { delete process.env.TINY_PASSWORD_TEST; fs.rmSync(dir, { recursive: true, force: true }); }
});

test("não repete erros retryable=false e cria a pasta pai de destino", async () => {
    const { dir, arquivo } = arquivoTemporario("subpasta/inventario.xls");
    let chamadas = 0;
    const original = Object.assign(new Error("autenticação recusada; intervenção manual"), { retryable: false });
    try {
        await assert.rejects(baixarPlanilhaComValidacao({
            empresa: "SC", outputPath: arquivo, log: () => {},
            baixar: async () => { chamadas++; throw original; },
        }), error => {
            assert.equal(error.cause, original);
            assert.equal(error.retryable, false);
            assert.match(error.message, /após 1 tentativas/);
            return true;
        });
        assert.equal(chamadas, 1);
        assert.equal(fs.existsSync(path.dirname(arquivo)), true);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("sanitizador compartilhado remove ambiente, URL, credenciais e headers sem serializar objetos", async () => {
    const { sanitizarErro, sanitizarUrl } = await import("../build/services/downloadDiagnostics.service.js");
    process.env.TINY_SECRET_TEST = "abc/def super segredo";
    try {
        const url = sanitizarUrl("https://alice:senha@erp.tiny.com.br/export?custom=oculto#fragmento");
        assert.equal(url, "https://erp.tiny.com.br/export?[REDACTED]");
        const msg = sanitizarErro({
            message: 'EPIPE abc/def super segredo abc%2Fdef%20super%20segredo password="senha com espaços" token=escondido\nCookie: a=um; b=dois\nAuthorization: Bearer segredo',
            code: "ECONNRESET", config: { password: "nunca-serializar" },
            toJSON: () => { throw new Error("não serializar"); },
        });
        assert.match(msg, /ECONNRESET.*EPIPE/);
        assert.doesNotMatch(msg, /abc|senha com|escondido|a=um|b=dois|Bearer segredo|nunca-serializar/);
        assert.equal(sanitizarUrl("malformada"), "[URL inválida]");
    } finally { delete process.env.TINY_SECRET_TEST; }
});

test("callbacks modernos só publicam após validar e mantêm anterior durante o download", async () => {
    const { dir, arquivo } = arquivoTemporario("atomico.xls");
    try {
        criarPlanilhaValida(arquivo, 2);
        const anterior = fs.readFileSync(arquivo);
        await baixarPlanilhaComValidacao({ empresa: "SC", outputPath: arquivo, log: () => {}, baixar: async temporario => {
            assert.notEqual(temporario, arquivo);
            assert.deepEqual(fs.readFileSync(arquivo), anterior);
            criarPlanilhaValida(temporario, 3);
            assert.deepEqual(fs.readFileSync(arquivo), anterior);
            return temporario;
        } });
        assert.notDeepEqual(fs.readFileSync(arquivo), anterior);
        assert.equal(fs.statSync(arquivo).mode & 0o777, 0o600);
        assert.deepEqual(fs.readdirSync(dir), ["atomico.xls"]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("após três falhas não executa movimentação de estoque", async () => {
    const { dir, arquivo } = arquivoTemporario("inventario.xls");
    let tentativas = 0;
    let movimentacoes = 0;
    try {
        try {
            await baixarPlanilhaComValidacao({
                empresa: "SC",
                outputPath: arquivo,
                log: () => {},
                baixar: async () => {
                    tentativas++;
                    fs.writeFileSync(arquivo, "<html>página de erro</html>");
                    return arquivo;
                },
            });
            movimentacoes++; // representa a primeira chamada de transferência do job
        } catch (erro) {
            assert.match(erro.message, /SC: a planilha não pôde ser obtida em formato válido após 3 tentativas/);
        }
        assert.equal(movimentacoes, 0);
        assert.equal(tentativas, 3);
        assert.equal(fs.existsSync(arquivo), false);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
