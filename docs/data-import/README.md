# DATA IMPORT

Esta pasta documenta os contratos de entrada baseados em arquivos.

## Por que esta pasta e critica

Neste sistema, varios fluxos importantes dependem de CSV, XLSX, JSON e PDF. Isso significa que o contrato de dados nao esta apenas em APIs e tabelas. Ele esta tambem:

- no cabecalho do arquivo
- na codificacao do arquivo
- no separador CSV
- na linha em que o cabecalho realmente aparece
- nas regras de limpeza e deduplicacao
- nas chaves de upsert

Sem isso, uma IA tende a errar porque tenta inferir o contrato lendo somente a UI ou o schema.

## Arquivos desta pasta

- [PIPELINE_MATRIX.md](PIPELINE_MATRIX.md)
- [FINANCEIRO.md](FINANCEIRO.md)
- [LC.md](LC.md)
- [PFS.md](PFS.md)
- [RETENCOES_EFD_REINF.md](RETENCOES_EFD_REINF.md)
- [DOCUMENTOS_HABEIS_E_LIQUIDACOES.md](DOCUMENTOS_HABEIS_E_LIQUIDACOES.md)
- [ENERGIA.md](ENERGIA.md)
- [CREDITOS_DISPONIVEIS.md](CREDITOS_DISPONIVEIS.md)
- [PESQUISA_PRECOS.md](PESQUISA_PRECOS.md)

## Hub Central de Importações

Todos os botões de upload e importação de dados por arquivo (CSV, XLSX, JSON) foram centralizados na página dedicada **`Importação de Dados`** (`/importacao-dados` e `/importacao`). Os cabeçalhos das páginas operacionais agora permanecem limpos, contendo apenas ações contextuais (como atualização e filtros).

A página central está organizada em três seções principais:
1. **Módulo Orçamentário**: Descentralizações de Crédito (CSV principal, Devoluções, Conta Contábil), Crédito Disponível (CSV), Empenhos SIAFI (CSV + Saldo RAP), Histórico Anual de RAP (CSV), Atividades do Planejamento (JSON).
2. **Módulo Financeiro**: Financeiro por Fontes (CSV/XLSX), Lista de Credores LC (CSV/XLSX), Retenções EFD-Reinf (CSV), Rastreabilidade de PFs (XLSX com `PFImportDialog`), Liquidações e Pagamentos (Doc. Hábeis, Fonte SOF, Ordens Bancárias, Situações).
3. **Contratos e Gestão Operacional**: Energia Campus (`Levantamento de Consumo - COSERN.xlsx`). Os contratos do Comprasnet não têm mais botão de sincronização manual; vêm só do sync automático diário (`sync-contratos-comprasnet`).

## Fixture files uteis

Arquivos reais de operacao presentes em [docs](..):

- `4 - Financeiro.csv`
- `7 - LC.csv`
- `2 - Descentralizacoes.csv`
- `NC-ATUALIZADA.csv`
- `Exec_NE_Exercicio_RAP_UG_Executora.csv`
- `3 - Credito Disponivel.csv`
- `PFs.xlsx`
- `PFs - liberacao de recurso.xlsx`
- `Relatorio.xlsx`
- `Relatorio (1).xlsx`

## Observacoes importantes do dominio de descentralizacoes

