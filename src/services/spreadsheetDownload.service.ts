import fs from "node:fs";
import path from "node:path";
import xlsx from "xlsx";
import { sanitizarErro, sanitizarTexto } from "./downloadDiagnostics.service.js";

export type PlanilhaValidada = {
    tamanhoBytes: number;
    tipoDetectado: "excel-binario" | "excel-xml" | "html-com-tabela" | "desconhecido";
    aba: string;
    quantidadeItens: number;
    contagem: {
        totalProdutos: number;
        comSku: number;
        semSku: number;
        skusDistintos: number;
        semSkuComSaldo: number;
    };
    todosEstoquesZerados: boolean;
};

export class PlanilhaDownloadInvalidaError extends Error {
    public readonly retryable: boolean;
    public readonly motivo: string;
    constructor(motivo: string, options?: ErrorOptions) {
        super(sanitizarTexto(motivo), options);
        this.motivo = this.message;
        this.retryable = !(options?.cause && typeof options.cause === "object" && "retryable" in options.cause && options.cause.retryable === false);
        this.name = "PlanilhaDownloadInvalidaError";
    }
}

function normalizarCabecalho(valor: unknown): string {
    return String(valor ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, " ")
        .trim()
        .replace(/\s+/g, "_");
}

function detectarTipo(buffer: Buffer): PlanilhaValidada["tipoDetectado"] {
    const inicio = buffer.subarray(0, 2048).toString("utf8").trimStart().toLowerCase();
    if (/^(?:<!doctype\s+html|<(?:html|table|script)\b)/i.test(inicio)) {
        return "html-com-tabela";
    }
    if (buffer.subarray(0, 8).toString("hex").startsWith("d0cf11e0a1b11ae1")) return "excel-binario";
    if (buffer.subarray(0, 2).toString() === "PK") return "excel-xml";
    return "desconhecido";
}

/** Inspeciona apenas o diretório ZIP antes de entregar o XLSX ao parser. */
function validarContainerXlsx(buffer: Buffer): void {
    const invalido = () => new PlanilhaDownloadInvalidaError("container XLSX inválido ou truncado");
    let fim = -1;
    for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
        if (buffer.readUInt32LE(i) === 0x06054b50 && i + 22 + buffer.readUInt16LE(i + 20) === buffer.length) { fim = i; break; }
    }
    if (fim < 0 || buffer.readUInt16LE(fim + 4) !== 0 || buffer.readUInt16LE(fim + 6) !== 0) throw invalido();
    const entradas = buffer.readUInt16LE(fim + 10);
    const tamanhoDiretorio = buffer.readUInt32LE(fim + 12);
    let cursor = buffer.readUInt32LE(fim + 16);
    if (entradas > 10_000 || entradas !== buffer.readUInt16LE(fim + 8) || cursor + tamanhoDiretorio !== fim) throw invalido();
    let expandido = 0;
    const nomes = new Set<string>();
    for (let n = 0; n < entradas; n++) {
        if (cursor + 46 > fim || buffer.readUInt32LE(cursor) !== 0x02014b50) throw invalido();
        const tamanhoNome = buffer.readUInt16LE(cursor + 28);
        const proximo = cursor + 46 + tamanhoNome + buffer.readUInt16LE(cursor + 30) + buffer.readUInt16LE(cursor + 32);
        if (proximo > fim || buffer.readUInt16LE(cursor + 8) & 1) throw invalido();
        expandido += buffer.readUInt32LE(cursor + 24);
        if (expandido > 100 * 1024 * 1024) throw new PlanilhaDownloadInvalidaError("expansão XLSX excede limite de 100 MiB");
        const nome = buffer.subarray(cursor + 46, cursor + 46 + tamanhoNome).toString("utf8");
        if (nomes.has(nome)) throw invalido();
        nomes.add(nome);
        cursor = proximo;
    }
    if (cursor !== fim || !nomes.has("[Content_Types].xml") || !nomes.has("xl/workbook.xml") ||
        ![...nomes].some(nome => /^xl\/worksheets\/[^/]+\.xml$/.test(nome))) throw invalido();
}

function lerEstoque(valor: unknown): number {
    if (typeof valor === "number") return Number.isFinite(valor) ? valor : NaN;
    if (typeof valor !== "string") return NaN;
    const texto = valor.trim();
    if (/^[+-]?\d+(?:\.\d+)?$/.test(texto)) return Number(texto);
    if (/^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/.test(texto)) return Number(texto.replace(/\./g, "").replace(",", "."));
    return NaN;
}

