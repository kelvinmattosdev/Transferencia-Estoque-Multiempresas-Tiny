# Sessão e fontes de tokens

`getAccessToken(empresa)` encontra a empresa pela sigla e retorna seu token em cache; se vazio, usa `loadCompanyToken` em `src/services/tokenProvider.service.ts`.

`revalidarToken(empresa)` recebe a sigla, e não SQL. Ela invalida o cache, lê novamente a fonte configurada e atualiza `accessToken` no objeto da empresa utilizado pelas próximas tentativas Tiny. Em falha, o cache permanece vazio.

Fontes: `env` lê `empresaToken`; `db` executa `tokenQuery` pelo wrapper legado `buscarNovoTokenDaAPI`; `api` consulta o JP Token Manager com chave fixa Bearer global e ID por empresa. Não há fallback entre fontes. Configuração e limites estão em `src/config/index.md` e `.env.example`.

A leitura HTTP não propaga erros Axios brutos ou respostas contendo segredos. O cliente não executa refresh OAuth; HTTP 409 exige ação no gerenciador. A releitura após 401/403 Tiny não é uma chamada ao endpoint de refresh.
