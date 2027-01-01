# Consulta de contratos e empenhos

A revisão visual de setembro de 2026 reorganiza exclusivamente os módulos
`/contratos` e `/empenhos`. O dashboard, as rotas de autenticação, os serviços,
as políticas de acesso e o esquema do banco não foram alterados.

## Listas

- Empenhos usa `FilterPanel`, `DataTablePanel` e `TablePagination`. Número da NE
  e ação de inspeção abrem o detalhe. Empenhado, liquidado, pago e saldo a
  liquidar têm colunas separadas, com valores integrais em reais.
- RAP permanece em uma aba própria: inscrito/reinscrito, liquidado no ano e
  saldo atual. Agrupamento por favorecido e seus totais continuam disponíveis.
- A busca de empenhos passa a incluir processo e plano interno, além dos
  critérios anteriores.
- Contratos apresenta objeto, contratada, datas rotuladas e prazo restante.
  Valor global do instrumento não é comparado percentualmente com a execução
  do campus. Os valores e saldos de empenhos continuam usando os vínculos e
  a preferência SIAFI local já existentes; o saldo pode incluir RAP.
- Os vínculos de NE foram movidos para a tabela do detalhe. A lista mostra sua
  quantidade. Faturas pendentes usam um badge estático com quantidade em
  português. Há filtros por vencimento em até 90 dias e faturas pendentes,
  preservando favoritos e vencidos nos últimos 120 dias. A busca inclui objeto.
- `contractPresentation.ts` trata vigência como data civil, inclusive quando
  recebida como ISO ou `Date`, sem deslocá-la pelo fuso horário do navegador.
  No detalhe são usadas as mesmas datas derivadas apresentadas na lista.

## Detalhes no shell existente

`presentation="page"` é opt-in em `EmpenhoDialog` e
`ContratoApiDetailsSheet`. Os demais consumidores continuam usando o modal
padrão. `RecordDetailsPage` fornece retorno, foco inicial e restauração do foco
e da rolagem. A lista fica montada e oculta durante a inspeção, preservando
busca, filtros, agrupamento e paginação. Esta navegação é interna ao módulo;
não introduz uma nova URL de detalhe nem persistência após recarregar a página.

- Empenhos: **Resumo** e **Itens e histórico**. O resumo inclui valores,
  favorecido, processo, classificação e atividade vinculada quando informada.
  A edição estratégica exige ação explícita; cancelar descarta o rascunho.
  Consultas de itens, histórico e liquidações reutilizam os serviços existentes.
- Contratos: **Resumo e empenhos**, **Faturas e pagamentos** e **Vigência e
  documentos**. Itens, agrupamentos de faturas, termos, documentos PNCP e
  rastreabilidade de notas fiscais permanecem disponíveis nas respectivas abas.
- Os KPIs financeiros do contrato usam o mesmo valor global e os mesmos
  cálculos de execução/saldo da lista. Cada NE distingue base RAP de empenhado
  e informa a fonte local/API. Empenhos existentes no contexto local podem ser
  inspecionados a partir do contrato em modo somente leitura; referências
  exclusivas da API mantêm seus valores e fonte na tabela.
- Falha ao carregar os detalhes do contrato apresenta mensagem e ação de nova
  tentativa, em vez de se confundir com ausência de itens.

## Revisão de dezembro de 2026 (contratos)

No mesmo espírito das telas de Pregões e Atas: menos cards e notas, mais
informação que ajuda a decidir.

- Instrumentos do tipo "Empenho" do Contratos.gov.br (número de NE, como `2026NE000093`) não
  aparecem na lista nem nas contagens (`isContratoTipoEmpenho`), no site e no app mobile.
