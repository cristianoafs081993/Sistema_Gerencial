# SAFE_ENTRYPOINTS

Este arquivo ajuda a entrar em cada modulo com o menor risco de erro.

## Se for mexer em Dashboard ou KPIs

Leia primeiro:

- [Dashboard.tsx](../../src/pages/Dashboard.tsx)
- [DataContext.tsx](../../src/contexts/DataContext.tsx)
- [dataMetrics.ts](../../src/contexts/dataMetrics.ts)
- [dimensionFilters.ts](../../src/utils/dimensionFilters.ts)

## Se for mexer em importacao de Financeiro

Leia primeiro:

- [Financeiro.tsx](../../src/pages/Financeiro.tsx)
- [financeiroImportService.ts](../../src/services/financeiroImportService.ts)
- [financeiroImportService.test.ts](../../src/services/__tests__/financeiroImportService.test.ts)
- [FINANCEIRO.md](../data-import/FINANCEIRO.md)

## Se for mexer em LC e comparacao com PDFs

Leia primeiro:

- [LC.tsx](../../src/pages/LC.tsx)
- [lcImportService.ts](../../src/services/lcImportService.ts)
- [bolsistasPdfService.ts](../../src/services/bolsistasPdfService.ts)
- [lcComparisonService.ts](../../src/services/lcComparisonService.ts)
- [LC.md](../data-import/LC.md)

## Se for mexer em PFs

Leia primeiro:

- [RastreabilidadePFs/index.tsx](../../src/pages/RastreabilidadePFs/index.tsx)
- [PFImportDialog.tsx](../../src/components/modals/PFImportDialog.tsx)
- [pfImportService.ts](../../src/services/pfImportService.ts)
- [rastreabilidadePFs.ts](../../src/services/rastreabilidadePFs.ts)
- [PFS.md](../data-import/PFS.md)

## Se for mexer em documentos habeis, liquidacoes, OBs ou retencoes

Leia primeiro:

- [LiquidacoesPagamentos.tsx](../../src/pages/LiquidacoesPagamentos.tsx)
- [transparencia.ts](../../src/services/transparencia.ts)
- [retencoes.ts](../../src/services/retencoes.ts)
- [DOCUMENTOS_HABEIS_E_LIQUIDACOES.md](../data-import/DOCUMENTOS_HABEIS_E_LIQUIDACOES.md)

## Se for mexer em retencoes FD-Reinf

Leia primeiro:

- [RetencoesFdReinfDesign.tsx](../../src/pages/RetencoesFdReinfDesign.tsx)
- [retencoesEfdReinfImportService.ts](../../src/services/retencoesEfdReinfImportService.ts)
- [retencoesEfdReinfImportService.test.ts](../../src/services/__tests__/retencoesEfdReinfImportService.test.ts)
- [RETENCOES_EFD_REINF.md](../data-import/RETENCOES_EFD_REINF.md)

## Se for mexer em contratos e contratos API

Leia primeiro:

- [Contratos.tsx](../../src/pages/Contratos.tsx)
- [ContratosSyncDialog.tsx](../../src/components/modals/ContratosSyncDialog.tsx)
- [contratos.ts](../../src/services/contratos.ts)
- [contratos.test.ts](../../src/services/__tests__/contratos.test.ts)
- [contratosApi.ts](../../src/services/contratosApi.ts)

## Se for mexer em SUAP e analise de liquidacao

Leia primeiro:

- [Suap.tsx](../../src/pages/Suap.tsx)
- [suapProcessos.ts](../../src/services/suapProcessos.ts)
- [analisar-liquidacao-siafi/index.ts](../../supabase/functions/analisar-liquidacao-siafi/index.ts)

## Pontos de cautela

- `vw_rastreabilidade_pf` e outras views precisam ser confirmadas no banco se nao estiverem nas migrations locais.
- `verificar-conformidade` e invocada pelo frontend, mas nao foi localizada em `supabase/functions` neste repo.
- `docs/llm/FULL_CONTEXT.md` nao deve ser tratado como fonte primaria para alteracoes.
