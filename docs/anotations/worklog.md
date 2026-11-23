# Worklog

## 2026-09-21 — Gate 0 / diagnóstico de inventário

- Pedido: auditar se a URL e o fluxo de sessão explicam saldos zerados na planilha automatizada.
- Estado local observado: `data/inventario-sc.xls` existe com 0 bytes; não há artefato válido para comparar conteúdo.
- Ações seguras: leitura do endpoint no código, início de análises Explorer e Planner, sem login, download, transferência ou leitura de segredos.

## 2026-09-21 — Gate 1 / descoberta e plano

- Explorer e Planner, em modo somente-leitura, confirmaram que `idDeposito` é interpolado sem substituição.
- Ambos identificaram a lacuna: pós-login não é validado e a requisição Node usa somente cookies extraídos do browser; uma planilha XLS válida com estoque todo zero passa pela validação.
- Próximo gate bloqueado por decisão de produto: tratar um relatório todo zerado como alerta ou erro impeditivo.

## 2026-09-21 — Gate 2 / isolamento de sessão

- Usuário aprovou a mudança para encerrar e limpar dados de autenticação a cada conta.
- Foco de implementação: `src/services/tinyPuppeteer.service.ts`; validação planejada sem login real nem movimentações.

## 2026-09-21 — Regra de alerta para inventário zerado

- Usuário definiu que inventário todo zerado é possível, embora incomum.
- Próxima fatia: incluir contagem de saldos não zero na validação e aviso de possível inconsistência quando a contagem for zero, sem transformar o caso em erro.

## 2026-09-21 — Gates 2 e 3 / entrega validada

- Implementador adicionou `BrowserContext` isolado por tentativa, limpeza de cookies/cache/storage Tiny/Olist antes do login e no `finally`, seguida de descarte do contexto e encerramento do browser.
- Implementador adicionou metadados de inventário e alerta sanitizado para relatório válido com todos os saldos zero; há teste focal de aceitação sem bloqueio.
- QA e revisão independentes aprovaram a alteração. Limitação: não foi executada autenticação real nem teste automatizado de CDP/Puppeteer; a sequência foi comprovada por revisão estática, compilação e testes locais.

## 2026-09-22 — Inspeção da requisição de estoque

- Pedido: mostrar como a transferência do SKU de depuração foi enviada, sem executar API.
- Explorer confirmou dois POSTs sequenciais: saída da master com token/depósito da master e, apenas após sucesso, entrada na filial com token/depósito da filial.
- O log do usuário confirma saída da master aprovada e entrada da filial rejeitada com HTTP 400 `deposito.id` não encontrado; não existe compensação automática no código atual.

## 2026-09-22 — Correlação de produtos entre empresas

- O usuário solicitou esclarecer IDs distintos de produto. Fato confirmado: o script usa o SKU como chave e busca o ID interno individualmente em cada conta autenticada antes dos POSTs de estoque.

## 2026-09-22 — Diagnóstico solicitado para falhas de estoque

- Usuário pediu que erros futuros exibam variáveis usadas/origem, requisições e respostas.
- Contrato sanitizado definido: metadados e resumos de resposta, sem segredos ou respostas brutas potencialmente extensas.

## 2026-09-22 — Gate 3 reprovado / diagnóstico de transferência

- QA e revisão identificaram falhas: POST com falha era atribuído sempre à filial, o corpo era reconstruído sem timestamp e o GET diagnosticado podia divergir da URL efetiva.
- Estado: Loop Engineering ativo; não entregar a funcionalidade até o rastro identificar a empresa/etapa corretas, corpo efetivo e resposta resumida de cada GET.

## 2026-09-22 — Gate 3 reprovado novamente / retentativas e origem segura

- Revalidação confirmou melhorias, mas identificou inconsistência no campo externo de empresa e rastro incompleto em POST com retry.
- Também falta registrar o seletor seguro de fonte de token (`*_TOKEN_SOURCE`, `db`/`env`), sem token ou SQL.
- Estado: Loop Engineering permanece ativo até que o relatório e o trace por tentativa sejam consistentes.

## 2026-09-22 — Gates 4 e 5 / diagnóstico de transferência aprovado

