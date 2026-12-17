<p align="center">
  <a href="https://wakatime.com/badge/user/db4a2800-e564-4201-9406-b98e170a6764/project/793e5664-f479-4e1d-be8c-f987943458a1">
    <img src="https://wakatime.com/badge/user/db4a2800-e564-4201-9406-b98e170a6764/project/793e5664-f479-4e1d-be8c-f987943458a1.svg?style=for-the-badge&label=Tempo&logo=wakatime&color=blueviolet" alt="WakaTime">
  </a>
  <img src="https://img.shields.io/badge/status-active-success?style=for-the-badge" alt="Status">
  <img src="https://img.shields.io/badge/license-MIT-green?style=for-the-badge" alt="License">
</p>

# Transferência de Estoque Multiempresas para Tiny ERP

Este script automatiza a sincronização de estoque entre múltiplas empresas no Tiny ERP. A principal funcionalidade é centralizar o estoque em uma empresa "master" e espelhar esse estoque para as empresas "filiais". Ele lê o estoque das filiais a partir de planilhas de inventário, compara com o da master e realiza as transferências necessárias via API do Tiny.

## Funcionalidades

-   **Sincronização de Estoque:** Transfere o estoque de produtos entre uma empresa principal (master) e múltiplas empresas filiais.
-   **Automação com Puppeteer:** Faz o login no Tiny ERP e baixa as planilhas de inventário de forma automática.
-   **Validação de Ambiente:** Verifica se todas as variáveis de ambiente necessárias estão configuradas corretamente antes de executar.
-   **Tratamento de Erros:** Lida com erros comuns de API, como tokens expirados e limites de requisição, com um sistema de retentativas.
-   **Configuração Flexível:** Permite adicionar novas empresas facilmente através do arquivo de configuração `.env`.

## Pré-requisitos

-   Node.js 24 LTS (use `nvm use` com o `.nvmrc` do projeto; versões anteriores a 24 não são suportadas por esta configuração)
-   NPM (geralmente instalado com o Node.js)

## Instalação

1.  Clone este repositório para a sua máquina local.
2.  Navegue até o diretório do projeto:

    ```bash
    cd Transferencia-Estoque-Multiempresas-Tiny
    ```

3.  Instale as dependências do projeto:

    ```bash
    npm install
    ```

## Configuração do `.env`

Antes de executar o script, você precisa criar e configurar o arquivo `.env` na raiz do projeto. Este arquivo contém todas as informações sensíveis e de configuração necessárias para o funcionamento do script. Use o arquivo `.env.example` como base.

O script encerrará a execução e avisará qual informação está faltando caso alguma variável obrigatória não seja preenchida.

### Variáveis de Ambiente

| Variável | Obrigatório | Descrição |
| --- | :---: | --- |
| `DB_HOST` | Fonte `db` ou histórico padrão | O endereço do host do seu banco de dados PostgreSQL. |
| `DB_PORT` | Fonte `db` ou histórico padrão | A porta do seu banco de dados PostgreSQL. |
| `DB_USER` | Fonte `db` ou histórico padrão | O nome de usuário para acessar o banco de dados. |
| `DB_PASSWORD` | Fonte `db` ou histórico padrão | A senha para acessar o banco de dados. |
| `DB_DATABASE` | Fonte `db` ou histórico padrão | O nome do banco de dados a ser utilizado. |
| `DB_SSL` | Fonte `db` | Defina como `true` ou `false` para habilitar ou desabilitar a conexão SSL. |
| `ACTIVE_COMPANIES` | Sim | Uma lista de siglas de empresas separadas por vírgula (ex: `JP,LT,JF`). |
| `DEBUG_SKU` | Não | Restringe movimentações aos SKUs informados, preservando download e validações. Aceita `JP1234` ou `JP1234,JP4321`. |

### Configuração por Empresa

Para cada sigla de empresa listada em `ACTIVE_COMPANIES`, você deve adicionar um bloco de configuração correspondente. Substitua `EMPRESA` pela sigla da empresa (ex: `JP`, `LT`).

