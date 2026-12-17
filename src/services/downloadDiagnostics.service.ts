const REDIGIDO = "[REDACTED]";

/** Substitui valores reais de segredos do ambiente, inclusive URL-encoded. */
function ocultarAmbiente(texto: string, env: NodeJS.ProcessEnv = process.env): string {
    const valores = Object.entries(env)
        .filter(([nome, valor]) => valor && /password|passwd|senha|secret|token|cookie|credential|authorization|api_?key|private_?key|database_url|(?:^|_)user(?:name)?(?:_|$)|(?:^|_)pass(?:_|$)/i.test(nome))
        .flatMap(([, valor]) => [valor!, encodeURIComponent(valor!)])
        .sort((a, b) => b.length - a.length);
    for (const valor of new Set(valores)) texto = texto.split(valor).join(REDIGIDO);
    return texto;
}

/** Nunca inclui userinfo, fragmentos ou valores de query (mesmo chaves desconhecidas). */
export function sanitizarUrl(valor: string | URL, env: NodeJS.ProcessEnv = process.env): string {
    try {
        const url = new URL(String(valor));
        const query = url.search ? "?[REDACTED]" : "";
        return ocultarAmbiente(`${url.protocol}//${url.host}${url.pathname}${query}`, env);
    } catch {
        return "[URL inválida]";
    }
}

export function sanitizarTexto(valor: string, env: NodeJS.ProcessEnv = process.env): string {
    return ocultarAmbiente(valor
        .replace(/https?:\/\/[^\s<>"']+/gi, url => sanitizarUrl(url, env))
        .replace(/\b(?:set-cookie|cookies?|authorization|proxy-authorization)\s*[:=]\s*[^\r\n]*/gi, REDIGIDO)
        .replace(/(["']?(?:[\w.-]*(?:token|password|passwd|senha|secret|credential|api[_-]?key|session|cookie|authorization)[\w.-]*|login|username|user|pass)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s&,;]+)/gi, `$1${REDIGIDO}`)
        .replace(/\bBearer\s+\S+/gi, `Bearer ${REDIGIDO}`)
        .replace(/[\r\n\t\x00-\x1f\x7f]/g, " "), env).slice(0, 4000);
}

/** Só lê mensagem/código; nunca serializa config, request, response ou cause de Axios. */
export function sanitizarErro(erro: unknown, env: NodeJS.ProcessEnv = process.env): string {
    if (typeof erro === "string") return sanitizarTexto(erro, env);
    if (erro && typeof erro === "object") {
        const candidato = erro as { message?: unknown; code?: unknown };
        const mensagem = typeof candidato.message === "string" ? candidato.message : "erro sem mensagem";
        const codigo = typeof candidato.code === "string" ? `${candidato.code}: ` : "";
        return sanitizarTexto(`${codigo}${mensagem}`, env);
    }
    return "erro sem mensagem";
}
