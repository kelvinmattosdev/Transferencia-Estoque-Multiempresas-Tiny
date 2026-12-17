import type { Page } from 'puppeteer';

export class TinyAuthenticationError extends Error {
    readonly retryable = false;
}

/** No screenshots or DOM dumps: these can contain account data or credentials. */
export async function autenticarTiny(page: Page, user: string, pass: string, empresa: string,
    { timeoutMs = 90_000, log = console.log, confirmarLimite = false }: { timeoutMs?: number; log?: (s: string) => void; confirmarLimite?: boolean } = {}): Promise<void> {
    const allowed = ['accounts.tiny.com.br', 'erp.tiny.com.br', 'erp.olist.com'];
    const url = new URL(page.url());
    if (url.protocol !== 'https:' || !allowed.includes(url.hostname)) {
        throw new TinyAuthenticationError('Origem de autenticação não autorizada; credenciais não enviadas.');
    }
    log(`[${empresa}] login: preenchendo usuário e senha.`);
    for (const [selector, value] of [['#username', user], ['#password', pass]]) {
        const input = await page.waitForSelector(selector!, { visible: true, timeout: timeoutMs });
        if (!input) throw new TinyAuthenticationError('Campo de autenticação ausente.');
        await input.click({ clickCount: 3 });
        await page.keyboard.press('Backspace');
        await input.type(value!);
    }
    // DOM evidence: the Tiny form has a semantic submit button; generated CSS is unstable.
    const submit = await page.waitForSelector('form button[type="submit"], #kc-login', {visible: true, timeout: timeoutMs});
    if (!submit) throw new TinyAuthenticationError('Botão de autenticação ausente.');
    await submit.click();
    log(`[${empresa}] login: aguardando autenticação no ERP.`);
    try {
        const deadline = Date.now() + timeoutMs;
        let confirmado = false;
        for (;;) {
            const result = await page.waitForFunction((jaClicou: boolean) => {
                if (document.querySelector<HTMLElement>('#bs-modal-ui-popup button.btn-primary')?.getClientRects().length) {
                    return jaClicou ? false : 'modal';
                }
                if (document.querySelector<HTMLElement>('#input-error, #input-error-password, .kc-feedback-text, [role="alert"]')?.getClientRects().length) return 'erro';
                return document.readyState === 'complete' && !!document.title.trim()
                    && !/login|entrar|sign[ -]?in/i.test(document.title)
                    && ['https://erp.tiny.com.br', 'https://erp.olist.com'].includes(location.origin)
                    && !/\/login(?:\/|$)/i.test(location.pathname)
                    && !document.querySelector('input[type="password"]')?.getClientRects().length && 'erp';
            }, { timeout: Math.max(1, deadline - Date.now()) }, confirmado);
            const state = await result.jsonValue();
            await result.dispose();
            if (state === 'erp') break;
            if (state !== 'modal') throw new TinyAuthenticationError('Autenticação recusada ou exige ação manual (credenciais, MFA ou CAPTCHA).');
            const clicou = confirmarLimite && await page.evaluate(() => {
                if (!['https://accounts.tiny.com.br','https://erp.tiny.com.br','https://erp.olist.com'].includes(location.origin)) return false;
                const popup = document.querySelector('#bs-modal-ui-popup');
                const titulo = popup?.querySelector('.modal-title')?.textContent?.trim();
                const buttons = popup?.querySelectorAll<HTMLButtonElement>('.modal-footer button.btn.btn-primary');
                const btn = buttons?.length === 1 ? buttons[0] : undefined;
                if (titulo !== 'Este usuário atingiu o limite de acessos simultâneos' || !btn || btn.disabled || !btn.getClientRects().length
                    || getComputedStyle(btn).visibility !== 'visible' || btn.innerText.trim().toLowerCase() !== 'login') return false;
                btn.click();
                return true;
            });
            if (!clicou) throw new TinyAuthenticationError('Sessão Tiny ativa: confirmação não autorizada ou aviso não reconhecido; nenhum botão acionado.');
            confirmado = true;
            log(`[${empresa}] Limite de acessos simultâneos: login confirmado; aguardando entrada no ERP.`);
        }
    } catch (error) {
        if (error instanceof Error && error.name !== 'TimeoutError') throw error;
        throw new TinyAuthenticationError('Autenticação não concluída no prazo; verifique credenciais, MFA, CAPTCHA ou indisponibilidade do Tiny.', { cause: error });
    }
    const final = new URL(page.url());
    log(`[${empresa}] login: redirecionamento concluído; confirmação final depende do relatório validado; URL=${final.origin}${final.pathname} (parâmetros omitidos).`);
}
