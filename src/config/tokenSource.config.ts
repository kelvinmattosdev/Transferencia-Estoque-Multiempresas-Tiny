export type TokenSource = "db" | "env" | "api";

export function usesTokenDatabase(env: NodeJS.ProcessEnv = process.env): boolean {
    return (env.ACTIVE_COMPANIES ?? "").split(",")
        .some((empresa) => env[`${empresa.trim()}_TOKEN_SOURCE`] === "db");
}

export function getTokenManagerConfig(empresa: string, env: NodeJS.ProcessEnv = process.env) {
    const required = (key: string): string => {
        const value = env[key]?.trim();
        if (!value) throw new Error(`Variável obrigatória ausente: ${key}`);
        return value;
    };
    const rawUrl = env.JP_BASE_URL?.trim() || "https://jp-token-manager-api.jaupesca.com.br";
    let url: URL;
    try { url = new URL(rawUrl); }
    catch { throw new Error("JP_BASE_URL deve ser uma URL HTTPS válida."); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
        throw new Error("JP_BASE_URL deve conter somente a origem HTTPS, sem credenciais, caminho ou parâmetros.");
    }
    const apiKey = required("JP_API_KEY");
    if (/[\r\n]/.test(apiKey)) throw new Error("JP_API_KEY possui formato inválido.");
    const integrationId = required(`${empresa}_JP_INTEGRATION_ID`);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(integrationId)) {
        throw new Error(`${empresa}_JP_INTEGRATION_ID deve ser o UUID retornado pela listagem de integrações.`);
    }
    return { baseUrl: url.origin, apiKey, integrationId: integrationId.toLowerCase() };
}