- Implementador corrigiu empresa/etapa no relatório, incluiu fonte segura de token e rastreou cada tentativa POST com body e status efetivos.
- QA e revisão independentes aprovaram: consultas GET codificadas e resumidas, POSTs/retentativas exatos, dados sensíveis excluídos.
- Não houve API real nem mudança de ordem das movimentações; risco de transferência parcial continua como item separado.

## 2026-11-18 — Registro da orientação de documentação contínua

- Objetivo e autorização: registrar a orientação explícita do usuário de manter contexto durável para futuros agentes e aplicar o harness anexado.
- Papel: agente principal; alteração documental pequena, com autoavaliação, sem delegação.
- Leitura realizada: anexo completo, índice da memória, preferências, decisões e worklog; busca por `AGENTS.md`/`AGENTS.override.md` nos ancestrais e no repositório, sem arquivos encontrados.
- Estado Git inicial: `git status --short` sem alterações.
- Arquivos afetados: `docs/anotations/user-preferences.md`, `docs/anotations/decisions.md` e este worklog.
- Limitação do ambiente: o executor padrão falhou ao iniciar o sandbox (`bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted`); as leituras e a edição documental foram realizadas com escalonamento aprovado pela ferramenta.
- Verificação: diff revisado por autoavaliação; `git diff --check` executado com saída vazia e código 0. Testes de aplicação não se aplicam à alteração exclusivamente documental.
- Próximo estado: orientação registrada; aguardar tarefa concreta antes de alterar o comportamento do projeto. Pendências técnicas anteriores continuam com o estado registrado em seus documentos, sem nova validação nesta sessão.

## 2026-11-18 — TOK-001 / consulta de token por API

- Pedido: consultar uma API com chave fixa para obter o token da empresa; manter seleção da fonte pelo `.env`. Documentação de contrato recebida no anexo `e4eec57a-7386-40d6-9091-97a4be3a3754`.
- Estado inicial: as únicas alterações preexistentes eram os registros da orientação documental nos arquivos decisions/user-preferences/worklog; preservadas.
- Descoberta: seletor existente `db|env`; session ignorava a fonte e sempre executava SQL. Revalidação retornava token sem atualizar o objeto usado pelas próximas chamadas Tiny. Bootstrap testava DB duas vezes incondicionalmente.
- Implementação: config `tokenSource.config.ts`, provider isolado `tokenProvider.service.ts`, integração em config/session/tinyApi/main/diagnósticos; fontes `api|db|env`; DB de tokens condicionado; documentação e `.env.example` sem segredos. Nenhum `.env` real lido manualmente ou alterado.
- Segurança/limites: somente GET de credencial, sem refresh automático, sem fallback de fonte, HTTPS, timeout e erros sanitizados. Histórico de banco segue independente. Ver TOK-D001/TOK-D002.
- Comandos: `npm ci --ignore-scripts --no-audit --no-fund` (0); `npm test` (0, 37 aprovados após correção de UUID); inspeção do diff e `git diff --check` (0 na versão inspecionada). Dependências/lockfile sem alteração de versão.
- Revisão: agente `review_tokens` avaliou trechos fornecidos, pois suas ferramentas de arquivos não estavam disponíveis. Apontou normalização de UUID; corrigida, testada e aprovada no escopo estático dos trechos. QA executado pelo agente principal; não alegar QA de execução independente.
- Estado: implementação local concluída e validada; integração real não executada. Sem commit/push, transferências, login ou API real. Próxima ação operacional: preencher chave e IDs das integrações no ambiente apropriado e validar a leitura antes de movimentar estoque; isso não foi executado nesta sessão.

## 2026-11-18 — Mescla dos exemplos de ambiente

- Pedido/correção do usuário: havia `.env-example`; mesclar no `.env.example` e entregar comando para remover o nome antigo do Git.
- Ação: comparados os dois arquivos; `.env.example` consolidado com os três blocos de empresas do original, DB, WhatsApp opcional, DEBUG_SKU, instruções de expansão, fonte API e histórico desligado. Queries DB preservadas como alternativas comentadas; senhas ilustrativas substituídas por campos vazios.
- Escopo: `.env-example` original preservado; nenhum comando Git de remoção/staging executado. Alterações preexistentes preservadas.
- Validação: comparação de chaves confirmou todos os campos do exemplo antigo preservados, inclusive alternativas comentadas; parsing dotenv válido; nenhuma atribuição ativa duplicada; três empresas com fonte API e exatamente uma master; `git diff --check` com código 0. Testes da aplicação não se aplicam à edição de exemplo e documentação.

