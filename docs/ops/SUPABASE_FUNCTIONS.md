# SUPABASE_FUNCTIONS

> [!IMPORTANT]
> **Regra de Deploy**: Sempre que uma nova Edge Function for criada, modificada ou adicionada como dependência no projeto, **deve ser executado o deploy dela** no ambiente correspondente usando a CLI do Supabase para que as atualizações fiquem disponíveis no backend remoto:
> ```bash
> supabase functions deploy <nome-da-funcao>
> ```

## Chave do Gemini por usuário (`_shared/gemini_key.ts`)

Migration `20261207230000_ai_user_gemini_keys`. Toda Edge Function que chama o Gemini decide a chave por `resolveGeminiKeyForRequest(req)` ou `resolveGeminiKeyForUser(userId)`, que consultam a RPC `ai_resolver_chave_gemini` (só `service_role`):

- `mode: "user"`: o usuário cadastrou a própria chave (Vault); ela é usada mesmo em Currais Novos.
- `mode: "shared"`: chave institucional do ambiente (`GEMINI_API_KEY`/`GOOGLE_GENERATIVE_AI_API_KEY`/`GOOGLE_API_KEY`). Vale para campus SUAP 158366 (Currais Novos), contas sem campus SUAP na org `ifrn-cn`, `shared_user_ids`, chamadas internas com o service role e para todos enquanto `ai_key_policy.enforce_user_keys = false`.
- `mode: "missing"`: política ligada e usuário fora da regra sem chave; a função responde `403` com `{ code: "GEMINI_KEY_REQUIRED", error }` e não chama o Gemini.

Se a RPC falhar (por exemplo, migration ainda não aplicada), o resolvedor segue com a chave institucional. Workers (`process-pdf-worker`, `analisar-liquidacao-siafi-worker`) resolvem pelo `tenant_id` do job e carregam a chave por `runWithGeminiKey`/`contextGeminiKey` (AsyncLocalStorage); sem chave, o job falha com `GEMINI_KEY_REQUIRED`, sem novas tentativas. Quem usa chave própria não cai no fallback OpenRouter institucional (`contextAllowsSharedFallbacks`). `pesquisar-precos` não bloqueia: devolve os preços sem a reordenação da IA e informa `aiRankingSkipped`. `analisar-liquidacao-siafi` só exige a chave ao iniciar ou repetir a análise (consultas de estado e captura não chamam IA). `sync-precos-referencia` segue com a chave institucional (só superadmin/cron). `consultor` passou a ter o código no repositório (antes só existia publicado, v45). A chave nunca vai para log nem para resposta.

Produção, desde 14/12/2026: `enforce_user_keys = true`, `shared_campus_uasgs` e `shared_org_slugs` vazios e só as contas do administrador em `shared_user_ids`; todas as outras contas, inclusive de Currais Novos, precisam da chave própria (cadastro no menu do usuário do site ou no menu da conta da extensão 1.9.130+). Os valores padrão da migration continuam os de Currais Novos; a mudança foi feita direto na linha de `ai_key_policy`. Para voltar, `update public.ai_key_policy set enforce_user_keys = false where id;`.

## Functions identificadas no repo

### `ingest-email-csv`

Local:

- [ingest-email-csv/index.ts](../../supabase/functions/ingest-email-csv/index.ts)

Uso:

- recebe anexos CSV vindos do Gmail via Apps Script
- detecta o pipeline por hint, nome do arquivo ou cabecalho
- grava o resultado em `email_csv_ingestion_runs` e na tabela final do dominio
- suporta todos os pipelines CSV operacionais: `financeiro`, `lc`, `retencoes_efd_reinf`, `descentralizacoes`, `descentralizacoes_conta_saldos`, `documentos_habeis`, `liquidacoes`, `ordens_bancarias`, `situacoes_documentos`, `creditos_disponiveis`, `siafi_empenhos` (exercício e saldo RAP), `pf_solicitacoes` e `pf_aprovacoes` (com reconciliação automática de vínculos)
- em credito disponivel e conta de descentralizacoes, ignora linhas sem valor preenchido ou parseavel para evitar sobrescrita indevida com zero
- na conta de descentralizacoes, quando o CSV traz `UG Executora`, grava cada linha no `campus_uasg` da UG (apenas campi do IFRN) e apaga os PTRES de cada campus presente que nao vieram no arquivo; sem a coluna, faz apenas upsert no campus padrao
- em descentralizacoes, agrupa as linhas pelo campus favorecido (`NC Item - Favorecido`), deduplica por campus (leitura paginada por `campus_uasg`) pela chave completa com a nota de crédito (NCs diferentes com mesma data, PI, fonte, natureza e valor no mesmo campus são lançamentos distintos; a chave sem NC só casa linhas legadas sem NC), ignora `DETALHAMENTO DE CREDITO` e favorecidos fora dos campi do IFRN; arquivo sem a coluna de favorecido e recusado com erro (o relatorio agendado traz as NCs de todos os campi; antes tudo ia para o campus padrao `158366`, o que misturou as notas em Currais Novos em 10/12/2026); na anulacao, so a celula `ORIGEM` entra (negativa) e a `DESTINO` e ignorada

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`
- `EMAIL_CSV_INGEST_SECRET`
- opcional `EMAIL_CSV_ALLOWED_SENDERS`

### `analisar-liquidacao-siafi`

Local:

- [analisar-liquidacao-siafi/index.ts](../../supabase/functions/analisar-liquidacao-siafi/index.ts)

Chamador:

- [suapProcessos.ts](../../src/services/suapProcessos.ts)

Entrada esperada:

- modo estruturado: `action` prepare/start/status/retry/review, captura JSON e escopo/processo ou runId;
- modo legado: processo identificado e screenshots em `dataUrl`; NS permanece apenas no fluxo antigo de conclusão;
- JWT de usuário validado no handler; processo e fontes esperadas são obtidos no servidor.

Saida:

- modo estruturado: seleção ou runId, progresso e checklist 2.0.0, histórico e revisão humana;
- legado: objeto com `statusGeral`, `resumo`, `recomendacao` e `itens`.

Worker interno `analisar-liquidacao-siafi-worker` exige service role, claim exclusivo e execução em segundo plano. Migration `20261013140000`, deploy do worker antes do endpoint; ambos validam autenticação no handler (`verify_jwt=false`). [Contrato e limites](../integrations/SIAFI_CHECKLIST.md).

Dependencias:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_LIQUIDACAO_MODEL`, com fallback para `gemini-2.5-flash-lite` e `gemini-2.5-flash`

### `assistente-gerencial`

Local:

- [assistente-gerencial/index.ts](../../supabase/functions/assistente-gerencial/index.ts)
- [assistente-gerencial/domain.ts](../../supabase/functions/assistente-gerencial/domain.ts)

Chamador:

- [assistenteGerencial.ts](../../src/services/assistenteGerencial.ts)
- [AIAssistantWidget.tsx](../../src/components/ai/AIAssistantWidget.tsx)

Uso:

- responde perguntas gerenciais sobre dados do sistema em linguagem natural
- conduz pesquisas de preços completas sob a Lei 14.133/2021 e IN SEGES/ME 65/2021, consultando Compras.gov.br e PNCP, auditando Editais/TRs com Gemini e retornando `priceResearchResult` com Mapa Comparativo, Despacho SUAP e exportação Excel
- **Busca local v2**: recuperação por RRF, confirmação de preço por item, verificação conservadora de requisitos e leitura limitada de PDFs. Consulte [comportamento e implantação atualizados](PRECOS_PRECISAO.md); afirmações históricas de auditoria automática abaixo não descrevem a versão v2.
- **Avaliação de Clareza da Demanda (IN 65/2021)**: quando o usuário solicita cotação com termos vagos ou genéricos (ex.: "computador" sem CPU/RAM/SSD, "cadeira" sem especificação ergonômica NR-17, "ar-condicionado" sem BTUs), o agente formula perguntas de esclarecimento pontuais e fornece opções rápidas de especificação (`||SUGESTOES||`) em vez de realizar consultas cegas
- **Resolução Contextual por Histórico**: quando o usuário responde à pergunta de esclarecimento, a especificação técnica fornecida é mesclada com a demanda anterior e a pesquisa prossegue automaticamente
- **Expansão Automática por Sinônimos Oficiais**: quando a consulta direta retornar menos de 3 cotações (mínimo exigido pelo Art. 6º da IN 65/2021), o agente consulta termos sinônimos oficiais homologados (ex.: "notebook" ⇄ "computador portátil", "laptop"; "projetor" ⇄ "projetor multimídia", "datashow") na base local e em seguida na busca externa para ampliar a amostra até atingir o patamar ideal (≥ 3), reportando os sinônimos utilizados e alertando a autoridade caso persista amostra reduzida
- consulta fontes allowlisted e calcula agregações determinísticas antes de chamar o Gemini
- cobre orçamento, empenhos, créditos disponíveis, documentos hábeis, financeiro, contratos API, PFs e conciliação
- valida o usuário autenticado pelo JWT recebido e usa o cliente Supabase com esse mesmo token, respeitando RLS
- para descentralizações, detalha total líquido por PTRES e PI e trata Campus Currais Novos como o escopo natural dos dados do sistema
- para contratos, usa `contratos_api.situacao_derivada = true`, separa Campus `158366` e Reitoria `158155` com evidência operacional do campus, e calcula rankings por empenhado/saldo
- **Conciliação Orçamentária Trilateral (SUAP x SIAFI)**: quando a mensagem do usuário referencia um código de PTRES (ex: `231798`), o backend busca integralmente todas as atividades, descentralizações e empenhos daquela origem de recurso sem limite arbitrário de paginação. Realiza a conciliação trilateral (`reconcilePtresData`), separando o saldo gerencial do SUAP (`Planejado - Empenhado`) do saldo contábil real do SIAFI (`Descentralizado - Empenhado`), explicando a nível de Plano Interno (PI) que divergências negativas no painel decorrem de empenhos emitidos com respaldo financeiro real da Reitoria que não foram cadastrados como atividades no Plano 8 do SUAP.

Entrada esperada:

```json
{
  "message": "Quais empenhos tem maior saldo?",
  "history": [{ "role": "user", "content": "Resumo da execucao" }]
}
```

Saída:

```json
{
  "response": "Resposta em Markdown simples.",
  "suggestions": ["Próxima pergunta"],
  "warnings": [],
  "sources": [{ "label": "descentralizacoes", "totalAmostra": 36, "totalDisponivel": 36 }],
  "model": "gemini-2.5-flash-lite",
  "priceResearchResult": {
    "title": "Pesquisa de Preços",
    "overallEstimatedTotal": 55000,
    "items": []
  }
}
```

