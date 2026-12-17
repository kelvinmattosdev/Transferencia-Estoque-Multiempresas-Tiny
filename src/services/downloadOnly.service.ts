import fs from "node:fs";
import path from "node:path";
import { validarPlanilhaInventario, type PlanilhaValidada } from "./spreadsheetDownload.service.js";
import { lockDownloadOnly, parseExecutionMode } from "./safety.service.js";
import { sanitizarErro } from "./downloadDiagnostics.service.js";

type Environment = Record<string, string | undefined>;
type Download = (user: string, pass: string, deposito: string | number, output: string, empresa: string) => Promise<string>;
type CompanyResult = {
    company: string;
    isMaster: boolean;
    status: "downloaded" | "failed" | "not_required_current_flow";
    reason?: string;
    file?: string;
    sizeBytes?: number;
    contagem?: PlanilhaValidada['contagem'];
};
export type DownloadOnlyReport = {
    mode: "download-only";
    startedAt: string;
    finishedAt: string;
    companies: CompanyResult[];
    errors: string[];
    complete: boolean;
};

/** Não importa config/index, main, tokens, API, DB nem notificações. */
export async function runDownloadOnly(options: {
    env?: Environment;
    dataDir?: string;
    download?: Download;
} = {}): Promise<{ report: DownloadOnlyReport; reportPath: string; exitCode: number }> {
    const env = options.env ?? process.env;
    if (parseExecutionMode(env.SOMENTE_DOWNLOAD) !== "download-only") {
        throw new Error("Este fluxo exige SOMENTE_DOWNLOAD=true.");
    }
    lockDownloadOnly();
    const report: DownloadOnlyReport = {
        mode: "download-only", startedAt: new Date().toISOString(), finishedAt: "",
        companies: [], errors: [], complete: false,
    };
    const runsDir = path.resolve(options.dataDir ?? "./data", "runs");
    fs.mkdirSync(runsDir, { recursive: true });
    const runDir = fs.mkdtempSync(path.join(runsDir, "download-"));
    fs.chmodSync(runDir, 0o700);
    const companies = (env.ACTIVE_COMPANIES ?? "").split(",").map(code => code.trim());
    if (companies.some(code => !/^[A-Z][A-Z0-9_]*$/.test(code)) || new Set(companies).size !== companies.length) {
        report.errors.push("invalid_active_companies");
    } else if (companies.filter(code => env[`${code}_IS_MASTER`] === "true").length !== 1) {
        report.errors.push("exactly_one_master_required");
    }
    for (const company of report.errors.length ? [] : companies) {
        const output = path.join(runDir, `inventario-${company.toLowerCase()}.xls`);
        const isMaster = env[`${company}_IS_MASTER`] === "true";
        const user = env[`${company}_USER_TINY`] ?? "";
        const pass = env[`${company}_PASS_TINY`] ?? "";
        const deposito = env[`${company}_ID_DEPOSITO`] ?? "";
        const masterFlag = env[`${company}_IS_MASTER`];
        let reason: string | undefined;
        if (masterFlag !== undefined && masterFlag !== "true" && masterFlag !== "false") reason = "invalid_master_flag";
        else if (!env[`${company}_NOME`]?.trim()) reason = "missing_company_name";
        else if (isMaster && !user.trim() && !pass.trim()) {
            // O fluxo de transferência não baixa a master, mas o modo de auditoria
            // deve expor a lacuna e sair com código 1 (não baixou todas as habilitadas).
            report.companies.push({ company, isMaster, status: "not_required_current_flow",
                reason: "Planilha master não necessária no fluxo atual de transferências; credenciais de login ausentes. Configure-as para baixar todas as empresas habilitadas." });
            continue;
        }
        else if (!user.trim() || !pass.trim()) reason = "missing_login_credentials";
        else if (!/^[1-9][0-9]*$/.test(deposito)) reason = "invalid_deposit_id";
        if (reason) {
            report.companies.push({ company, isMaster, status: "failed", reason });
            continue;
        }
        try {
            const download = options.download ?? (await import("./tinyPuppeteer.service.js")).baixarPlanilhaDeposito;
            await download(user, pass, deposito, output, company);
            const metadata = validarPlanilhaInventario(output);
            report.companies.push({ company, isMaster, status: "downloaded",
                file: path.basename(output), sizeBytes: metadata.tamanhoBytes, contagem: metadata.contagem });
        } catch (error) {
            // Preserve the cause, but never serialize Error/stack/request/response objects.
            report.companies.push({ company, isMaster, status: "failed", reason: sanitizarErro(error, env) });
        }
    }
    report.complete = report.errors.length === 0 && report.companies.length > 0
        && report.companies.every(company => company.status === "downloaded");
    report.finishedAt = new Date().toISOString();
    const reportPath = path.join(runDir, "download-report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    return { report, reportPath, exitCode: report.complete ? 0 : 1 };
}