| Variável | Obrigatório | Descrição |
| --- | :---: | --- |
| `EMPRESA_NOME` | Sim | O nome completo da empresa para identificação nos logs. |
| `EMPRESA_IS_MASTER` | Sim | Defina como `true` para a empresa principal e `false` para as filiais. **Deve haver exatamente uma empresa master.** |
| `EMPRESA_TOKEN_SOURCE` | Sim | Define a origem do token da API. Use `api` para obter do JP Token Manager, `db` para buscar no banco ou `env` para ler diretamente do `.env`. |
| `EMPRESA_TOKEN_QUERY` | Se `_TOKEN_SOURCE` for `db` | A query SQL que retorna o token de acesso da API para a empresa. |
| `EMPRESA_TOKEN` | Se `_TOKEN_SOURCE` for `env` | O token de acesso da API para a empresa. |
| `EMPRESA_ID_DEPOSITO` | Não | O ID do depósito do Tiny ERP. Se não for fornecido, o script listará todos os depósitos disponíveis e encerrará para que você possa preencher. |
| `EMPRESA_USER_TINY` | Para filiais | O nome de usuário para login no Tiny ERP. Necessário para baixar a planilha de inventário. |
| `EMPRESA_PASS_TINY` | Para filiais | A senha para login no Tiny ERP. |


## Integração opcional: EvolutionAPI (WhatsApp)

> **Resumo:** Quando habilitada, a integração permite enviar mensagens de texto de notificação/erro via WhatsApp usando a EvolutionAPI (instância própria). É **opcional** e fica **desligada por padrão**.

### Como habilitar/desabilitar
- **Desligado (padrão):** `ACTIVE_TELS=NONE` e mantenha as variáveis da EvolutionAPI comentadas no `.env`.
- **Ligado:** defina `ACTIVE_TELS` com os rótulos de telefones (ex.: `TEL1,TEL2`) e preencha as variáveis da EvolutionAPI.

### Variáveis de ambiente (EvolutionAPI)

| Variável        | Obrigatório | Exemplo                           | Descrição |
|-----------------|:----------:|-----------------------------------|-----------|
| `ACTIVE_TELS`   |   Sim¹     | `NONE` \| `TEL1,TEL2`             | Lista de rótulos de telefones de emergência. Use `NONE` para manter desligado. |
| `EVO_BASE_URL`  |   Sim²     | `https://api.seudominio.com.br`   | Base URL da EvolutionAPI. |
| `EVO_API_KEY`   |   Sim²     | `xxxxxxxxxxxxxxxx`                | Chave de API (header `apikey`). |
| `INSTANCE_WAPI` |   Sim²     | `MinhaInstancia`                  | Nome da instância EvolutionAPI. |
| `TEL?_TEL`      |   Sim²     | `5511999999999`                   | Telefones cadastrados, somente dígitos (E.164-like). Ex.: `TEL1_TEL`, `TEL2_TEL`, etc. |

> ¹ Se `ACTIVE_TELS=NONE`, a integração permanece **desligada**.  
> ² Obrigatórias **somente se** `ACTIVE_TELS` **não** for `NONE`.

**Boas práticas para o `.env`:**
- Mantenha `ACTIVE_TELS=NONE` quando não quiser notificar via WhatsApp.
- Ao habilitar, defina **apenas** os rótulos que realmente serão usados (ex.: `TEL1,TEL2`) e crie as respectivas chaves `TEL1_TEL`, `TEL2_TEL`, etc.

### Comportamento de validação

Durante o bootstrap, o script:
1. Lê `ACTIVE_TELS`.  
   - Se `NONE` → a integração **não é utilizada** (nenhum envio).  
   - Se lista (`TEL1,TEL2, ...`) → verifica:
     - `EVO_BASE_URL`, `EVO_API_KEY`, `INSTANCE_WAPI` **preenchidos**;
     - Para cada rótulo em `ACTIVE_TELS`, deve existir `${RÓTULO}_TEL` no `.env`.  
2. Em caso de falta de variáveis obrigatórias, o script **registra o erro** claramente no console e **encerra** a execução para evitar comportamento parcial.

