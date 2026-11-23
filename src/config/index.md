# `config/index.js`

Este módulo é central para a configuração e validação do ambiente da aplicação. Ele lê as variáveis do arquivo `.env`, verifica se todas as informações necessárias estão presentes e estrutura os dados das empresas para uso em outros módulos.

## Funcionalidades Principais

O módulo `config/index.js` oferece três funcionalidades principais para gerenciar a configuração do ambiente. Primeiramente, a função **`logEnvVariables()`** é responsável por validar a presença de variáveis de ambiente obrigatórias, como credenciais do banco de dados e a lista de empresas ativas (`ACTIVE_COMPANIES`). Ela itera sobre cada empresa definida em `ACTIVE_COMPANIES`, verificando se todas as variáveis específicas da empresa (como `_NOME`, `_TOKEN_SOURCE`, `_USER_TINY`, `_PASS_TINY`) estão preenchidas. Uma validação crucial é garantir que exatamente uma empresa seja designada como `_IS_MASTER`. Esta função testa a conexão com o banco de tokens usando `conectarAoBanco` somente se alguma empresa ativa usar a fonte `db`; falhas de validação impedem o início do fluxo. O histórico tem configuração independente.

Em segundo lugar, a função **`definirEmpresas()`** lê a lista de empresas ativas do `.env`. Para cada empresa, ela cria um objeto contendo todas as suas informações de configuração, como nome, credenciais, token e ID do depósito. Esta função retorna um array de objetos, onde cada objeto representa uma empresa configurada, e este array é utilizado globalmente na aplicação através da variável `listaEmpresasDefinidas` em `main.js`.

Por fim, a função **`semDepositosEnv()`** é invocada quando a validação em `logEnvVariables` detecta que o `_ID_DEPOSITO` de alguma empresa não foi preenchido no `.env`. Sua finalidade é buscar todos os depósitos disponíveis para cada empresa utilizando `getEstoqueProdTiny` e exibir uma tabela no console com os IDs e nomes dos depósitos. Isso permite que o usuário copie o ID correto para o arquivo `.env`, após o que o script é encerrado.

## Variáveis de Ambiente (`.env`)

Este módulo depende de uma configuração detalhada no arquivo `.env`. A estrutura esperada é a seguinte:

### Configuração do Banco de Dados

| Variável | Descrição |
| :------- | :-------- |
| `DB_HOST` | O endereço do host do seu banco de dados PostgreSQL. |
| `DB_PORT` | A porta do seu banco de dados PostgreSQL. |
| `DB_USER` | O nome de usuário para acessar o banco de dados. |
| `DB_PASSWORD` | A senha para acessar o banco de dados. |
| `DB_DATABASE` | O nome do banco de dados a ser utilizado. |
| `DB_SSL` | Defina como `true` ou `false` para habilitar ou desabilitar a conexão SSL. |

### Configuração de Empresas Ativas

| Variável | Descrição |
| :--------------- | :-------- |
| `ACTIVE_COMPANIES` | Uma lista de siglas de empresas separadas por vírgula (ex: `JP,LT,JF`). |

### Configuração por Empresa (Substitua `EMPRESA` pela sigla da empresa)

| Variável | Obrigatório | Descrição |
| :------------------- | :----------: | :-------- |
| `EMPRESA_NOME` | Sim | O nome completo da empresa para identificação nos logs. |
| `EMPRESA_IS_MASTER` | Sim | Defina como `true` para a empresa principal e `false` para as filiais. **Deve haver exatamente uma empresa master.** |
| `EMPRESA_TOKEN_SOURCE` | Sim | Define a origem do token da API. Use `api` para obter do JP Token Manager, `db` para buscar no banco ou `env` para ler diretamente do `.env`. |
| `EMPRESA_TOKEN_QUERY` | Se `_TOKEN_SOURCE` for `db` | A query SQL que retorna o token de acesso da API para a empresa. |
| `EMPRESA_TOKEN` | Se `_TOKEN_SOURCE` for `env` | O token de acesso da API para a empresa. |
| `EMPRESA_ID_DEPOSITO` | Não | O ID do depósito do Tiny ERP. Se não for fornecido, o script listará todos os depósitos disponíveis e encerrará para que você possa preencher. |
| `EMPRESA_USER_TINY` | Para filiais | O nome de usuário para login no Tiny ERP. Necessário para baixar a planilha de inventário. |
| `EMPRESA_PASS_TINY` | Para filiais | A senha para login no Tiny ERP. |

## Como Depurar

Para depurar este módulo, é fundamental observar as **mensagens de erro** no console. Se o script for encerrado, a mensagem de erro será específica, indicando qual variável está faltando ou configurada incorretamente no `.env`. A **validação da empresa master** é crítica: se houver mais de uma ou nenhuma empresa master configurada, o script informará o erro e será encerrado. Por fim, a função `logEnvVariables` testa a **conexão com o banco de dados** no início; se a conexão falhar, o script não prosseguirá, e a causa da falha deverá ser investigada nas configurações do banco de dados no `.env`.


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
