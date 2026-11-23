# Contexto do projeto

- Script TypeScript/Node para transferir estoque entre uma empresa master e filiais via Tiny/Olist.
- Baixa inventários de filiais por automação Puppeteer e requisição HTTPS; processa-os com `xlsx`; então envia movimentações via API.
- O endpoint de inventário é montado em `src/services/tinyPuppeteer.service.ts`. A sessão do download vem do login automatizado, não do token da API.
- Para transferências, o SKU da planilha é a chave de correlação. O script consulta `GET /produtos?codigo=<SKU>&situacao=A` separadamente com o token de cada empresa e usa o primeiro `itens[0].id` retornado como ID interno no respectivo `POST /estoque/{id}`.

- Desde 2026-11-18, a fonte do token é selecionada por `<EMPRESA>_TOKEN_SOURCE=db|env|api`. `api` lê o token Tiny no JP Token Manager com `JP_API_KEY` global e `<EMPRESA>_JP_INTEGRATION_ID`; configuração em `.env.example` e `src/config/index.md`. Download de inventário continua usando login Tiny separado.
- O cache de tokens fica no objeto da empresa; a revalidação recebe a sigla e atualiza somente esse objeto. Sem fontes `db` e com histórico desligado, não há exigência de conexão PostgreSQL no bootstrap.