/** Valida o conteúdo que o fluxo de transferência realmente precisa consumir. */
export function validarPlanilhaInventario(filePath: string): PlanilhaValidada {
    const absoluto = path.resolve(filePath);
    if (!fs.existsSync(absoluto)) throw new PlanilhaDownloadInvalidaError("arquivo não encontrado");

    const tamanhoBytes = fs.statSync(absoluto).size;
    if (tamanhoBytes <= 0) throw new PlanilhaDownloadInvalidaError("arquivo vazio");

    const buffer = fs.readFileSync(absoluto);
    const tipoDetectado = detectarTipo(buffer);
    if (tipoDetectado === "desconhecido") {
        throw new PlanilhaDownloadInvalidaError("formato desconhecido (somente XLS, XLSX ou exportação HTML com tabela)");
    }
    const inicio = tipoDetectado === "html-com-tabela" ? buffer.toString("utf8") : "";
    if (tipoDetectado === "html-com-tabela" && !/<table[\s>]/i.test(inicio)) {
        throw new PlanilhaDownloadInvalidaError("HTML sem tabela (possível login, erro ou redirecionamento)");
    }
    if (tipoDetectado === "html-com-tabela" && /<(?:form|input|script)\b|http-equiv\s*=\s*["']?refresh/i.test(inicio)) {
        throw new PlanilhaDownloadInvalidaError("HTML de autenticação ou conteúdo ativo não é exportação de inventário");
    }

    if (tipoDetectado === "excel-xml") validarContainerXlsx(buffer);
    let workbook: xlsx.WorkBook;
    try {
        workbook = xlsx.read(buffer, { type: "buffer", cellDates: true });
    } catch (cause) {
        throw new PlanilhaDownloadInvalidaError(`conteúdo não interpretável pela biblioteca xlsx: ${sanitizarErro(cause)}`, { cause });
    }

    const aba = workbook.SheetNames[0];
    const worksheet = aba ? workbook.Sheets[aba] : undefined;
    if (!worksheet) throw new PlanilhaDownloadInvalidaError("planilha sem aba legível");

    const linhas = xlsx.utils.sheet_to_json(worksheet, { header: 1, defval: "", raw: true }) as unknown[][];
    const cabecalhos = (linhas[0] ?? []).map(normalizarCabecalho);
    if (linhas.length < 2 || cabecalhos.length < 6) {
        throw new PlanilhaDownloadInvalidaError("planilha sem linhas ou colunas de inventário suficientes");
    }
    if (cabecalhos[1] !== "codigo_sku" || cabecalhos[5] !== "estoque_atual") {
        throw new PlanilhaDownloadInvalidaError("estrutura de inventário inválida (SKU/estoque atual ausentes)");
    }

    // Cada linha com nome ou código conta uma vez, inclusive com estoque zero.
    const produtos = linhas.slice(1).filter(linha => String(linha[0] ?? '').trim() || String(linha[1] ?? '').trim());
    const itens = produtos.filter(linha => String(linha[1] ?? '').trim());
    const semSkuComSaldo = produtos.filter(linha => {
        const saldo = lerEstoque(linha[5]);
        return !String(linha[1] ?? '').trim() && Number.isFinite(saldo) && saldo !== 0;
    }).length;
    // Fail closed: um inventário vazio pode ser legítimo, mas exige uma decisão
    // explícita do operador antes de entrar no fluxo de movimentação de estoque.
    if (itens.length === 0) throw new PlanilhaDownloadInvalidaError("inventário sem SKU utilizável; requer revisão manual");
    if (itens.some(linha => !Number.isFinite(lerEstoque(linha[5])))) {
        throw new PlanilhaDownloadInvalidaError("estoque atual inválido em linha com SKU (esperado número finito)");
    }
    return {
        tamanhoBytes,
        tipoDetectado,
        aba,
        quantidadeItens: itens.length,
        contagem: {
            totalProdutos: produtos.length, comSku: itens.length, semSku: produtos.length - itens.length,
            skusDistintos: new Set(itens.map(linha => String(linha[1]).trim())).size, semSkuComSaldo,
        },
        todosEstoquesZerados: itens.every((linha) => lerEstoque(linha[5]) === 0),
    };
}

export type DownloadComValidacaoOptions = {
    empresa: string;
    outputPath: string;
    /** Use este destino temporário; callbacks legados sem argumentos continuam aceitos. */
    baixar: (outputPath: string) => Promise<string>;
    maxTentativas?: number;
    log?: (mensagem: string) => void;
};

function removerArquivo(filePath: string): void {
    try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
        // O erro de download/validação abaixo é mais útil e não revela caminhos ou conteúdo.
    }
}

