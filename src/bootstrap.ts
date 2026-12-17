import dotenv from "dotenv";
import { assertProductionAllowed, lockDownloadOnly, parseExecutionMode } from "./services/safety.service.js";

// Nenhum serviço de produção deve ser importado estaticamente neste arquivo.
dotenv.config({ quiet: true });

async function bootstrap(): Promise<void> {
    const mode = parseExecutionMode(process.env.SOMENTE_DOWNLOAD);
    if (mode === "download-only") {
        lockDownloadOnly();
        const { runDownloadOnly } = await import("./services/downloadOnly.service.js");
        const result = await runDownloadOnly();
        console.log(JSON.stringify({ reportPath: result.reportPath, ...result.report }, null, 2));
        process.exitCode = result.exitCode;
        return;
    }
    assertProductionAllowed();
    const { runProduction } = await import("./main.js");
    await runProduction();
}

void bootstrap().catch(() => {
    // Não imprimir erros arbitrários: configuração/transporte podem conter segredos.
    console.error("Execução abortada com segurança. Verifique SOMENTE_DOWNLOAD (true/false), configuração e permissões locais. Nenhuma notificação enviada pelo bootstrap.");
    process.exitCode = 1;
});
