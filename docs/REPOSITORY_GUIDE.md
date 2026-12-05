# REPOSITORY_GUIDE

Este arquivo substitui, na pratica, o README generico herdado do template.

## O que este repositorio contem

Aplicacao web de gestao para o IFRN com estes grupos principais:

- execucao orcamentaria
- documentos habeis e pagamentos
- PFs e conciliacoes
- contratos locais e contratos sincronizados por API
- app mobile React Native / Expo (`mobile/` e [docs/mobile/README.md](mobile/README.md))
- modulos assistidos por IA
- imports manuais por CSV, XLSX e PDF

## Onde entrar primeiro

- [START_HERE.md](ai/START_HERE.md)
- [SYSTEM_MAP.md](ai/SYSTEM_MAP.md)
- [DATA_FLOW.md](frontend/DATA_FLOW.md)

## Onde encontrar cada tipo de informacao

### Banco

- [SCHEMA_OVERVIEW.md](database/SCHEMA_OVERVIEW.md)
- [TABLE_CATALOG.md](database/TABLE_CATALOG.md)
- [DATA_LINEAGE.md](database/DATA_LINEAGE.md)

### Importacoes por arquivo

- [README.md](data-import/README.md)
- [PIPELINE_MATRIX.md](data-import/PIPELINE_MATRIX.md)

### Integracoes e operacao

- [API_CATALOG.md](integrations/API_CATALOG.md)
- [NORMATIVOS_CONSULTOR_INGESTION.md](integrations/NORMATIVOS_CONSULTOR_INGESTION.md)
- [ENVIRONMENT.md](ops/ENVIRONMENT.md)
- [DEPLOY.md](ops/DEPLOY.md)
- [SUPABASE_FUNCTIONS.md](ops/SUPABASE_FUNCTIONS.md)

### Testes e qualidade

- [TESTING.md](TESTING.md)

### Design system

- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)
- [COMPONENT_CATALOG.md](design-system/COMPONENT_CATALOG.md)
- [PAGE_PATTERNS.md](design-system/PAGE_PATTERNS.md)
- [TOKENS.md](design-system/TOKENS.md)

## Estado atual da documentacao

Boa parte da base nova de documentacao operacional ja esta criada.
O README da raiz do repositorio ainda pode continuar refletindo material de template em alguns ambientes e nao deve ser tratado como fonte principal enquanto nao for substituido de forma definitiva.
