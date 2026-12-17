# Operação segura e relatório da manutenção local

Data da validação: 17/12/2026. Máquina: DESKLINUXJP02.
Projeto: `/home/jau/Transf-Multiempresa`.

## Estado da entrega

**Correções implementadas e testes locais aprovados; homologação dos downloads reais bloqueada por autorização de sessão e credenciais ausentes. Não liberar produção ainda.**

Nenhuma movimentação de estoque, registro de transferência em banco ou notificação foi executada nesta manutenção. O fluxo normal de produção não foi iniciado. Não houve alteração no servidor nem push para o GitHub. O `.env` foi preservado e comparado byte a byte com o backup inicial.

Backup anterior às alterações, contendo também o `.env` (arquivo privado, não compartilhar):
`/home/jau/.hermes/backups/transf-multiempresa/20261217-105323/project-before.tar.gz`.

## Causas encontradas e correções

1. **Runtime divergente:** o terminal usava Node 26.12.1. Node 24.16.0 já estava instalado via nvm; build, typecheck, suíte e execução segura foram exercitados nele. Criado `.nvmrc` e alinhados tipos Node à versão 24. A documentação antiga citava Node 14, incompatível com a configuração atual.
2. **Puppeteer:** Chrome 140.0.7339.207 e recursos essenciais estão presentes no cache e iniciam. O projeto agora usa `headless: true`, override explícito validado, cache correspondente do Puppeteer e só então PATH. No computador local é necessário `PUPPETEER_NO_SANDBOX=true`. O padrão mantém sandbox, sem contornar automaticamente uma falha.
3. **Login frágil:** o seletor dependia de classes CSS geradas; foi observado ausente numa sessão e presente em outra. Substituído por `#username`, `#password` e botão semântico de submit. Esperas fixas foram substituídas por estados da página.
4. **Falso sucesso de SSO:** o Tiny muda a URL para a raiz do ERP antes de concluir autenticação. A página ainda tinha título de Login e, depois, abriu o modal de sessões simultâneas. O estado intermediário gerava HTTP 401 no relatório. Há teste de regressão com modal atrasado. O código agora bloqueia a confirmação destrutiva e não chama isso de autenticação concluída.
5. **Acoplamento inseguro:** o downloader importava `main`, que executava ao ser importado. Criado bootstrap que lê dotenv quiet e escolhe modo antes do import dinâmico. `main` não executa ao importar; acesso direto ao entrypoint antigo é recusado antes da configuração.
6. **Modo obrigatório de teste:** `SOMENTE_DOWNLOAD=true` tem fluxo separado, trava irreversível e guardas de API, banco, tokens e notificações. Não filtra produtos, calcula transferências ou chama `transfEstoque`. `DEBUG_SKU` continua sendo filtro de produção, não substitui esse modo. Valores diferentes de `true`, `false` ou variável ausente são recusados.
7. **Download:** HTTPS validado, GET, allowlist Tiny/Olist, máximo de três redirects; bloqueio de downgrade, origem externa e URL de autenticação. Cookies são selecionados por domínio, caminho, validade e HTTPS; não são encaminhados após troca de origem. Logs não incluem seus valores.
8. **Conteúdo:** não basta HTTP 200 ou extensão XLS. Validação exige XLS binário, XLSX reconhecido ou exportação HTML com tabela e esquema de inventário. Rejeita login/HTML ativo, CSV disfarçado, ZIP/ODS, XLSX truncado, estoque não finito e ausência de SKU utilizável.
9. **Arquivos:** retirada limpeza automática de planilhas antigas. Cada execução usa pasta própria; temporários privados são validados antes de rename. Falha não substitui o arquivo anterior. A entrada legada de automação delega à mesma implementação validada.
10. **Diagnóstico:** status HTTP, MIME, tamanho declarado/recebido, tipo detectado, destino, tentativa e motivo original sanitizado. Relatório por empresa continua após falha individual. Nenhum objeto Axios completo, senha, token ou conteúdo do `.env` é serializado.