## 2026-11-18 — Diagnóstico de DB_HOST após mudança para tokens API

- Evidência do usuário: `npm run dev` encerrou em `historyDb.config.ts:getHistoryPool` por ausência de `DB_HOST`, antes do fluxo operacional.
- Causa confirmada no código: esse caminho somente é executado com `REGISTRAR_HISTORICO_DB=true`. A conexão de histórico é independente de `TOKEN_SOURCE`; usar API para tokens não desativa histórico já habilitado. Quando usa conexão padrão, histórico exige DB_HOST mesmo se os IDs de empresas vierem do `.env`.
- Validação isolada: import do módulo compilado com ambiente sintético; histórico false retorna `{ enabled: false }` sem DB_HOST, e histórico true com conexão padrão e DB_HOST ausente reproduz a mesma exceção. Ambas as asserções passaram, código 0, sem conexão externa, leitura ou alteração do `.env` real e sem iniciar o job.
- Orientação: para operar sem histórico PostgreSQL, definir `REGISTRAR_HISTORICO_DB=false` no `.env` efetivo. Se o usuário precisa manter histórico, configurar a conexão DB em vez de desabilitar essa função silenciosamente.
- Escopo: diagnóstico e registro; nenhuma alteração funcional ou na configuração real. Não há evidência de falha da fonte API neste log.

## 2026-11-18 — Finalidade do histórico de transferências

- O usuário perguntou por que o programa guarda histórico. A inspeção de `src/main.ts` e `src/services/transferenciasDb.service.ts` confirmou que o recurso opcional grava saída e entrada juntas no PostgreSQL, depois de ambas serem aceitas pelo Tiny. Cada linha contém produto, SKU, quantidade, empresas, data e ID do lançamento.
- O registro serve para rastrear e conferir movimentações concluídas. O repositório não consulta essa tabela para calcular estoque nem para evitar nova movimentação no Tiny. Campos de exportação existem no INSERT, sem rotina de exportação identificada neste projeto. Uma falha parcial anterior à gravação não gera um par nessa tabela.
- Desligar o histórico interrompe novas gravações dessa tabela. Nenhuma configuração operacional foi alterada.

## 2026-11-18 — Download LT falha antes de acessar o Tiny

- O log do usuário passou da configuração inicial e abortou após três tentativas, antes de enviar movimentações. A última mensagem da automação antes da falha era o início do login.
- A inspeção local confirmou ausência de `PUPPETEER_EXECUTABLE_PATH`, navegador do sistema e binário gerenciado executável no momento do diagnóstico. O código só procurava o override e quatro caminhos de sistema. O motivo específico de ausência do Chrome era substituído por uma mensagem genérica na camada de retentativas.
- O resolvedor agora verifica se o binário é executável e procura também no cache padrão do Puppeteer. A falta do navegador, um caminho inválido ou falha de inicialização são reportados por mensagem controlada no log de tentativas. O README registra como instalar o navegador gerenciado.
- O instalador baixou o ZIP da versão fixada, mas deixou a extração incompleta com Node 26.13.0. Uma tentativa isolada retornou código 13 com aviso de top-level await não resolvido. A extração manual do ZIP com `unzip` recuperou o binário no cache. A abertura em `about:blank` ainda falhou por `libnspr4.so` ausente. `ldd` listou outras bibliotecas ausentes, a simulação do apt resolveu os pacotes correspondentes e `sudo -n` confirmou que a instalação de sistema exige autenticação interativa.
- `npm test` compilou e aprovou 37 testes. `git diff --check` passou. O teste de abertura está bloqueado pelas bibliotecas de sistema. Login, download autenticado, gravação de histórico e movimentações ficaram fora da validação desta sessão.

## 2026-11-18 — Tiny recusa gravação de estoque JP → LT

