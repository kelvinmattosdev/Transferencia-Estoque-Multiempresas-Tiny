# Decisões

## 2026-09-21 — Diagnóstico antes de alterar endpoint

- Estado: proposta em investigação.
- Contexto: navegador manual retorna quantidades, enquanto o fluxo automatizado teria retornado saldos zerados.
- Decisão: não trocar host, URL, depósito ou credenciais sem evidência de uma requisição automatizada sanitizada. A diferença provável é de sessão/tenant, mas ainda não está confirmada.

## 2026-09-21 — Contrato de reparo em aberto

- Estado: aguardando decisão do usuário.
- Fato: `main.ts` passa o ID da filial sem alteração ao downloader; a URL o codifica com `encodeURIComponent`.
- Fato: o downloader não afirma rota/tenant autenticado após o login e a validação de arquivo aceita XLS com todos os saldos zero.
- Proposta: diagnosticar contexto autenticado e metadados/estatísticas sanitizados; baixar no contexto do browser. A política para inventário realmente vazio exige decisão explícita, pois abortar todo XLS zerado pode bloquear um depósito legitimamente vazio.

## 2026-09-21 — Isolamento explícito de autenticação por filial

- Estado: aprovado pelo usuário, em implementação.
- Decisão: para cada tentativa de download, criar um contexto de browser isolado e limpar cookies, cache e armazenamento dos domínios Tiny/Olist antes do login; encerrar o browser e limpar novamente ao fim.
- Impacto: não resolve sozinho uma possível permissão/tenant incorreto, mas elimina reuso local de estado de autenticação entre empresas.

## 2026-09-21 — Inventário válido com saldo todo zero

- Estado: aprovado pelo usuário, em implementação.
- Decisão: não tratar saldo totalmente zerado como falha de download nem bloquear transferências automaticamente; registrar aviso claro e profissional para revisão operacional, pois o cenário é raro mas possível.

## 2026-09-22 — Diagnóstico de falhas de transferência

- Estado: aprovado pelo usuário, em planejamento.
- Decisão: em falha, expor apenas contexto operacional sanitizado: SKU, empresa lógica, origem dos IDs de produto/deposito, método/URL sem credenciais, body sem segredos e resumo de respostas. Não registrar cabeçalhos de autorização, cookies, senhas nem payloads completos de busca de produto.

## DOC-001 — 2026-11-18 — Memória contínua para outros agentes

- Estado: APROVADA pelo usuário.
- Contexto: o usuário forneceu o harness genérico para Codex com GPT-6 Astra e reiterou que os assuntos discutidos devem ficar documentados para uso futuro por outros agentes.
- Origem: mensagem explícita desta sessão e anexo `40902919-50d9-496b-b1b9-e09fb5a15493/Texto colado.txt`.
- Decisão: manter `docs/anotations/` como fonte canônica de memória sanitizada; registrar pedidos e decisões relevantes com data, contexto, justificativa, ações, exemplos quando úteis e evidências de resultados. Atualizar os registros afetados ao longo do trabalho e antes do encerramento ou transferência de contexto.
- Justificativa: preservar o motivo das escolhas e o estado verificável do trabalho, permitindo retomada sem depender da conversa original.
- Impacto: a orientação vale para os próximos trabalhos neste projeto; não autoriza implementação, integração, publicação ou operação sem tarefa correspondente. O harness é uma orientação do usuário subordinada às instruções efetivas da plataforma.
- Escopo desta sessão: documentação da orientação; nenhuma alteração funcional solicitada ou realizada.

## TOK-D001 — 2026-11-18 — Acrescentar `api` ao seletor existente

- Estado: APROVADA no escopo do pedido; nomes das variáveis e estratégia são escolhas de implementação.
- Contexto: já existe `<EMPRESA>_TOKEN_SOURCE=db|env`; bootstrap exige conexão DB mesmo quando a fonte não usa SQL.
- Decisão: manter o seletor por empresa e acrescentar `api`; usar `JP_BASE_URL` (padrão público informado), `JP_API_KEY` e `<EMPRESA>_JP_INTEGRATION_ID`. IDs são os retornados pela listagem autorizada do gerenciador; não inferir por nome ou empresa.
- Motivo: permite migração e reversão por configuração, evita escolher token de outra empresa e preserva modos anteriores.
- Impacto: DB de tokens somente é obrigatório se houver fonte `db`; histórico mantém sua configuração própria. A revalidação precisa atualizar o cache da empresa antes da próxima tentativa Tiny.
- Contrato externo: baseado no texto fornecido pelo usuário; nenhuma chamada real realizada para validá-lo.

