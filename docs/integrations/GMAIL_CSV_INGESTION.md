# GMAIL CSV INGESTION

## Objetivo

Automatizar a ingestao dos CSVs recebidos por e-mail no Gmail, sem depender do upload manual na interface.

## Arquitetura

1. Um script do Google Apps Script consulta o Gmail por mensagens com anexo `.csv`.
2. Cada anexo e enviado para a Edge Function `ingest-email-csv`.
3. A function identifica o pipeline pelo assunto, nome do arquivo ou cabecalho do CSV.
4. O parser reaproveita as regras operacionais dos imports manuais e grava no Supabase.
5. Cada mensagem/anexo gera um registro em `email_csv_ingestion_runs` para idempotencia e auditoria.

## Edge Function

- local: [ingest-email-csv/index.ts](../../supabase/functions/ingest-email-csv/index.ts)
- tabela de rastreio: `email_csv_ingestion_runs`
- autenticacao adicional: header `x-email-ingest-secret`

## Pipelines suportados por e-mail

- `financeiro`
- `lc`
- `retencoes_efd_reinf`
- `descentralizacoes`
- `descentralizacoes_conta_saldos`
- `documentos_habeis`
- `liquidacoes`
- `ordens_bancarias`
- `situacoes_documentos`
- `creditos_disponiveis`
- `siafi_empenhos`

## Regras de roteamento

- prioridade 1: assunto com hint explicito, por exemplo `[pipeline:financeiro]`
- prioridade 2: nome do arquivo
- prioridade 3: cabecalho do CSV

Se a deteccao automatica falhar, a function retorna erro e o e-mail deve ficar com label de falha para revisao.

## Fluxos que continuam sensiveis

- PFs continuam fora desse fluxo porque o processo atual depende de dois arquivos correlacionados.
- Devolucoes de descentralizacoes continuam exigindo validacao operacional separada; o fluxo de e-mail automatiza o CSV principal de descentralizacoes.
- A conta de descentralizacoes e aceita como fluxo agregado separado quando o arquivo/assunto indicar conta de descentralizacoes; esse pipeline grava `descentralizacoes_conta_saldos`, nao a tabela detalhada `descentralizacoes`.
- No pipeline `descentralizacoes`, a ingestao por e-mail aplica a mesma regra do upload principal: `NC Celula - Tipo = DESTINO` entra positivo; `ORIGEM` so entra negativo em anulacao; `ORIGEM` sem anulacao e ignorado; quando a coluna de tipo nao existir, a ingestao conserva a regra historica e ignora origens inferidas em pares `339000` mais outra natureza da mesma NC/data/descricao/PTRES/PI/valor.
- Em relatorios de credito disponivel e conta de descentralizacoes, a terceira coluna de valor pode vir sem cabecalho; a ingestao so grava linhas com valor efetivamente preenchido e parseavel para evitar sobrescrever saldos com zero por coluna nao reconhecida.
- Em `retencoes_efd_reinf`, alguns exports reais deixam o nome do credor na coluna sem cabecalho apos `DH - Credor` e o valor da retencao na ultima coluna sem cabecalho; a ingestao por e-mail usa essas colunas sem nome como `dhCredorNome` e `valorRetencao`, e tambem normaliza variacoes de `DH Item - Liquidado (S/N)`.

- Em `creditos_disponiveis`, a ingestao grava o agregado por PTRES (`creditos_disponiveis`) e um lote novo por PTRES/PI em `creditos_disponiveis_detalhes`, que e o que a tela Credito Disponivel, o app mobile e a paleta leem. A descricao do PI vem na coluna sem cabecalho logo apos `PI`.

## Script do Gmail

- local: [gmailCsvIngress.gs](../../scripts/google-apps-script/gmailCsvIngress.gs)
- propriedades esperadas no Apps Script:
  - `SUPABASE_FUNCTION_URL`
  - `SUPABASE_ANON_KEY`
  - `EMAIL_CSV_INGEST_SECRET`
  - `GMAIL_CSV_QUERY`
  - `GMAIL_CSV_SUCCESS_LABEL`
  - `GMAIL_CSV_ERROR_LABEL`
  - `GMAIL_CSV_BATCH_SIZE`
  - `GMAIL_CSV_PIPELINE_HINT`