- O anexo do usuário mostra `GET /produtos` com HTTP 200 nas duas empresas e `POST /estoque/{id}` com HTTP 403, além de alguns HTTP 429. Os trechos exibidos não contêm POST bem-sucedido. O log não determina a causa exata do 403. A ajuda oficial da Olist indica que a permissão Incluir e editar é configurada por módulo. Conferir Estoque nos aplicativos vinculados às integrações JP e LT.
- Causa do erro secundário confirmada no código: os POSTs revalidavam também em 403 e devolviam `{}` quando a última tentativa seguia pelo `continue`. O chamador tratava esse retorno como conclusão da saída e enviava a entrada. A extração de ID só falhava depois.
- Alteração: POST 403 encerra a operação com `TinyApiError` sem releitura de token. POST 401 permite uma releitura e POST 429 mantém o limite existente. A recusa final preserva o status. A saída rejeitada interrompe o caminho aguardado antes do POST de entrada e da gravação do par no histórico.
- Evidência local: `npm test` compilou e aprovou 37 testes. Teste focal no serviço compilado com HTTP e sessão simulados confirmou 403 imediato com zero releituras, 401 persistente com uma releitura e 429 persistente com cinco tentativas e erro tipado. A proteção da entrada foi conferida por inspeção do fluxo sequencial, sem execução do job. `git diff --check` passou. Permissões reais de escrita no Tiny seguem sem verificação.

- Esclarecimento ao usuário sobre o anexo JP → LT: o fluxo só chama `registrarTransferenciaParNoDb` depois dos dois POSTs e da extração dos dois IDs de lançamento. Na versão do log, o `{}` resultante das recusas causou a falha de extração antes do INSERT. Na versão corrigida, o primeiro 403 já lança erro, também antes do INSERT. A conclusão vale para as tentativas mostradas e foi verificada pelo código e pelo log, sem consulta direta ao PostgreSQL.

## 2026-11-18 — Agendamento da transferência no PM2

- O usuário pediu o comando para rodar diariamente às 07h, 12h e 16h no horário de São Paulo. Expressão `0 7,12,16 * * *`. Executar o build com Node, usando o diretório do projeto para a resolução do `.env`, e `--no-autorestart` por se tratar de uma tarefa que termina.
- `pm2 start` executa imediatamente. `--cron-restart` segue o fuso do daemon e pode interromper uma execução que ainda esteja ativa no próximo horário. A documentação oficial do PM2 e o código do agendador foram consultados. Nenhum agendamento foi ativado.

## 2026-11-19 — Origem dos avisos de SKU duplicado no PM2

- A inspeção de `src/main.ts` confirmou que `localizarSkusDuplicados` agrupa linhas por SKU aparado dentro de cada planilha. `bloquearTransferenciasPorSkusDuplicados` emite uma mensagem idêntica em stderr para cada par empresa/SKU duplicado e imprime uma tabela de detalhes em stdout. Ao final, emite um aviso único de bloqueio e encerra antes dos POSTs de estoque.
- A checagem usa as planilhas completas, independentemente de `DEBUG_SKU` e do filtro de saldo. O relatório de homologação registra `sku_duplicado_planilha` por caso, com empresa, SKU, ocorrências e quantidades. A consulta GET a `getProdTiny` no laço pode gerar HTTP 429 ao buscar dados complementares, mas a proximidade das mensagens não confirma a origem do 429 no trecho do PM2.
- O usuário pediu a localização no código. Foi feita inspeção estática e registro documental.

## 2026-11-19 — Execução após identificar duplicados

- A rotina agora lista os duplicados depois de ler as planilhas e antes do primeiro POST de estoque. As linhas candidatas desses SKUs são excluídas antes de chamar a transferência. O resumo final imprime os SKUs ignorados e a mesma lista vai na mensagem final para o WhatsApp quando configurado.
- `npm test` compilou e aprovou 37 testes. A verificação focal com dados sintéticos confirmou detecção com saldo zero, espaços externos e SKU numérico, além da exclusão em outra filial e preservação dos SKUs comuns sem duplicidade interna. `git diff --check` passou. O job real e o PM2 não foram acionados.
