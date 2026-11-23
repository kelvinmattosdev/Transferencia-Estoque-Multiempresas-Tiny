import { buscarNovoTokenDaAPI } from "./tinyApi.service.js";
import { listaEmpresasDefinidas } from "../main.js";
import { loadCompanyToken, type TokenCompany } from "./tokenProvider.service.js";

function findCompany(empresa: string): TokenCompany {
    const company = (listaEmpresasDefinidas as unknown as TokenCompany[]).find((item) => item.empresa === empresa);
    if (!company) throw new Error(`Empresa não configurada para autenticação: ${empresa}`);
    return company;
}

export async function getAccessToken(empresa: string): Promise<string> {
    return loadCompanyToken(findCompany(empresa), { query: buscarNovoTokenDaAPI });
}

/** A releitura atualiza o cache utilizado nas próximas tentativas da API Tiny. */
export async function revalidarToken(empresa: string): Promise<string> {
    return loadCompanyToken(findCompany(empresa), { query: buscarNovoTokenDaAPI }, true);
}
