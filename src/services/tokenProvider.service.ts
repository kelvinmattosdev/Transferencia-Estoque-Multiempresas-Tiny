import axios, { type AxiosInstance } from "axios";
import { assertProductionAllowed, parseExecutionMode } from "./safety.service.js";
import { getTokenManagerConfig, type TokenSource } from "../config/tokenSource.config.js";

export type TokenCompany = {
    empresa: string;
    tokenSource: TokenSource;
    empresaToken: string | null;
    tokenQuery: string | null;
    accessToken: string | null;
};

type Dependencies = {
    query: (sql: string) => Promise<Array<Record<string, unknown>>>;
    http?: AxiosInstance;
    env?: NodeJS.ProcessEnv;
    wait?: (ms: number) => Promise<void>;
};

const httpClient = axios.create();
const waitDefault = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Não propaga objetos Axios: podem conter o Bearer e o corpo com access_token. */
async function readManagerToken(company: TokenCompany, deps: Dependencies): Promise<string> {
    const { baseUrl, apiKey, integrationId } = getTokenManagerConfig(company.empresa, deps.env);
    for (let attempt = 0; attempt < 2; attempt++) {
        let response;
        try {
            response = await (deps.http ?? httpClient).get(
                `${baseUrl}/api/v1/integrations/${encodeURIComponent(integrationId)}/access-token`,
                {
                    headers: { Authorization: `Bearer ${apiKey}` },
                    timeout: 10_000,
                    maxRedirects: 0,
                    maxContentLength: 1_000_000,
                    validateStatus: () => true,
                },
            );
        } catch {
            throw new Error(`JP Token Manager: falha de rede ou timeout para ${company.empresa}.`);
        }
        if (response.status === 429 && attempt === 0) {
            const raw = response.headers["retry-after"];
            const seconds = typeof raw === "string" || typeof raw === "number" ? Number(raw) : NaN;
            const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(raw)) - Date.now();
            // Não antecipa o Retry-After nem bloqueia o job indefinidamente.
            if (Number.isFinite(ms) && ms >= 0 && ms <= 30_000) {
                await (deps.wait ?? waitDefault)(ms);
                continue;
            }
        }
        if (response.status !== 200) {
            const guidance = response.status === 409
                ? " Verifique a integração e a necessidade de renovação no gerenciador."
                : response.status === 429 ? " Aguarde o Retry-After antes de executar novamente." : "";
            throw new Error(`JP Token Manager: HTTP ${response.status} para ${company.empresa}.${guidance}`);
        }
        const data = response.data;
        if (!data || typeof data !== "object" || typeof data.id !== "string" || data.id.toLowerCase() !== integrationId ||
            typeof data.access_token !== "string" || !data.access_token.trim() ||
            /[\r\n]/.test(data.access_token) || data.token_type !== "Bearer") {
            throw new Error(`JP Token Manager: resposta de token inválida para ${company.empresa}.`);
        }
        if (data.expires_at !== null && data.expires_at !== undefined &&
            (!Number.isFinite(Date.parse(data.expires_at)) || Date.parse(data.expires_at) <= Date.now())) {
            throw new Error(`JP Token Manager: token expirado ou validade inválida para ${company.empresa}.`);
        }
        return data.access_token;
    }
    throw new Error("JP Token Manager: limite de tentativas atingido.");
}

/** Atualiza somente o cache da empresa pedida; falhas invalidam o token antigo. */
export async function loadCompanyToken(company: TokenCompany, deps: Dependencies, force = false): Promise<string> {
    assertProductionAllowed();
    if (parseExecutionMode(deps.env?.SOMENTE_DOWNLOAD) === "download-only") {
        throw new Error("Consulta de token bloqueada por SOMENTE_DOWNLOAD.");
    }
    if (!force && company.accessToken) return company.accessToken;
    company.accessToken = null;
    let token: unknown;
    switch (company.tokenSource) {
        case "env":
            token = company.empresaToken;
            break;
        case "db":
            if (!company.tokenQuery?.trim()) throw new Error(`TOKEN_QUERY ausente para ${company.empresa}.`);
            token = (await deps.query(company.tokenQuery))[0]?.access_token;
            break;
        case "api":
            token = await readManagerToken(company, deps);
            break;
        default:
            throw new Error(`TOKEN_SOURCE inválido para ${company.empresa}.`);
    }
    if (typeof token !== "string" || !token.trim() || /[\r\n]/.test(token)) {
        throw new Error(`Token de acesso ausente ou inválido para ${company.empresa}.`);
    }
    company.accessToken = token;
    return token;
}