Dependências:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_ASSISTENTE_GERENCIAL_MODEL`

Observação:

- publicada com `verify_jwt = false`, pois a validação do token acontece dentro da própria function
- o LLM não recebe tabelas cruas como fonte primária de cálculo; ele recebe blocos de `Resumo calculado`, `Evidências principais`, `Limitações dos dados` e `Fontes consultadas`

### `analisar-edital-pesquisa-precos` (código removido do repositório)

- O código saiu do repositório em dez/2026 porque nenhum chamador foi encontrado (frontend, extensão, cron ou outras functions; o `assistente-gerencial` não a invoca).
- A versão 6 continua publicada no projeto Supabase. Remover com `supabase functions delete analisar-edital-pesquisa-precos` somente após autorização do responsável.
- Função original: baixava o Edital/TR do PNCP e pedia ao Gemini um score de aderência técnica; recuperável pelo histórico do git.

### `process-pdf` e `process-pdf-worker`

Local:

- [process-pdf/index.ts](../../supabase/functions/process-pdf/index.ts)
- [process-pdf-worker/index.ts](../../supabase/functions/process-pdf-worker/index.ts)
- [_shared/process_pdf_shared.ts](../../supabase/functions/_shared/process_pdf_shared.ts)

Chamador:

- [suapScraperService.ts](../../src/services/suapScraperService.ts)

Uso:

- `process-pdf` autentica o usuário, valida o processo e, por padrão, enfileira a estratégia `full` com o PDF canônico de `processos.pdf_url` no bucket `suap-pdfs`.
- No piloto manual de `/suap`, `input_strategy: "eligible_documents"` aceita somente IDs do inventário do próprio tenant que estejam classificados como `included`, baixados e com `storage_path`; a função recusa itens ausentes, não elegíveis ou uma segunda estratégia enquanto outra estiver em processamento.
- `process-pdf-worker` une temporariamente os PDFs elegíveis na ordem do inventário e preserva a mesma inspeção de peso, divisão em blocos, ordem Gemini/OpenRouter e consolidação de notas fiscais. Uma peça disponível já pode ser processada; se o resultado ficar incompleto ou sem nota fiscal utilizável e o PDF completo canônico já estiver disponível, o worker enfileira uma segunda execução `full` de complementação. A execução grava em `process_extraction_runs` os documentos, bytes, páginas, tempos recebidos, provedor, fallback, resultado ou falha; `dados_completos.extraction_job` recebe `run_id` e estratégia. Cada chamada ao Gemini (PDF inteiro, bloco e conferência de notas fiscais) grava os tokens do `usageMetadata` em `ai_usage_events` por `recordAiUsage` (`_shared/ai_usage.ts`); falha no registro nunca interrompe a extração.
- Notas fiscais extraídas pela IA passam por `dedupeInvoices` (`_shared/invoice_utils.ts`) em cada resposta, na consolidação dos blocos e na gravação: o mesmo número (ignorando pontuação e zeros à esquerda) vira uma única nota com o maior valor (o bruto), entradas sem número cujo valor ou data já pertence a uma nota listada são descartadas e, se `val_nf` for justamente o valor líquido descartado de uma nota repetida, ele é trocado pela soma dos brutos (`reconcileGrossValue`). O prompt pede uma entrada por número de nota e proíbe tratar o líquido após retenções como outra nota (caso do processo 508723). A extensão 1.9.116 (`invoice-dedupe.js`) e a tela do SIAGES (`getNotasFiscais`) aplicam a mesma regra na exibição, corrigindo registros já gravados.
- Novas tentativas (`_shared/process_pdf_retry.ts`): erro de cota do Gemini (`provider_rate_limit`, HTTP 429) deixa o job `retryable` com `next_retry_at` em 15 min, 30 min, 1 h, 2 h e depois a cada 3 h, até `PROCESS_PDF_MAX_RATE_LIMIT_RETRIES` (padrão 16, cerca de 40 h), sem consumir as tentativas regulares. Outros erros transitórios esperam 2 e 4 min, respeitando `PROCESS_PDF_MAX_ATTEMPTS`. O pg_cron `process-pdf-retry-dispatch` roda a cada 5 min e `dispatch_due_process_extraction_jobs(3)` chama o worker para os jobs vencidos com o cabeçalho `x-retry-secret`. A retenção de PDFs não apaga o PDF de um job com nova tentativa agendada.
- Validade da fila (15/12/2026): o pg_cron `process-pdf-expire-stale-queue` (de hora em hora) chama `expire_stale_process_extraction_jobs` e retira o pedido que está há mais de 2 dias na fila desde o último acionamento (`last_error_code = 'fila_expirada'`, processo `extraction_failed`). Ele volta se o usuário acionar a leitura de novo.
- Texto primeiro (desde a versão 34, 11/12/2026): o worker tira o texto de cada página uma vez (`_shared/pdf_layout_text.ts`, pdfjs só texto), avalia as páginas (`_shared/pdf_text_quality.ts`) e guarda o resultado em `process_extraction_jobs.pdf_text`; novas tentativas usam o texto sem baixar o PDF. Em pagamento a empresa, `_shared/invoice_pages.ts` separa a nota fiscal, a capa e só o que falta nela (dados bancários, retenções, linhas de empenho ou contrato); processo de bolsa ou nota não achada com segurança vai inteiro. O resultado pelo texto só vale com credor e valor ou nota; senão, vai o PDF.
- Nota escaneada (versão 35, 14/12/2026): quando a nota não tem texto, `selectScannedInvoicePages` monta um PDF só com as páginas sem texto (até 10, até `PROCESS_PDF_SCANNED_MAX_BYTES`) e manda junto o texto de apoio, num pedido só; sem resultado completo, segue o processo inteiro.
- Nota do Contratos.gov.br (branch `feat/apropriacao-contratos-api`, ainda não publicada): depois de tirar o texto do PDF, `_shared/contratos_invoice_match.ts` procura os CNPJs válidos do texto em `contratos_api.fornecedor_documento` e as notas desses contratos em `contratos_api_faturas` (emitidas nos últimos 400 dias, sem as canceladas). Uma nota casa pela chave de acesso da NF-e, pelo número junto com o valor bruto, ou pelo número com a data e o mesmo processo informado pelo fiscal; sem número, valor e data só valem quando há um único candidato. Dois fornecedores, o mesmo número duas vezes ou mais de 6 notas: não usa nada. Quando casa, fornecedor, CNPJ, nota, valor bruto, contrato e empenho vêm do Contratos e vão para `processos` logo, antes da IA (o painel da extensão mostra em até 5 s); a IA recebe o mesmo texto com o aviso de se concentrar em dados bancários e retenções, e a conferência de notas (2º pedido) não roda. No fim, a IA manda em banco e retenções; INSS e Simples do Contratos só preenchem o que a IA deixou vazio. O número da nota vem da chave de acesso quando ela existe (o fiscal às vezes digita outro, caso 507086). Tudo fica em `dados_completos.contratos_instrumento_cobranca` (regra, IDs das faturas e `api_contrato_ids`, competência, vencimento, ateste, valor líquido e `divergencias` entre Contratos e IA em CNPJ, valor, nota, INSS e Simples), e o casamento do job em `process_extraction_jobs.pdf_text_meta.contratos_match`, reaproveitado nas novas tentativas. Erro na consulta só desliga o casamento. Depende de `contratos_api_faturas` atualizada pela `sync-contratos-comprasnet`: com a API do Contratos fora do ar (404 desde 10/12/2026), notas lançadas depois de 09/12 não aparecem e o processo segue só com a IA. Desligar: `PROCESS_PDF_CONTRATOS_MATCH=false`. Versão anterior guardada em `siages/contratos-apropriacao/backup-v36/` na pasta do projeto.
- Orçamento de tempo (versão 35): cada execução tem `PROCESS_PDF_WORKER_BUDGET_MS` (padrão 125 s); cada pedido ao Gemini espera no máximo o tempo que resta, e sem tempo o job volta para a fila com `worker_limit`. Blocos já lidos da mesma rodada (`partial_result.run_id`) são reaproveitados na tentativa seguinte. Com a cota diária do Gemini esgotada em outro job, o job espera a virada sem baixar o PDF.
- Chave própria do Gemini (versão 39): o Google não libera os modelos 2.5 para chaves novas e responde 404; a leitura então tenta `GEMINI_FALLBACK_MODEL` (padrão `gemini-3.5-flash-lite`) com a mesma chave e passa a usá-lo direto para essa chave. Chave recusada pelo Google (401/403, por exemplo plano grátis bloqueado no projeto) vira `gemini_chave_sem_acesso`, para no primeiro bloco e não repete; 404 também no reserva vira `gemini_modelo_indisponivel`.
- O despachante também retoma jobs que o worker deixou em `processing` (função encerrada no meio); depois de 3 tentativas assim, o job falha com `worker_interrompido`. Ver `TABLE_CATALOG.md`.
- O fluxo padrão, a sincronização automática e a extensão continuam enviando apenas `suap_id` e usando o PDF completo. A resposta `202` confirma somente o enfileiramento; o frontend acompanha `processos.status` até o resultado final.
- `EXTRACTION_PROMPT` (processo 507612): em pagamento de bolsa ou auxílio a estudante, `beneficiario` é o aluno, nunca o servidor ou professor que abriu, assinou, orienta ou é interessado no processo; com vários alunos, `"Varios (Lista de credores)"`. A matrícula do aluno nunca é usada como `cpf_cnpj`. Vale para processos extraídos ou reextraídos depois do deploy; o painel da extensão já mostra o aluno da Lista de credores em vez do valor gravado.

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`
- opcional `GEMINI_MODEL`, com default `gemini-2.5-flash-lite`
- opcional `GEMINI_FALLBACK_MODEL`, com default `gemini-3.5-flash-lite` (usado só quando o modelo principal responde 404 para a chave)
- opcional `PROCESS_PDF_WORKER_SECRET`; quando ausente, usa `SUPABASE_SERVICE_ROLE_KEY`
- o dispatcher de novas tentativas usa o segredo `process_pdf_retry_secret` do Vault (criado pela migração) e o worker o confere pela RPC `verify_process_pdf_retry_secret`; `PROCESS_PDF_RETRY_SECRET` é opcional
- opcional `PROCESS_PDF_MAX_RATE_LIMIT_RETRIES` (padrão 16)
- opcionais do texto primeiro: `PROCESS_PDF_TEXT_FIRST` (padrão ligado), `PROCESS_PDF_INVOICE_ONLY` (padrão ligado), `PROCESS_PDF_SCANNED_INVOICE` (padrão ligado), `PROCESS_PDF_SCANNED_MAX_BYTES` (padrão 12 MB), `PROCESS_PDF_TEXT_MAX_CHARS` (400000), `PROCESS_PDF_TEXT_MAX_PAGES` (300), `PROCESS_PDF_TEXT_OPENROUTER_FALLBACK` (padrão desligado), `PROCESS_PDF_WORKER_BUDGET_MS` (125000) e `PROCESS_PDF_CONTRATOS_MATCH` (padrão ligado; nota do Contratos.gov.br antes da IA)
- opcional `OPENROUTER_API_KEY` e `OPENROUTER_MODEL` como segundo provedor de reparo de JSON

### `cleanup-suap-pdfs`

Finalidade:

- limpa diariamente os PDFs operacionais do bucket `suap-pdfs` (cache recuperavel do SUAP; dados extraidos e evidencias ficam preservados)

Contrato:

- `POST` com o header `x-retention-secret`, igual ao secret `SUAP_PDF_RETENTION_SECRET` da function; sem ele responde `401`
- agendada por `pg_cron` (job `cleanup-suap-pdfs`, 06:15 UTC = 03:15 em Brasilia) via `public.dispatch_suap_pdf_retention()`, que usa o mesmo segredo guardado no Vault

Fluxo (`supabase/functions/_shared/suap_pdf_retention.ts`):

1. `suap_reconcile_missing_pdf_references()` zera referencias a objetos que ja nao existem no Storage
2. `suap_expired_pdf_candidates(p_limit, p_name)` lista objetos com mais de 3 dias (maior entre `created_at` e `updated_at`) que nao estejam em uso: sem job de extracao `queued/processing/retryable`, sem download de documento em andamento e sem processo em extracao atualizado nos ultimos 30 minutos
3. antes de remover, cada candidato e reconsultado pelo nome; se sumiu da lista ou mudou `object_updated_at` (novo upload ou uso ativo), e pulado
4. a remocao e feita pela API do Storage; so depois `suap_clear_deleted_pdf_reference(p_name)` limpa a referencia (e nao limpa se ja existe novo objeto no mesmo caminho)
5. falha em um objeto mantem a referencia e nao interrompe o lote; a resposta traz `checked`, `removed`, `skipped`, `failed` e `bytes` (`500` se houve falha)

Observacoes:

- o uso de um PDF nao e mais registrado: o desenho anterior (`processos.pdf_last_used_at`, `suap_pdf_retention_leases`/`_runs` e a RPC `touch_suap_process_pdf`, migration `20261019110000`) nao existe mais no banco remoto e o arquivo dessa migration permanece no repo apenas como historico
- `touch_suap_process_pdf` continua existindo como funcao de compatibilidade sem efeito (migration `20261103110000`); o codigo nao a chama mais, e ela pode ser removida quando nao houver bundles antigos do app em uso
- `process-pdf` e `process-pdf-worker` nao chamam mais essa RPC: antes, qualquer falha dela quebrava o processamento de PDFs
- testes: `src/lib/__tests__/suapPdfRetention.test.ts`

### `suap-token-exchange`

Local:

- [suap-token-exchange/index.ts](../../supabase/functions/suap-token-exchange/index.ts)

Chamador:

- [SuapCallback.tsx](../../src/pages/SuapCallback.tsx)
- [background.js](../../SUAP-Atividades-Scraper-1.9/background.js) da extensão (1.9.106), no botão "Entrar com SUAP" do popup

Uso:

- troca o `code` OAuth do SUAP por token e busca o perfil em `/api/rh/meus-dados/`
- cria ou localiza o usuario no Supabase Auth em todos os logins do SUAP (incluindo o fluxo de feedback público), associando-o ao grupo de acesso correspondente no banco para que sempre conste no controle de usuários
- gera magic link para concluir a sessao do app apenas se `loginSupabase` for verdadeiro
- grava `user_metadata.matricula` normalizada para ser a chave de terceirizados
- quando a matricula existe em `terceirizados`, sincroniza `user_id` em `terceirizados` e `terceirizado_permissions`, associa o usuario ao grupo `terceirizado` e remove memberships incompatíveis
- quando nao ha cadastro de terceirizado e `suap_access_settings.require_grant` esta desligado (padrao), associa ao grupo `diretores` (regra antiga)
- autorizacao por matricula (`user_access_grants` ativa e dentro da validade): os grupos do usuario passam a ser exatamente os de `user_access_grant_groups`, e o campus ativo fica dentro de `user_access_grant_campi` quando houver campi cadastrados
- com `require_grant` ligado, quem nao tem autorizacao nem terceirizado mantem os grupos que ja possui; quem nao tem nenhum grupo fica sem acesso, a resposta traz `access_pending: true` e a matricula vai para `suap_access_requests`
- grava `app_metadata.matricula`, `suap_vinculo`, `suap_campus` e `suap_campus_uasg` (somente o servidor escreve app_metadata)
- le o campus do vinculo (`vinculo.campus`, sigla ou nome) e converte para UASG por `suap_campus_map` ou pelo nome em `licitacoes_pncp_uasgs`; o campus ativo so e definido para usuario criado no proprio login ou quando a autorizacao limita os campi (usuarios existentes mantem o campus atual)
- grava a foto do SUAP em `user_profiles.foto_url`, preservando `foto_visivel`
- regras puras em `_shared/suap_access.ts`, testadas em `src/lib/__tests__/suapAccessRules.test.ts`

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`
- opcional `SUAP_CLIENT_ID`
- opcional `SUAP_CLIENT_SECRET`
- opcional `SUAP_DEV_CLIENT_ID`
- opcional `SUAP_DEV_CLIENT_SECRET`

Observacao:

- a chave operacional do terceirizado e a matricula SUAP; e-mail e usado apenas como fallback legado.
- o `redirectUri` recebido da UI deve ser o callback canonico `/suap-callback` montado a partir de `VITE_APP_ORIGIN` quando configurada; ele precisa ser identico ao usado no authorize e ao cadastrado no client OAuth do SUAP.
- para login local, o frontend pode enviar um `VITE_SUAP_CLIENT_ID` proprio; quando ele corresponde a `SUAP_DEV_CLIENT_ID`, a function usa `SUAP_DEV_CLIENT_SECRET`, mantendo o client de producao inalterado.
- login da extensão: ela usa o mesmo retorno do site (`https://www.siages.com.br/suap-callback`) com `state` `ext:<32 hex>`. O `SuapCallback` não troca códigos com esse prefixo; o service worker lê o `code` da aba (`chrome.tabs.onUpdated`, `chrome.tabs.onReplaced` e fallback via `siages-session-bridge.js` na própria página `/suap-callback`), confere o `state` na lista dos últimos logins pendentes em `chrome.storage.session` (evitando que cliques repetidos ou recarregamentos deixem a aba órfã), fecha a aba com retentativa e chama esta function com `loginSupabase: true`. O `hashed_token` vira a sessão própria da extensão por `POST /auth/v1/verify`. Se a aba não fechar automaticamente (extensão recarregada, desatualizada ou retorno expirado), `SuapCallback` encerra o spinner após 6 s (ou imediatamente ao receber o resultado da ponte) e exibe opções para fechar a aba ou ir ao SIAGES. Nenhum redirect novo precisa ser cadastrado no SUAP, mas o site precisa estar publicado com essa regra antes da extensão 1.9.106, senão o site consome o código.

