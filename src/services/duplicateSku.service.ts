type LinhaComSku = { codigo_sku?: string | number | null };

function chaveSku(linha: LinhaComSku): string {
    return String(linha.codigo_sku ?? "").trim();
}

export function localizarSkusDuplicados<T extends LinhaComSku>(linhas: T[]) {
    const porSku = new Map<string, T[]>();

    for (const linha of linhas) {
        const sku = chaveSku(linha);
        if (!sku) continue;

        const ocorrencias = porSku.get(sku) ?? [];
        ocorrencias.push(linha);
        porSku.set(sku, ocorrencias);
    }

    return [...porSku.entries()]
        .filter(([, linhasDoSku]) => linhasDoSku.length > 1)
        .map(([sku, linhasDoSku]) => ({ sku, linhas: linhasDoSku }));
}

export function filtrarSkusIgnorados<T extends LinhaComSku>(linhas: T[], ignorados: ReadonlySet<string>): T[] {
    return linhas.filter((linha) => !ignorados.has(chaveSku(linha)));
}