> **Observação:** Se você deseja seguir executando mesmo sem WhatsApp, mantenha `ACTIVE_TELS=NONE`.

### Uso programático (exemplo de envio)

```ts
import axios from "axios";

const EVO_BASE_URL = process.env.EVO_BASE_URL || "";
const EVO_API_KEY  = (process.env.EVO_API_KEY || "").trim();
const api = axios.create({
  baseURL: EVO_BASE_URL,
  headers: { apikey: EVO_API_KEY }, // EvolutionAPI usa header "apikey" (minúsculo)
  timeout: 10000
});

// Sanitiza número (E.164-like: somente dígitos, exige DDI+DDD)
function sanitizeNumber(input: string | number): string {
  const digits = String(input ?? "").replace(/\D/g, "");
  if (digits.length < 10) throw new Error(\`Número inválido: "\${input}"\`);
  return digits;
}

// Retry simples com backoff exponencial
async function withRetry<T>(fn: () => Promise<T>, { retries = 3, baseDelayMs = 400 } = {}): Promise<T> {
  let attempt = 0, lastErr: any;
  while (attempt <= retries) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const status = err?.response?.status;
      const retryable = err.code === "ECONNABORTED" || err.code === "ENOTFOUND" || err.code === "ECONNRESET" ||
                        (typeof status === "number" && status >= 500 && status < 600) || status === 429;
      if (!retryable || attempt === retries) break;
      const delay = Math.round(baseDelayMs * 2 ** attempt + Math.random() * 100);
      await new Promise(r => setTimeout(r, delay));
      attempt++;
    }
  }
  throw lastErr;
}

/** Envia texto via EvolutionAPI */
export async function sendMessage({
  number,
  text,
  instance = process.env.INSTANCE_WAPI || "default",
  linkPreview = false,
  idempotencyKey
}: {
  number: string | number;
  text: string;
  instance?: string;
  linkPreview?: boolean;
  idempotencyKey?: string;
}) {
  const to = sanitizeNumber(number);
  const body = { number: to, text: String(text ?? ""), linkPreview: Boolean(linkPreview) };
  if (!body.text.trim()) throw new Error("Texto vazio.");

  const headers: Record<string, string> = {};
  if (idempotencyKey) headers["x-idempotency-key"] = String(idempotencyKey);

  const resp = await withRetry(() => api.post(\`/message/sendText/\${encodeURIComponent(instance)}\`, body, { headers }));
  return resp.data; // messageId, status, etc (conforme EvolutionAPI)
}
```

### Exemplos de uso

- **Enviar mensagem simples** (em código):
  ```ts
  await sendMessage({ number: "5511999999999", text: "Olá! Integração EvolutionAPI ativa." });
  ```

- **Padrão de logs recomendado** (JSON Lines, sem segredos):
  - Sucesso: registra `to`, `instance`, `http_status`, `message_status`, `message_id`, `elapsed_ms`.
  - Erro: registra `to`, `instance`, `http_status`, `code`, `elapsed_ms`, `response` (sanitizado).

### Limites, segurança e operação

- **Headers sensíveis** nunca devem ser logados.
- Rotacione `EVO_API_KEY` periodicamente.
- Use `idempotencyKey` quando o backend suportar, para evitar duplicidades.
- Em **429/5xx/timeouts**, o cliente aplica retry com backoff exponencial.
- Timeout padrão das requests: **10s** (ajustável no `axios.create`).

### Troubleshooting