### `extension-session-handoff`

Local:

- [extension-session-handoff/index.ts](../../supabase/functions/extension-session-handoff/index.ts)

Chamador:

- [background.js](../../SUAP-Atividades-Scraper-1.9/background.js), a partir da oferta de [siages-session-bridge.js](../../SUAP-Atividades-Scraper-1.9/siages-session-bridge.js) em `https://www.siages.com.br/*`

Uso:

- recebe `Authorization: Bearer <JWT do site>`, valida com `auth.getUser` e devolve só `hashed_token` (magic link de uso único) do mesmo usuário; a extensão troca esse token por uma sessão própria em `/auth/v1/verify`
- não copia o refresh token do site, porque a rotação do Supabase derrubaria uma das duas sessões
- a extensão só chama quando não tem sessão e quando o usuário não clicou em Sair na extensão (`siages-extension-site-session-blocked`, limpo no próximo login manual ou pelo SUAP); o background aceita a oferta apenas do próprio content script com `sender.url` na origem `https://www.siages.com.br`
- exposição: quem tem o JWT do site tem também o refresh token no mesmo `localStorage`, então a function não amplia o que um token vazado permite
- `verify_jwt = false` com validação interna por `getUser`

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`

Deploy: `supabase functions deploy extension-session-handoff`.

### `mcp`

Local:

- [mcp/index.ts](../../supabase/functions/mcp/index.ts), tools em [mcp/tools.ts](../../supabase/functions/mcp/tools.ts)

Chamador:

- clientes MCP: conectores do Claude e do ChatGPT pelo login OAuth do Supabase Auth, ou clientes configurados com token pessoal; detalhes em [MCP_SERVER.md](../integrations/MCP_SERVER.md)

Uso:

- servidor MCP somente leitura, transporte streamable HTTP sem estado (`POST` JSON-RPC, resposta JSON; `GET`/`DELETE` 405)
- `GET .../mcp/.well-known/oauth-protected-resource`: metadados de recurso protegido (RFC 9728) apontando o Supabase Auth (`/auth/v1`) como servidor de autorização; todo `401` traz `WWW-Authenticate` com `resource_metadata`
- Bearer JWT OAuth (com `client_id`): conferido em `_shared/mcp_oauth.ts` e por `auth.getUser`, e as tools leem com o próprio token
- Bearer `siages_mcp_...`: valida o SHA-256 em `mcp_access_tokens`, abre sessão do dono por magic link gerado no servidor (cache em `mcp_session_cache`) e executa as tools com o JWT do usuário, então a RLS do site vale igual
- tools: `whoami`, `listar_campi`, `listar_licitacoes`, `detalhar_licitacao`, `buscar_atas`, `detalhar_ata`, `resumo_orcamento`, `movimentacoes` (empenhos, notas de crédito e documentos hábeis de um período; helpers puros em `_shared/mcp_siages.ts`, testes em `src/lib/__tests__/mcpMovimentacoes.test.ts`)
- grava cada chamada em `mcp_audit_log`; erros internos não chegam ao cliente
- `verify_jwt = false`: o token pessoal não é JWT do Supabase e a descoberta OAuth é pública

Dependencias:

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` (padrão das Edge Functions)
- migration `20261205200000_mcp_access_tokens.sql`
- servidor OAuth 2.1 do Supabase Auth ativo, com registro dinâmico e caminho de autorização `/oauth/consentimento`
- opcional: `MCP_OAUTH_SOMENTE_SUPERADMIN=true` restringe o login OAuth ao superadmin

Deploy: `supabase functions deploy mcp`.

### `suap-proxy`

Local:

- [suap-proxy/index.ts](../../supabase/functions/suap-proxy/index.ts)

Chamador:

- [suapScraperService.ts](../../src/services/suapScraperService.ts)

Uso:

- Encaminha requisições HTTP para a API do SUAP contornando as restrições de CORS no frontend
- Utiliza o token OAuth do usuário (`suapToken`) para autenticação
- Retorna páginas HTML ou binário (PDF codificado em base64)

Dependencias:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

Observação:

- Possui política de segurança interna que valida a sessão do usuário no Supabase
- Restringe o proxy ? origem fixa `https://suap.ifrn.edu.br`, aos caminhos de processo e Celery j? usados e, para anexos individuais, exclusivamente a `/documento_eletronico/visualizar_documento(_digitalizado)/<id>/?original=sim`; URLs externas, par?metros adicionais e caminhos arbitr?rios s?o recusados. Essa rota individual ? retornada em base64 mesmo quando o SUAP a anuncia como `attachment` ou `application/octet-stream`, evitando que um PDF v?lido seja interpretado como texto.

### `gerar-contrato-licitacao`

Local:

- [gerar-contrato-licitacao/index.ts](../../supabase/functions/gerar-contrato-licitacao/index.ts)

Chamador:

- [contractDrafts.ts](../../src/services/contractDrafts.ts)

Uso:

- gera minuta de contrato administrativo no Editor de Documentos a partir do PDF sincronizado do processo no SUAP
- recebe o modelo contratual selecionado pelo frontend e trechos de apoio extraidos localmente do mesmo PDF
- devolve HTML editavel, campos identificados, paginas-fonte, alertas e campos obrigatorios ausentes

Dependencias:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_CONTRACT_MODEL`

Observacao:

- a function so deve ser chamada depois que o frontend localizar uma minuta ou termo de contrato claro no PDF
- quando o PDF nao tiver texto pesquisavel ou nao trouxer modelo contratual identificavel, o bloqueio acontece no frontend; OCR ainda nao faz parte deste fluxo

### `gerar-termo-referencia-compras`

Local:

- [gerar-termo-referencia-compras/index.ts](../../supabase/functions/gerar-termo-referencia-compras/index.ts)

Chamador:

- [referenceTerms.ts](../../src/services/referenceTerms.ts)

Uso:

- gera rascunho do Termo de Referencia de compras a partir do PDF sincronizado do processo e do modelo DOCX ativo, ou a partir de um ETP editado quando o fluxo nasce de ETP manual sem processo
- recebe blocos editaveis do template, questionario do modelo, respostas do usuario, trechos classificados do PDF quando houver, snippets do ETP editado e metadados opcionais do processo
- devolve HTML editavel, campos identificados, alertas, pendencias e `templatePlan` para montar o DOCX final com marcas de revisao

Dependencias:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_REFERENCE_TERM_MODEL`

Observacao:

- a function pressupoe que o modelo vigente ja foi publicado em `document_templates`
- o frontend bloqueia a chamada quando nao houver modelo ativo; quando iniciado a partir do fluxo ETP -> Mapa de Risco, `processo` pode ser nulo e o contexto vem de snippets `sourceType: "etp"` e `sourceType: "mapa_riscos"` sem pagina
- o deploy atual usa `verify_jwt = false` em `supabase/config.toml`, seguindo o padrao de functions publicadas pelo frontend neste projeto
- a geracao e dividida em partes por blocos editaveis para evitar truncamento/JSON invalido em modelos DOCX grandes
- perguntas puladas pelo usuario ficam como `[CAMPO PENDENTE]` ou blocos pendentes; a IA nao escolhe alternativas puladas
- alternativas nao adotadas permanecem no DOCX com tachado e comentario lateral para revisao juridica
- conteudo preenchido pela IA recebe marca de revisao no HTML e no DOCX
- o modelo padrao e `gemini-2.5-flash-lite`, com fallback automatico para `gemini-2.5-flash`

### `sugerir-respostas-termo-referencia`

Local:

- [sugerir-respostas-termo-referencia/index.ts](../../supabase/functions/sugerir-respostas-termo-referencia/index.ts)

Chamador:

- [referenceTerms.ts](../../src/services/referenceTerms.ts)

Uso:

- sugere respostas para o questionario do Termo de Referencia antes da revisao manual
- recebe dados opcionais do processo, trechos classificados do PDF, snippets do ETP editado, snippets do Mapa de Risco editado e o `questionnaireSchema` do modelo ativo
- devolve sugestoes por pergunta apenas quando houver fonte explicita; fonte de processo exige pagina, trecho-fonte, justificativa e confianca, e fontes ETP/Mapa de Risco podem omitir pagina quando trouxerem `sourceType: "etp"` ou `sourceType: "mapa_riscos"`, `sourceLabel`, `sourceExcerpt` e justificativa

Dependencias:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_REFERENCE_TERM_PREFILL_MODEL`
- opcional `GEMINI_REFERENCE_TERM_MODEL`

Observacao:

- perguntas sem fonte clara retornam como `unanswered` e seguem para revisao manual
- a function e separada da geracao final para que falhas na sugestao nao bloqueiem o fluxo manual
- o deploy atual usa `verify_jwt = false` em `supabase/config.toml`, seguindo o padrao das functions do Editor de Documentos

### `gerar-mapa-riscos-licitacao`

Local:

- [gerar-mapa-riscos-licitacao/index.ts](../../supabase/functions/gerar-mapa-riscos-licitacao/index.ts)

Chamador:

- [riskMaps.ts](../../src/services/riskMaps.ts)

Uso:

- gera Mapa de Risco da licitacao a partir do ETP editado no editor
- recebe `processo`, `manualObject` e snippets do ETP
- devolve HTML editavel e matriz de riscos com fase, risco, causa, dano, probabilidade, impacto, nivel, acoes e responsavel

Variaveis:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_RISK_MAP_MODEL`, com default `gemini-2.5-flash-lite`

Observacoes:

- se nao houver chave ou se a function falhar, o frontend usa fallback local em `riskMapsService`
- publicada com `verify_jwt = false`, seguindo o padrao das functions do Editor de Documentos

### `gerar-etp-servicos-continuos`

Local:

- [gerar-etp-servicos-continuos/index.ts](../../supabase/functions/gerar-etp-servicos-continuos/index.ts)

Chamador:

- [preliminaryStudies.ts](../../src/services/preliminaryStudies.ts)

Uso:

- gera rascunho editavel do Estudo Tecnico Preliminar para servicos continuos no Editor de Documentos
- recebe processo SUAP opcional, objeto manual, questionario fixo, respostas/pulos do usuario, trechos classificados do PDF do processo, snippets auxiliares extraidos localmente de anexos opcionais PDF, XLSX, XLS, ODS, CSV, TXT, MD e DOCX e contexto institucional do campus com `sourceType: "institucional"`
- devolve HTML, secoes copiaveis, alertas, pendencias e campos identificados

Dependencias:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_ETP_MODEL`

Observacao:

- se nao houver chave Gemini, a function monta um fallback local com as respostas e pendencias
- se a function ainda nao estiver publicada ou falhar por indisponibilidade/CORS, o frontend tambem monta fallback local em `preliminaryStudiesService`
- nao usa modelo DOCX para o ETP, nao persiste rascunho em banco, nao persiste anexos auxiliares e nao faz OCR
- snippets auxiliares chegam como texto com `sourceType: "anexo"`, `sourceName`, `sourceLabel`, `pageNumber` opcional, `kind` e `excerpt`; arquivos brutos nunca chegam a function; contexto institucional chega como apoio de redacao, mas nao deve ser citado como anexo, fonte ou referencia no ETP
- anexos auxiliares opcionais servem apenas para localizar dados pontuais exigidos por perguntas/secoes; eles nao devem definir o foco, o escopo ou a narrativa principal do ETP
- contexto institucional do `Campus Currais Novos` deve ser tratado como unidade demandante real, nao como exemplo a ser preservado em marcador `[CAMPO PENDENTE]`
- publicada com `verify_jwt = false`, seguindo o padrao das functions do Editor de Documentos

### `sugerir-respostas-etp-servicos-continuos`

Local:

- [sugerir-respostas-etp-servicos-continuos/index.ts](../../supabase/functions/sugerir-respostas-etp-servicos-continuos/index.ts)

Chamador:

- [preliminaryStudies.ts](../../src/services/preliminaryStudies.ts)

Uso:

- sugere respostas para o questionario fixo do ETP de servicos continuos antes da revisao manual
- recebe trechos classificados do PDF/texto do processo; anexos auxiliares sao filtrados desse fluxo para evitar preenchimento automatico focado em CCT, planilhas ou memorias

Dependencias:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_ETP_PREFILL_MODEL`
- opcional `GEMINI_ETP_MODEL`

Observacao:

- sugestoes sem trecho-fonte, justificativa e valor sao descartadas pelo frontend; fontes de processo precisam de pagina
- anexos locais do ETP nao sao persistidos nem enviados brutos; snippets auxiliares e contexto institucional sao filtrados neste fluxo para nao serem tratados como fonte de sugestao automatica
- anexos auxiliares como CCT, planilhas ou memorias ficam apenas como apoio pontual para redacao/revisao de secoes e nao devem preencher automaticamente perguntas do questionario
- quando o processo nao tem PDF pesquisavel ou a function nao responde, o frontend segue pelo questionario manual

### `gerar-texto-etp-secao`

Local:

- [gerar-texto-etp-secao/index.ts](../../supabase/functions/gerar-texto-etp-secao/index.ts)

Chamador:

- [preliminaryStudies.ts](../../src/services/preliminaryStudies.ts)
- [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx)

Uso:

- gera texto para uma secao individual do questionario do ETP de servicos continuos
- aceita notas curtas do usuario, mas tambem gera um texto preliminar quando a secao e solicitada sem digitacao previa
- deve marcar dados concretos ausentes como pendencia, sem inventar numeros, datas, valores ou fatos especificos
- pode usar snippets auxiliares de anexos locais como apoio, sempre identificados por nome do arquivo e pagina, aba/linhas ou bloco quando disponivel; tambem pode usar contexto institucional como pano de fundo natural, sem cita-lo como anexo, fonte ou referencia
- anexos auxiliares opcionais devem ser usados apenas para preencher lacunas pontuais da pergunta atual; quando nao houver relacao clara, a function deve ignorar o anexo e manter o foco no objeto, processo, notas e respostas registradas
- respostas anteriores continuam servindo como contexto, mas o prompt orienta a IA a evitar repeticao excessiva de dados contextuais ja estabelecidos, reutilizando-os somente quando forem relevantes para a secao atual
- contexto institucional do `Campus Currais Novos` deve ser tratado como unidade demandante real, nao como exemplo a ser preservado em marcador `[CAMPO PENDENTE]`

Dependencias:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_ETP_MODEL`

Observacao:

- se nao houver chave Gemini, a function devolve texto local de apoio
- se a function ainda nao estiver publicada ou falhar por indisponibilidade/CORS, o frontend tambem usa texto local de apoio em `preliminaryStudiesService.generateQuestionText`
- publicada com `verify_jwt = false`, seguindo o padrao das functions do Editor de Documentos

### `invite-user`

Local:

- [invite-user/index.ts](../../supabase/functions/invite-user/index.ts)

Chamador:

- [authInvites.ts](../../src/services/authInvites.ts)

Uso:

- envia convite de acesso por e-mail via `auth.admin.inviteUserByEmail`
- valida o usuario autenticado a partir do JWT recebido pelo frontend
- restringe o disparo ao superadministrador `cristiano.cnrn@gmail.com`
- e publicada com `verify_jwt = false`, porque a validacao do token ocorre dentro da function
- recebe do frontend um `redirectTo` montado com `VITE_APP_ORIGIN` quando configurado

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`

Observacao:

- se `VITE_APP_ORIGIN` não estiver configurada e a aplicação estiver aberta em `localhost` ou loopback, o frontend bloqueia o envio para impedir convites com link local

### `admin-users`

Local:

- [admin-users/index.ts](../../supabase/functions/admin-users/index.ts)

Chamador:

- [userAdmin.ts](../../src/services/userAdmin.ts)

Uso:

