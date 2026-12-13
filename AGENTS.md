# AGENTS

Este repositorio possui documentacao operacional obrigatoria para tarefas em areas criticas. Agentes e assistentes devem usar essa documentacao antes de propor ou aplicar mudancas.

## Ordem de leitura padrao

1. [docs/ai/START_HERE.md](docs/ai/START_HERE.md)
2. [docs/REPOSITORY_GUIDE.md](docs/REPOSITORY_GUIDE.md)
3. [docs/README.md](docs/README.md)
4. [docs/TESTING.md](docs/TESTING.md)

## Leitura obrigatoria por tipo de mudanca

A consulta continua obrigatoria, mas e por secao: os catalogos abaixo marcados com (*) sao grandes (40 a 110 KB). Neles, liste os titulos (`grep -n "^#" <arquivo>`) ou busque pelo nome da tabela, function, rota, tela ou arquivo afetado e leia as secoes encontradas, em vez do documento inteiro. Leia por completo os documentos curtos.

- Banco de dados e migrations:
  - [docs/database/SCHEMA_OVERVIEW.md](docs/database/SCHEMA_OVERVIEW.md)
  - [docs/database/TABLE_CATALOG.md](docs/database/TABLE_CATALOG.md) (*): secao de cada tabela afetada
  - [docs/database/DATA_LINEAGE.md](docs/database/DATA_LINEAGE.md) (*): fluxos que tocam essas tabelas

- Importacoes por CSV, XLSX e PDF:
  - [docs/data-import/README.md](docs/data-import/README.md)
  - [docs/data-import/PIPELINE_MATRIX.md](docs/data-import/PIPELINE_MATRIX.md)
  - documento especifico do pipeline afetado

- APIs, proxies, storage e Edge Functions:
  - [docs/integrations/API_CATALOG.md](docs/integrations/API_CATALOG.md) (*): secao da API ou proxy afetado
  - [docs/ops/SUPABASE_FUNCTIONS.md](docs/ops/SUPABASE_FUNCTIONS.md) (*): secao de cada function afetada
  - [docs/ops/ENVIRONMENT.md](docs/ops/ENVIRONMENT.md)

- Fluxo de dados do frontend:
  - [docs/frontend/DATA_FLOW.md](docs/frontend/DATA_FLOW.md) (*): camadas gerais (inicio do documento) e a secao do modulo ou tela afetada

- Design system:
  - [docs/design-system/COMPONENT_CATALOG.md](docs/design-system/COMPONENT_CATALOG.md)
  - [docs/design-system/PAGE_PATTERNS.md](docs/design-system/PAGE_PATTERNS.md)
  - [docs/design-system/TOKENS.md](docs/design-system/TOKENS.md)

- Testes e regressao:
  - [docs/TESTING.md](docs/TESTING.md): politica geral, leitura completa
  - [docs/testing/REGRESSOES_POR_MODULO.md](docs/testing/REGRESSOES_POR_MODULO.md) (*): regras e registros do modulo afetado

Ao atualizar um catalogo (*), edite a secao do item afetado ou crie uma nova; nao acrescente historicos longos no topo do documento.

## Regras de manutencao

- Se a mudanca alterar comportamento real do sistema, atualize a documentacao correspondente no mesmo trabalho.
- Sempre que criar ou depender de migrations do Supabase, aplique as migrations no ambiente remoto vinculado durante o trabalho e valide o historico com `supabase migration list`.
- Mudancas no banco de producao (migrations, politicas, funcoes) sao aplicadas pela CLI (`supabase db push` no projeto vinculado, ou `psql` com a conexao do projeto), nao pelo conector MCP do Supabase nem pelo SQL Editor. Se a CLI ou a credencial nao estiverem disponiveis no ambiente, nao aplique por outro caminho: diga o que falta.
- Politicas de RLS (CREATE POLICY ou ALTER POLICY, em migration ou aplicadas direto no Supabase) nunca chamam `auth.uid()`, `auth.jwt()`, `auth.role()`, `auth.email()` ou `current_setting()` soltos: sempre dentro de `(select ...)`, por exemplo `using (user_id = (select auth.uid()))` e `((select auth.jwt()) ->> 'email')`. Soltos, o Postgres recalcula a funcao em cada linha e o Supabase acusa `auth_rls_initplan`. O `npm test` (e o CI) reprova migration nova que quebre a regra (`node scripts/check-rls-initplan.mjs`); depois de aplicar no banco, rode a consulta de [RLS_INITPLAN_CHECK.sql](docs/database/RLS_INITPLAN_CHECK.sql), que precisa voltar vazia. Detalhes em [SCHEMA_OVERVIEW](docs/database/SCHEMA_OVERVIEW.md#rls-auth-sempre-dentro-de-select).
- Sempre que criar, alterar ou depender de Edge Functions do Supabase, realize o deploy delas no ambiente remoto correspondente (`supabase functions deploy <nome-da-funcao>`).
- Se a mudanca corrigir bug ou acrescentar funcionalidade, adicione ou ajuste testes de regressao.
- Mantenha testes unitarios e de integracao nos pontos mais criticos do sistema.
- Se houver conflito entre documentacao legada em `docs/llm` e codigo atual, o codigo atual vence.
- Nao assuma que o arquivo aceito pela UI e o mesmo realmente suportado pelo parser. Verifique pagina, dialog, service e tabela de destino.
- Nao trate a documentacao como opcional em temas de banco, importacao, integracao ou design system.

## Regra de saida

Ao concluir uma tarefa nessas areas criticas, informe explicitamente se a documentacao foi atualizada ou se permaneceu correta sem alteracao.
