import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import type { ClientRequest, IncomingMessage } from "node:http";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { PlanilhaDownloadInvalidaError, validarPlanilhaInventario } from "./spreadsheetDownload.service.js";
import { sanitizarErro, sanitizarTexto, sanitizarUrl } from "./downloadDiagnostics.service.js";

/** Structural subset of Puppeteer's Cookie; never pass a prebuilt Cookie header. */
export type CookiePlanilha = {
    name: string;
    value: string;
    domain: string;
    path: string;
    secure: boolean;
    expires: number;
};
export type DownloadHttpsOptions = {
    url: string;
    outputPath: string;
    cookies: readonly CookiePlanilha[];
    userAgent: string;
    empresa: string;
    log?: (mensagem: string) => void;
    timeoutMs?: number;
    maxBytes?: number;
};

type RequestHttps = (url: URL, options: https.RequestOptions, callback: (res: IncomingMessage) => void) => ClientRequest;

function validarUrl(url: URL): void {
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") ||
        !["erp.tiny.com.br", "erp.olist.com"].includes(url.hostname)) {
        throw new Error("URL fora dos destinos HTTPS permitidos");
    }
    const auth = /(?:^|[\/._-])(?:login|signin|sign-in|auth|oauth2?|sso|logout|entrar|autenticacao)(?:[\/._-]|$)/i;
    if (auth.test(decodeURIComponent(url.pathname)) || [...url.searchParams.values()].some(value => auth.test(value))) {
        throw new Error("URL de autenticação recusada durante download");
    }
}

function selecionarCookies(cookies: readonly CookiePlanilha[], url: URL): string {
    return cookies.filter(cookie => {
        if (!cookie || typeof cookie.domain !== "string" || typeof cookie.path !== "string") return false;
        const domain = cookie.domain.toLowerCase().replace(/^\./, "");
        const dominioValido = ["erp.tiny.com.br", "tiny.com.br", "erp.olist.com", "olist.com"].includes(domain) &&
            (cookie.domain.startsWith(".") ? url.hostname === domain || url.hostname.endsWith(`.${domain}`) : url.hostname === domain);
        const caminhoValido = cookie.path.startsWith("/") && (url.pathname === cookie.path ||
            (url.pathname.startsWith(cookie.path) && (cookie.path.endsWith("/") || url.pathname[cookie.path.length] === "/")));
        return dominioValido && caminhoValido && (!cookie.secure || url.protocol === "https:") &&
            (cookie.expires === -1 || cookie.expires > Date.now() / 1000) &&
            typeof cookie.name === "string" && /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(cookie.name) &&
            typeof cookie.value === "string" && /^[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]*$/.test(cookie.value);
    }).sort((a, b) => b.path.length - a.path.length).map(cookie => `${cookie.name}=${cookie.value}`).join("; ");
}

/** Injection is only for an offline HTTPS fixture; production uses https.request. */
export function criarDownloaderHttps({ request = https.request }: { request?: RequestHttps } = {}) {
    return async function baixar({ url, outputPath, cookies, userAgent, empresa, log = console.log, timeoutMs = 30_000, maxBytes = 25 * 1024 * 1024 }: DownloadHttpsOptions): Promise<string> {
        const destino = path.resolve(outputPath);
        let pasta: string | undefined;
        let response: IncomingMessage | undefined;
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const deadline = Date.now() + timeoutMs;
        const timeoutError = new Error("timeout global do download excedido");
        const checarPrazo = () => {
            if (Date.now() >= deadline) throw timeoutError;
            controller.signal.throwIfAborted();
        };
        const registrar = (mensagem: string) => log(sanitizarTexto(`[${empresa}] ${mensagem}`));
        try {
            if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000 ||
                !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 100 * 1024 * 1024) {
                throw new Error("limites de download inválidos");
            }
            let target = new URL(url);
            validarUrl(target);
            if (!Array.isArray(cookies)) throw new Error("cookies devem ser um array Puppeteer");
            timer = setTimeout(() => controller.abort(timeoutError), timeoutMs);
            fs.mkdirSync(path.dirname(destino), { recursive: true, mode: 0o700 });
            pasta = fs.mkdtempSync(path.join(path.dirname(destino), ".planilha-"));
            const temporario = path.join(pasta, "download.tmp");
            let enviarCookies = true;
            for (let redirects = 0; ; redirects++) {
                checarPrazo();
                const cookie = enviarCookies ? selecionarCookies(cookies, target) : "";
                response = await new Promise<IncomingMessage>((resolve, reject) => {
                    const req = request(target, { method: "GET", rejectUnauthorized: true, signal: controller.signal, headers: {
                        "User-Agent": userAgent, "Accept-Encoding": "identity", ...(cookie ? { Cookie: cookie } : {}),
                    } }, resolve);
                    req.once("error", reject);
                    req.end();
                });
                registrar(`status=${response.statusCode} content-type=${response.headers["content-type"] ?? "ausente"} length=${response.headers["content-length"] ?? "ausente"} url=${sanitizarUrl(target)} destino=${destino}`);
                if (![301, 302, 303, 307, 308].includes(response.statusCode ?? 0)) break;
                if (redirects >= 3) throw new Error("limite de redirects excedido");
                const location = response.headers.location;
                if (!location) throw new Error("redirect sem Location");
                const proximo = new URL(location, target);
                validarUrl(proximo);
                if (proximo.origin !== target.origin) enviarCookies = false;
                response.destroy();
                target = proximo;
            }
            if (response.statusCode !== 200) throw new Error(`HTTP ${response.statusCode}`);
            const encoding = response.headers["content-encoding"];
            if (encoding && encoding.toLowerCase() !== "identity") throw new Error("Content-Encoding não suportado");
            const length = response.headers["content-length"];
            if (length !== undefined && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)))) {
                throw new Error("Content-Length inválido");
            }
            if (length !== undefined && Number(length) > maxBytes) throw new Error("tamanho declarado excede limite de bytes");
            let tamanho = 0;
            const limitar = new Transform({ transform(chunk: Buffer, _encoding, callback) {
                tamanho += chunk.length;
                callback(tamanho > maxBytes ? new Error("tamanho recebido excede limite de bytes") : null, chunk);
            } });
            await pipeline(response, limitar, fs.createWriteStream(temporario, { flags: "wx", mode: 0o600 }), { signal: controller.signal });
            if (!response.complete || (length !== undefined && tamanho !== Number(length))) throw new Error("stream truncado: Content-Length divergente");
            checarPrazo();
            const metadados = validarPlanilhaInventario(temporario);
            checarPrazo();
            fs.renameSync(temporario, destino);
            registrar(`destino=${destino} tamanho=${metadados.tamanhoBytes} tipo=${metadados.tipoDetectado}`);
            return destino;
        } catch (cause) {
            if (controller.signal.aborted) cause = controller.signal.reason;
            const mensagem = sanitizarErro(cause);
            registrar(`download rejeitado: ${mensagem}`);
            throw new PlanilhaDownloadInvalidaError(mensagem, { cause });
        } finally {
            if (timer) clearTimeout(timer);
            response?.destroy();
            if (pasta) fs.rmSync(pasta, { recursive: true, force: true });
        }
    };
}

export const baixarPlanilhaHttps = criarDownloaderHttps();