/**
 * Valida antes de publicar por rename. O callback moderno recebe um destino
 * temporário; o legado que ignora o argumento tem rollback, mas sua escrita
 * direta não pode ter atomicidade garantida durante a execução do callback.
 */
export async function baixarPlanilhaComValidacao({
    empresa,
    outputPath,
    baixar,
    maxTentativas = 3,
    log: logger = console.log,
}: DownloadComValidacaoOptions): Promise<string> {
    const log = (mensagem: string) => logger(sanitizarTexto(mensagem));
    const destino = path.resolve(outputPath);
    if (!Number.isInteger(maxTentativas) || maxTentativas < 1 || maxTentativas > 10) {
        throw new PlanilhaDownloadInvalidaError("maxTentativas deve estar entre 1 e 10");
    }
    fs.mkdirSync(path.dirname(destino), { recursive: true, mode: 0o700 });
    const pasta = fs.mkdtempSync(path.join(path.dirname(destino), ".inventario-"));
    const temporario = path.join(pasta, "download.xls");
    const backup = path.join(pasta, "anterior.xls");
    const existia = fs.existsSync(destino);
    let ultimoMotivo = "falha desconhecida";
    let ultimoErro: unknown;
    let tentativasRealizadas = 0;
    try {
        if (existia) {
            fs.writeFileSync(backup, fs.readFileSync(destino), { flag: "wx", mode: 0o600 });
        }
        for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
            tentativasRealizadas = tentativa;
            const antes = fs.existsSync(destino) ? fs.statSync(destino, { bigint: true }) : undefined;
            removerArquivo(temporario);
            log(`⬇️ [${empresa}] Download da planilha: tentativa ${tentativa}/${maxTentativas}.`);
            try {
                const caminhoBaixado = path.resolve(await baixar(temporario));
                if (caminhoBaixado === destino && antes && fs.existsSync(destino)) {
                    const depois = fs.statSync(destino, { bigint: true });
                    if (antes.ino === depois.ino && antes.mtimeNs === depois.mtimeNs && antes.ctimeNs === depois.ctimeNs) {
                        throw new PlanilhaDownloadInvalidaError("callback não produziu um novo download");
                    }
                }
                const metadados = validarPlanilhaInventario(caminhoBaixado);
                if (caminhoBaixado !== temporario) {
                    fs.writeFileSync(temporario, fs.readFileSync(caminhoBaixado), { flag: "wx", mode: 0o600 });
                }
                fs.chmodSync(temporario, 0o600);
                fs.renameSync(temporario, destino);
                log(`✅ [${empresa}] Planilha validada na tentativa ${tentativa}/${maxTentativas} (destino=${destino}, tamanho=${metadados.tamanhoBytes}, tipo=${metadados.tipoDetectado}, aba=${metadados.aba}).`);
                const c = metadados.contagem;
                log(`[${empresa}] Total de produtos na planilha: ${c.totalProdutos} (antes dos filtros) | com SKU: ${c.comSku} | sem SKU: ${c.semSku} | SKUs distintos: ${c.skusDistintos} | sem SKU com saldo não zero: ${c.semSkuComSaldo}`);
                if (metadados.todosEstoquesZerados) {
                    const unidadeItem = metadados.quantidadeItens === 1 ? "item" : "itens";
                    log(`⚠️ [${empresa}] Alerta: relatório válido com ${metadados.quantidadeItens} ${unidadeItem}; todos os estoques zerados.`);
                }
                return destino;
            } catch (erro: unknown) {
                ultimoErro = erro;
                ultimoMotivo = sanitizarErro(erro);
                log(`❌ [${empresa}] Tentativa ${tentativa}/${maxTentativas} rejeitada (motivo=${ultimoMotivo}).`);
                removerArquivo(temporario);
                if (existia) {
                    fs.writeFileSync(temporario, fs.readFileSync(backup), { flag: "wx", mode: 0o600 });
                    fs.renameSync(temporario, destino);
                } else {
                    removerArquivo(destino);
                }
                if (erro && typeof erro === "object" && "retryable" in erro && erro.retryable === false) break;
            }
        }
        throw new PlanilhaDownloadInvalidaError(
            `Empresa ${empresa}: a planilha não pôde ser obtida em formato válido após ${tentativasRealizadas} tentativas (${ultimoMotivo}). Nenhuma movimentação de estoque foi enviada.`,
            { cause: ultimoErro }
        );
    } finally {
        fs.rmSync(pasta, { recursive: true, force: true });
    }
}