- **\`Erro: defina EVO_BASE_URL/EVO_API_KEY/INSTANCE_WAPI\`**  
  → Preencha as variáveis quando `ACTIVE_TELS` **não** for `NONE`.

- **\`Erro: \${TEL}_TEL ausente\`**  
  → Para cada rótulo listado em `ACTIVE_TELS` crie a variável correspondente no `.env`.

- **\`HTTP 401/403\`**  
  → Verifique a validade de `EVO_API_KEY` e permissões da instância.

- **\`HTTP 429\` (rate limit)**  
  → Aumente espaçamento entre envios ou implemente filas/limitação.

- **Número inválido**  
  → Use apenas dígitos com DDI+DDD (mín. 10 dígitos). Ex.: `5511999999999`.


## Como Executar o Script

**Primeiro teste somente downloads. `DEBUG_SKU` não é modo seguro.**

```bash
nvm use
npm ci
npm run build
npm run typecheck
npm test
SOMENTE_DOWNLOAD=true npm start
```

No Linux que exige desabilitar o sandbox (como o DESKLINUXJP02 validado nesta manutenção):

```bash
SOMENTE_DOWNLOAD=true PUPPETEER_NO_SANDBOX=true npm start
```

O sandbox permanece habilitado por padrão. Não desabilite em outros ambientes sem necessidade. Nunca execute o Chrome como root. O navegador é localizado por `PUPPETEER_EXECUTABLE_PATH` explícito, cache gerenciado correspondente à versão do Puppeteer e, por último, `PATH`. Não é preciso inserir caminhos específicos deste computador no código.

O bootstrap carrega `.env` antes dos módulos e decide o modo antes de importar a automação de produção. Em `SOMENTE_DOWNLOAD=true` são executadas apenas validações de download, login, download, validação de conteúdo e relatório local. Não são necessários tokens API, PostgreSQL ou WhatsApp. Erros individuais são registrados e as demais empresas continuam; falhas não viram sucesso. Não há processamento de produtos, cálculo de transferências, `transfEstoque`, histórico de transferências ou notificações nesse ramo. As planilhas são preservadas por execução; downloads inválidos não substituem arquivos anteriores.

Master sem credenciais web é identificada no relatório como não necessária ao fluxo existente, não como download bem-sucedido. Configure suas credenciais localmente se desejar também validar seu inventário. MFA e CAPTCHA exigem intervenção manual. Por padrão, a automação não substitui sessões ativas. Se os usuários já salvaram o trabalho e você autoriza encerrar os acessos mais antigos das contas processadas, execute `TINY_CONFIRMAR_LIMITE_ACESSOS=true SOMENTE_DOWNLOAD=true npm run dev`. O programa confirma apenas o botão **login** no aviso de limite de acessos simultâneos e aguarda a entrada no ERP. O modo somente download não impede o encerramento de sessões pelo Tiny.

**Modo normal — pode movimentar estoque; executar apenas após homologação e autorização:**

```bash
SOMENTE_DOWNLOAD=false npm start
```

Consulte `docs/OPERACAO-SEGURA.md` para instalação, limites, evidências e passagem posterior para produção.

## Estrutura do Projeto

```
/Transferencia-Estoque-Multiempresas-Tiny
|-- /src
|   |-- /automations
|   |   |-- puppeteer-api.js  # Automação de login e download de planilhas
|   |-- /config
|   |   |-- index.js          # Validação e configuração do ambiente
|   |-- /services
|   |   |-- database.service.js # Conexão e queries com o banco de dados
|   |   |-- session.service.js  # Gerenciamento de tokens de acesso
|   |   |-- sheet.service.js    # Leitura e filtragem de planilhas
|   |   |-- tinyApi.service.js  # Interação com a API do Tiny ERP
|   |-- main.js               # Ponto de entrada e orquestração do script
|-- .env                      # Arquivo de configuração (NÃO versionar)
|-- package.json
|-- README.md
```

## Depuração

-   **Logs no Console:** O script fornece logs detalhados sobre cada etapa do processo. Verifique o console para identificar onde um problema pode ter ocorrido.
-   **Validação do `.env`:** Se o script encerrar no início, verifique as mensagens de erro. Elas indicarão exatamente qual variável de ambiente está faltando ou configurada incorretamente.
-   **Navegador do Puppeteer:** Se faltar Chrome/Chromium, instale a versão usada pelo projeto com `npx puppeteer browsers install chrome`. O script procura o navegador configurado em `PUPPETEER_EXECUTABLE_PATH`, depois a instalação do sistema e o cache do Puppeteer.
-   **Acompanhar o login em uma janela:** em uma sessão gráfica, execute `PUPPETEER_HEADLESS=false SOMENTE_DOWNLOAD=true npm run dev`. Para manter a janela nas próximas execuções, defina `PUPPETEER_HEADLESS=false` no `.env`. O padrão sem configuração é `true` (sem janela). Reinicie a execução após alterar o `.env`; isso não muda a sandbox nem o prazo de autenticação.
-   **Erros da API Tiny:** Erros de API são capturados e detalhados no console, incluindo o status da resposta e a mensagem de erro, o que ajuda a diagnosticar problemas de comunicação com o Tiny ERP.


## Tokens via JP Token Manager

Selecione a fonte por empresa no `.env`. O novo valor `api` consulta o gerenciador com uma chave fixa de autenticação e recebe o token Tiny atual. A chave do gerenciador é diferente do token Tiny. As fontes `db` e `env` continuam disponíveis, inclusive em configuração mista.

```dotenv
JP_BASE_URL=https://jp-token-manager-api.jaupesca.com.br
JP_API_KEY=SUA_CHAVE_FIXA_DO_GERENCIADOR
JP_TOKEN_SOURCE=api
JP_JP_INTEGRATION_ID=11111111-1111-4111-8111-111111111111
SC_TOKEN_SOURCE=api
SC_JP_INTEGRATION_ID=22222222-2222-4222-8222-222222222222
```

Os UUIDs acima são fictícios. Substitua pelos IDs de integrações Tiny retornados por `GET /api/v1/integrations`; confira empresa, provedor e ambiente. A sigla antes de `_JP_INTEGRATION_ID` deve coincidir com `ACTIVE_COMPANIES`. Por exemplo, `JP_JP_INTEGRATION_ID` é a integração do gerenciador para a empresa de sigla `JP`. Não há seleção automática por nome.

Para listar os IDs, com `JP_BASE_URL` e `JP_API_KEY` já exportados no terminal:

```bash
curl --fail-with-body -H "Authorization: Bearer $JP_API_KEY" "$JP_BASE_URL/api/v1/integrations"
```

A chave precisa de `integrations:read` para a listagem e `tokens:read` para a leitura usada pelo script. O script faz `GET /api/v1/integrations/{id}/access-token` com `Authorization: Bearer <JP_API_KEY>`, mantém o token recebido apenas em memória e atualiza o cache da empresa quando a API Tiny solicita revalidação. Os diagnósticos de transferência informam a fonte `api`, sem incluir a chave ou o token.

`JP_BASE_URL` é opcional, usa o endereço público acima por padrão e aceita somente origem HTTPS, sem caminho, credenciais ou parâmetros. As chamadas têm timeout de 10 segundos e não seguem redirecionamentos. Em HTTP 429, há no máximo uma retentativa, somente se `Retry-After` informar espera válida de até 30 segundos. Esperas maiores, falhas de rede, demais erros HTTP e respostas inválidas interrompem a leitura com erro sanitizado; não há fallback automático para outra fonte.

HTTP 409 exige verificar a integração e renovar/reautorizar pelo gerenciador antes de executar novamente. Esta implementação apenas lê tokens e não chama o POST de refresh; não requer `tokens:refresh`. Um 403 do provedor Tiny mantém a releitura já existente, mas não dispara renovação de OAuth.

Com todas as empresas em `api` ou `env` e `REGISTRAR_HISTORICO_DB=false`, o bootstrap não exige nem testa conexão com PostgreSQL. Se alguma empresa usar `db`, as variáveis `DB_*` e a consulta `*_TOKEN_QUERY` continuam necessárias. O histórico, quando habilitado, continua usando sua configuração independente em `src/config/historyDb.config.ts`.

Troque `EMPRESA_TOKEN_SOURCE` e reinicie o processo para alterar a fonte. Para `db`, preencha `EMPRESA_TOKEN_QUERY`; para `env`, preencha `EMPRESA_TOKEN`. A fonte `api` não substitui o usuário/senha Tiny das filiais usados pelo download de inventário.
