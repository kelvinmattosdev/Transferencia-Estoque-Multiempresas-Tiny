// Compatibility entry: keep one audited implementation for login/download.
// Download no longer deletes other spreadsheets in the destination directory.
export { baixarPlanilhaDeposito, limparArquivosPorExtensao } from "../services/tinyPuppeteer.service.js";
