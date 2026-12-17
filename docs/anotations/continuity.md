# Continuidade — 2026-11-18

- Tarefa vigente: TOK-001, autorizada para implementação local da fonte de token via JP Token Manager, com seletor por `.env`. Documentação contínua exigida pelo usuário.
- Estado: implementação e validação locais concluídas. Nenhuma publicação/execução operacional solicitada ou realizada.
- Contrato: `<EMPRESA>_TOKEN_SOURCE=api|db|env`; fonte API usa `JP_API_KEY`, `JP_BASE_URL` opcional e `<EMPRESA>_JP_INTEGRATION_ID`. Chamada GET de credencial; sem refresh automático; HTTP 409 exige verificar o gerenciador. Ver README e TOK-D001/TOK-D002.
- Alterações desta tarefa: novos config/provider, configuração das empresas, sessão/revalidação, bootstrap sem DB obrigatório, tipo de diagnóstico, testes, `.env.example` e documentos correlatos. Mudanças anteriores nesta sessão: orientação documental em decisions/user-preferences/worklog, preservada. Conferir `git status`/diff antes de retomar.
- Evidências: `npm test` compilou e aprovou 37 testes; revisão separada limitada aos trechos enviados, sem bloqueadores após corrigir UUID. Fonte completa e importações inspecionadas pelo agente principal. Ver `validation.md` para limites; sem teste de bootstrap operacional ou API real.
- Agentes/jobs: revisão `review_tokens` encerrada; instalação e testes encerrados. Sem processos próprios mantidos ativos.
- Ambiente: executor padrão apresentou falha de inicialização bwrap; comandos desta sessão usaram escalonamento aprovado. Não modificar sandbox/configurações globais.
- Próxima ação: aguardar retorno do usuário; para habilitar no ambiente real, preencher o `.env` com a chave fixa e IDs retornados pela listagem autorizada. Não pedir credenciais no chat nem iniciar o job de transferências para testar a leitura.
- Pendências anteriores: risco de transferência parcial e investigação de tenant/inventário continuam separados, sem revalidação operacional nesta tarefa. Esta implementação não resolve essas pendências.

## Atualização — consolidação do exemplo de ambiente

- Último pedido: mesclar `.env-example` (já rastreado) com `.env.example` e entregar comando para retirar o nome antigo do Git.
- Entrega: `.env.example` usa os três blocos EMP1/EMP2/EMP3 originais com a fonte `api`, mantendo alternativas DB/env, WhatsApp, DEBUG_SKU e configuração de histórico desligado. Preencher campos vazios antes do uso.
- Próxima ação do usuário: `git rm -- .env-example && git add -- .env.example`. O agente não executou remoção, staging ou commit; `.env-example` permanece intacto até esse comando.

## Atualização — erro de histórico ao iniciar

- Último relato: `npm run dev` falha por DB_HOST ausente em getHistoryPool. O caminho indica histórico habilitado com conexão padrão; isso independe da fonte API de tokens.
- Reprodução isolada confirmou: histórico false dispensa DB_HOST; true com conexão padrão exige DB_HOST. Não foi lido/alterado o `.env` real nem iniciado o programa operacional.
- Próxima ação de configuração: se não precisa de histórico DB, usuário define `REGISTRAR_HISTORICO_DB=false`; se precisa, mantém true e configura o banco. Não desabilitar persistência automaticamente.
- Estado Git observado: renomeação `.env-example -> .env.example` já preparada pelo usuário; preservar staging e demais mudanças.

## Atualização — manter histórico habilitado

- O usuário confirmou que o histórico PostgreSQL é necessário e deve continuar opcional. A configuração local já usa `REGISTRAR_HISTORICO_DB=true`, lê `tiny.empresas_tiny` e aponta as gravações para `tiny.transferencias_multiempresa_itens`. As quatro empresas usam tokens via API.
- Próxima ação operacional: preencher as variáveis `DB_*` da conexão padrão do histórico, que estão ausentes. O inventário de operações diretas está em `decisions.md` (HIST-001). A conexão real segue sem validação.

## Atualização — dependências do Chrome no servidor

- O relato mais recente chegou ao download da LT. O projeto agora identifica o Chrome gerenciado e preserva o motivo da falha de inicialização. Binário fixado recuperado no cache local. O teste real em página em branco falhou devido a bibliotecas do Ubuntu ausentes, começando por `libnspr4.so`.
- Próxima ação no KVM8: instalar as bibliotecas por apt com autenticação de administrador e verificar se o Chrome abre em página em branco. O agente não conseguiu autenticar `sudo` de forma não interativa. A compilação e os 37 testes locais passaram.