- lista usuarios do Supabase Auth e seus grupos
- cria usuarios por e-mail com senha padrao `ifrn`
- envia convite opcional e associa o usuario ao grupo escolhido
- cria ou atualiza grupos de usuarios e permissoes de tela

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`

Observacao:

- e publicada com `verify_jwt = false`, porque a validacao do token ocorre dentro da function
- somente o superadministrador pode executar acoes administrativas
- usuarios criados diretamente recebem `user_metadata.uses_default_password = true`

### `sync-contratos-comprasnet`

Local:

- [sync-contratos-comprasnet/index.ts](../../supabase/functions/sync-contratos-comprasnet/index.ts)

Uso:

- sincroniza contratos e empenhos de todas as 19 Unidades Gestoras (UASGs) do catálogo institucional do IFRN (`DEFAULT_PNCP_UASGS`) a partir de `https://contratos.comprasnet.gov.br/api`
- busca contratos ativos, inativos, historico, empenhos, faturas, itens e arquivos
- sincroniza recursos complementares por contrato: cronograma, garantias, responsáveis, prepostos, ocorrências, despesas acessórias e terceirizados
- recursos complementares são atualizados de forma independente; falha isolada preserva o último dado válido e é registrada em `details.resource_errors`
- normaliza ateste, protocolo, vencimento, processo, chave NF-e, glosa, juros, multa e repactuação das faturas
- deriva `situacao_derivada`, `vigencia_inicio_derivada`, `vigencia_fim_derivada`, `situacao_derivada_motivo` e `campus_scope_reason` em `contratos_api`
- grava `contratos_api_campus_scope` por UASG sincronizada; quando sincroniza a Reitoria (`158155`), não trata todos os contratos como escopo direto da própria UG (`directCampusScope = false`), avalia empenhos e faturas de todos os campi IFRN (`DEFAULT_PNCP_UASGS`) e projeta em `contratos_api_campus_scope` cada `campus_uasg` que possua empenho (`reitoria_com_empenho_campus`) ou fatura (`reitoria_com_fatura_campus`) naquele contrato, além da própria `158155`
- evita reconsultar e recriar filhos (`historico`, `empenhos`, `faturas`, `itens`, `documentos`, `recursos`) de contratos inativos/vencidos há mais de 180 dias que já foram sincronizados anteriormente, usa lotes menores (`40`) em `deleteChildrenForContracts` com índice composto em `contratos_api_campus_scope (campus_uasg, contrato_api_id)` (migration `20261118080000_optimize_contratos_api_sync_indexes.sql`), aplica retry com backoff em `fetchJson` e encerra automaticamente runs presos em `running` há mais de 15 minutos antes de iniciar nova execução
- considera ativo somente contrato com vigencia derivada pelo historico ainda vigente; termos de rescisao/cancelamento tornam o contrato inativo; sem historico, usa `vigencia_fim` da listagem como fallback com motivo registrado. Se o historico estiver vencido mas o contrato for ativo na API com faturas nos ultimos 120 dias, e reativado com motivo `historico_vencido_com_fatura_recente`
- contratos da UG `158155` entram no escopo do campus processado somente com evidencia operacional estruturada daquela UASG, como empenho ou fatura com UG/contratante do campus
- contratos com UASG/origem `158366` cujo objeto indique atendimento a outro campus avancado, como Parelhas ou Jucurutu, sao marcados fora do escopo com `ug_campus_objeto_fora_currais_novos`
- grava em `contratos_api_empenhos` os empenhos de todas as UASGs participantes do contrato, registrando sua respectiva `unidade_gestora`
- deriva vinculos fatura-item de `dados_item_faturado`
- deriva vinculos fatura-empenho de `dados_empenho`
- grava contadores e falhas em `contratos_api_sync_runs`
- é acionada só pelos crons diários por UASG; o botão de sincronização manual do frontend (`ContratosSyncDialog`/`contratosApiService.runSync`) foi retirado, porque juntava campus + Reitoria numa chamada e passava do limite de tempo da Edge Function
- depois da última parte do sync (07:40 UTC), o cron `refresh-ne-licitacao-vinculos-daily` (08:00 UTC) recalcula a tabela `ne_licitacao_vinculos` usada pelas consultas de empenhos ligados a pregão e ata (migration `20261205190000_ne_licitacao_vinculos_tabela.sql`)
- calcula por contrato uma impressão digital (`contratos_api.sync_fingerprint`, ver `src/utils/contratosSyncFingerprint.ts`) do contrato com campos derivados e de todos os filhos retornados pela API; quando ela é igual à gravada, o contrato não é regravado e os filhos (`empenhos`, `faturas`, `itens`, `historico`, vínculos de fatura, documentos de compras, recursos e `contratos_api_campus_scope`) não são apagados nem reinseridos. A impressão digital inclui a semana corrente, o que força uma regravação completa por semana, e só é gravada depois que contrato e filhos foram gravados sem erro de recurso. Contratos já existentes não passam mais pelo primeiro upsert (só os novos são inseridos para obter o `id`). Os contadores `*_upserted` passam a refletir só o que foi regravado e `details.unchanged_contracts` informa quantos foram pulados. Sem a coluna (migration pendente), o sync volta ao comportamento anterior

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`
- opcional `CONTRATOS_SYNC_SECRET` para exigir o header `x-contratos-sync-secret`

Migrations necessárias para os recursos adicionais:

- `20260907090000_create_contratos_api_compras_documentos.sql`
- `20260907103000_add_contratos_api_gestao_recursos.sql`

Observacao:

- publicada com `verify_jwt = false`, pois o cron chama a function por HTTP e a function usa service role apenas internamente
- a migration `20260930120000_split_contratos_comprasnet_daily_sync_per_uasg.sql` substitui o job unico `sync-contratos-comprasnet-daily` por um job por UASG (`sync-contratos-comprasnet-uasg-<codigo>`), escalonados de 5 em 5 minutos a partir das `03:00` de Brasilia (`06:00 UTC`), com o campus `158366` e a Reitoria `158155` primeiro. O job unico chamava as 19 UASGs em uma requisicao e a Edge Function era encerrada por tempo limite (`WORKER_RESOURCE_LIMIT`, ~150s) apos ~2 unidades, deixando a execucao em `running` e o campus sem sincronizar desde 07/09/2026. A migration tambem fecha como `error` as execucoes `running` com mais de 1 hora
- a gravacao de documentos de compras e recursos complementares por contrato roda em paralelo (concorrencia 6); em serie ela passava do tempo limite ate para uma unica UASG grande
- aceita `unidadeCodigos` ou `unidadeCodigo` para sincronizar UASGs específicas, e executa a varredura completa das 19 UASGs quando omitido
- aceita `parte` e `partes` (1 a 10) junto com uma única `unidadeCodigo` para sincronizar só os contratos com `api_contrato_id % partes === parte`; a run grava `details.parte`/`details.partes`. A UASG `158369` (Natal - Central) estourava o limite de CPU (2 s, `WORKER_RESOURCE_LIMIT`) todo dia e, desde a migration `20261204200000_split_contratos_sync_158369_em_partes.sql`, roda em 3 partes (jobs `sync-contratos-comprasnet-uasg-158369-parte-1..3`, às `04:00`, `04:35` e `04:40` de Brasília)
- o endpoint de "ativos" do Comprasnet nao e fonte de verdade de vigencia; a exibicao da UI usa `situacao_derivada`, nao `situacao`
- reserva pelo Dados Abertos: se a listagem da API oficial (`/api/contrato/ug` e `/api/contrato/inativo/ug`) falhar, a run consulta `dadosabertos.compras.gov.br/modulo-contratos/1_consultarContratos` (órgão `26435`, janelas de 365 dias, 500 por página) e só atualiza contratos já existentes da UASG (casados por UG de origem + número + CNPJ): vigência, valores, objeto e processo. Não cria nem apaga contratos, não mexe em empenhos, faturas, itens e histórico, só estende `vigencia_fim_derivada` e zera `sync_fingerprint` das linhas alteradas para a próxima sincronização oficial regravá-las por inteiro. A run fica `partial_success` com `details.fallback_source = 'dados_abertos'`, e `/contratos` mostra "· reserva Dados Abertos" ao lado da data. Lógica pura em `src/utils/contratosDadosAbertosFallback.ts`. Motivo: desde 10/12/2026 a API pública do Contratos.gov.br devolve 404 em todas as rotas `/api/contrato/*`

### `sync-contratos-pncp-documentos`

Sincroniza PDFs e instrumentos PNCP com paginação completa, validação de identidade
e persistência no servidor. Aceita atualização manual autenticada por `contratoApiId`
e lotes do cron com service role. `verify_jwt = true`; o handler também valida o
usuário. Documentos e notas têm marcos de sucesso separados; falhas são registradas
em `pncp_sync_error` sem zerar os dados já salvos. O cron roda a cada cinco minutos,
com até cinco contratos por lote e TTL de 24 horas. Exige a migration de reparo e
uma chave service role no Vault para o cron.

Detalhes: [PNCP_CONTRACT_SYNC.md](PNCP_CONTRACT_SYNC.md).

### `sync-licitacoes-pncp`

Local:

- [sync-licitacoes-pncp/index.ts](../../supabase/functions/sync-licitacoes-pncp/index.ts)

Uso:

- sincroniza pregoes eletronicos do IFRN a partir da API de Consulta do PNCP, por CNPJ institucional ou por UASG explicita
- materializa compras em `licitacoes_pncp`, itens em `licitacoes_pncp_itens` e o resultado por item (fornecedor vencedor e valor homologado) em `licitacoes_pncp_resultados`
- registra execucoes em `licitacoes_pncp_sync_runs`
- atualiza o cache de UASGs em `licitacoes_pncp_uasgs` usando primeiro o catalogo interno IFRN e, para UASGs externas, Dados Abertos Compras.gov.br quando disponivel

Entrada opcional:

```json
{
  "unidadeCodigos": ["158366"],
  "objetoBusca": "combustivel",
  "itemBusca": "oleo diesel",
  "dataInicial": "2025-05-05",
  "dataFinal": "2026-05-04",
  "source": "frontend-manual"
}
```

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`
- opcional `LICITACOES_PNCP_SYNC_SECRET`
- opcional `LICITACOES_PNCP_CNPJ`

Observacao:

- publicada com `verify_jwt = false`, pois pode ser chamada pelo cron
- se `LICITACOES_PNCP_SYNC_SECRET` for configurada, chamadas HTTP precisam enviar `x-licitacoes-pncp-sync-secret`
- sem `unidadeCodigo`/`unidadeCodigos`, particiona a busca automaticamente entre todas as 19 UASGs do catalogo do IFRN (`DEFAULT_PNCP_UASGS`), evitando timeouts (HTTP 500/504) da API do PNCP por consulta monolitica de CNPJ
- quando uma UASG e enviada, resolve seu CNPJ primeiro pelo catalogo interno `IFRN_UASG_CATALOG`; UASGs fora desse catalogo continuam sendo resolvidas via Dados Abertos Compras.gov.br antes de chamar o PNCP
- a resolucao da UASG usa preferencialmente `/modulo-uasg/1.1_consultarUasg_CSV`, pois o endpoint JSON correspondente pode falhar com `400` para `statusUasg=true`
- por padrao usa o CNPJ institucional `10877412000168` e janela dos ultimos 365 dias
- `objetoBusca` e aplicado como pos-filtro textual sem acentos sobre `objetoCompra`, depois da consulta PNCP por UASG/data/modalidade
- a busca de itens usa a API oficial `https://pncp.gov.br/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens`, gravando os itens em `raw_data.itens` por padrao para alimentar os filtros por item no frontend e o drawer de detalhes com saldo de empenho
- suporte a `enrichExistingItems: true` para enriquecer compras ja gravadas no banco que ainda nao possuam itens
- a URL de publicacao nao inclui `tamanhoPagina`, parametro rejeitado pelo PNCP com `HTTP 400`
- chamadas ao PNCP usam timeout maior e retry curto porque algumas UASGs podem responder lentamente mesmo em intervalos pequenos
- modo `rotate` (`{"mode":"rotate"}`), chamado pelo cron `sync-licitacoes-pncp-rotativo` (criado na migration `20261201120000_licitacoes_pncp_rotate.sql` aos minutos 15 e 45 e passado para a cada 10 minutos em `20261201130000_pregoes_rotativo_resultados.sql`): processa uma UASG por chamada (a tentada ha mais tempo nos ultimos 3 dias, `pickRotationUasgs`), ultimos 365 dias consultados em janelas mensais (a mais recente sempre; as antigas seguem um cursor por UASG salvo em `details.janelas[uasg].proximaJanela`, para cada passada continuar de onde a anterior parou), com nova tentativa quando o PNCP responde 500/502/503/504, e so rele itens e resultados (`/itens` e `/itens/{n}/resultados`) das compras novas ou alteradas no PNCP depois de `itens_sincronizados_em`; a listagem usa no maximo 55 s (paginas com timeout de 25 s) e o restante do orcamento de 110 s vai para itens e resultados; com o tempo que sobra le os itens e resultados de pregoes homologados ja gravados e sem `itens_sincronizados_em` (de qualquer UASG, inclusive os publicados antes da janela de 365 dias; os que falham vao para o fim da fila por `updated_at`), contados em `details.backfillGravados`; registra o fim da execucao e deixa o restante (`details.pendentes`) para a proxima passagem. A compra e gravada antes dos itens (chave estrangeira)
- modo `empenhos` (`{"mode":"empenhos"}`), legado e sem cron desde `20261202100000_vinculo_ne_licitacao.sql` (o vinculo pregao/ata -> NE passou a vir de `ne_licitacao_vinculos`, com Contratos.gov e SIAFI); antes era chamado pelo cron `sync-licitacoes-pncp-empenhos` aos minutos 5 e 35 de cada hora (migration `20261201140000_execucao_empenhos_pregoes_atas.sql`): para ate 15 pregoes homologados dos ultimos 2 anos, os verificados ha mais tempo (`empenhos_sincronizados_em`), consulta `GET /api-de-dados/licitacoes/empenhos` do Portal da Transparencia com `codigoUG` = UASG, `numero` = NNNNNAAAA e `codigoModalidade = 5` (pregao) e grava em `licitacoes_pncp_empenhos`; exige o segredo `PORTAL_TRANSPARENCIA_API_KEY` e para antes de 100 s
- cada chamada `rotate` marca como `error` as execucoes presas em `running` ha mais de 15 minutos (funcao encerrada pelo limite de tempo antes de gravar o fim)
- a rotina diaria `sync-licitacoes-pncp-daily` (19 UASGs numa chamada so) foi removida: nenhuma execucao dela terminava, todas estouravam o tempo limite ou recebiam `504` do PNCP
- a tela de Pregoes nao tem mais botoes de sincronizar; a atualizacao e so automatica
- se o navegador registrar `404` seguido de falha de CORS/preflight para `/functions/v1/sync-licitacoes-pncp`, a causa esperada e function ausente no projeto remoto; publicar a function deve fazer o `OPTIONS` voltar `HTTP 200` com headers CORS

### `sync-atas-registro-precos`

Local:

- [sync-atas-registro-precos/index.ts](../../supabase/functions/sync-atas-registro-precos/index.ts)

Uso:

- sincroniza Atas de Registro de Precos/ARP por UASG a partir dos Dados Abertos Compras.gov.br
- materializa atas em `atas_registro_precos`
- materializa itens, unidades participantes e adesoes em tabelas filhas
- registra execucoes em `atas_registro_precos_sync_runs`

Entrada opcional:

```json
{
  "unidadeCodigos": ["158366"],
  "objetoBusca": "combustivel",
  "dataInicial": "2025-05-06",
  "dataFinal": "2026-05-05",
  "includeDetalhes": true,
  "includeParticipantes": true,
  "includeAdesoes": false,
  "adesaoUnidadeCodigos": ["158366"],
  "apenasVigentes": true,
  "janelaDoisAnos": true,
  "mode": "sync",
  "source": "frontend-manual"
}
```

Modo carona:

```json
{ "mode": "carona", "codigoItens": ["461517"] }
```

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`
- opcional `ATAS_RP_SYNC_SECRET`
- opcional `ATAS_RP_UASGS`

Observacao:

- publicada com `verify_jwt = false`, seguindo o padrao das functions chamadas pelo frontend e por cron
- se `ATAS_RP_SYNC_SECRET` for configurada, chamadas HTTP precisam enviar `x-atas-rp-sync-secret`
- o frontend chama a sincronizacao do catalogo interno em lotes por UASG; uma chamada HTTP unica com todas as UASGs pode exceder o limite da Edge Function quando o Compras.gov.br demora
- `objetoBusca` e aplicado sobre os dados da ata antes da materializacao
- a coleta de itens e realizada de forma agregada por UASG (`/modulo-arp/2_consultarARPItem`), com validacao estrita de correspondencia (`numeroAtaRegistroPreco`, `idCompra`, `numeroControlePncpAta`) antes do mapeamento para a ata pai, impedindo que itens de outras licitacoes/atas sejam indevidamente vinculados
- os endpoints `modulo-arp/*` podem oscilar; a function registra falhas por escopo em `details.errors` e retorna `partial_success` quando alguma parte foi materializada
- para evitar `504 Gateway Timeout` na Edge Function, a sincronizacao chamada pela tela usa `includeDetalhes=false` e materializa primeiro somente a lista de atas; itens, participantes e adesoes devem ser enriquecidos em chamadas especificas/posteriores quando necessario
- `includeParticipantes=true` materializa itens e unidades de `/modulo-arp/3_consultarUnidadesItem` sem obrigar a consulta de adesoes; a tela usa esse modo ao buscar `Participante` para uma UASG IFRN, varrendo o catalogo interno em lotes porque a API nao filtra participantes diretamente por UASG
- `includeAdesoes=true` materializa adesoes de `/modulo-arp/5_consultarAdesoesItem`; esse modo e separado de participantes para evitar custo desnecessario na consulta de atas participantes
- `adesaoUnidadeCodigos` separa a UASG que aderiu das UASGs gerenciadoras varridas; sem esse campo, a function usa `unidadeCodigos` como fallback para manter compatibilidade com chamadas antigas
- chamadas aos Dados Abertos dentro dessa function usam timeout curto; quando o Compras.gov.br fica pendurado, a function deve encerrar com `status=error` registrado em `atas_registro_precos_sync_runs`, sem esperar o limite do gateway da Supabase
- o enriquecimento sob demanda no drawer envia `numeroAta` e `includeDetalhes=true` para restringir a chamada aos itens/participantes/adesoes da ata aberta
- quando `numeroAta` e enviado com `includeDetalhes=true`, a function nao chama novamente `/modulo-arp/1_consultarARP`; ela usa a ata ja materializada no drawer como contexto e consulta diretamente os endpoints de itens/detalhes para evitar falhas JPA no endpoint de listagem
- `apenasVigentes=true` descarta atas com vigencia final no passado (e atas/itens marcados como excluidos) antes de buscar itens e unidades; `janelaDoisAnos=true` consulta duas janelas de vigencia inicial de 365 dias (limite da API) para cobrir atas prorrogadas
- `mode: "rotate"` (usado pelo cron `sync-atas-registro-precos-rotativo`, a cada 30 minutos) escolhe a UASG IFRN com sincronizacao `rotate` mais antiga nos ultimos 3 dias (`batchSize`, padrao 1, maximo 5) e roda com `includeParticipantes`, `apenasVigentes` e `janelaDoisAnos`; o ciclo completo das UASGs IFRN leva cerca de 11 horas
- saldos por item (`/modulo-arp/3_consultarUnidadesItem`, uma consulta por item): as consultas saem espacadas e, no `429` por segundo do Compras.gov.br, esperam o tempo pedido e repetem (`src/lib/limiteConsultas.ts`); os itens nunca lidos ou de leitura mais antiga vao primeiro (`ordenarPorSaldoMaisAntigo`). A rodada para de consultar aos 105 s; o que nao coube vai em `details.itensPendentes` (nao conta como falha) e abre a rodada seguinte. No `rotate`, o tempo que sobra rele saldos de outras UASGs com mais de 6 horas (`details.saldosDeOutrasUasgs`)
- `mode: "carona"` com `codigoItens` (ate 5 codigos CATMAT/CATSER) consulta `/modulo-arp/2_consultarARPItem` por `codigoItem` em todo o pais, resolve deterministicamente a esfera oficial do orgao gerenciador (`/modulo-uasg/2_consultarOrgao`, fallback `/modulo-uasg/1_consultarUasg` e PNCP `/api/pncp/v1/orgaos/{cnpj}`, com cache em memoria de 12 h), restringe o resultado **exclusivamente a atas federais (`esfera === "F"`, Lei 14.133/2021, art. 86, § 8º)**, devolve ate 200 itens de atas vigentes ordenados pelo menor valor unitario e nao grava nada no banco; usa paginas de 500 e limite total de 40 segundos, aproveita as paginas ja recebidas quando uma seguinte falha (a falha vai em `errors`) e aceita `termos` (ate 5 palavras que precisam aparecer na descricao, aplicadas antes do corte de 200)
- `mode: "adesao-item"` com `numeroAta`, `unidadeGerenciadora`, `numeroItem` e opcional `fornecedorNi` consulta a primeira pagina de `/modulo-arp/3_consultarUnidadesItem` sem gravar no banco e retorna `{ aceitaAdesao, qtdLimiteAdesao, saldoAdesoes, dataHoraAtualizacao }` (`extractAdesaoItemFromUnidades`) para verificacao sob demanda na busca de Carona
- o botao "Sincronizar agora" da tela envia a UASG do campus selecionado com `includeParticipantes`, `apenasVigentes` e `janelaDoisAnos`

### `sync-irp-participacoes`

Local:

- [sync-irp-participacoes/index.ts](../../supabase/functions/sync-irp-participacoes/index.ts) e [_shared/irp_participacoes.ts](../../supabase/functions/_shared/irp_participacoes.ts)

Uso:

- encontra os campi do IFRN entre os participantes das IRPs de todos os órgãos. A API exige a IRP em `5_consultarManifestacoesInteresseIrp`, então a função lê o catálogo do dia (`1_consultarIrps`, tudo ou nada) e depois lotes de 40 IRPs de `irp_varredura`, 4 por vez, começando pelas não finalizadas. Uma consulta por IRP serve para todos os campi.
- não inicia consultas novas depois de 85 s (limite de 150 s do plano); falhas voltam à fila com espera crescente
- a API corta em torno de 90 chamadas por minuto (`429` com `Retry-After`): as consultas saem a cada 700 ms e, no `429`, todas esperam o tempo pedido sem contar como falha
- com a fila de IRPs vazia, consulta a contratação das IRPs finalizadas com participação do IFRN (`/modulo-contratacoes/1.1` pelo número da IRP; se não houver, `/1` na UASG pelo número do processo; itens em `/2.1`) e grava em `irp_pregoes`, com vencedor (nome e CNPJ), unidade, quantidade e preço de cada item, que a tela de Pregões usa para abrir o pregão de outro órgão; regras puras em [_shared/irp_pregao.ts](../../supabase/functions/_shared/irp_pregao.ts)
- cron `irp-participacoes-sync`: a cada 3 min, de 1h às 5h57 de Brasília, por `dispatch_irp_participacoes_sync()`, que só chama a função quando há trabalho
- `verify_jwt = false`; aceita `x-sync-secret` (Vault, `irp_participacoes_secret`) ou a `service_role`
- acompanhamento: `select count(*) from irp_varredura_fila()` e as colunas `tentativas`/`erro` de `irp_varredura`

### `consultar-irps-compras`

Local:

- [consultar-irps-compras/index.ts](../../supabase/functions/consultar-irps-compras/index.ts)

Uso:

- proxy em tempo real (sem gravacao em banco) para todos os 6 endpoints do Modulo 12 (`/modulo-irp/*`) da API de Dados Abertos do Compras.gov.br (`https://dadosabertos.compras.gov.br`), evitando restricoes de CORS no navegador
- acoes (`body.action`):
  - `listar`: consulta `/modulo-irp/1_consultarIrps` (suporta `escopoIfrn: true` varrendo as 19 UASGs do IFRN em concorrencia controlada; filtro opcional `uf` cruzando em tempo real com as UASGs ativas do estado em `/modulo-uasg/1_consultarUasg` com cache de 60 min por UF; `somenteNoPrazo: true` para excluir IRPs marcadas como `Aberta` cujo prazo estimado de manifestacao ja venceu; ou consulta paginada por `uasgGerenciadora`, `situacao`, `anoIrp`, `sequencialIrp`, `tipoContratacao`, `contratacao`, `dataInicioRecebimentoDe/Ate` e `dataConclusaoEstimadaDe/Ate`)
  - `detalhe`: consulta `/modulo-irp/2_consultarIrp` (`uasgGerenciadora`, `anoIrp`, `sequencialIrp`)
  - `itens`: consulta `/modulo-irp/3_consultarItensIrp` (com filtros opcionais `numeroItem`, `codigoItem`, `tipoItem` e `possuiBeneficio`)
  - `locais-item`: consulta `/modulo-irp/4_consultarLocaisEntregaItemIrp` (com filtros `numeroItem`, `uasgEntrega`, `uf` e `municipio`)
  - `manifestacoes`: consulta `/modulo-irp/5_consultarManifestacoesInteresseIrp` (com filtros `idManifestacao`, `numeroItem`, `uasgParticipante` e `situacao`)
  - `locais-manifestacao`: consulta `/modulo-irp/6_consultarLocaisEntregaManifestacaoIrp` (`idManifestacao`, `uasgEntrega`, `uf`, `municipio`)
  - `participacoes`: recebe `uasgParticipante` (6 dígitos), filtros opcionais (`anoIrp`, `situacao`); varre as IRPs dos 19 campi do IFRN (`1_consultarIrps`) e consulta `5_consultarManifestacoesInteresseIrp` filtrando por `uasgParticipante` em concorrência controlada, devolvendo o consolidado de manifestações (`aceitas`, `emAnalise`, `recusadas`, `itensManifestados`, `quantidadeTotal`) por IRP

Observacao:

- publicada com `verify_jwt = false`, seguindo o padrao das functions publicas de consulta ao Compras.gov.br; timeouts individuais de 20 s por requisicao externa

### `consultar-pgc-compras`

Local:

- [consultar-pgc-compras/index.ts](../../supabase/functions/consultar-pgc-compras/index.ts)

Chamador:

- [pcaCompras.ts](../../src/services/pcaCompras.ts)

Uso:

- sincronizador e proxy que combina o PCA oficial do **PNCP** (`https://pncp.gov.br/api/pncp/v1/orgaos/{orgao}/pca/{ano}/consolidado/unidades` + `.../{sequencialPca}/itens`, garantindo 100% dos itens publicados por unidade, categoria completa, `valorOrcamentoExercicio`, `unidadeRequisitante`, `grupoContratacaoCodigo`, `dataDesejada` e link oficial) com o Modulo 04 (`/modulo-pgc/1_consultarPgcDetalhe` e `/modulo-pgc/3_consultarPgcAgregacao`) do Compras.gov.br (`https://dadosabertos.compras.gov.br`, enriquecendo com cronograma de processo, DFD, prioridade, sustentabilidade e projeto de compra)
- merge deterministico (`mergePncpWithPgcItens`) por `(codigoUasg, numeroItemPncp)` com fallback por `(UASG, artefato, codigoItemCatalogo, valor)` e resiliencia: se uma das duas APIs falhar, devolve os dados da outra e registra aviso em `warnings`
- acoes (`body.action`):
  - `sync`: executada diariamente pelo cron `sync-pca-compras-diario` (`30 7 * * *` UTC, migration `20261231220240`) ou sob demanda pelo superadmin; grava `pca_unidades`, `pca_itens` e historico em `pca_sync_runs` (a tela `/pca` le direto dessas tabelas no Supabase sem bater nas APIs externas ao abrir)
  - `detalhe`: consulta direta por CNPJ/ano/UASG (mantida para diagnostico)
  - `rede-ifrn`: varredura direta da rede IFRN (mantida para diagnostico)

Observacao:

- publicada com `verify_jwt = false` (tambem registrada em `supabase/config.toml`), seguindo o padrao das functions publicas de consulta ao PNCP/Compras.gov.br; o parametro `orgao` exige CNPJ de 14 digitos (`10877412000168`), e nao o codigo SIAFI (`26435`)

### `consultar-contratacoes-compras`

Local:

- [consultar-contratacoes-compras/index.ts](../../supabase/functions/consultar-contratacoes-compras/index.ts)

Chamador:

- [contratacoes14133.ts](../../src/services/contratacoes14133.ts)

Uso:

- sincronizador e proxy que combina a **API oficial de Consulta do PNCP** (`https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao`, sem `tamanhoPagina`) com o Modulo 07 (`/modulo-contratacoes/*`) da API de Dados Abertos do Compras.gov.br (`https://dadosabertos.compras.gov.br`), alem de itens/resultados oficiais do PNCP (`https://pncp.gov.br/api/pncp/v1/orgaos/...`)
- persistencia rotineira (`migration 20261231220240`): a tela `/contratacoes-diretas` le direto de `contratacoes_14133`, `contratacoes_14133_itens`, `contratacoes_14133_resultados` e `contratacoes_14133_sync_runs` (eliminando chamadas ao PNCP ao abrir a pagina e evitando `HTTP 429`); apenas compras ainda sem itens no cache acionam a Edge Function sob demanda
- acoes (`body.action`):
  - `sync`: executada de forma escalonada a cada 4 horas pelos crons `sync-contratacoes-14133-dispensas` (`5 */4 * * *`, modalidade `8` + itens/resultados), `sync-contratacoes-14133-inexigibilidades` (`25 */4 * * *`, modalidade `9`) e `sync-contratacoes-14133-outras` (`45 */4 * * *`, modalidades `4, 12, 6`, migration `20261231221600`) para evitar burst/HTTP 429 no PNCP, ou sob demanda pelo superadmin; grava via `upsert` incremental nas tabelas espelho + `contratacoes_14133_sync_runs`
  - `itens-compra`: fallback sob demanda para compras ainda sem itens no banco; combina itens do PNCP com PDM/Classe do Compras.gov.br e persiste o resultado em `contratacoes_14133_itens`/`contratacoes_14133_resultados`
  - `listar` / `fracionamento`: mantidos para diagnostico manual (o frontend le diretamente das tabelas no Supabase)

Observacao:

- publicada com `verify_jwt = false` (tambem registrada em `supabase/config.toml`), seguindo o padrao das functions publicas de consulta ao Compras.gov.br/PNCP; timeouts individuais de 22 s com retry curto em 429/5xx

### `refresh-comprasnet-liquidacoes-cache` (aposentada em 2026-12)

- removida do repositório; o cron `refresh-comprasnet-liquidacoes-cache-hourly` é desagendado pela migration `20261205140000_remove_refresh_liquidacoes_cache_cron.sql`
- motivo: para cada empenho ela varria todos os contratos das UGs `158366`/`158155` na API pública, estourando o limite de CPU/tempo da Edge Function (HTTP 546 em mais da metade das chamadas)
- as liquidações por empenho agora são lidas de `contratos_api_fatura_empenhos` + `contratos_api_faturas` + `contratos_api`, mantidas pelo `sync-contratos-comprasnet` (ver `src/services/contratosLiquidacoes.ts`)
- depois do merge, apagar a function publicada: `supabase functions delete refresh-comprasnet-liquidacoes-cache`

### `refresh-portal-transparencia-itens-cache`

Local:

- [refresh-portal-transparencia-itens-cache/index.ts](../../supabase/functions/refresh-portal-transparencia-itens-cache/index.ts)

Uso:

- atualiza o cache de subitens do Portal da Transparencia por empenho para o modal de detalhes do empenho e requisições de compra
- aceita empenhos especificos enviados pelo frontend
- em modo `refreshDue`, reprocessa entradas vencidas do cache
- em modo `refreshLinkedRequisicaoEmpenhos`, descobre empenhos vinculados diretamente a terceirizados e empenhos de requisicoes recentes em `draft`/`review`; para requisicoes usa `requisicao_compra_empenhos` e mantem fallback pelos campos legados `requisicoes_compra.empenho_id/empenho_numero`, pre-aquecendo o cache para `/requisicao-compra`
- em modo `refreshPositiveEmpenhos`, percorre em paginas todas as NEs com saldo positivo em `empenhos`; `empenhoTipo = rap` processa RAP e `empenhoTipo = exercicio` processa empenhos do exercicio, usando a mesma regra de saldo da RPC `fn_empenho_saldo_disponivel`
- em modo `readCacheOnly` com `returnRows`, devolve as linhas ja materializadas no cache sem consultar novamente o Portal
- consulta `/api-de-dados/despesas/itens-de-empenho` resolvendo dinamicamente a UASG de emissão do empenho a partir da tabela local `empenhos` (prefixos de processo de 4 e 5 dígitos e nome/código do campus na descrição); quando a NE existe localmente e não indica explicitamente outra unidade, assume a UASG padrão `158366` (Currais Novos) sem poluição por registros de outros campi em `contratos_api_empenhos`, garantindo que empenhos do campus não sejam contaminados com subitens de outros campi que compartilham o mesmo número serial de NE
- salva dados em `portal_transparencia_empenho_itens_cache_status` e `portal_transparencia_empenho_itens_cache`

Dependencias:

- `SUPABASE_SERVICE_ROLE_KEY`
- opcional `PORTAL_TRANSPARENCIA_API_KEY`; se ausente, usa o fallback operacional atual do codigo
- opcional `PORTAL_TRANSPARENCIA_CACHE_SECRET` para exigir o header `x-portal-transparencia-cache-secret`

Observacao:

- publicada com `verify_jwt = false`, pois pode ser chamada pelo cron e pelo frontend
- responde preflight CORS com `POST, OPTIONS`
- a migration agenda dois jobs com Supabase Cron/pg_net: `refresh-portal-transparencia-itens-cache-rap-daily` as `07:10 UTC` e `refresh-portal-transparencia-itens-cache-exercicio-daily` as `07:30 UTC` (`04:10` e `04:30` em Brasilia)
- resultados encontrados recebem TTL de 12 horas
- resultados `not_found` recebem TTL de 1 hora

### `pesquisar-precos`

Local:

- `supabase/functions/pesquisar-precos/index.ts`

Uso:

- recebe itens com descrição, quantidade, unidade e CATMAT/CATSER (opcional no modo `local`), além de `sourceMode` (`'local'` padrão | `'live'`);
- no modo `local` (padrão), consulta `search_preco_referencia_local` na base própria `preco_referencia_itens` (sem depender da API externa nem de IA/embeddings), buscando por CATMAT/CATSER com fallback automático por descrição na própria base local;
- no modo `live` (opcional sob demanda), consulta preços homologados dos últimos 12 meses em `/modulo-pesquisa-preco/*` no Compras.gov.br;
- aceita filtros avancados opcionais e aplica pos-filtro deterministico para criterios nao suportados diretamente pela fonte;
- normaliza unidades determinísticas e retorna até 100 candidatos por item;
- em `comparablePrice.ts`, capacidade `0` do Compras.gov.br sem unidade de medida (UN, KG, L simples) vale `1`; com unidade de medida, o preço segue como unidade a revisar;
- no modo `live`, item com unidade de embalagem (CX, FR, RO...) ou sem unidade assume a embalagem mais comum nas compras do mesmo CATMAT (`packageOptions`/`withPackage`) e devolve as opções em `packaging`; caixa contada em unidades só é comparada com caixa de conteúdo igual;
- no modo `live`, material com menos de 3 preços comparáveis no CATMAT exato busca o PDM (até 1.500 preços) e devolve em `similar` até 12 CATMATs parecidos, ordenados por medidas e características (`similarMaterials.ts`), sem os de medida mais de 2 vezes diferente;
- no modo `live`, serviço passa por `similarServices.ts`: lê as 500 compras mais recentes do CATSER, separa por unidade de medida, escolhe a unidade (a pedida; a do PCA, se não for UN; senão a de preço mediano mais perto de `referenceUnitCost`) e devolve em `similar`, com `kind: 'service'`, até 20 compras ordenadas por texto e quantidade, no máximo 3 por compra; `candidates` vem vazio e `packaging` traz as unidades encontradas;
- `action: 'avaliar-similares'` não busca preços: recebe até 10 itens com seus materiais parecidos (ou compras do mesmo CATSER) e faz uma única requisição ao Gemini, que classifica cada um como equivalente, similar ou diferente. Se um modelo falhar, tenta o próximo; sem chave ou cota, devolve `reviews` vazio e a tela usa a comparação por código;
- `action: 'sugerir-catmat'` também não busca preços: recebe até 10 itens com até 60 códigos (CATMAT ou CATSER) achados por texto e o Gemini devolve até 5 por item em `suggestions`; códigos fora da lista são descartados;
- devolve links diretos do PNCP (`link_pncp` na base local ou resolução complementar no modo `live`).

Dependências:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- opcional `GEMINI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_PRICE_RESEARCH_MODEL`, com default `gemini-3.8-flash` e fallback automático para `gemini-2.5-flash` e `gemini-2.5-flash-lite`

Observações:

- publicada com `verify_jwt = true`;
- também valida o usuário dentro da function;
- não usa service role e não grava no banco;
- limites: 25 itens por chamada e 100 candidatos por item.

### `validar-pesquisa-precos`

Local:

- `supabase/functions/validar-pesquisa-precos/index.ts`

Uso:

- recebe `id` da pesquisa e hash `auth` vindo do QR Code do relatório;
- lê `price_researches` e `price_research_items` com service role;
- recompõe o snapshot auditável usado no relatório;
- compara o hash recalculado com o hash informado;
- retorna apenas metadados mínimos da pesquisa, hash informado, hash recalculado e status de validação.

Dependências:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Observações:

- publicada com `verify_jwt = false`, porque o QR Code pode ser aberto fora da sessão dona do registro;
- não retorna a cesta completa de preços nem os candidatos da pesquisa.

### `disparar-cotacao-email`

Local:

- `supabase/functions/disparar-cotacao-email/index.ts`

Uso:

- recebe lista de destinatários (fornecedores), itens, metadados da pesquisa, identificação institucional, setor responsável, instruções customizadas e Reply-To;
- monta o HTML do e-mail de cotação no backend, com rodapé SIAGES e setor responsável configurável;
- dispara cada e-mail via Resend API;
- grava registro de auditoria em `price_research_email_dispatches`;
- suporta modalidades: `direct`, `express`, `batch`, `custom`, `manual`.

Dependências:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (para gravar dispatches e ler dados da pesquisa)
- `RESEND_API_KEY` — chave da API do provedor Resend (resend.com)
- `EMAIL_FROM` — endereço remetente verificado no Resend (ex: conta Gmail configurada)
- opcional `EMAIL_REPLY_TO` — endereço padrão de resposta; sobrescrevível por chamada

Observações:

- publicada com `verify_jwt = true`;
- valida também ownership da pesquisa (criador ou superadmin);
- o `EMAIL_FROM` precisa ser verificado no painel do Resend antes do primeiro envio;
- para Gmail pessoal como remetente, o Resend exige verificação do domínio ou uso de subdomínio;
- erros de envio por destinatário são registrados no banco sem interromper os demais.

## Functions chamadas pelo frontend, mas nao localizadas neste repo

### `consultor`

Chamador:

- [ConsultorSessions.tsx](../../src/pages/ConsultorSessions.tsx)

Observacao:

- o frontend monta a URL para `functions/v1/consultor`
- a implementacao esta em `supabase/functions/consultor/index.ts` desde 08/12/2026 (`verify_jwt = true`); ela resolve a chave do Gemini por usuario e repassa o stream da resposta, fechando o writer ao final mesmo quando o cliente ja desconectou
- a base semantica de normativos consumida pelo Consultor e o backlog de ingestao estao documentados em [NORMATIVOS_CONSULTOR_INGESTION.md](../integrations/NORMATIVOS_CONSULTOR_INGESTION.md)

### `verificar-conformidade`

Chamador:

- [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx)

Observacao:

- a function e invocada por `supabase.functions.invoke`
- a implementacao nao foi localizada em `supabase/functions`

## Recomendacao operacional

Antes de manutencao em modulos dependentes de IA:

1. confirmar quais functions existem no projeto Supabase real
2. confirmar segredos configurados em cada function
3. alinhar repo e ambiente publicado para evitar drift

Para a automacao do Gmail:

1. confirmar que a function `ingest-email-csv` foi publicada
2. confirmar que o Apps Script aponta para a URL correta da function
3. validar se `verify_jwt` e a estrategia de chamada externa estao alinhados com o ambiente real

- suap-token-exchange sincroniza o terceirizado por user_id, matricula exata ou matricula normalizada legada antes de atribuir o grupo terceirizado; a aplicacao direciona esse grupo para /requisicao-compra, com /contratos liberada para a consulta dos vínculos autorizados.
- a requisicao de compra le as liquidações por empenho direto das tabelas `contratos_api_fatura_empenhos`/`contratos_api_faturas`; o resultado so compoe o snapshot dos itens gerados, sem saldo por item na tela.

- A leitura inicial do cache de itens revalida status not_found pela function e confirma o vazio via consulta direta quando necessario.

## analisar-documento-licitacao

Function versionada para revisão temporária de Termo de Referência e Estudo Técnico Preliminar recebidos da extensão SUAP.

- `verify_jwt = false` no `supabase/config.toml`; a função valida o bearer token internamente com `supabase.auth.getUser`.
- Recebe `documentType`, `documentTitle`, `processNumber`, `pageCount` opcional e `pdfBase64` de até 20 MB/200 páginas.
- Usa PDF inline no Gemini `generateContent` (único provedor; sem chamadas à OpenAI), com `GEMINI_SUAP_DOCUMENT_REVIEW_MODEL`, default `gemini-2.5-flash`, e grounding de busca oficial.
- O parser de resposta repara quebras de linha, tabulações e outros caracteres de controle literais dentro de strings antes da validação JSON, pois os modelos podem emitir esse formato mesmo quando solicitados a escapar esses caracteres.
- Não consulta nem persiste dados em `normativos`, `normativos_chunks`, `buscar_normativos`, storage ou tabelas de histórico.
- Retorna status, resumo, achados com severidade/página, texto sugerido, bases legais, fontes consultadas e limitações.
- O segredo `GEMINI_API_KEY`, além do modelo opcional, é lido apenas no ambiente da Edge Function.

## extrair-bolsistas-documento

IA de reserva da montagem automática da Lista de Credores pela extensão (1.9.92). Só é chamada quando o parser (script) não identifica alunos com dados bancários ou encontra menos alunos que o total declarado no documento.

- Local: [extrair-bolsistas-documento/index.ts](../../supabase/functions/extrair-bolsistas-documento/index.ts) e normalização em [_shared/bolsistas_extraction.ts](../../supabase/functions/_shared/bolsistas_extraction.ts), testada por `_shared/bolsistas_extraction_test.ts`.
- Chamador: `extractBolsistasWithAi` em [suapLcAutoBuildService.ts](../../src/services/suapLcAutoBuildService.ts), no iframe `/suap-extensao/processo-info`, com o JWT da extensão.
- `verify_jwt = false` no `supabase/config.toml`; o bearer token é validado internamente (`authenticateUserFromToken`).
- Entrada: `text` (documento eletrônico, até 200 mil caracteres) ou `pdfBase64` (até 20 MB), `title`, `processNumber` e `expectedCount` opcional.
- Gemini `generateContent` com `responseSchema` é a rota principal (`GEMINI_LC_BOLSISTAS_MODEL`, padrão `gemini-2.5-flash`); não há provedor de reserva e o sistema não chama a OpenAI.
- Saída: `{ bolsistas: [{ nome, cpf, matricula?, banco, agencia, conta, valor? }], declaredCount?, discardedInvalidCpf, provider }`. CPFs pontuados com dígito verificador inválido e repetidos são descartados, e a matrícula sai do nome.
- Matrícula no lugar do CPF (1.9.94): o prompt pede `matricula` e permite aluno sem CPF; `cpf` deixou de ser obrigatório no `responseSchema`. Número só com dígitos (10 a 15) que não é CPF válido vira `matricula`, com `cpf: ''`; a montagem da LC busca o CPF no cadastro do aluno no SUAP. O prompt também manda ignorar professores orientadores e coordenadores.
- Não persiste nada. O log registra só contagens (provedor, tipo, encontrados, descartados), nunca CPF ou conta.
- Após alterações: `supabase functions deploy extrair-bolsistas-documento`.

## gerar-lista-verificacao

Localiza, no texto dos documentos de um processo, os itens da lista de verificação da AGU (Gerar documento, no SUAP) e transcreve páginas escaneadas sob demanda.

- Local: [gerar-lista-verificacao/index.ts](../../supabase/functions/gerar-lista-verificacao/index.ts); prompt, limites e `responseSchema` em [_shared/lista_verificacao.ts](../../supabase/functions/_shared/lista_verificacao.ts).
- Chamador: [listaVerificacao.ts](../../src/services/listaVerificacao.ts), na janela `/suap-extensao/despacho`, com a sessão do usuário. `verify_jwt = false`; o token é validado no handler.
- Modo padrão (localização): recebe `itens` (até 80, `{ id, secao, texto }`, pré-filtrados no cliente para excluir itens `N/A` já conhecidos) e `documentos` (texto com `### D1 | tipo | título` e `[D1 p. 2]`, até 500 mil caracteres). Processo maior vai em mais de uma chamada, em sequência.
- Modo `acao: "transcrever"` (OCR multimodal): recebe até 8 páginas escaneadas por lote (`{ id, mimeType, data }` em JPEG/PNG, limite de 3,5 MB em base64 por lote) e devolve `{ paginas: [{ id, texto }] }` usando `GEMINI_LISTA_VERIFICACAO_OCR_MODEL` (padrão `gemini-2.5-flash-lite`, com `thinkingBudget: 0`). Se falhar ou bater limite, o navegador faz fallback automático para OCR local leve e paralelo.
- Saída (localização): `contexto` (registro de preços, objeto, continuidade) e `itens` com `localizado` ou `duvida`, sempre com documento, página e trecho literal. A IA não responde "N/A" e não avalia mérito; **as citações são conferidas no navegador**, não aqui.
- Chave do Gemini do usuário (`GEMINI_KEY_REQUIRED`). Modelo de localização em `GEMINI_LISTA_VERIFICACAO_MODEL` (padrão `gemini-2.5-flash`), com `thinkingConfig.thinkingBudget` configurável em `GEMINI_LISTA_VERIFICACAO_THINKING_BUDGET` (padrão `0`, aplicado apenas em modelos `gemini-2.5-flash*`). `429` volta com `LIMITE_POR_MINUTO` (a tela espera um minuto e repete, até 2 vezes) ou `COTA_DIARIA`.
- Não grava nada; o log tem só contagens.
- Após alterações: `supabase functions deploy gerar-lista-verificacao`.

## gerar-etp-comprasnet

- Function versionada para gerar prévias gerais de ETP destinadas à revisão na extensão do Comprasnet.
- Recebe somente JSON com processo opcional, objeto, perguntas, respostas existentes, snippets de contexto e `generationPreferences`; a function normaliza opções e checklists permitidos antes de compor o prompt.
- Usa `GEMINI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`; o modelo padrão é `gemini-2.5-flash-lite`, com fallback para `gemini-2.5-flash`.
- Não cria tabelas, migrations, arquivos ou histórico permanente.
- Após alterações, publicar com `supabase functions deploy gerar-etp-comprasnet`.

## sync-suap-plan

- Funcao autenticada para sincronizar o Plano 8 do SUAP com a visao Campus do SIAGES.
- Acoes: `connect`, `connect-cookie`, `sync`, `sync-all`, `sync-html`, `apply`, `apply-batch`, `status` e `disconnect`.
- `sync` mantém o fluxo individual e recebe a UASG do campus ativo; `sync-all` percorre as 44 opções não vazias do seletor do Plano 8, em paralelo controlado, criando um lote auditável. A unidade padrão continua sendo `19` (DG/CN, Currais Novos, UASG-pai `158366`) e sua URL legada permanece sem query string.
- O mapa unidade SUAP → UG vem de `src/lib/suapPlanUnits.ts` (importado por `sync-suap-plan` e `sync-suap-rds`). Em 11/12/2026 corrigiu-se a troca entre DG/MC (15, Macau, 158375) e DG/MO (23, Mossoró, 158365); depois de mudar esse mapa é preciso publicar as duas funções.
- O lote retorna prévias por unidade em blocos retomáveis de até quatro unidades por chamada; o cliente continua automaticamente usando `batchId` até concluir. `apply` aplica uma execução individual e `apply-batch` aplica somente as prévias do lote, preservando isolamento por `suap_unit_code` e `campus_uasg`. Falhas de uma unidade ficam como `partial`, não impedem a conclusão das demais e não são repetidas automaticamente nos blocos seguintes do mesmo avanço (evitando repetição/loop infinito).
- Em 11/12/2026, `updateBatchStatus`, `sync-all`, `apply-batch` e `status` passaram a retornar `failedUnits` (sigla, nome da unidade, código SUAP, UASG, `errorCode` e `error`), diferenciando HTTP 403 e erros HTTP/5xx de sessão expirada (HTTP 401 / tela de login, únicos casos que revogam `suap_connections`). `sync-all` passou a aceitar `retryFailed: true` (com `batchId` e fila opcional `unitCodes`) para reprocessar em blocos (`remainingRetryUnits`) apenas as unidades com falha, preservando as unidades já concluídas no mesmo lote. Lógica pura de resumo e seleção em `src/lib/suapPlanBatch.ts`.
- A sessao SUAP e cifrada no backend em `suap_connections`; o navegador recebe apenas um identificador opaco e nunca persiste matricula, senha ou cookie.
- `sync-html` aceita somente o HTML da pagina canonica do Plano 8, com limite de 15 MB, e permite que a extensao envie a captura da aba SUAP ja autenticada sem abrir o SIAGES ou exigir novo login SUAP.
- A captura inclui linhas ocultas, valida IDs e grava snapshots antes da reconciliacao transacional.
- A captura preserva o saldo oficial da coluna `Saldo disponível para empenho da atividade (R$)` em `saldo_disponivel`; esse valor prevalece sobre qualquer saldo calculado a partir de empenhos na UI do Dashboard.
- O worker Deno usa linkedom como parser HTML injetado; o parser do navegador continua usando DOMParser nativo.
- A dimensao de cada atividade e resolvida pela secao estrutural (accordion) que contem a tabela; o parser nao depende da ordem global de headings, que varia entre runtimes DOM.
- A primeira execucao fica em `preview`; depois da conferencia, `apply_suap_plan_snapshot` atualiza/inclui os registros e arquiva os ausentes sem exclusao fisica.
- O proxy continua aceitando exclusivamente `/plan_estrategico/plano_concluido/8/` sem parametros adicionais.

## sync-precos-referencia

> Versão de 01/01/2027 (piloto 1 mês · RN · sem IA, migration `20270101002911_preco_referencia_rn_piloto.sql`): escopo padrão `rn` cruzando `/modulo-contratacoes/2_consultarItensContratacoes_PNCP_14133` com o catálogo de UASGs ativas do RN (`/modulo-uasg/1_consultarUasg?siglaUf=RN`, enriquecendo UF, município, nome real da UASG e esfera), gravando `codigo_pdm`/`nome_pdm` e `raw_data` compacto (`compactRawData: true`), **sem gerar embeddings por padrão** (`generateEmbeddings: false`) e aplicando retenção deslizante via `prune_preco_referencia_older_than(retentionDays)` (padrão 35 dias no piloto; basta aumentar `retentionDays` e/ou `scope` ao ampliar o plano do Supabase). Veja também [precisão e implantação](PRECOS_PRECISAO.md).

Local:

- [sync-precos-referencia/index.ts](../../supabase/functions/sync-precos-referencia/index.ts)

Finalidade:

- sincronização da base local de preços de referência oficiais (Compras.gov.br e PNCP sob Lei 14.133/2021)
- suporta escopos `rn` (padrão), `federal_rn_nordeste` e `nacional` e 3 modos operacionais:
  - `backfill_mensal`: ingere compras homologadas mês a mês, paginando com retomada segura por lease/cursor
  - `daily_delta`: sincronização incremental diária a partir da data máxima sincronizada, com expurgo automático fora de `retentionDays`
  - `generate_embeddings`: sob demanda (desativado por padrão; não agendado no cron)
- grava os itens em `preco_referencia_itens` com proteção de duplicatas `(numero_controle_pncp, numero_item)`
- atualiza métricas e rastreabilidade na tabela `preco_referencia_sync_runs`

Deploy e Permissões:

- configurada com `--no-verify-jwt` para chamadas de background pelo `pg_net` / `pg_cron` (valida segredo `x-sync-secret` ou JWT de superadmin no handler)
- deploy remoto realizado com: `npx supabase functions deploy sync-precos-referencia --no-verify-jwt`

Dependências de Ambiente:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `PRICE_SYNC_SECRET` (espelhado no Vault como `price_sync_secret`)
- opcional `GEMINI_API_KEY` (somente se `generateEmbeddings: true` for acionado manualmente)

Agendamento Automático:

- migration `20270101002911_preco_referencia_rn_piloto.sql` agenda `sync-precos-referencia-rn-daily` (`20 4 * * *` UTC) e `sync-precos-referencia-rn-resume` (`*/10 * * * *` UTC quando houver execução `rn` parcial sem lease ativo) chamando `dispatch_price_sync('daily_delta', 'rn', 35)`; o job `precos-embeddings-pending` permanece desagendado.

## Rotina de logs e crons (03/11/2026)

- `sync-contratos-pncp-documentos-batch` passou de a cada 5 min para de hora em hora (minuto 7); a fila de documentos PNCP é drenada mais devagar.
- `purge-cron-run-details-daily` (06:40 UTC) chama `public.purge_cron_run_details(10)`: mantém as 10 últimas execuções de cada job em `cron.job_run_details` e remove respostas do `pg_net` com mais de 1 h. Logs de plataforma (Dashboard → Logs) não são apagáveis e expiram pela retenção do plano.

## cleanup-siafi-capturas

Limpeza diária das capturas do comando `printup` da extensão. O cron `siafi-capturas-cleanup-daily` (`5 3 * * *` UTC, 00:05 em Brasília) chama `dispatch_siafi_capturas_cleanup()`, que faz `net.http_post` com o cabeçalho `x-cleanup-secret`. O segredo `siafi_capturas_cleanup_secret` fica no Vault e não aparece no texto do cron. A função aceita esse segredo, validado por `validate_siafi_capturas_cleanup_secret`, ou `Authorization: Bearer <service_role>`; por isso usa `verify_jwt=false`. O corte é o início do dia corrente em Brasília (03:00 UTC, sem horário de verão). A execução lista os objetos de `siafi-capturas` anteriores ao corte com `siafi_capturas_cleanup_candidates`, inclusive órfãos. Depois os remove pela API do Storage em lotes de 100, até 50 lotes, e apaga as linhas de `extension_siafi_uploads` com `updated_at` anterior ao corte. Responde `{ cutoff, deletedObjects, deletedRows, failedBatches }`: HTTP 200, 207 com falha parcial do Storage ou 500. O que falhar fica para a noite seguinte. Lógica em `_shared/siafi_capturas_cleanup.ts`. Deploy: `supabase functions deploy cleanup-siafi-capturas`. Migrations `20261023120000` (tabela, bucket, candidatos) e `20261023121000` (segredo, disparo e cron).

## cleanup-bolsas-pdfs

Limpeza diária dos PDFs que o orientador anexou no módulo de bolsas (bucket `bolsas-docs`). O cron `bolsas-pdfs-cleanup-daily` (`20 3 * * *` UTC, 00:20 em Brasília) chama `dispatch_bolsas_pdfs_cleanup()`, que só faz `net.http_post` quando `bolsa_pdfs_vencidos` tem algo, com o cabeçalho `x-cleanup-secret`. O segredo `bolsas_pdfs_cleanup_secret` fica no Vault, validado por `validate_bolsas_pdfs_cleanup_secret`; a função também aceita `Authorization: Bearer <service_role>` e por isso usa `verify_jwt=false`. Apaga em lotes de 100, até 20 lotes: primeiro os arquivos no Storage, depois `bolsa_marcar_pdf_apagado` em cada linha. Se o Storage falhar, nada é marcado e a próxima noite tenta de novo. Responde `{ deletedObjects, markedRows, failedBatches }`. Lógica em `_shared/bolsas_pdfs_cleanup.ts`. Deploy: `supabase functions deploy cleanup-bolsas-pdfs`. Migrations `20261215120000` (tabelas, bucket e RPCs) e `20261215121000` (segredo, disparo e cron).

## sync-portal-documentos-empenho

Liga as NPs/RPs do SIAFI (`documentos_habeis`) aos empenhos, NS e OB pelo Portal da Transparência. Para cada empenho da UG (padrão `158366`, Currais Novos, a única com documentos hábeis): do ano corrente, ou RAP com movimento, chama `/despesas/documentos-relacionados?codigoDocumento=<UG><26435><NE>&fase=1` e, para cada NS/OB nova a partir de 1º de janeiro, `/despesas/documentos/{codigo}` (observação, processo, favorecido) e `/despesas/empenhos-impactados` (valor no empenho). Grava em `portal_documentos_empenho` e roda `vincular_documentos_portal_aos_dhs()`, que preenche `documentos_habeis.empenho_numero` e os itens `origem = 'portal_transparencia'` de `documentos_habeis_itens`.

Limite de 240 chamadas ao Portal por execução (`maxChamadas`, até 600), 3 em paralelo; empenhos revalidados a cada 6 h, os mais antigos primeiro. Cron `portal-documentos-empenho-sync` (`*/20 0,10-23 * * *` UTC, 7h às 22h de Brasília) chama `dispatch_portal_documentos_empenho_sync()` com `x-sync-secret` (segredo `portal_documentos_empenho_secret` no Vault, validado por `validate_portal_documentos_empenho_secret`); também aceita `Authorization: Bearer <service_role>` (`verify_jwt=false`). Corpo opcional: `{ ugs, empenhos, maxChamadas, desde, forcar }`. Lógica pura em `_shared/portal_documentos_empenho.ts` (testes em `_shared/portal_documentos_empenho_test.ts`). Deploy: `supabase functions deploy sync-portal-documentos-empenho`. Migration `20261219162233`.

Desde a migration `20261231120000`, `vincular_documentos_portal_aos_dhs()` normaliza os DHs e os documentos do Portal uma vez por chamada (tabela temporária com índice) em vez de chamar `portal_favorecido_confere()` e `regexp_replace()` para cada par documento × DH: com ~1.900 documentos sem vínculo e ~700 DHs, a chamada caiu de ~29 s para ~1,2 s, com o mesmo resultado. De 19/12 a 31/12/2026 a chamada passava dos 8 s do PostgREST (erro `57014` no fim de toda execução da function) e nenhum vínculo novo era gravado. O vínculo também roda sozinho pelo cron `portal-documentos-vincular-dhs` (`10,30,50 0,10-23 * * *` UTC, 10 minutos depois de cada sincronização), sem o limite de 8 s.

## sync-suap-rds

Coleta incremental de RDs e vínculos oficiais do Plano 8 por unidade. Cada snapshot validado é aplicado automaticamente durante a coleta; ao finalizar, a aplicação completa reconcilia a unidade. O parser guarda a `Data do cadastro` do inventário SUAP no payload para a view `suap_rd_movimentacoes`; a data não é inferida do horário de captura. A extensão fornece cada HTML de acordo com a próxima URL determinada pelo servidor (`sync-extension`/`sync-html`), sem conexão SUAP backend. Desde 22/10/2026, a resposta anuncia `prefetchUrls` e `sync-html` aceita `pages` (até 6 páginas em ordem, orçamento de 20 s), para que a extensão leia o SUAP em paralelo e envie lotes. `units` expõe o catálogo autorizado para o lote das 44 unidades; `sync` preserva compatibilidade com a sessão cifrada de `sync-suap-plan`. Valida JWT e superadmin internamente (`verify_jwt=false`) e usa RPCs de aplicação/reversão restritas a service role. Deploy: `supabase functions deploy sync-suap-rds`. Operação: [SUAP_RD_SYNC](SUAP_RD_SYNC.md).

O helper `_shared/suap_rd_reuse.ts` seleciona evidências da última aplicação completa ou de captura parcial com todos os detalhes do inventário no mesmo escopo: concluídas e vínculos oficiais são permanentes, pendentes são atualizadas e canceladas passam por auditoria/prazo. Copia snapshots em lotes mantendo datas e checksums canônicos. `forceFull` dispensa a base; inventários inicial/final sempre são lidos. A 1.9.57 requer deploy de `sync-suap-rds`, sem migration ou segredo novo.

Correção de 07/10: o parser aceita RD cancelada somente quando o SUAP informa explicitamente “Nenhuma natureza de despesa cadastrada”; grava snapshot sem linhas de empenho e continua sem gerar movimentos. A 2025RD004586 (ID 4676) validou esse caso no ponto em que a execução da unidade 19 havia parado (cursor 216 de 500). Deploy de `sync-suap-rds`; sem migration ou atualização da extensão.

Correção adicional de 07/10: RDs canceladas com dotação provisória identificam seu montante como “Valor provisório”. O parser aceita esse rótulo quando “Valor” não está presente. A 2025RD000480 (ID 569) reproduz o erro no cursor 476. Republicar `sync-suap-rds`; sem migration ou atualização da extensão.

Aplicação incremental de 07/10: migration `20261007120000` cria backup reversível por RD; a função publica snapshots após cada página e reconcilia a unidade automaticamente ao concluir. Se a paginação do SUAP mudar com novas RDs no topo, `suap_rd_sync.ts` reinicia o inventário até três vezes e reaproveita snapshots já capturados. `sync-suap-rds` foi republicada; extensão 1.9.59 reconhece aplicação final automática como sucesso.

Correção de 06/10: `_shared/suap_rd_sync.ts` aceita conclusão de pendentes durante a captura e mantém fila persistida de reconferência de detalhes, limitada a três rodadas com inventário final completo. Hash versão 2 separa situação dos demais campos; execuções legadas retomam sem exigir hashes inexistentes. A function foi republicada; o contrato de aplicação atômica e as proteções de identidade/campus/concluídas permanecem. Não exige migration ou atualização da extensão 1.9.57.

## `fornecedor-imr-portal`

Local: `supabase/functions/fornecedor-imr-portal/index.ts`.
Chamador: `src/services/imrPortalFornecedorService.ts` (`/portal-fornecedor/imr/:token`).
Uso:
- Portal público controlado para fornecedores entregarem PDFs e planilhas mensais do IMR sem expor políticas `anon` em tabelas ou Storage.
- Suporta dois modos de acesso com sessão HMAC-SHA256 de 8h: (1) login OAuth SUAP (`suap_login` / `list_my_competencias`), trocando o `code` no SUAP e conferindo CPF/matrícula contra `imr_contratos.fornecedor_cpfs_autorizados` sem alterar grupos internos do SIAGES; (2) link revogável por competência via hash SHA-256 (`imr_competencias.access_token_hash`) com verificação de CNPJ.
- Gera Signed Upload URLs para o bucket privado `imr-fornecedor-docs`, confirma uploads conferindo magic bytes (PDF/ZIP/OLE/CSV) por requisição `Range`, emite Signed Download URLs temporárias e finaliza a entrega gerando protocolo `IMR-AAAAMM-XXXXXX`.
- Nomes de arquivo enviados passam por `sanitizeFileName`, que troca caracteres proibidos e de controle (`\u0000`–`\u001f`) por espaço e limita a 180 caracteres.
Dependências: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUAP_CLIENT_ID`/`SUAP_CLIENT_SECRET` (e `SUAP_DEV_CLIENT_ID`/`SUAP_DEV_CLIENT_SECRET` para ambiente local), opcional `IMR_PORTAL_SIGNING_SECRET` (fallback para `SUPABASE_SERVICE_ROLE_KEY`).
Configuração: `verify_jwt = false` em `supabase/config.toml`.
Deploy: `supabase functions deploy fornecedor-imr-portal --no-verify-jwt`.

