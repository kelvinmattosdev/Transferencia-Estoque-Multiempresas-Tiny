import path from "node:path";
import { pathToFileURL } from "node:url";

// ESM avalia dependências antes do corpo de main. Recusar aqui evita que o
// entrypoint legado avalie configuração antes de carregar .env pelo bootstrap.
const entryUrl = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (["../main.js", "../main.ts"].some(file => new URL(file, import.meta.url).href === entryUrl)) {
    throw new Error("Use o entrypoint bootstrap: node build/bootstrap.js ou tsx src/bootstrap.ts.");
}

export type ExecutionMode = "production" | "download-only";

let downloadOnlyLocked = false;

/** A mudança posterior de process.env não pode reabilitar efeitos externos. */
export function lockDownloadOnly(): void {
    downloadOnlyLocked = true;
}

export function assertProductionAllowed(): void {
    if (downloadOnlyLocked || parseExecutionMode(process.env.SOMENTE_DOWNLOAD) === "download-only") {
        throw new Error("Operação bloqueada por SOMENTE_DOWNLOAD: produção, API, DB e notificações não são permitidos.");
    }
}

/** Deliberadamente estrito: erro de digitação nunca habilita produção. */
export function parseExecutionMode(value: string | undefined): ExecutionMode {
    if (value === undefined || value === "false") return "production";
    if (value === "true") return "download-only";
    throw new Error("SOMENTE_DOWNLOAD inválido: use exatamente true ou false, ou remova a variável.");
}
