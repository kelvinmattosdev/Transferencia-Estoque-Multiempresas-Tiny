import puppeteerExtra from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import type { Browser, BrowserContext, LaunchOptions } from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';
import { browserLaunchOptions } from './browserConfig.service.js';
import { autenticarTiny } from './tinyLogin.service.js';
import { baixarPlanilhaComValidacao } from './spreadsheetDownload.service.js';
import { baixarPlanilhaHttps } from './spreadsheetHttp.service.js';
import { sanitizarErro } from './downloadDiagnostics.service.js';

const puppeteer = puppeteerExtra as unknown as {
    use(plugin: unknown): void;
    launch(options: LaunchOptions): Promise<Browser>;
};
puppeteer.use(StealthPlugin());

/** Uma sessão por empresa; somente a obtenção da planilha é repetida. */
export async function baixarPlanilhaDeposito(user: string, pass: string, idDeposito: string | number,
    outputPath: string, empresa = 'desconhecida'): Promise<string> {
    if (!user || !pass || !String(idDeposito).trim()) throw new Error(`[${empresa}] Credenciais web ou depósito ausentes.`);
    fs.mkdirSync(path.dirname(path.resolve(outputPath)), {recursive:true,mode:0o700});
    let browser: Browser | undefined;
    let context: BrowserContext | undefined;
    try {
        const options = browserLaunchOptions();
        console.log(`[${empresa}] Chrome: headless=${options.headless}; sandbox=${!options.args?.includes('--no-sandbox')}; executável=${options.executablePath}`);
        browser = await puppeteer.launch(options);
        context = await browser.createBrowserContext();
        const page = await context.newPage();
        page.setDefaultTimeout(90_000);
        page.setDefaultNavigationTimeout(90_000);
        console.log(`[${empresa}] login: acessando Tiny em contexto isolado.`);
        const response = await page.goto('https://erp.tiny.com.br/login', {waitUntil: 'domcontentloaded'});
        console.log(`[${empresa}] login: HTTP ${response?.status() ?? 'sem resposta'}.`);
        if (response && response.status() >= 400) throw new Error(`Página de login retornou HTTP ${response.status()}.`);
        await autenticarTiny(page, user, pass, empresa, {
            confirmarLimite: process.env.TINY_CONFIRMAR_LIMITE_ACESSOS === 'true',
        });
        const sessao = context;
        const origin = new URL(page.url()).origin;
        const url = new URL('/relatorios/relatorio.estoque.inventario.download.xls', origin);
        url.search = new URLSearchParams({produto:'',idDeposito:String(idDeposito),idCategoria:'0',descricaoCategoria:'',
            exibirSaldo:'',idCategoriaFiltro:'0',layoutExportacao:'R',formatoPlanilha:'xls',exibirEstoqueDisponivel:'N',
            produtoSituacao:'A',idFornecedor:'0',valorBaseado:'0'}).toString();
        const userAgent = await page.evaluate(() => navigator.userAgent);
        const timeoutMs = 120_000;
        return await baixarPlanilhaComValidacao({
            empresa, outputPath,
            baixar: async temporario => {
                const cookies = await sessao.cookies();
                if (!cookies.length) throw new Error('Autenticação sem cookies; download bloqueado.');
                console.log(`[${empresa}] Solicitando inventário na sessão atual (prazo: ${timeoutMs / 1000}s).`);
                return baixarPlanilhaHttps({url:url.href,outputPath:temporario,cookies,userAgent,empresa,timeoutMs});
            },
        });
    } finally {
        if (context) await context.close().catch(error => console.error(`[${empresa}] Encerramento do contexto: ${sanitizarErro(error)}`));
        if (browser) await browser.close().catch(error => console.error(`[${empresa}] Encerramento do Chrome: ${sanitizarErro(error)}`));
        console.log(`[${empresa}] sessão isolada encerrada.`);
    }
}


/** Legacy explicit utility; never called automatically by the download flow. */
export async function limparArquivosPorExtensao(dirPath: string, allowedExtensions: string[]): Promise<void> {
    if (process.env.SOMENTE_DOWNLOAD?.trim().toLowerCase() === 'true') {
        throw new Error('Limpeza de arquivos bloqueada em SOMENTE_DOWNLOAD.');
    }
    if (!fs.existsSync(dirPath)) return;
    for (const entry of fs.readdirSync(dirPath, {withFileTypes:true})) {
        if (entry.isFile() && allowedExtensions.includes(path.extname(entry.name).toLowerCase())) {
            fs.unlinkSync(path.join(dirPath,entry.name));
        }
    }
}