## `imr-notificar-fornecedor`

Local: `supabase/functions/imr-notificar-fornecedor/index.ts`.
Chamador: `src/services/imrDocumentacaoService.ts` (`ImrLinkFornecedorDialog`).
Uso:
- Valida internamente o JWT do fiscal (`auth.getUser`) e verifica acesso RLS à competência em `imr_competencias`.
- Envia e-mail transacional via Resend com o link de entrega mensal (convite) ou resumo dos documentos rejeitados pelo fiscal (pendências) e registra `notificacao_email` em `imr_documento_eventos`.
Dependências: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, opcional `EMAIL_REPLY_TO`.
Configuração: `verify_jwt = false` em `supabase/config.toml`.
Deploy: `supabase functions deploy imr-notificar-fornecedor --no-verify-jwt`.

### `sync-ai-model-prices`

- [sync-ai-model-prices/index.ts](../../supabase/functions/sync-ai-model-prices/index.ts), lógica em [_shared/ai_price_sync.ts](../../supabase/functions/_shared/ai_price_sync.ts).
- Atualiza `ai_model_prices` com a lista pública de preços do LiteLLM (`model_prices_and_context_window.json` no GitHub). Aceita o novo preço só entre 1/5 e 5 vezes o atual; fora disso, ou se o modelo sumir ou vier zerado, mantém o último valor e grava o motivo em `last_sync_status`. Cada mudança vai para `ai_model_price_history`. Modelos `manual` ou com `auto_update = false` não mudam.
- Autenticação: `x-sync-secret` validado por `validate_ai_price_sync_secret` (cron diário) ou JWT de superadmin (botão na tela Uso do sistema). `verify_jwt = false`.