- o upload principal de `Descentralizacoes.tsx` agora pode receber as colunas `NC`, `NC Celula - Tipo` e `NC - Operacao (Tipo)` alem das colunas historicas
- quando a coluna `NC` vier completa, o parser consome a forma resumida no padrao `2026NC000001`
- quando `NC Celula - Tipo` existir, ela tem precedencia sobre descricao e operacao: rotulos que contenham `DESTINO` entram positivos, exceto em `ANULACAO DE DESCENTRALIZACAO DE CREDITO`, em que a celula de destino e o lado da Reitoria e e ignorada (somar as duas celulas zerava a anulacao e inflava o descentralizado; conferido contra o saldo da conta contabil de Currais Novos em 10/12/2026); rotulos que contenham `ORIGEM` so entram negativos quando a operacao for anulacao; `ORIGEM` sem anulacao e ignorado
- quando `NC Celula - Tipo` nao existir, o parser preserva a regra historica de anulacao/devolucao negativa; em exports sem tipo que tragam o mesmo par de NC/data/descricao/PTRES/PI/valor em `339000` e outra natureza numa descentralizacao normal, a linha `339000` e tratada como destino e a outra natureza e ignorada como origem inferida
- o `NC Celula - Plano Interno` continua fazendo parte da identidade de cada linha importada; a mesma NC pode gerar mais de um registro quando vier quebrada em planos internos diferentes
- o upload principal persiste `nota_credito` e `operacao_tipo` para reconciliar reimportacoes sem perder a distincao entre linhas com o mesmo valor
- se uma reimportacao nova encontrar um lancamento legado com a mesma data, PTRES, natureza, PI e valor, mas ainda sem `nota_credito`, o import deve atualizar esse registro legado com a NC em vez de criar uma segunda linha
- o CSV principal agora aceita a coluna `NC Item - Favorecido` (codigo da UG favorecida; a coluna seguinte, sem cabecalho, traz o nome). Com ela, cada linha vai para o campus cujo `campus_uasg` e o favorecido da NC, e nao mais para o campus da sessao; assim um unico export da Reitoria alimenta todos os campi. Favorecido ausente, `-8` (SEM INFORMACAO) ou UG fora do cadastro de campi do IFRN (`src/lib/ifrnCampuses.ts`) e ignorado e contado no resumo do upload
- sem a coluna de favorecido (formato antigo) o upload manual continua gravando tudo no campus da sessao; a ingestao por e-mail (`ingest-email-csv`) recusa o arquivo, porque o relatorio agendado traz as NCs de todos os campi e sem favorecido tudo caia em Currais Novos
- a importacao e operacao do superadmin, que grava em todos os campi. Como trava de seguranca (a RLS de `descentralizacoes` ja barra), se um usuario comum subir o arquivo so as linhas do proprio campus sao gravadas e as demais aparecem como ignoradas no resumo. A Edge Function `ingest-email-csv` roda com service role e grava todos os campi
- operacao `DETALHAMENTO DE CREDITO` nunca e descentralizacao (so redistribui credito ja descentralizado entre PIs/naturezas) e e ignorada, tanto em `DESTINO` quanto em `ORIGEM`
- a gravacao e em lote: as linhas novas de cada campus entram em requisicoes de 200 (`descentralizacoesService.createMany`, atomico por lote); se um lote bater na chave unica, ele e refeito linha a linha e so as duplicadas ficam de fora, sem abortar o arquivo
- NCs diferentes com a mesma data, PI, PTRES, natureza e valor no mesmo campus sao lancamentos distintos (ex.: 2026NC000330 e 2026NC000331): a identidade inclui a NC e nenhuma trava pela chave sem NC pode descarta-los; so um lancamento legado sem NC e reconciliado (atualizado) com a NC
- a deduplicacao e feita por campus: o mesmo NC/data/PI/PTRES/natureza/valor se repete entre campi (ex.: 2026NC000002 de R$ 10.000 para 18 campi) e nunca pode ser tratado como duplicata entre eles. Reimportar o mesmo arquivo nao duplica nada (Currais Novos conferido contra o banco: 85 das 90 linhas do arquivo ja existiam e so as 5 novas entraram)
- o botao `Importar Devolucoes` da mesma pagina continua sendo um fluxo separado e nao deve ser alterado em conjunto com o upload principal
- esse segundo fluxo grava uma nova linha negativa em `descentralizacoes`, com `operacao_tipo = DEVOLUCAO`, em vez de recalcular ou sobrescrever um lancamento anterior
- esse segundo fluxo pode continuar recebendo valores negativos diretamente no CSV, mas o service normaliza o valor para negativo antes de persistir
- o botao `Importar Conta` da mesma pagina aceita o relatorio `PTRES / Metrica / Valor` e grava os saldos agregados em `descentralizacoes_conta_saldos`
- os uploads manual e automatico desses fluxos nao precisam informar `org_id`; o banco preenche o orgao pela funcao `public.default_org_id()` e usa `ifrn-cn` apenas como fallback para jobs com service role sem sessao de usuario
- no export real dessa conta, o cabecalho pode vir apenas com `PTRES` e `Metrica`, deixando o valor na terceira coluna sem nome; o parser precisa aceitar esse formato
- o parser desse upload so considera linhas com `PTRES` e `Valor` realmente preenchidos e parseaveis; linhas vazias ou com valor invalido sao descartadas para evitar gravacao indevida de saldo `0`
- o relatorio da conta pode trazer a coluna `UG Executora` (codigo da UG; a coluna seguinte, sem cabecalho, traz o nome). Com ela, cada linha vai para o campus cujo `campus_uasg` e a UG executora, e um unico export da Reitoria alimenta a conta de todos os campi. Para cada campus presente no arquivo o snapshot e substituido: PTRES do campus que nao aparecem mais no arquivo sao removidos. UG fora do cadastro de campi do IFRN e ignorada; usuario sem perfil de superadmin grava so o proprio campus. Sem a coluna `UG Executora` vale o comportamento anterior (grava no campus da sessao, apenas upsert)
- esses saldos de conta servem apenas para os somatorios geral, por PTRES e por dimensao; a tabela de lancamentos individuais continua vindo de `descentralizacoes`
- quando um mesmo `PTRES` aparecer em mais de uma dimensao nos lancamentos detalhados, o saldo da conta e repartido proporcionalmente entre elas para montar o agregado por dimensao

