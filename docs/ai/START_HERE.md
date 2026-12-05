# START_HERE

Este e o ponto de entrada recomendado para pessoas e para IA.

## Objetivo

Este sistema gerencia execucao orcamentaria, documentos habeis, PFs, contratos, conciliacoes e modulos auxiliares do IFRN.
Boa parte do contrato de dados do sistema nao vem de APIs HTTP tradicionais. Ele vem de:

- tabelas e views do Supabase
- Edge Functions do Supabase
- arquivos CSV, XLSX e PDFs importados manualmente

Por isso, antes de mexer em qualquer modulo, leia a documentacao operacional correspondente.

## Ordem recomendada de leitura

1. [REPOSITORY_GUIDE.md](../REPOSITORY_GUIDE.md)
2. [SYSTEM_MAP.md](SYSTEM_MAP.md)
3. [SAFE_ENTRYPOINTS.md](SAFE_ENTRYPOINTS.md)
4. [TESTING.md](../TESTING.md)
5. [README.md](../data-import/README.md) da pasta `docs/data-import`
6. [SCHEMA_OVERVIEW.md](../database/SCHEMA_OVERVIEW.md)
7. [TABLE_CATALOG.md](../database/TABLE_CATALOG.md)
8. [DATA_LINEAGE.md](../database/DATA_LINEAGE.md)
9. [API_CATALOG.md](../integrations/API_CATALOG.md)
10. [DATA_FLOW.md](../frontend/DATA_FLOW.md)

Os itens 7 a 10 sao catalogos grandes: consulte-os por secao (busque pelo nome da tabela, function, rota ou tela afetada), conforme o [AGENTS.md](../../AGENTS.md). Os registros de regressao por modulo ficam em [REGRESSOES_POR_MODULO.md](../testing/REGRESSOES_POR_MODULO.md).

## Regras praticas para IA

- Nao assumir que o schema do banco esta descrito corretamente em `docs/llm/DATABASE_SCHEMA.md`.
- Nao assumir que o arquivo aceito pela UI e o mesmo realmente suportado pelo parser.
- Sempre que corrigir bug ou acrescentar funcionalidade, adicionar ou ajustar testes de regressao conforme [TESTING.md](../TESTING.md).
- Antes de alterar um modulo de importacao, localizar:
  - a pagina
  - o dialog/componente de upload
  - o service que faz parse
  - a tabela ou view de destino
  - o teste de regressao, se existir
- Se houver conflito entre documentacao antiga e codigo atual, o codigo atual vence.

## Fontes principais de verdade hoje

- rotas: [App.tsx](../../src/App.tsx)
- contexto e queries: [DataContext.tsx](../../src/contexts/DataContext.tsx), [useDataQueries.ts](../../src/contexts/useDataQueries.ts)
- services: pasta [src/services](../../src/services)
- migrations: pasta [supabase/migrations](../../supabase/migrations)
- functions: pasta [supabase/functions](../../supabase/functions)

## Documentacao antiga que exige cautela

- [README.md](../../README.md): ainda parece template em varias partes
- [OVERVIEW.md](../llm/OVERVIEW.md): cobre um sistema menor que o atual
- [ARCHITECTURE.md](../llm/ARCHITECTURE.md): util para contexto geral, mas incompleto
- [DATABASE_SCHEMA.md](../llm/DATABASE_SCHEMA.md): documento inferido e parcial
- [FULL_CONTEXT.md](../llm/FULL_CONTEXT.md): muito pesado para uso recorrente
