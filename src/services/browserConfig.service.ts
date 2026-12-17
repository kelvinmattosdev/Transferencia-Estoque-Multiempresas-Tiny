import fs from 'node:fs';
import path from 'node:path';
import puppeteer, { type LaunchOptions } from 'puppeteer';

function executable(file: string): boolean {
    try { fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile(); }
    catch { return false; }
}

/** Prefer the matching Puppeteer build, not an arbitrary system browser. */
export function browserLaunchOptions(env: NodeJS.ProcessEnv = process.env): LaunchOptions {
    const headless = env.PUPPETEER_HEADLESS?.trim().toLowerCase() ?? 'true';
    if (!['true', 'false'].includes(headless)) throw new Error('PUPPETEER_HEADLESS deve ser true ou false.');
    const raw = env.PUPPETEER_NO_SANDBOX?.trim().toLowerCase() ?? 'false';
    if (!['true', 'false'].includes(raw)) throw new Error('PUPPETEER_NO_SANDBOX deve ser true ou false.');
    let executablePath = env.PUPPETEER_EXECUTABLE_PATH?.trim();
    if (executablePath && !executable(executablePath)) {
        throw new Error('PUPPETEER_EXECUTABLE_PATH inexistente ou sem permissão de execução.');
    }
    if (!executablePath) {
        let managed = '';
        try { managed = puppeteer.executablePath(); } catch { /* try PATH */ }
        executablePath = [managed, ...(env.PATH ?? process.env.PATH ?? '').split(path.delimiter)
            .flatMap(dir => ['google-chrome','chromium','chromium-browser'].map(name => path.join(dir, name)))]
            .find(file => !!file && executable(file));
    }
    if (!executablePath) throw new Error('Chrome não encontrado. Execute npx puppeteer browsers install chrome ou configure PUPPETEER_EXECUTABLE_PATH.');
    return {
        executablePath,
        headless: headless === 'true',
        timeout: 60_000,
        args: ['--disable-dev-shm-usage', '--window-size=1366,768',
            ...(raw === 'true' ? ['--no-sandbox', '--disable-setuid-sandbox'] : [])],
        defaultViewport: { width: 1366, height: 768 },
    };
}