## Verificações executadas

| Verificação | Resultado |
|---|---|
| `npm run build` sob Node 24.16.0 | Aprovado |
| `npm run typecheck` sob Node 24.16.0 | Aprovado |
| `npm test` sob Node 24.16.0 | 85 testes aprovados, zero falhas |
| `git diff --check` | Aprovado |
| `npm ls --depth=0` | Árvore resolvida, sem dependências ausentes |
| Chrome via Puppeteer Extra + Stealth | Chrome/140.0.7339.207 iniciado |
| Tiny sem autenticação | HTTP 200 na página accounts.tiny.com.br |
| `.env` contra backup | Idêntico byte a byte |

Os testes usam fixtures locais e interceptações para validar login, sessões tardias, HTTP 200/redirects/erros, TLS, streams truncados, limites, sanitização e proteção dos arquivos. Os testes de isolamento interceptam importações e transportes: não são transferências reais.

### Execução real por empresa

Relatório final lido e conferido:
`data/runs/download-aWxRrx/download-report.json`.
Executado de 14:20:51 a 14:21:27 UTC (11:20:51 a 11:21:27, UTC−03).

| Empresa | Resultado real |
|---|---|
| JP, master | Sem usuário e senha web. Inventário não é necessário ao fluxo normal existente, mas não foi baixado nem marcado como sucesso. |
| LT | Bloqueada pela confirmação de sessão ativa; nenhuma sessão anterior foi encerrada. |
| JF | Bloqueada pela confirmação de sessão ativa; nenhuma sessão anterior foi encerrada. |
| SC | Bloqueada pela confirmação de sessão ativa; nenhuma sessão anterior foi encerrada. |

Nenhuma planilha real foi validada com sucesso. O processo terminou de forma controlada, código **1**, e `complete: false`. Código 0 é reservado para todas as empresas habilitadas baixadas e validadas. Isso inclui a master quando suas credenciais web forem configuradas. O relatório não confunde ausência de credenciais com download concluído.

Na primeira execução, a captura prematura da sessão retornou HTTP 401 nas três filiais; o arquivo de histórico dessa tentativa permanece em `data/runs/download-hcKfBo/download-report.json`. A investigação posterior mostrou em LT a mensagem: limite de dois acessos simultâneos por usuário; continuar encerra acessos mais antigos e pode perder dados não salvos. A execução final reconheceu o bloqueio nas três filiais e interrompeu a tentativa de cada uma antes do download, sem repetir login para esse erro.

**Decisão pendente:** liberar acessos/usar usuários dedicados, ou autorizar explicitamente a substituição das sessões antigas de LT/JF/SC. Foi solicitada decisão, mas não houve resposta. Portanto, não foi aceita nenhuma substituição de sessão.

## Comandos

No computador local, com nvm:

```bash
cd /home/jau/Transf-Multiempresa
source "$HOME/.nvm/nvm.sh"
nvm use
npm run build
npm run typecheck
npm test
```

### Modo seguro — comando manual

```bash
SOMENTE_DOWNLOAD=true PUPPETEER_NO_SANDBOX=true node build/bootstrap.js
```

Equivalente pelo npm:

```bash
SOMENTE_DOWNLOAD=true PUPPETEER_NO_SANDBOX=true npm start
# ou
PUPPETEER_NO_SANDBOX=true npm run download
```

### Diagnóstico Chrome sem credenciais

```bash
PUPPETEER_NO_SANDBOX=true npm run smoke:chrome
```

### Modo normal — NÃO executado nesta manutenção

**Pode movimentar estoque e gravar histórico. Não usar até homologação e autorização.**

```bash
SOMENTE_DOWNLOAD=false PUPPETEER_NO_SANDBOX=true node build/bootstrap.js
```

A variável ausente mantém o comportamento normal por compatibilidade; por isso, sempre informe `SOMENTE_DOWNLOAD=true` durante testes. Não execute `build/main.js` diretamente.

