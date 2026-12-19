# DOCUMENTOS_HABEIS_E_LIQUIDACOES

## Objetivo

Documentar os imports que entram pela tela de documentos habeis e alteram execucao, situacoes, retencoes, itens e fonte SOF.

## Ponto de entrada

- pagina: [LiquidacoesPagamentos.tsx](../../src/pages/LiquidacoesPagamentos.tsx)
- service principal: [transparencia.ts](../../src/services/transparencia.ts)
- service de situacoes: [retencoes.ts](../../src/services/retencoes.ts)
- dialogo de importacao: [JsonImportDialog.tsx](../../src/components/JsonImportDialog.tsx)

## Tipos de importacao nesta tela

### 1. Documentos Habeis

- entrada: JSON ou CSV tabulado
- handler: `transparenciaService.importDocumentosHabeis`
- tabelas impactadas:
  - `documentos_habeis`
  - `documentos_habeis_situacoes`
  - `documentos_habeis_itens`

Campos esperados na UI:

- `Documento Habil`
- `DH - Valor Doc.Origem`
- `DH - Processo`
- `DH - Estado`
- `DH - Credor`

Itens de `documentos_habeis_itens`: a importação (tela `importDocumentosHabeis` e e-mail `ingest-email-csv`, pipeline `documentos_habeis`) apaga e regrava só os itens com `origem = 'siafi'`. As NS/OB ligadas pelo Portal da Transparência (`origem = 'portal_transparencia'`, Edge Function `sync-portal-documentos-empenho`) são preservadas, pois o CSV não traz empenho nem NS/OB. O `empenho_numero` do DH também não vem neste CSV; quando vazio, é preenchido pelo vínculo do Portal.

CSV recomendado no download SIAFI: `8 - Documentos Hábeis.csv` (tabulado). O importador reconhece os cabeçalhos oficiais `Documento Hábil`, `DH - Processo`, `DH - Estado` e `DH - Valor Doc.Origem`; valores da coluna sem título após `Métrica` são usados como valor da situação/item quando presentes.

### 2. Fonte SOF / Liquidacoes

- entrada: JSON ou CSV tabulado
- handler: `transparenciaService.importLiquidacoes`
- tabela impactada:
  - `documentos_habeis`

Campos esperados na UI:

- `NE CCor`
- `Documento Origem`
- `Fonte SOF`
- `Fonte`

CSV recomendado: `9 - Liquidações.csv`. O cabeçalho oficial costuma começar na segunda linha e contém `Documento Origem`, `NE CCor` e `Fonte SOF`. O arquivo `1 - Documentos.csv` também contém campos semelhantes, mas não deve ser combinado sem comparar os vínculos: pode divergir do relatório de liquidações.

### 3. Ordens Bancarias / Pagos

- entrada: JSON ou CSV tabulado
- handler: `transparenciaService.importOrdensBancarias`
- tabelas impactadas:
  - `documentos_habeis_itens`
  - `documentos_habeis`

Campos esperados na UI:

- `Documento`
- `Documento Origem`
- `DESPESAS PAGAS`
- `RESTOS A PAGAR PAGOS`
- `Dia Lancamento`

CSV recomendado: `12 - Ordens Bancárias (5).csv`. O arquivo `20 - Ordens Bancárias (OP).csv` é de ordens de pagamento e não traz o documento de origem nem as colunas de valores pagos exigidas por este importador.

Regras de data:

- `Dia Lancamento` e gravado em `documentos_habeis_itens.data_emissao` e representa a data de pagamento da OB vinculada a NP/RP.
- A auditoria FD-Reinf de `Prazo inconsistente` usa `DH - Dia Pagamento` do arquivo de retencoes como inicio da janela e o dia 20 do mes seguinte como limite.

### 4. Situacoes / Retencoes

- entrada: JSON ou CSV tabulado
- handler: `retencoesService.upsertSituacoesBatch`
- tabela impactada:
  - `documentos_habeis_situacoes`

