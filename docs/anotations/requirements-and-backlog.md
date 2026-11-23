# Requisitos e backlog

## Em investigação

- Confirmar por que o download automatizado do inventário de uma filial pode divergir da mesma URL aberta manualmente.
- Preservar bloqueio de transferências enquanto o inventário não tiver saldo confiável.
- Pendente de decisão: inventário com todas as quantidades zero deve apenas alertar ou sempre abortar para esta filial?
- Corrigir o risco de transferência parcial: a saída pode ser confirmada antes de a entrada falhar; origem: log do usuário em 2026-09-22.
- Concluído: em erros de transferência, registrar diagnóstico sanitizado por SKU: origem dos IDs, requisições realizadas e respostas resumidas, sem tokens/cookies/senhas; origem: solicitação do usuário em 2026-09-22.

## Concluído

- Garantir uma sessão de browser isolada e sem dados de autenticação persistidos para cada login/download de filial, por solicitação do usuário em 2026-09-21.
- Quando um inventário válido tiver todos os saldos zerados, não bloquear o job; emitir alerta profissional nos logs sobre possível inconsistência, por solicitação do usuário em 2026-09-21.

## Concluído anteriormente

- Validação e retentativas de download de planilhas.
- `DEBUG_SKU` para limitar movimentações a SKUs explicitamente configurados.

## TOK-001 — 2026-11-18 — Fonte de tokens via JP Token Manager

- Origem: pedido explícito do usuário e documentação anexada `e4eec57a-7386-40d6-9091-97a4be3a3754/Texto colado.txt`.
- Objetivo: substituir a consulta SQL de tokens por consulta autenticada ao gerenciador, com seleção reversível no `.env` por empresa.
- Escopo: acrescentar `api` às fontes `db|env`, chave fixa Bearer global, ID explícito de integração por empresa, leitura de `access_token`, cache e revalidação da empresa correta, configuração e erros sanitizados.
- Critérios: fonte API não executa SQL de token nem exige conexão DB de tokens; fontes anteriores continuam selecionáveis; requisição usa caminho/ID e cabeçalho documentados; falhas não expõem credenciais; testes locais cobrem sucesso, falha e revalidação/cache por empresa.
- Histórico em banco continua independente e opcional; a mudança não elimina o banco quando o histórico estiver habilitado.
- Exclusões: alterar o `.env` real, selecionar integrações por semelhança de nome, executar transferências, login ou API real sem credenciais/configuração fornecidas no canal adequado.
- Estado: CONCLUÍDO na implementação e validação locais; `npm test` aprovou 37 testes (20 novos de tokens). Integração real ainda NÃO EXECUTADA; requer configuração de chave/IDs no ambiente operacional.