## Dependências e limites remanescentes

Atualizados lockfile e dependências compatíveis: Axios 1.22.0, SheetJS 0.20.3 pela distribuição oficial, tipos Node 24 e transitivas. Puppeteer/core permanecem fixados em 24.22.3 para manter correspondência com o Chrome instalado. O lockfile mantém integridade do tarball SheetJS.

A auditoria após atualização ainda reporta **15 vulnerabilidades: 10 altas, 5 moderadas, nenhuma crítica**, concentradas na árvore Puppeteer/Stealth. Não foi usado `npm audit fix --force` nem upgrade major sem validar compatibilidade. Portanto, esta entrega **não declara a árvore de dependências livre de vulnerabilidades**. Planejar atualização conjunta de navegador/Puppeteer e avaliar Stealth em homologação antes de produção.

Limites do downloader: 30 segundos totais por requisição encadeada/tentativa, 25 MiB por arquivo e 100 MiB de expansão XLSX declarada. Até três ciclos para falhas recuperáveis; erro que exige intervenção manual não é repetido. Relatórios legitimamente maiores/lentos ou inventários vazios serão recusados e exigem ajuste fundamentado por evidência. O parser é síncrono: verifica prazo antes/depois, mas não interrompe CPU no meio do parsing. Respostas comprimidas são recusadas (requisição solicita identity).

Desabilitar sandbox reduz o isolamento do Chrome. Executar como usuário sem privilégios; não navegar para destinos arbitrários com essa configuração. O diagnóstico de sessão é somente leitura e nunca confirma desconexão de terceiros.

## Passagem posterior para produção

1. Resolver o bloqueio de sessões sem interromper operadores inadvertidamente e configurar localmente credenciais web da master se a auditoria precisar abranger todas as habilitadas. Nunca enviar senhas pelo chat.
2. Reexecutar o modo seguro e exigir arquivos reais validados e relatório completo antes de liberar qualquer movimentação.
3. Resolver/aceitar formalmente os riscos de dependências e sandbox; validar atualização de navegador/Puppeteer num ambiente separado.
4. Revisar o diff, executar `npm ci`, build, typecheck e suíte com Node 24 no destino de homologação. Não copiar `.env`, backups ou planilhas para o repositório.
5. Fazer backup da versão no servidor e manter sua configuração de produção intacta. Implantar somente depois de autorização específica; nenhuma implantação foi feita aqui.
6. Primeiro executar o modo seguro no servidor. Só então, em janela autorizada e com acompanhamento, habilitar `SOMENTE_DOWNLOAD=false`. Testes locais não comprovam transferências reais corretas.

## Arquivos da alteração

Configuração/documentação:
`.env.example`, `.nvmrc`, `package.json`, `package-lock.json`, `README.md`, `docs/OPERACAO-SEGURA.md`.

Entradas:
`src/bootstrap.ts`, `src/main.ts`, `src/automations/puppeteer-api.ts`.

Serviços de download e segurança:
`src/services/browserConfig.service.ts`, `tinyLogin.service.ts`, `tinyPuppeteer.service.ts`, `spreadsheetHttp.service.ts`, `spreadsheetDownload.service.ts`, `downloadDiagnostics.service.ts`, `downloadOnly.service.ts`, `safety.service.ts`.

Guardas adicionais:
`src/config/historyDb.config.ts`, `src/services/database.service.ts`, `sendMessage.service.ts`, `tinyApi.service.ts`, `tokenProvider.service.ts`, `transferenciasDb.service.ts`.

Testes/diagnósticos:
`tests/browserConfig.test.mjs`, `downloadOnly.test.mjs`, `downloaderIsolation.test.mjs`, `spreadsheetDownload.test.mjs`, `spreadsheetHttp.test.mjs`, `tinyLogin.test.mjs`, `probeChrome.mjs`, `probeTinySession.mjs`.