## Regras gerais observadas no codigo

- os parsers tentam lidar com UTF-8, UTF-16LE, UTF-16BE e em alguns casos Latin-1
- o separador pode variar entre `;`, `,` e `tab`
- alguns modulos procuram o cabecalho real pela presenca de palavras-chave
- alguns modulos aceitam XLSX na UI, mas nao necessariamente no parser real
- parte da importacao usa heuristicas de normalizacao de colunas
- o upload de `Empenhos.tsx` agora tambem aceita um CSV especifico de saldo de RAP com cabecalho `NE CCor` + `Metrica`; nesse formato o parser atualiza apenas `saldo_rap_oficial`

## Historico anual de RAP

- a aba `RAP` do dashboard possui uma importacao propria para o CSV historico agregado de restos a pagar
- esse fluxo usa `src/services/rapHistoricoAnual.ts` e `src/utils/rapHistoricoAnual.ts`
- o parser localiza o cabecalho real com `UG Executora`, `NE CCor - Ano Emissao`, `Metrica` e `Item Informacao`, mesmo quando o arquivo traz titulo e filtro antes da tabela
- a coluna de valor pode vir sem nome, logo apos o nome do item de informacao
- linhas de total geral sao ignoradas; linhas validas exigem UG, ano numerico, item de informacao e valor parseavel
- o destino e `rap_historico_anual`; cada upload cria um novo `import_batch_id` e a UI sempre le o lote mais recente
- essa pipeline e separada do upload de saldos por NE em `Empenhos.tsx` e nao altera os campos RAP da tabela `empenhos`
- a visao anual do dashboard usa item `50` como total quando existir; se o total nao vier no ano, usa a soma dos componentes `35`, `40` e `41`

## Saldos SIAFI de empenhos