Campos esperados na UI:

- `Documento Habil`
- `DH - Situacao`
- `DH - Valor Doc.Origem`

CSV recomendado: `21 -Retenções por NP.csv`. O importador converte `Documento Hábil`, `DH - Situação` e `DH - Valor Doc.Origem` para os campos de situação persistidos no banco, em vez de enviar os cabeçalhos do relatório como nomes de coluna.

## Regras gerais do dialogo generico

`JsonImportDialog` faz:

- deteccao de arquivo JSON ou CSV
- deteccao heuristica de separador: `;`, `tab`, `,`, `|`
- normalizacao de headers
- normalizacao de encoding
- validacao por semelhanca com campos esperados

## Fixtures uteis

- [Exec_NE_Exercicio_RAP_UG_Executora.csv](../Exec_NE_Exercicio_RAP_UG_Executora.csv)
- [Empenhos (2).csv](../Empenhos%20(2).csv)

## Observacoes de negocio

- o service tambem integra com o Portal da Transparencia por `fetch`
- parte da logica de documentos gera itens, situacoes e atualizacoes cruzadas com empenhos
- no import de Ordens Bancarias, o item `OB` fica vinculado ao documento habil por `Documento Origem`
- na leitura operacional dos CSVs usados para reconciliar empenhos:
  - o arquivo `Exec_NE_Exercicio_RAP_UG_Executora.csv` continua cobrindo o exercicio corrente e o contrato legado combinado
  - o saldo atual de RAP tambem pode vir em um CSV especifico com `NE CCor` + `Metrica`, que atualiza somente `saldo_rap_oficial`
- no contrato legado combinado `Exec_NE_Exercicio_RAP_UG_Executora.csv`:
  - empenhos do ano imediatamente anterior entram como `inscritos em RAP`
  - empenhos de anos anteriores entram como `reinscritos`
  - `RESTOS A PAGAR PAGOS` representa o valor executado/liquidado no exercicio atual
  - `RESTOS A PAGAR A PAGAR` representa o saldo atual remanescente do RAP
- a documentacao futura deve separar claramente:
  - import manual de arquivo
  - sincronizacao remota com API
  - enriquecimento local no banco

## Leitura no Dashboard

- `transparenciaService.getLiquidacoesPorEmpenhos` busca os DHs de várias NEs em lotes de 40 (`empenho_numero` com `ilike` combinados em `or`), e filtra no cliente pela NE normalizada. Antes era uma consulta por NE a cada atualização do Dashboard.

## Exibição no celular

- Em `/liquidacoes-pagamentos`, abaixo de 768px, cada DH vira um card (emissão, situação, documento, favorecido, bruto e pago). A ordenação do celular usa as mesmas colunas da consulta paginada (`orderBy`/`orderDirection`), então não há mudança no contrato com `transparenciaService.getDocumentos`.

## Cabeçalho da tela

- A tela não tem mais o botão "Atualizar Dados" no cabeçalho. A lista recarrega pelas consultas do React Query (`['transparencia', ...]`) ao abrir a tela e ao mudar busca, datas, ordenação ou página.

## Consulta pela paleta (`condh`)

- `transparenciaService.getDocumentosPorFavorecido` só lê `documentos_habeis` (NP/RP); não grava nada e não muda a importação.
- Desde a extensão 1.9.137 aceita nome do favorecido (cada palavra vira um `ilike` em `favorecido_nome`), CPF/CNPJ inteiro com ou sem máscara (`in` com as duas formas), parte do CPF/CNPJ (`ilike` em `favorecido_documento`) e o número ou o final da NP/RP. A interpretação da consulta fica em `src/lib/paletteSearch.ts` (`parseCondhConsulta`).
- A importação grava `favorecido_documento` só com dígitos; a busca parcial depende disso. Detalhes em `docs/integrations/CONDH_COMMAND.md`.