- Lista: cada contrato mostra vigência com dias restantes,
  **Saldo a liquidar** (no celular, numa linha só no rodapé do cartão; o pago no ano fica só no detalhe) e as NEs do campus como atalhos (mais recentes primeiro;
  as do ano em destaque). Tocar numa NE local abre o empenho em modo somente
  leitura ("Voltar aos contratos"). Contrato vigente sem NE do exercício
  não recebe selo na lista. Ordenação por início, fim da vigência, saldo ou
  número (cabeçalhos no desktop, `MobileSortControl` no celular). A descrição
  explicativa abaixo do título foi retirada.
- Pago no ano: no exercício é o pago da NE (`valorPagoOficial` local ou
  `valor_pago` da API); no RAP é o pago de restos no ano (`rapPago` local ou
  `rppago` da API).
- Detalhe, aba Resumo: pontos de atenção (vigência em até 120 dias, saldo do ano que não cobre a despesa mensal até o fim do
  ano ou da vigência, garantia vencida ou vencendo antes do contrato; a falta de empenho no ano
  não gera aviso no detalhe nem na listagem), barra de
  execução (Pago, Liquidado a pagar, Saldo a liquidar), origem com link para o
  pregão (`/licitacoes-pregoes?pncp=<número de controle>`; só modalidade
  pregão), garantia e gestores/fiscais ativos. Os quatro cards, a barra de %
  empenhado, os avisos de Reitoria/faturas sem item (agora selos no cabeçalho)
  e a linha de última sincronização saíram. Itens começam recolhidos.
- Despesa mensal: média do cronograma do ano (`contratos_api_recursos`,
  `tipo_recurso = 'cronograma'`); sem cronograma, média das faturas pagas nos
  últimos 6 meses.
- Aba Empenhos: Exercício e Restos a pagar separados, colunas Empenhado,
  Liquidado, Pago e Saldo a liquidar, linha de total e cards no celular. RAP
  totalmente zerado fica atrás de um botão.
- Aba Faturas: "Previsto x faturado" do ano (cronograma x
  `raw_data.dados_referencia` da fatura), pendentes primeiro com selo "parada
  há N dias" (desde ateste, protocolo ou emissão), resumo da NF-e do PNCP
  dentro da fatura quando a chave casa; o bloco de NF-e só lista as que não
  têm fatura no Comprasnet.
- Aba Termos: linha do tempo (desde, vigência atual, prorrogações de prazo,
  aditivos/apostilamentos, prorrogável). Prorrogação de prazo = termo aditivo
  com qualificação 2 (VIGÊNCIA).
- Faturas associadas aparecem só por documento (sem o seletor "Agrupar faturas por Fatura/Item"); os itens de cada fatura continuam ao expandi-la.
- O detalhe do contrato não tem mais a trilha "Contratos › número" no topo; a volta à lista é a seta no lugar do ícone, ao lado do título (`RecordDetailsPage backInHeader`).
- Aba "Documentos e ocorrências" passou a "Documentos" e recebeu também
  Gestão e fiscalização completa.

Componentes novos em `src/components/contratos/ContratoResumoGestor.tsx`.

## Validação

Os testes de páginas e componentes cobrem valores, preferência SIAFI sobre API,
RAP com saldo zero, exclusão de NE de outra unidade, favoritos, busca, retorno
à lista, abas, edição explícita, cancelamento e nova tentativa. As datas são
testadas com ISO, `Date`, entradas inválidas e limites de dias civis.

```sh
npm test -- src/pages/__tests__/Empenhos.test.tsx src/pages/__tests__/Contratos.test.tsx src/pages/__tests__/ContratosRegression.test.tsx src/components/modals/__tests__/EmpenhoDialog.test.tsx src/components/__tests__/EmpenhoDialog.test.tsx src/components/contratos/__tests__/ContratoApiDetailsSheet.test.tsx src/components/contratos/__tests__/ContratoResumoGestor.test.tsx src/utils/__tests__/contractPresentation.test.ts src/__tests__/encoding.test.ts
TZ=America/Fortaleza npm test -- src/utils/__tests__/contractPresentation.test.ts
npm run build
```
