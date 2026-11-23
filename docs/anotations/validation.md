# Validação

| Data | Critério | Evidência | Resultado |
| --- | --- | --- | --- |
| 2026-09-21 | Artefato SC disponível para análise | `find data -maxdepth 1 -type f -printf '%f %s bytes'` identificou `inventario-sc.xls` com 0 bytes | FAIL |
| 2026-09-21 | URL usada pelo código localizada | `src/services/tinyPuppeteer.service.ts:260-264` | PASS |
| 2026-09-21 | ID de depósito chega ao downloader sem alteração | Explorer: `src/config/index.ts:303-314`, `src/main.ts:245-270` | PASS |
| 2026-09-21 | Login automatizado confirma tenant/empresa antes do download | Explorer: `src/services/tinyPuppeteer.service.ts:217-258` usa espera fixa/cookies, sem asserção de rota ou identidade | FAIL |
| 2026-09-21 | XLS estruturalmente válido com todos os saldos zero é sinalizado | Explorer: `src/services/spreadsheetDownload.service.ts:39-73` só valida estrutura | FAIL |
| 2026-09-21 | Cada tentativa usa sessão isolada e descarta dados no encerramento | Revisão independente: `src/services/tinyPuppeteer.service.ts` cria `BrowserContext`, limpa dados antes do login e no `finally`, depois fecha contexto/browser | PASS (revisão estática) |
| 2026-09-21 | Inventário válido com saldos todos zero gera alerta sem bloquear | `node tests/spreadsheetDownload.test.mjs`: teste `aceita relatório válido...` | PASS |
| 2026-09-21 | Testes e compilação | `npm test` — 7 testes de planilha + 3 de DEBUG_SKU aprovados | PASS |
| 2026-09-21 | Consistência do diff | `git diff --check` | PASS |
| 2026-09-22 | Ordem e payload da transferência negativa JP → SC | Inspeção estática Explorer: `src/main.ts:713-731`, `src/services/tinyApi.service.ts:188-217` | PASS |
| 2026-09-22 | Entrada SC recebe depósito reconhecido pelo token SC | Log do usuário: HTTP 400 `deposito.id` não encontrado | FAIL |
| 2026-09-22 | Falha na entrada compensa saída já lançada | Inspeção estática Explorer: não há reversão após o primeiro POST | FAIL |
| 2026-09-22 | Diagnóstico atribui POST com falha à empresa correta | QA/revisão: `main.ts` rotulava toda falha como filial | FAIL — em correção |
| 2026-09-22 | Diagnóstico mostra corpo efetivamente enviado e GET/resposta resumida | QA/revisão: corpo reconstruído sem data e GET sem status/resposta explícita | FAIL — em correção |
| 2026-09-22 | Relatório externo atribui a falha à empresa correta | QA: campo externo ainda usa filial mesmo se a master falhar | FAIL — em correção |
| 2026-09-22 | Rastro de POST representa retentativas sem etapas fantasma | Revisor: observador é chamado por tentativa, mas apenas resultado final era concluído | FAIL — em correção |
| 2026-09-22 | Diagnóstico de erro mostra origem de IDs, GET/POST/respostas e preserva segredos | `node tests/transferDiagnostic.test.mjs` — 7 testes aprovados | PASS |
| 2026-09-22 | Empresa/etapa e retentativas no relatório são precisas | QA/revisor: inspeção estática de `main.ts`/`tinyApi.service.ts`, testes de master e 401→201 | PASS |
| 2026-09-22 | Suíte de regressão | `npm test` — 17 testes aprovados | PASS |


## TOK-001 — 2026-11-18 — Fonte de tokens por API

Versão: alterações locais não commitadas desta sessão; compilação TypeScript e testes executados após a normalização de UUIDs. Configuração: Node v26.13.0, npm 11.20.0; dependências do lockfile instaladas por `npm ci --ignore-scripts --no-audit --no-fund` (código 0, sem scripts de instalação). Nenhum login, chamada real ao gerenciador/Tiny ou movimentação de estoque.