## TOK-D002 — 2026-11-18 — Leitura de credenciais sem refresh automático

- Estado: decisão de implementação dentro do escopo de consulta; não representa aprovação específica do usuário sobre política de renovação.
- Decisão: consultar somente `GET /access-token`; não chamar automaticamente `POST /refresh`. HTTP 409 interrompe a leitura com orientação para verificar/renovar a integração no gerenciador.
- Justificativa: o pedido é obter a credencial atual com chave fixa; a renovação já é responsabilidade do gerenciador, e o POST exige permissão e controle de versão próprios. Não inventar versão ou repetir operações de renovação com resultado incerto.
- Impacto: `tokens:read` basta para o fluxo; `integrations:read` permite obter os IDs durante configuração. `tokens:refresh` não é usado. Se houver necessidade de recuperação automática do 409 no futuro, implementar esse contrato como fatia própria.
- Limites HTTP: timeout de 10s, sem redirects, no máximo uma retentativa de 429 com Retry-After válido de até 30s. Outras falhas encerram sem fallback e sem expor objetos Axios ou respostas brutas.

## DOC-002 — 2026-11-18 — Consolidar o exemplo de ambiente

- Estado: APROVADA pelo pedido explícito do usuário.
- Contexto: já existia `.env-example` rastreado no Git; a implementação anterior criou `.env.example` sem incorporar o exemplo antigo.
- Decisão: consolidar o conteúdo no nome canônico `.env.example`, aproveitando os três blocos EMP1/EMP2/EMP3, opções DB/EvolutionAPI/DEBUG_SKU e instruções de nova empresa do arquivo antigo; acrescentar gerenciador, fonte `api`, alternativas `db|env` e histórico desligado.
- Motivo: manter um único modelo completo e evitar perda de configurações documentadas. As empresas JP/SC do exemplo novo são substituídas pelas siglas EMP1/EMP2/EMP3 do exemplo original.
- Impacto: `.env-example` permanece intacto nesta edição; usuário pediu receber o comando para removê-lo do Git posteriormente. Comando: `git rm -- .env-example && git add -- .env.example`. Isso remove o exemplo antigo do diretório e prepara somente a substituição; não cria commit.

## HIST-001 — 2026-11-18 — Manter histórico em PostgreSQL como opção

- O usuário confirmou que precisa gravar o histórico de transferências neste ambiente e quer preservar a opção de desligá-lo. `REGISTRAR_HISTORICO_DB=true` mantém as gravações e `false` desativa o histórico.
- Na configuração local observada, o histórico está habilitado e aponta para o schema `tiny`. O script lê `tiny.empresas_tiny` para resolver IDs por código e insere em `tiny.transferencias_multiempresa_itens` após a confirmação da saída e da entrada no Tiny.
- As quatro empresas ativas usam a fonte `api`. `tokens.credentials` aparece apenas como exemplo para o modo `db`, que executa o SQL de `*_TOKEN_QUERY`. Não há DDL no código do script. A inspeção cobre operações diretas, sem consultar triggers ou outros efeitos definidos no servidor.
- A configuração atual seleciona a conexão padrão do histórico e as variáveis `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` e `DB_DATABASE` estão ausentes. A gravação só pode ser retomada com a conexão preenchida no ambiente. Nenhuma credencial foi registrada e nenhum banco foi acessado.

## 2026-11-19 — Ignorar SKUs duplicados sem bloquear o job

- O usuário pediu a lista `SKUs Duplicados` antes das transferências, o processamento dos demais produtos e a lista `SKUs Ignorados` ao final. Essa regra substitui o bloqueio integral por duplicidade.
- A detecção permanece por planilha completa e usa o SKU com espaços externos removidos. Um SKU duplicado em qualquer planilha é ignorado em todas as filiais nessa execução para preservar o estoque compartilhado da master. Um SKU que aparece uma vez em cada planilha continua elegível.
- O relatório retém empresa, SKU, ocorrências e quantidades. A consulta complementar ao Tiny para duplicados foi retirada porque esses itens serão ignorados. Os logs exibem uma lista única e ordenada, inclusive `[]` quando vazia.