- o upload manual em `Empenhos.tsx` usa `src/lib/siafi-parser.ts`
- a ingestao automatica por e-mail usa `src/lib/emailCsvIngestion.ts`
- os dois fluxos devem aceitar o layout `Exec_NE_Exercicio_RAP_UG_Executora.csv` e o layout virgulado com colunas `RESTOS A PAGAR ... (PROC E N PROC)`
- `DESPESAS EMPENHADAS (CONTROLE EMPENHO)` ja vem liquida de anulacoes: NE totalmente anulada e gravada com `empenhos.valor = 0`, e isso nao e falha de importacao; a tela busca o valor original no Portal (ver [DATA_FLOW](../frontend/DATA_FLOW.md))
- o valor liquidado do exercicio vem de `DESPESAS LIQUIDADAS (CONTROLE EMPENHO)`
- o valor pago do exercicio vem de `DESPESAS PAGAS (CONTROLE EMPENHO)`
- quando o CSV traz coluna de emissao do empenho (`Data Emissao`, `Data de Emissao`, `Dia Emissao` ou variacoes com prefixo `NE CCor -`), os fluxos manual e automatico gravam esse valor em `empenhos.data_empenho`
- se o CSV SIAFI nao trouxer data de emissao, empenhos criados pelo reprocessamento usam `01/01` do ano da NE apenas como fallback; para o grafico de evolucao mensal ficar correto, reimporte com a coluna de emissao ou faca backfill de `empenhos.data_empenho`
- enquanto isso, o grafico "Evolucao da execucao" do dashboard web trata `data_empenho` em `01/01` (sem data da API de contratos nem historico de operacoes que feche com o valor) como data ausente e **simula** o empenhado mensal: o valor do ano e distribuido na proporcao mensal do liquidado, um mes antes; o grafico exibe o aviso "empenhado mensal estimado pelo ritmo do liquidado" (provisorio, ate haver datas reais)
- empenhos de exercicio ausentes no banco devem ser criados no reprocessamento, nao apenas os RAP

## Automacao por e-mail

- PFs continuam fora da automacao porque exigem correlacao entre dois arquivos

## Central de Observabilidade e Logs de Ingestão

A página `/importacao-dados` possui uma **Central de Observabilidade** integrada que unifica a visão de saúde de todas as 18 bases de dados do sistema:

- **Tabela de auditoria `data_import_runs`**: Registra cada upload manual no navegador com contadores de linhas detectadas, gravadas, reconciliadas/atualizadas, ignoradas, tempo de processamento e mensagens de erro completas.
- **Integração com `email_csv_ingestion_runs`**: Exibe o status de cada anexo CSV processado pela Edge Function `ingest-email-csv`.
- **Integração com jobs de API**: Consolida execuções de sincronização de Contratos Comprasnet (`contratos_api_sync_runs`), espelho SUAP Plano 8 (`suap_plan_sync_runs`), Licitações PNCP (`licitacoes_pncp_sync_runs`) e Catálogo de Atas (`atas_registro_precos_sync_runs`).
- **Falhas da consulta PNCP por contrato**: contratos com `contratos_api.pncp_sync_error` preenchido aparecem como execuções com falha da base **Documentos e NF-e de Contratos (PNCP)** (`contratos_pncp_documentos`), uma linha por contrato. A tela do contrato não mostra mais aviso de falha do PNCP ao usuário: mantém os documentos já salvos e o erro fica visível só aqui.
- **Matriz de Datasets**: Exibe a data/hora e tempo relativo da última atualização de cada base, os canais suportados (Manual, E-mail, API) e alerta visual caso haja falha recente ou falta de dados por mais de 7 dias.
- **Exportação e Auditoria**: Permite filtrar execuções por canal, status, módulo ou termo de busca e exportar todo o histórico em formato CSV.

## Captura de RDs SUAP

A extensão Suape 1.9.55 captura todas as páginas/situações e atividades do Plano 8 na aba autenticada, por unidade ou no lote das 44 unidades. A página Importação de dados inclui `SuapRdSyncCard` para superadmin acompanhar e atualizar a conferência, com prévia, aplicação explícita e reversão. Dispensa conexão SUAP no backend para a coleta por HTML. Não é um upload CSV/XLSX/PDF. Consulte [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).

## Textos das telas de carga

- os cards das telas de importacao (Importacao de dados e Retencoes EFD-Reinf) mostram so o titulo, sem texto explicativo abaixo; as orientacoes de cada base ficam nesta pasta
- a pagina `ImportacaoDados` abre diretamente nas abas de envio e observabilidade, sem o banner superior ("Hub Central de Importacoes & Observabilidade")