| Critério / cenário | Método e evidência | Resultado | Estado |
| --- | --- | --- | --- |
| API usa Bearer fixo, GET e UUID da empresa, sem SQL; cache evita consulta repetida | `npm test` → `tests/tokenProvider.test.mjs`, cliente Axios com adapter simulado | Endpoint/header corretos; SQL proibido no teste; segunda leitura usa cache | PASS |
| Revalidação descarta token antigo e atualiza a empresa correta; JP/SC usam IDs próprios | Testes focais de cache forçado e duas empresas | Novo token persistido no objeto, cache de outra empresa preservado | PASS |
| Fontes `db` e `env` preservadas | Testes com query simulada e token direto, sem configuração JP | Leitura e releitura DB; env sem SQL | PASS |
| Falhas HTTP/rede, resposta inválida e expiração não propagam segredos | Testes HTTP 301/401/403/404/409/429/500/502/503, falha de transporte, corpo inválido e token expirado | Erros seguros; token antigo invalidado | PASS |
| 429 respeita Retry-After e limite de tentativas | Adapter simulado e espera injetada | Uma retentativa; espera de 2s solicitada; espera de 60s encerra sem antecipar | PASS |
| Configuração HTTPS e UUID consistente | Testes de configuração ausente/inválida, URL insegura e UUIDs em maiúsculas | Rejeições esperadas e UUIDs normalizados | PASS |
| Bootstrap dispensa DB de tokens sem fonte `db` | Teste de `usesTokenDatabase`; inspeção de `config/index.ts`, `main.ts`, `database.service.ts` e `historyDb.config.ts` | Validação/conexão condicionais; segundo teste incondicional removido; import só cria Pool, sem conectar; histórico desligado retorna antes de criar pool próprio | PASS (teste focal e inspeção estática; sem bootstrap operacional) |
| Compilação e regressões | `npm test` (inclui `npm run build` / `tsc`) | Código 0; 7 planilha + 3 DEBUG_SKU + 7 diagnóstico + 20 tokens = 37 aprovados, 0 falhas/skips | PASS |
| Revisão separada | Agente `review_tokens`, avaliação dos trechos enviados; sem acesso a arquivos/ferramentas no agente | Nenhum bloqueador nos trechos; achado de UUID corrigido e coberto por teste | PASS no escopo estático dos trechos |
| Integração real e configuração operacional | Não executadas; credenciais e UUIDs reais não fornecidos/configurados nesta tarefa | `.env` real preservado; exemplo sem credenciais entregue | NÃO EXECUTADO |

Não foi observado um ciclo RED anterior à implementação; a evidência é a execução dos testes de comportamento final e a revisão estática. Timeout/redirects são conferidos pela configuração do cliente no teste, sem simulação de rede real. O revisor não executou testes nem leu os arquivos completos; os resultados de execução são evidência do agente principal.


## 2026-11-18 — Reprodução isolada da exigência de DB_HOST pelo histórico

- Método: `node --input-type=module` importando `build/config/historyDb.config.js`, substituindo `process.env` apenas no processo de teste por objetos sintéticos e restaurando-o ao fim.
- Cenário 1: somente `REGISTRAR_HISTORICO_DB=false`; esperado e observado `{ enabled: false }` sem exigir conexão ou DB_HOST — PASS.
- Cenário 2: histórico true, schema/table fictícios e `BUSCAR_ID_EMPRESA_DB=false`, sem DB_HOST; esperada e observada a exceção `Variável obrigatória ausente ou vazia: DB_HOST` — PASS na reprodução do erro.
- Saída: código 0. Nenhum acesso real a banco/API nem execução de transferências. A configuração efetiva do usuário não foi lida; a ativação do histórico é deduzida do caminho do stack fornecido e confirmada pela implementação.
