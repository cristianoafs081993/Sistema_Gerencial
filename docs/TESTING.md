# Testes

Este documento registra a politica minima de testes do repositorio.

As regras de cobertura e os registros de validacao de cada modulo (extensao SUAP/SIAFI, contratos, PNCP, atas, almoxarifado, IMR etc.) ficam em [testing/REGRESSOES_POR_MODULO.md](testing/REGRESSOES_POR_MODULO.md). Antes de mexer em um modulo, procure nele pelo nome do modulo, da tela ou do arquivo de teste (por exemplo `siafiChecklist`, `Contratos`, `1.9.11`) e leia so os trechos encontrados; ao concluir, registre la a nova cobertura.

## Prioridade

Testes de regressao sao prioridade para qualquer mudanca que altere comportamento real do sistema.

- Ao corrigir um bug, adicione ou ajuste um teste de regressao que cubra o caso corrigido.
- Ao acrescentar uma funcionalidade, adicione ou ajuste testes de regressao para o fluxo afetado.
- Se a regressao nao puder ser automatizada no mesmo trabalho, registre explicitamente o motivo e a validacao manual feita.
- Mudancas em areas criticas nao devem depender apenas de validacao visual ou manual quando houver caminho razoavel para teste automatizado.

## Cobertura esperada

Use testes unitarios para regras puras, normalizadores, parsers, formatadores, filtros, calculos e funcoes utilitarias.

Use testes de integracao para validar contratos entre componentes e camadas, especialmente quando a mudanca atravessar pagina, dialog, service, contexto de dados, cliente Supabase, Edge Function, parser ou tabela/view de destino.

Pontos mais criticos devem ter cobertura preferencial:

- importacoes por CSV, XLSX e PDF
- autenticacao, autorizacao e rotas protegidas
- sincronizacao e leitura de dados do Supabase
- contratos, documentos habeis, financeiro, PFs e conciliacoes
- filtros e metricas exibidas no dashboard
- geracao de documentos e fluxos assistidos por IA
- integracoes, proxies, storage e Edge Functions
- regras de encoding em textos de UI e documentacao

## Como rodar

A suite principal usa Vitest.

```powershell
npm test
```

Para validar um arquivo especifico:

```powershell
npm test -- src/services/__tests__/financeiroImportService.test.ts
```

Para a verificacao ampla do projeto:

```powershell
npm run check
```

Testes de integracao (falam com servicos reais e dependem de dados vivos, por isso ficam fora de `npm test`) usam o sufixo `.integration.test.ts` e rodam a parte:

```powershell
npm run test:integration
```

### Manter a suite rapida

- A suite completa (`npm test`) deve terminar em poucos minutos. Nunca deixe um teste travar: um laco infinito sincrono nao e interrompido pelo timeout do Vitest e bloqueia a suite inteira.
- Prefira testar regras de negocio como funcoes puras (ex.: `src/lib/requisicaoCompraSaldo.ts`) em vez de exercitar a regra pela interface. Testes de interface ficam para o que so existe na tela.
- Testes que nao usam DOM devem declarar `// @vitest-environment node` na primeira linha: iniciar o jsdom em cada arquivo e o maior custo cumulativo da suite.
- Ao interromper uma execucao no meio, confira se nao sobraram processos `vitest` em segundo plano (eles disputam CPU e distorcem a medicao).
- Localmente a suite roda em threads (mais rapido no Windows); com `CI` definido (GitHub Actions) roda em processos (`forks`). No CI o npm instala o pacote opcional `canvas`, que o jsdom carrega e que nao funciona em mais de uma thread.
- Nao fixe datas em dados de teste quando a tela filtra por periodo relativo (mes atual, ultimos 30 dias): use `new Date()` para o teste nao vencer com o calendario.

## Criterio de conclusao

Antes de concluir uma correcao de bug ou nova funcionalidade:

- confirme qual comportamento precisava ser protegido contra regressao
- rode os testes relevantes ao modulo alterado
- rode `npm test` quando a mudanca tocar comportamento compartilhado ou area critica
- informe no fechamento quais testes foram executados
- informe qualquer teste que nao tenha sido possivel executar e o motivo