## Diagnostico do Apps Script

O script inclui a funcao `diagnoseCsvEmailIngestion()` para isolar problemas de configuracao sem ingerir arquivo.
Ela registra no Logger:

- resumo mascarado de `SUPABASE_FUNCTION_URL`, `SUPABASE_ANON_KEY` e `EMAIL_CSV_INGEST_SECRET`
- quantidade de threads retornadas por `GMAIL_CSV_QUERY`
- quantidade de anexos CSV na primeira thread encontrada
- status HTTP e corpo retornado pela Edge Function

Resultado esperado quando URL, anon key e segredo estao corretos:

- HTTP `400` com erro de attachment ausente, porque o diagnostico nao envia arquivo real

Resultados que indicam erro de configuracao:

- HTTP `401`: `EMAIL_CSV_INGEST_SECRET` ausente/invalido ou problema no token enviado ao gateway
- HTTP `404`: `SUPABASE_FUNCTION_URL` incorreta ou function nao publicada
- `terminaComFunctionPath=false`: `SUPABASE_FUNCTION_URL` nao termina com `/functions/v1/ingest-email-csv`

## Operacao recomendada

Empenhos por UG (29/10/2026): o CSV `6 - Empenhos` pode trazer as NEs de todas as UGs do IFRN (3.805 linhas em 24 UGs, das quais 114 da UG 158366). Como o importador buscava a NE só pelo número resumido e `empenhos.numero` era único no banco todo, o reimport sobrescreveu NEs do campus e criou NEs de outras UGs no campus 158366 (empenhado do dashboard foi a R$ 12,9 milhões e depois a R$ 78,9 milhões). A ingestão passou a derivar a UG emitente do prefixo do NE CCor completo e a gravar/buscar por `(campus_uasg, numero)` (migration `20261029130000`); UGs fora do cadastro de campi são ignoradas. Em 03/11/2026 foram cadastrados 5 campi novos/avançados, identificados pelo conteúdo das NEs (favorecido e descrição) e não por um cadastro oficial de UASGs: 158882 Parelhas, 158887 Lajes, 158896 Touros, 158897 São Miguel e 158898 Umarizal (migration `20261103090000`, `src/lib/ifrnCampuses.ts`); confirme os códigos no Compras.gov.br/SIASG. Os demais catálogos de UASG (PNCP, SUAP, cache de itens) não foram alterados. Linhas de outras UGs criadas por engano no campus 158366 precisam ser removidas e o arquivo reimportado.

Empenhos em lote (15/12/2026): a ingestão de `siafi_empenhos` gravava as NEs já existentes uma a uma (um `UPDATE` por NE, cerca de 4,5 mil requisições por arquivo). Agora elas vão em lote: `upsert` por `(campus_uasg, numero)` a cada 500 NEs, reenviando as colunas obrigatórias atuais (`descricao`, `dimensao`, `componente_funcional`, `origem_recurso`, `natureza_despesa`, `data_empenho`) para passar no `NOT NULL`; colunas fora do payload não mudam. Uma NE repetida no arquivo vai numa rodada seguinte, na ordem em que apareceu. Se um lote falha, a importação falha como antes. Linhas de cabeçalho `NE CCor` repetidas no meio do CSV são ignoradas. Function publicada na versão 31; a versão 30 está guardada em `siages/empenhos-em-lote/ingest-email-csv-v30/` na pasta do projeto para reversão.

- criar um gatilho time-driven no Apps Script para executar a cada 5 minutos
- filtrar apenas a caixa/label operacional que recebe os CSVs
- usar labels de sucesso e erro para evitar reprocessamento desnecessario
- quando necessario, forcar o pipeline pelo assunto do e-mail

## Observacoes de seguranca

- a Edge Function deve validar `EMAIL_CSV_INGEST_SECRET`
- `EMAIL_CSV_ALLOWED_SENDERS` pode restringir remetentes aceitos
- a function usa `SUPABASE_SERVICE_ROLE_KEY` para escrever no banco e registrar auditoria