## Atualização — recusa de movimentações no Tiny

- O job chegou à transferência JP → LT e consultou produtos com sucesso. Os POSTs do anexo foram recusados com 403 e alguns 429. A correção local impede retentativas de POST em 403 e elimina o retorno vazio que liberava a segunda perna. Próxima ação operacional: conferir a permissão Incluir e editar no módulo Estoque dos aplicativos Olist das duas integrações. Sem escrita real ao validar a correção.

## Desktop Linux — Chrome não iniciava (`No usable sandbox`)

- Em 17/12/2026, na árvore local baseada em `0422c75`, o Chrome do cache do Puppeteer falhou antes de acessar o Tiny. Neste desktop, o `.env` passou a selecionar `/usr/bin/google-chrome-stable` via `PUPPETEER_EXECUTABLE_PATH`; o padrão dos outros ambientes não mudou.
- Verificação local com as opções do projeto, Puppeteer Extra e um contexto isolado: o Chrome 156 abriu uma página local e `chrome://sandbox` confirmou Seccomp-BPF ativo. Login, download e movimentação real não foram executados.
- Janela de diagnóstico: `PUPPETEER_HEADLESS=false` habilitado apenas no `.env` deste desktop; o lançamento e o log agora usam o valor efetivo. Antes, o log fixo indicava `false`, mas o lançamento usava `true`. Janela local verificada como `IsViewable` na sessão X11, com sandbox mantida; `npm test`: 86/86. O timeout de autenticação relatado continua sem causa confirmada; próxima verificação pelo operador em `SOMENTE_DOWNLOAD=true`.
- Modal de acessos simultâneos informado pelo operador: `TINY_CONFIRMAR_LIMITE_ACESSOS=true` autoriza o downloader a clicar uma vez no botão `login` do aviso reconhecido e aguardar o ERP. Padrão: não clicar. A autorização afeta as contas processadas nessa execução; salvar trabalhos nas sessões existentes antes de ativá-la. Build e 90/90 testes passaram em 17/12/2026 na árvore local baseada em `0422c75`, com o HTML do aviso em navegador isolado; sem login real ou movimentações. Pendente: homologação do download pelo operador.
- 17/12/2026 11:47 (UTC−3): restabelecido `PUPPETEER_HEADLESS=true` localmente. PASS: `npm run build` e Chrome sem janela com o módulo compilado em página local. Execução do operador `download-bE79zp` chegou aos cookies da LT, mas sem planilha final ou relatório na consulta. Produção NOT_RUN: `npm start` seleciona produção sem autorização automática do modal. Próximo passo: validar os downloads necessários com `npm run download` antes de movimentar estoque.
- 17/12/2026, 11:55 (UTC−3), base `0422c75` com alterações locais: o log de LT mostrou timeout seguido de novo login. `tinyPuppeteer.service.ts` mantém a sessão por empresa durante até três tentativas HTTPS de 120 s cada. `tests/downloadSession.test.mjs` reproduziu logins duplicados antes da mudança e passou após a correção, inclusive no esgotamento das tentativas. PASS: `npm test` (build e 91/91). NOT_RUN: download real com o novo prazo; validar via `npm run download` sem executar produção em paralelo.
- 17/12/2026 12:01 (UTC−3), desktop: PASS nos downloads requeridos da execução `download-NyIU9Y`, LT/JF/SC na primeira tentativa. Revalidação local de conteúdo e tamanho dos três XLS aprovada. Auditoria integral FAIL (`complete:false`, JP dispensada no fluxo de transferência, sem login web). Produção BLOCKED: revisar critério de auditoria, permissões de estoque (403 anterior), arquivos não versionados e homologação no destino conforme `docs/OPERACAO-SEGURA.md`. Nenhuma escrita no ERP nesta verificação.
- 17/12/2026 12:10, desktop, base `0422c75` + alterações locais: `production-QOWV38` falhou na leitura ESM após download. `sheet.service.ts` agora usa buffer do Node. `spreadsheetDownload.service.ts` e `downloadOnly.service.ts` informam contagem por linha com produto ou SKU antes dos filtros, separada de SKUs distintos. PASS: `npm test` 93/93, incluindo novos casos em spreadsheetDownload e downloadOnly; leitura e filtro locais nos três XLS: LT 5728, JF 5732, SC 4831. SC tem duas linhas sem SKU com saldo não zero. NOT_RUN: movimentações; antes de liberar, comparar a exportação do mesmo depósito e situação (`produtoSituacao=A`) com o catálogo e revisar as linhas de SC.
