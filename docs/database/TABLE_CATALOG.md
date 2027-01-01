# TABLE_CATALOG

## Observabilidade de uso

- `usage_sessions`: uma linha por sessão de uso do site (`id` gerado no navegador, `user_id`, `user_email`, `org_id`, `campus_uasg`, `device_type`, `browser`, `os`, `started_at`, `last_seen_at`, `ended_at`, `end_reason` logout/inactivity/closed, `active_seconds`, `heartbeat_count`).
- `usage_screen_daily`: PK `(usage_date, user_id, screen_id)`; `visits`, `active_seconds`, `campus_uasg`. Dia em America/Fortaleza; `screen_id` é o id de `appScreens`.
- `usage_feature_daily`: PK `(usage_date, user_id, source, kind, name, context)`; `uses`, `failures`, `total_duration_ms`, `max_duration_ms`. `source` web (edge_function, rpc, export, page_load) ou extension (palette_open, palette_command, text_snippet, keyboard_command; `context` = sistema).
- `usage_error_events`: erros de tela e falhas de chamada (`kind`, `screen_id`, `message` até 500, `detail` até 2 KB). 90 dias; até 60 por usuário/hora.
- RLS: SELECT só `is_superadmin_jwt()`; sem escrita direta. Escrita por `record_usage_batch(jsonb)`; relatório por `get_usage_report(date, date)`; retenção por `maintain_usage_observability()` (cron diário). `user_id` sem FK para preservar o histórico. Migration `20261130120000`. Detalhes: [USAGE_OBSERVABILITY](../ops/USAGE_OBSERVABILITY.md).

## Custo da IA

- `ai_model_prices`: preço por provedor e modelo (`input_usd_per_mtok`, `output_usd_per_mtok`, preço acima de `long_prompt_threshold_tokens` quando o provedor cobra mais em prompts longos), `tokens_per_pdf_page` que cada provedor cobra por página de PDF, `extra_usd_per_pdf_page` (OCR cobrado por página), `role` atual/equivalente/economico/superior, `source_url` e `checked_at`; `litellm_key`/`litellm_tier` ligam o modelo à lista pública de preços do LiteLLM, `price_source` (oficial, litellm, manual), `auto_update`, `last_synced_at` e `last_sync_status`. Leitura por qualquer autenticado; escrita só `is_superadmin_jwt()`.
- `ai_model_price_history`: cada mudança de preço feita pela atualização automática (novo e anterior, `source`, `recorded_at`). Leitura por qualquer autenticado.
- Atualização: cron `ai-price-sync-daily` (09:23 UTC) chama `dispatch_ai_price_sync()`, que aciona a Edge Function `sync-ai-model-prices` com o segredo `ai_price_sync_secret` do Vault.
- `ai_usage_events`: uma linha por chamada de IA com os tokens devolvidos pelo provedor (`input_tokens`, `output_tokens`, `thinking_tokens`, `document_tokens`), `user_id`, `feature`, `provider`, `model`, `key_source` (siages ou usuario, quando a chamada usou a chave própria do Gemini do usuário), `job_id`, `run_id`. Gravada só pelas Edge Functions (service role); SELECT do superadmin ou do próprio usuário.
- `get_ai_cost_simulation(date, date)`: custo por mês, usuário, campus e modelo. Usa `ai_usage_events` quando há uso medido e, antes disso, estima pelas `process_extraction_runs`. Superadmin vê todos; os demais, só o próprio uso. Migration `20261208023339`.

## Chave do Gemini por usuário (migration `20261207230000`)

### `ai_key_policy`
Linha única (`id = true`). `enforce_user_keys` (padrão `false`) liga a exigência de chave própria; `shared_campus_uasgs` (padrão `{158366}`), `shared_org_slugs` (padrão `{ifrn-cn}`, só para contas sem campus SUAP) e `shared_user_ids` definem quem usa a chave institucional. RLS: leitura e alteração só por superadmin.

### `ai_user_api_keys`
Uma linha por usuário: `vault_secret_id` (segredo no Supabase Vault), `key_hint` (4 últimos caracteres), datas. RLS: o usuário lê a própria linha; sem escrita direta. Gravação só pelas RPCs `ai_salvar_minha_chave(p_api_key)` e `ai_apagar_minha_chave()`; `ai_minha_chave_status()` devolve situação sem a chave; `ai_resolver_chave_gemini(p_user_id)` (só `service_role`) devolve a chave às Edge Functions. Apagar a linha ou o usuário apaga o segredo do Vault (gatilho).

## Sugestões de melhoria

- `sugestoes_melhoria`: ideias, problemas e dúvidas enviados pelo botão "Sugerir melhoria" do menu lateral (`tipo` ideia/problema/duvida, `descricao`, `pagina_path`, `pagina_nome`, `captura_path`, `user_agent`, `status` recebida/em_analise/feita, `status_updated_at`, `resposta`). `user_id`, `user_email`, `org_id` e `campus_uasg` são preenchidos pelo trigger `sugestoes_melhoria_before_write`, que também força `status = 'recebida'` no envio e impede o superadmin de alterar o conteúdo do autor. `user_id` sem FK para preservar o histórico.
- `diagnostico_implantacao_respostas`: respostas do questionário de diagnóstico da implantação (`/diagnostico`), uma por usuário (`user_id` único, sem FK). `user_id`, `user_email`, `org_id` e datas são preenchidos pelo trigger `diagnostico_implantacao_before_write`. RLS: autor insere, lê e corrige a sua; superadmin lê e apaga todas.
- RLS: INSERT do próprio usuário; SELECT do autor ou `is_superadmin_jwt()`; UPDATE/DELETE só superadmin. Capturas no bucket privado `sugestoes-capturas` (5 MB, JPG/PNG/WEBP, pasta = `auth.uid()`). Migration `20261203120000`. Teste em banco: `scripts/test-sugestoes-melhoria-db.mjs`.

## Referências históricas de retenção

- `naturezas_rendimento_reinf`: 47 códigos R-4020, descrição e código de receita da tabela DCF/UFMG de janeiro/2024. O código de natureza é chave primária para futuro vínculo; naturezas com a mesma receita continuam distintas.
- `referencias_retencao_documentos`: identificação, data e ressalvas das fontes.
- `referencias_retencao_paginas`: texto extraído das 12 páginas da orientação COAD, identificado por documento e página.
- `referencias_retencao_aliquotas`: nove linhas de percentuais por código de receita da orientação COAD, com IR, CSLL, Cofins, PIS/Pasep e total. São dados históricos, sem inferência automática de aplicabilidade às naturezas ou contratos.

Os dados são globais e somente leitura para usuários autenticados, com RLS; atualização por `service_role` ou migration. As fontes devem ser confrontadas com a legislação vigente e o caso concreto antes do uso. Algumas descrições da tabela original terminam incompletas e foram preservadas como fornecidas.

## Capturas SIAFI do printup (extensão)

`extension_siafi_uploads` liga cada PDF do comando `printup` ao processo SUAP, por usuário (`tenant_id=auth.uid()`). Colunas: `process_key` (NUP com 17 dígitos), `document_key` (DH, ex. `2026NP000123` ou `2026RP-preenchimento`), `document_label`, `file_name` (nome do PDF, terminado em `.pdf`), `storage_path` (obrigatoriamente `<tenant_id>/<process_key>/<document_key>.pdf`), `byte_size` (até 40 MB), `capture_id`, `open_requested`, `opened_at` e `updated_at` (carimbado pelo servidor em insert/update). Única por `(tenant_id, process_key, document_key)`: nova captura do mesmo DH substitui a anterior; DHs diferentes do mesmo processo coexistem. RLS por usuário para leitura/escrita/exclusão; `anon` sem acesso.

O arquivo fica no bucket privado `siafi-capturas` (somente `application/pdf`, 40 MB). As políticas de `storage.objects` limitam o caminho a `<auth.uid()>/<17 dígitos>/<[0-9A-Za-z-]{1,60}>.pdf` para inserir, atualizar, ler e apagar. Dados temporários: a extensão apaga linha e arquivo ao salvar o upload no SUAP. O cron `siafi-capturas-cleanup-daily` (03:05 UTC, 00:05 em Brasília) chama `cleanup-siafi-capturas`. Essa execução apaga pela API do Storage os objetos anteriores ao início do dia, incluindo órfãos, e remove as linhas com `updated_at` anterior ao corte. `siafi_capturas_cleanup_candidates(p_cutoff, p_limit)` só lista objetos e é exclusiva de `service_role`. Migrations `20261023120000` e `20261023121000`. Fluxo: [SIAFI_EVIDENCE](../integrations/SIAFI_EVIDENCE.md).

## Processos compartilhados entre perfis da extensão (Alt+V)

`extension_process_registry` guarda, por usuário (`tenant_id=auth.uid()`) e perfil do Chrome (`profile_id`, UUID gerado pela extensão), o último resumo de cada processo SUAP aberto: `process_key` (SUAP ID ou número), `suap_id`, `process_number` e `payload` (`process`, `fields`, `title`, `url`; até 256 KB, objeto JSON). Única por `(tenant_id, profile_id, process_key)`; `updated_at` é carimbado pelo servidor em insert/update. RLS permite ao usuário ler, inserir, atualizar e apagar somente os próprios registros; `anon` não tem acesso. A extensão lê só registros de outros perfis das últimas 12 h, apaga o registro ao fechar a aba e remove do próprio perfil o que tiver mais de 24 h. Migration `20261014150000`. Fluxo: [DATA_FLOW](../frontend/DATA_FLOW.md).

### `campi_cadastro`

- Cadastro dos campi do IFRN para documentos: `codigo_uasg` (PK, FK `licitacoes_pncp_uasgs`), `nome`, `cnpj` da filial (14 dígitos, único), `nome_receita`, endereço (`logradouro`, `numero`, `complemento`, `bairro`, `municipio`, `uf`, `cep`), `telefone`, `email`, `situacao_cadastral`, `fonte`, `atualizado_receita_em`, `updated_at` (trigger `stamp_campi_cadastro`). Quem assina os contratos pelo campus e foro (migration `20261222010000_campi_cadastro_signatario_foro.sql`): `signatario_nome`, `signatario_cargo`, `signatario_portaria` (número), `signatario_portaria_data`, `signatario_dou_data`, `signatario_cpf` (só descaracterizado, `XXX.456.789-XX`, por CHECK) e `foro_justica_federal` (cidade da vara no RN).
- Semeada com as 24 UASGs da lista interna; 19 CNPJs confirmados em consulta pública (Reitoria = matriz `10.877.412/0001-68`). Sem CNPJ: João Câmara, Parelhas, Touros, São Miguel e Umarizal.
- RLS: SELECT para `authenticated`; escrita só `is_superadmin_jwt()`. Endereço gravado por **Atualizar campi pela Receita** (tela de Pregões), que consulta as filiais 0001–0030 na BrasilAPI e casa cada uma ao campus pelo nome fantasia. Migration `20261206174553_campi_cadastro.sql`.
- Consumidores: minutas de ata e de contrato (`cadastroDoCampus`).

### `extension_minuta_modelos`

- Modelos de minuta de contrato criados pelo servidor nas configurações da extensão SIAGES: `id uuid`, `tenant_id` (`auth.uid()`), `tipo` (`contrato`), `nome` (1 a 120 caracteres), `texto` (máx. 256 KiB), `suap_modelo_id` (opcional, só dígitos: documento do SUAP clonado por "Criar no SUAP"), `created_at` e `updated_at` (trigger `stamp_extension_minuta_modelos`).
- RLS: SELECT/INSERT/UPDATE/DELETE apenas do próprio `tenant_id`; `anon` sem acesso. Migration `20261206113745_extension_minuta_modelos.sql`.
- Escrita: `popup.js` + `minuta-modelos.js` (REST com a sessão da extensão). Leitura: também `listarModelosMinutaContrato` na tela de Pregões do SIAGES.

### `extension_snippets`

- Atalhos de texto da extensão SIAGES por usuário: `tenant_id` (PK, `auth.uid()`), `snippets jsonb` (objeto `{"/gatilho": "texto"}`, máx. 256 KiB) e `updated_at` (trigger `stamp_extension_snippets`).
- RLS: SELECT/INSERT/UPDATE apenas do próprio `tenant_id`; `anon` sem acesso e sem DELETE. Migration `20261026120000_extension_snippets.sql`.
- Escrita exclusiva do `background.js` via `snippets-sync.js` com a sessão SIAGES da extensão.

### `extension_flows`

- Fluxos da extensão SIAGES por usuário (editor visual em Automações > Fluxos): `tenant_id` (PK, `auth.uid()`), `flows jsonb` (objeto `{version, flows: [{id, nome, gatilho?, etapas: ["kind:id"], decisao?: {pergunta, opcoes: [{rotulo, etapas}]}, ativo, revisar?, origem?}], migratedAt}`, máx. 64 KiB) e `updated_at` (trigger `stamp_extension_flows`).
- RLS: SELECT/INSERT/UPDATE apenas do próprio `tenant_id`; `anon` sem acesso e sem DELETE. Migration `20261219165712_extension_flows.sql`. Cópia local: chave `siages-flows` do `chrome.storage.sync`, reconciliada por `flows-sync.js`.
- Escrita exclusiva do `background.js` via `flows-sync.js` com a sessão SIAGES da extensão.

### `extension_user_preferences`

- Preferências pessoais da extensão SIAGES por usuário: `tenant_id` (PK, `auth.uid()`), `preferences jsonb` (modelos de despacho de liquidação `despachoModelos`/`despachoDocumentos`, atalhos de encaminhamento/upload/documento, grupos e blocos ocultos do resumo, máx. 128 KiB), `custom_despacho_models jsonb` (modelos personalizados extras de despacho de liquidação, máx. 128 KiB), `deduction_patterns jsonb` (padrões aprendidos de deduções/retenções SIAFI, máx. 128 KiB) e `updated_at` (trigger `stamp_extension_user_preferences`).
- RLS: SELECT/INSERT/UPDATE/DELETE estritamente isolados por `tenant_id = (SELECT auth.uid())`; `anon` sem acesso. Migration `20270101143348_extension_user_preferences.sql`.
- Escrita exclusiva do `background.js` via `preferences-sync.js` com a sessão SIAGES da extensão, mantendo cópia local rápida em `chrome.storage` e proteção `ownerUserId` contra vazamento entre contas diferentes no mesmo perfil do Chrome.

## Conferência da liquidação SIAFI

`siafi_liquidacao_analises` guarda jobs, entrada/hash imutáveis e resultado imutável após conclusão, com FK para `processos` e isolamento `tenant_id=auth.uid()`. Escrita/claim exclusivos de service role. `siafi_liquidacao_revisoes` guarda eventos append-only por item existente; usuário só lê/insere revisões de sua análise concluída. Migration `20261013140000`. Contrato: [SIAFI_CHECKLIST](../integrations/SIAFI_CHECKLIST.md).

## Configurações do sistema (`system_settings`)

`system_settings` armazena configurações operacionais globais da aplicação em chave/valor JSONB (`key text PRIMARY KEY`, `value jsonb`, `description text`, `updated_at timestamptz`, `updated_by text`).
- Chaves conhecidas: `maintenance_mode` (modo de manutenção do sistema) e `extension_summary_blocks_policy` (`{ "hiddenBlocks": [...] }`, blocos da aba Resumo do painel do processo da extensão ocultos para usuários comuns, gerenciado pelo superadministrador em **Painel do processo**).
- RLS: Leitura pública (`public`, anônimo e autenticado) para que a aplicação, visitantes e a extensão consultem configurações globais.
- Escrita/Atualização: Restrita estritamente a superadministradores autenticados (`public.is_superadmin_jwt()`).
- Migration `20261103080000_create_system_settings.sql`.

Este catalogo resume as tabelas e views mais relevantes para manutencao. Nao substitui as migrations.

## Escopo por campus IFRN

`user_campus_preferences` mantém a UASG ativa do usuário, inicialmente `158366` (Currais Novos), validada pelo catálogo `licitacoes_pncp_uasgs`. A migration `20260907150000_add_user_campus_scope.sql` acrescenta `campus_uasg` às bases orçamentárias, RAP, contratos locais e logs de importação, preserva os registros existentes em Currais Novos e aplica RLS por órgão + campus.

`contratos_api_campus_scope` materializa o vínculo de contratos Comprasnet com cada campus. A origem do vínculo (`ug_campus`, `reitoria_com_empenho_campus` ou `reitoria_com_fatura_campus`) é gravada para auditoria; contratos da Reitoria sem evidência operacional não aparecem no campus.

## Orcamento e execucao

### `atividades`

Finalidade:

- planejamento orcamentario base

Campos-chave:

- `id`
- `dimensao`
- `componente_funcional`
- `tipo_atividade`
- `atividade`
- `descricao`
- `valor_total`
- `saldo_disponivel` (saldo oficial do Plano 8 do SUAP para atividades sincronizadas)
- `origem_recurso`
- `natureza_despesa`
- `plano_interno`
- FKs auxiliares `*_id`

Observacoes operacionais:

- `componente_funcional` deve permanecer sem prefixo numerico inicial, por exemplo `Contratos` em vez de `11 - Contratos`
- para a dimensao `EN`, `atividade` deve armazenar apenas o nome final da atividade, sem prefixos como `44 - COMPONENTE FUNCIONAL (PROEN):` e sem repetir o componente antes do nome
- `tipo_atividade` define a aba da tela de planejamento entre `campus`, `sistemico` e `emendas-parlamentares`
- no backfill atual, registros da dimensao `EN` foram classificados como `sistemico`; os demais ficaram em `campus`
- `sync_source = 'suap_plan_8'` usa `suap_unit_code` junto com `campus_uasg`; a leitura do Dashboard (`DataContext`) consolida todas as unidades da UG, com filtro opcional por unidade; leituras com unidade explícita consideram apenas aquela unidade. Sempre com `sync_active <> false`. Isso evita somar, em Currais Novos (`158366`), as unidades SUAP irmãs que compartilham o mesmo UASG-pai.

Consumido por:

- [atividades.ts](../../src/services/atividades.ts)
- [DataContext.tsx](../../src/contexts/DataContext.tsx)

### `empenhos`

Finalidade:

- empenhos do exercicio e RAP

Chave de negocio:

- `(campus_uasg, numero)` e unica (`empenhos_campus_numero_key`); o numero resumido da NE (`AAAANE000000`) se repete entre as UGs do IFRN, e a UG emitente e o prefixo de 6 digitos do NE CCor completo. A migration `20261029130000` substituiu o `UNIQUE(numero)` global e removeu a FK `documentos_habeis.fk_doc_habil_empenho` (`documentos_habeis` ainda nao tem `campus_uasg`)

Campos-chave:

- `id`
- `campus_uasg`
- `numero`
- `descricao`
- `valor`
- `status`
- `tipo`
- `plano_interno`
- `origem_recurso`
- `natureza_despesa`
- campos oficiais de liquidacao e pagamento

Observacoes operacionais:

- `componente_funcional` deve permanecer sem prefixo numerico inicial, seguindo o catalogo normalizado de `componentes_funcionais`
- não há duplicidade por `(campus_uasg, numero)` (verificado em 27/11/2026). Empenhado acima do planejado costuma vir de NEs de TED/fontes externas fora do plano do campus (ex.: Natal Cidade Alta) ou de leitura truncada; as leituras do frontend são paginadas
- uploads/reprocessamentos SIAFI via frontend criam e atualizam registros em `empenhos`; a RLS deve permitir escrita apenas para o superadministrador autenticado ou papel `superadmin`

Consumido por:

- [empenhos.ts](../../src/services/empenhos.ts)
- [Dashboard.tsx](../../src/pages/Dashboard.tsx)
- [Empenhos.tsx](../../src/pages/Empenhos.tsx)

### `rap_historico_anual`

Finalidade:

- historico anual agregado de restos a pagar por UG e item de informacao

Campos-chave:

- `ug_executora`
- `ug_nome`
- `ano`
- `metrica`
- `item_informacao_codigo`
- `item_informacao_nome`
- `valor`
- `import_batch_id`
- `source_file`
- `imported_at`

Observacoes operacionais:

- a tabela e alimentada pela importacao do painel `Evolucao anual dos restos a pagar` na aba RAP do dashboard
- cada upload cria um novo lote e a UI le somente o `import_batch_id` mais recente
- o historico agregado nao substitui os campos operacionais de RAP em `empenhos`
- leitura e liberada para usuarios autenticados; insert fica restrito ao superadministrador por RLS

Consumido por:

- [rapHistoricoAnual.ts](../../src/services/rapHistoricoAnual.ts)
- [DashboardRapAnnualEvolutionPanel.tsx](../../src/components/dashboard/DashboardRapAnnualEvolutionPanel.tsx)

### `descentralizacoes`

Finalidade:

- controle de descentralizacoes e devolucoes

Campos-chave:

- `id`
- `dimensao`
- `nota_credito`
- `operacao_tipo`
- `origem_recurso`
- `natureza_despesa`
- `plano_interno`
- `data_emissao`
- `valor`

Consumido por:

- [descentralizacoes.ts](../../src/services/descentralizacoes.ts)
- [Descentralizacoes.tsx](../../src/pages/Descentralizacoes.tsx)
- [mobile/src/services/api.ts](../../mobile/src/services/api.ts) (Notificações e Dashboard Mobile - leitura anônima liberada via migration `20260909191500_grant_anon_notifications_read.sql`)

Observacoes operacionais:

- reimportacoes com NC devem reconciliar registros legados sem `nota_credito` pela chave `data_emissao`, `plano_interno`, `origem_recurso`, `natureza_despesa` e `valor`, evitando duplicar a mesma descentralizacao
- a chave unica de importacao `ux_descentralizacoes_import_with_nc` inclui `campus_uasg` (migration `20261209141543_descentralizacoes_unique_import_por_campus.sql`): o mesmo NC/data/PI/PTRES/natureza/valor pode existir em campi diferentes, porque o CSV principal grava cada linha no campus favorecido da NC

### `descentralizacoes_conta_saldos`

Finalidade:

- saldos agregados por `ptres` carregados do relatorio de conta de descentralizacoes

Campos-chave:

- `ptres`
- `metrica`
- `valor`
- `updated_at`

Observacoes operacionais:

- essa tabela nao substitui os lancamentos detalhados de `descentralizacoes`
- ela deve ser usada apenas para os somatorios geral, por `ptres` e por dimensao
- o agregado por dimensao no frontend reaproveita a distribuicao atual dos lancamentos detalhados do mesmo `ptres`

Consumido por:

- [descentralizacoesContaSaldos.ts](../../src/services/descentralizacoesContaSaldos.ts)
- [Descentralizacoes.tsx](../../src/pages/Descentralizacoes.tsx)
- [Dashboard.tsx](../../src/pages/Dashboard.tsx)

### `creditos_disponiveis`

Finalidade:

- saldo de credito disponivel por `ptres`

Campos-chave:

- `ptres`
- `metrica`
- `valor`
- `updated_at`

Consumido por:

- [creditosDisponiveis.ts](../../src/services/creditosDisponiveis.ts)
- [transparencia.ts](../../src/services/transparencia.ts)

Observacoes operacionais:

- permanece como agregado de compatibilidade por `ptres`
- o upload da pagina dedicada atualiza esse agregado na mesma operacao de importacao do snapshot detalhado

### `creditos_disponiveis_detalhes`

Finalidade:

- snapshots do relatorio de credito disponivel com detalhamento por PI

Campos-chave:

- `ptres`
- `plano_interno`
- `descricao`
- `metrica`
- `valor`
- `import_batch_id`
- `source_file`
- `imported_at`

Observacoes operacionais:

- cada upload cria um lote; a pagina mostra o lote com `imported_at` mais recente
- a granularidade desta tabela preserva as linhas do CSV, inclusive saldos zero

Consumido por:

- [creditosDisponiveisDetalhes.ts](../../src/services/creditosDisponiveisDetalhes.ts)
- [CreditoDisponivel.tsx](../../src/pages/CreditoDisponivel.tsx)
- [mobile/src/services/api.ts](../../mobile/src/services/api.ts) (Métrica oficial de Crédito Disponível no Mobile)
- Leitura anônima liberada via migration `20260909140000_grant_anon_creditos_disponiveis_read.sql`

## Dominios auxiliares

### `dimensoes`

- dicionario de dimensoes institucionais

### `componentes_funcionais`

- componentes funcionais por dimensao

Observacoes operacionais:

- o campo `nome` deve ficar normalizado sem prefixo numerico inicial
- a dimensao `EN` continua com nomes textuais completos do catalogo institucional

### `naturezas_despesa`

- catalogo de natureza de despesa

### `origens_recurso`

- catalogo de origem de recurso

Consumidos por:

- [dominio.ts](../../src/services/dominio.ts)

## Documentos habeis e pagamentos

### `documentos_habeis`

Finalidade:

- documento habil pai

Campos-chave:

- `id`
- `data_emissao`
- `processo`
- `estado`
- `favorecido_documento`
- `favorecido_nome`
- `valor_original`
- `valor_pago`
- `fonte_sof`
- `empenho_numero`: o CSV de documentos hábeis do SIAFI não traz o empenho. Quando vazio, é preenchido por `vincular_documentos_portal_aos_dhs()` com o(s) empenho(s) das NS ligadas pelo Portal (`"2026NE000009, 2026NE000058"` quando o DH liquidou mais de um), e `empenho_origem = 'portal_transparencia'`
- `empenho_origem`: `null` (CSV) ou `portal_transparencia`

Consumido por:

- [transparencia.ts](../../src/services/transparencia.ts)
- [LiquidacoesPagamentos.tsx](../../src/pages/LiquidacoesPagamentos.tsx)

### `documentos_habeis_itens`

Finalidade:

- itens filhos do documento habil, como OB e NS

Campos-chave:

- `id`
- `documento_habil_id`
- `doc_tipo`
- `data_emissao`
- `valor`
- `observacao`
- `origem`: `siafi` (CSV) ou `portal_transparencia` (NS/OB/DARF ligadas pela `sync-portal-documentos-empenho`, com a observação do Portal). A importação de documentos hábeis apaga e regrava só os itens `siafi`
- `empenho_numero`: empenho(s) que o documento movimentou (itens do Portal)

### `portal_documentos_empenho` e `portal_documentos_empenho_status`

Finalidade:

- cache dos "documentos relacionados" de cada empenho no Portal da Transparência (NS de liquidação, OB e DARF/GRU de pagamento), com observação, processo e favorecido, e a NP/RP (`documento_habil_id`) a que cada um foi ligado. Uma linha por empenho e documento (`uq_portal_documentos_empenho`)
- `_status`: última sincronização de cada empenho (`ug`, `empenho_numero`)

Vínculo (`vincular_documentos_portal_aos_dhs()`, `vinculo_metodo`):

- `processo_favorecido`: processo da observação/`numeroProcesso` + favorecido (nome ou dígitos visíveis do CPF). Uma NS positiva não vai para um DH que já tem outra NS positiva (observação copiada do mês anterior)
- `favorecido_valor_data`: NS sem processo útil, mesmo valor, até 90 dias após o DH, DH único e sem NS
- `ns_anterior`: OB paga a NS mais antiga sem OB do mesmo empenho e favorecido, mesmo valor, até 60 dias antes (`ns_pareada`)
- `processo_unico`: retenções e listas (favorecido sem DH, ex.: Banco do Brasil) quando o processo tem um único DH

Escrita: `sync-portal-documentos-empenho` (service_role) e `vincular_documentos_portal_aos_dhs()` (também pelo cron `portal-documentos-vincular-dhs`). Leitura: `authenticated`, inclusive os comandos `conns` (NS) e `conob` (OB) da paleta da extensão, que pedem a permissão da tela Liquidações e Pagamentos. Migrations `20261219162233` e `20261231120000` (vínculo sem chamar funções por par documento × DH).

Consumido por:

- [EmpenhoDocumentosPortal.tsx](../../src/components/empenhos/EmpenhoDocumentosPortal.tsx) (aba Movimentos do empenho)

### `documentos_habeis_situacoes`

Finalidade:

- situacoes detalhadas, inclusive retencoes

Campos-chave:

- `id`
- `documento_habil_id`
- `situacao_codigo`
- `valor`
- `is_retencao`

Views relacionadas:

- `vw_documentos_pendentes_pagamento`

## Cache Comprasnet para liquidações no modal de empenho

### `contratos_api_empenho_liquidacoes_cache_status`

Finalidade:

- controla frescor do cache de liquidações por empenho consultado no Comprasnet

Campos-chave:

- `empenho_lookup_key`
- `empenho_numero`
- `status`: `found`, `not_found` ou `error`
- `rows_count`
- `fetched_at`
- `expires_at`

Observacoes operacionais:

- resultados encontrados vencem em 12 horas
- resultados `not_found` vencem em 1 hora
- a leitura publica usa policy curta `liq_cache_status_select_public`, mantida separada dos nomes longos originais para evitar truncamento de identificadores no Postgres
- legado: a Edge Function `refresh-comprasnet-liquidacoes-cache` e seu cron foram aposentados (migration `20261205140000_remove_refresh_liquidacoes_cache_cron.sql`); a tabela deixa de ser atualizada e só o painel de Energia ainda a lê como reserva

### `contratos_api_empenho_liquidacoes_cache`

Finalidade:

- legado (não é mais atualizado): indice materializado de faturas do Comprasnet vinculadas a empenhos. As telas agora leem `contratos_api_fatura_empenhos`

Campos-chave:

- `empenho_lookup_key`
- `empenho_numero`
- `empenho_numero_api`
- `unidade_contrato`
- `contrato_api_id`
- `contrato_numero`
- `fatura_id`
- `numero_instrumento_cobranca`
- valores, datas e processo da fatura
- `raw_data` preserva o payload da fatura/empenho e e usado para filtrar exibicao por campus via `raw_data.fatura.contratante`

Consumido por:

- [contratosApi.ts](../../src/services/contratosApi.ts)
- [EmpenhoDialog.tsx](../../src/components/modals/EmpenhoDialog.tsx)

Observacoes operacionais:

- a leitura publica usa policy curta `liq_cache_rows_select_public`, aplicada depois da migration inicial para corrigir leitura vazia no REST anonimo

## PFs e conciliacao

### `pf_fonte_recurso`

- lookup de fontes de recurso de PF

### `pf_solicitacao`

- etapa inicial de solicitacao

### `pf_aprovacao`

- etapa de aprovacao

### `pf_liberacao`

- etapa de liberacao

Views identificadas:

- `vw_controle_pfs_pendentes`
- `vw_documentos_pendentes_pagamento`
- `vw_conciliacao_documento_pf`
- `vw_conciliacao_diaria_pf`
- `vw_rastreabilidade_pf` precisa de confirmacao no banco

Consumido por:

- [pfImportService.ts](../../src/services/pfImportService.ts)
- [rastreabilidadePFs.ts](../../src/services/rastreabilidadePFs.ts)

## Contratos

### `contratos`

- modulo local de contratos

Campos-chave:

- `id`
- `numero`
- `contratada`
- `valor`
- `data_inicio`
- `data_termino`

Observacoes operacionais:

- o campo `contratada` deve guardar apenas a razao social limpa, sem concatenar CNPJ e sem o sufixo textual `Pessoa Juridica`
- o runtime atual do modulo local nao depende de uma coluna `cnpj` em `contratos`; se essa separacao for retomada no banco, a migration correspondente precisa estar aplicada antes da publicacao

### `contratos_empenhos`

- relacao N:N entre contrato local e empenho

### `contratos_api`

- espelho local da API externa de contratos
- a exibicao de ativos usa `situacao_derivada`, nao `situacao` retornada pela API
- campos derivados principais:
  - `situacao_derivada`
  - `vigencia_inicio_derivada`
  - `vigencia_fim_derivada`
  - `situacao_derivada_motivo`
  - `campus_scope_reason`
- `situacao_derivada_motivo` registra se a decisao veio de historico vigente, historico vencido sem renovacao, rescisao/cancelamento, fallback sem historico ou historico vencido com fatura recente (excecao para contratos ativos com faturas nos ultimos 120 dias)
- `campus_scope_reason` registra se o contrato entrou por UG do campus, evidencia operacional da Reitoria ou ficou fora do escopo
- `sync_fingerprint` guarda o SHA-256 do payload gravado pelo `sync-contratos-comprasnet` (contrato com campos derivados, empenhos, faturas, itens, histórico, arquivos e recursos, mais a semana corrente). Se for igual ao da execução atual, o sync não regrava o contrato nem seus filhos (migration `20261202110000_contratos_api_sync_fingerprint.sql`)

### `contratos_api_historico`

- historico de assinatura, aditivos, apostilamentos e rescisao de cada contrato vindo da API externa
- guarda valores originais da API, incluindo `valor_inicial`, `valor_global`, `novo_valor_global`, parcelas, retroativo e UGs do termo/origem
- contratos com `codigo_unidade_origem = 158155` indicam origem Reitoria e devem ser exibidos como tal na UI

### `contratos_api_empenhos`

- empenhos vinculados a cada contrato vindo da API externa
- `valor_empenhado` representa o empenhado original e nao deve ser substituido por base RAP
- `rp_inscrito` e `rp_a_pagar` ficam em colunas dedicadas; outros campos RAP da API (`rpaliquidar`, `rpliquidado`, `rppago`) permanecem em `raw_data`
- em RAP antigo, a UI usa `raw_data.rppago`/`raw_data.rpliquidado` para liquidado/pago de RAP e deriva saldo atual quando `rp_a_pagar` nao vier na resposta
- na lista de contratos, empenhos desta tabela aparecem como badges complementares quando ainda nao existem no vinculo local `contratos_empenhos`; se o mesmo numero existir localmente, a exibicao local prevalece. O saldo desses empenhos complementares tambem entra na coluna `Saldo dos empenhos`

### `contratos_api_faturas`

- faturas vinculadas a cada contrato vindo da API externa
- `raw_data.contratante` identifica a UG/campus da fatura quando a API informa esse campo; a UI usa essa informacao para exibir ao usuario apenas faturas do campus atual sem apagar faturas de outros campi da base sincronizada
- lida pelo `process-pdf-worker` (service role) para casar a nota do processo de pagamento com a fatura lançada pelo fiscal (`_shared/contratos_invoice_match.ts`); o resultado vai para `processos.dados_completos.contratos_instrumento_cobranca` e `process_extraction_jobs.pdf_text_meta.contratos_match`

### `contratos_api_itens`

- itens de cada contrato vindo da API externa
- guarda `api_item_id`, descricao principal em `catmatseritem_id`, complemento, quantidade, valores e historico do item

### `contratos_api_fatura_itens`

- vinculos entre faturas e itens, derivados de `dados_item_faturado`
- base para calcular execucao por item apenas quando a API informa `id_item_contrato`

### `contratos_api_fatura_empenhos`

- vinculos entre faturas e empenhos, derivados de `dados_empenho`
- usado como contexto no detalhe de faturas do contrato

### `contratos_api_documentos`

- documentos oficiais e anexos (PDFs de contratos, aditivos, apostilamentos e publicações) consultados e sincronizados a partir da API do PNCP (`GET /orgaos/{cnpj}/contratos/{ano}/{seq}/arquivos`)
- campos principais:
  - `contrato_api_id`: chave estrangeira referenciando `contratos_api(id)`
  - `sequencial_documento`: sequencial do documento retornado pelo PNCP
  - `titulo`: título ou nome amigável do documento
  - `tipo_documento_nome`: tipo documental (ex: `Contrato`, `Termo Aditivo`, `Apostilamento`, `Outros Documentos`)
  - `url`: link direto para visualização ou download do arquivo PDF oficial
  - `data_publicacao_pncp`: data/hora de publicação no PNCP
  - `tamanho`: tamanho em bytes do documento
- consumido em tempo real pelo modal de detalhes do contrato ([`ContratoApiDetailsSheet.tsx`](../../src/components/contratos/ContratoApiDetailsSheet.tsx)) e sincronizado pelo job diário `sync-contratos-pncp-documentos`

### `contratos_api_instrumentos_cobranca`

- instrumentos de cobrança (Notas Fiscais Eletrônicas - NF-e, Faturas, Recibos) consultados e sincronizados a partir da API do PNCP (`GET /orgaos/{cnpj}/contratos/{ano}/{seq}/instrumentocobranca`)
- campos principais:
  - `contrato_api_id`: chave estrangeira referenciando `contratos_api(id)`
  - `sequencial_instrumento_cobranca`: sequencial do instrumento de cobrança no PNCP
  - `tipo_nome`: tipo documental (ex: `Nota Fiscal Eletrônica (NF-e)`)
  - `numero_instrumento_cobranca`: número da nota fiscal emitida pelo fornecedor
  - `data_emissao`: data de emissão do documento fiscal
  - `chave_nfe`: chave de acesso de 44 dígitos da SEFAZ
  - `data_consulta_nfe`: timestamp da consulta realizada junto à SEFAZ/Receita Federal
  - `valor_nota_fiscal`: valor total da NF-e
  - `tipo_evento_mais_recente`: status fiscal oficial da SEFAZ (ex: `Autorização de Uso`, `Cancelamento`)
  - `itens`: lista discriminada de produtos/serviços faturados com NCM/SH, CFOP, quantidade, unidade e valor unitário
  - `eventos`: eventos registrados no Fisco
- consumido em tempo real pelo modal de detalhes do contrato ([`ContratoNfeRastreabilidade.tsx`](../../src/components/contratos/ContratoNfeRastreabilidade.tsx)) e sincronizado pelo job diário `sync-contratos-pncp-documentos`

### `contratos_api_sync_runs`

Consumido por:

- [contratos.ts](../../src/services/contratos.ts)
- [contratosApi.ts](../../src/services/contratosApi.ts)

### `requisicoes_compra`

Finalidade:
- Armazenar o cabeçalho e estado de cada Requisição de Compra cadastrada por prestadores terceirizados.

Campos-chave:
- `id`
- `campus_uasg` (FK para `licitacoes_pncp_uasgs.codigo_uasg`, `NOT NULL`, default `current_user_campus_uasg()`, migration `20261210150000`)
- `number`
- `status` ('draft', 'enviada_fornecedor', 'liquidada')
- `consumo_iniciado_em` (data em que a requisição deixou de ser rascunho; nulo enquanto `draft`)
- `contrato_id` (FK para contratos)
- `empenho_id` (FK para empenhos; compatibilidade com a primeira NE selecionada)
- `created_by` (FK para auth.users)

Regras:
- `save_requisicao_compra` salva cabeçalho, empenhos vinculados e itens na mesma transação. A RPC é `SECURITY DEFINER`, grava e valida `campus_uasg` (impedindo vínculo de empenhos/contratos ou edição de requisições de outro campus), valida perfil de terceirizado, permissões em `terceirizado_permissions` e suficiência de saldo.
- O fluxo utiliza 3 status: `draft` (Rascunho), `enviada_fornecedor` (Enviada ao Fornecedor) e `liquidada` (Liquidada).
- A RLS isola leitura e escrita por `org_id` e `campus_uasg = current_user_campus_uasg()` (com superadministrador filtrando explicitamente por `campus_uasg` no frontend), removendo as policies legadas sem escopo de campus (`requisicoes_compra_rls_org` / `requisicoes_compra_rls_org_insert`). Dentro do campus ativo, a leitura é liberada ao criador, superadministrador, `diretores`, `teste`, fiscais de contratos e todo usuário que visualiza o menu **Refeitório**. O slug canônico atual é `fiscais-de-contratos`; `fiscal-contratos` permanece aceito para compatibilidade com instalações antigas. Essa leitura compartilhada inclui os itens e empenhos vinculados, mas não amplia as permissões de escrita.
- As políticas RLS de atualização e manipulação de itens e empenhos vinculados suportam os status `draft`, `review` e `enviada_fornecedor`.
- Leitura anônima de requisições e seus itens liberada para Notificações Mobile via migration `20260909191500_grant_anon_notifications_read.sql`.
- Requisições em `enviada_fornecedor` exigem ao menos uma NE, itens com `empenho_id` e permissão explícita para terceirizados. O saldo disponível valida e abate concorrentemente outras requisições já enviadas ao fornecedor da mesma NE.
- Requisições com status `liquidada` não acumulam desconto no módulo para evitar duplicidade com as liquidações oficiais registradas no SIAFI.
- Itens de requisições com status diferente de `draft` compõem o consumo automático de insumos no ambiente canônico `REFEITORIO` / Refeitório. A data analítica (`consumo_em` da view) é a data de cadastro da requisição (`created_at`); `consumo_iniciado_em` só marca a saída do rascunho e condiciona a inclusão.
- `fn_empenho_saldo_disponivel` é `SECURITY DEFINER`, calcula saldo de exercício com dados SIAFI locais e prioriza `saldo_rap_oficial` para RAP.

### `requisicao_compra_empenhos`

Finalidade:
- Armazenar a relacao N:N entre uma Requisicao de Compra e as NEs selecionadas.

Campos-chave:
- `id`
- `requisicao_compra_id` (FK para requisicoes_compra)
- `empenho_id` (FK para empenhos)
- `empenho_numero`
- `sort_order`

Regras:
- O par `requisicao_compra_id` + `empenho_id` e unico.
- `sort_order` preserva a ordem da selecao no frontend; a primeira NE tambem preenche `requisicoes_compra.empenho_id/empenho_numero` para compatibilidade com leituras legadas.
- A RLS segue o mesmo escopo de leitura/escrita de `requisicoes_compra`: criador, gestor/fiscal/superadmin, ou terceirizado com permissao direta no empenho.

### `requisicao_compra_itens`

Finalidade:
- Armazenar os itens detalhados de cada Requisicao de Compra.

Campos-chave:
- `id`
- `requisicao_compra_id` (FK para requisicoes_compra)
- `description`
- `quantity`
- `unit`
- `unit_price`
- `empenho_id` (FK para empenhos)
- `empenho_numero`
- `source_type` (`manual`, `portal_transparencia_empenho_item` ou `contrato_api_item`)
- `source_item_key`
- `source_reference`
- `source_snapshot`

Regras:
- Cada item pertence a uma NE quando a requisicao vai para `review` ou `approved`; registros antigos sem `empenho_id` usam o empenho legado do cabecalho como fallback nas validacoes.
- Itens originados de empenho preservam a chave do subitem da NE para recalcular reservas por item e por NE em requisicoes em revisao.
- Itens manuais permanecem validos para empenhos sem subitens disponiveis no cache/API.
### `terceirizados`

Finalidade:
- Cadastrar e identificar o perfil/tipo de prestadores de serviços terceirizados (ex: Limpeza/Manutenção ou Refeitório).
- A chave operacional do terceirizado e a `matricula` do SUAP, nao o e-mail.

Campos-chave:
- `id`
- `user_id` (Opcional, FK para auth.users, sincronizado por trigger a partir da matricula SUAP)
- `name`
- `matricula` (unica, normalizada; usada para login SUAP e permissoes)
- `email` (legado/opcional, mantido apenas para compatibilidade)
- `tipo` ('limpeza_manutencao', 'refeitorio')

Consumido por:
- [requisicoesCompra.ts](../../src/services/requisicoesCompra.ts)
- [CadastroTerceirizados.tsx](../../src/pages/CadastroTerceirizados.tsx)
- [userAccess.ts](../../src/services/userAccess.ts)

### `terceirizado_permissions`

Finalidade:
- Controlar o escopo de contratos e empenhos que cada terceirizado pode ver/utilizar nas suas requisições e consultar na tela `/empenhos`.
- O vinculo principal usa `user_matricula`; `user_email` permanece como fallback legado.
- A página `/cadastro-terceirizados`, dentro da edição do prestador, pode criar múltiplos vínculos de empenho em lote, mas cada empenho autorizado continua sendo persistido como uma linha individual nesta tabela.
- Para o terceirizado de refeitório, vínculos diretos por `empenho_id` liberam os empenhos autorizados para seleção em `/requisicao-compra` e para visualização detalhada em modo somente leitura em `/empenhos`. Vínculos com `contrato_id` são exibidos como contratos autorizados em `/contratos` e não expandem automaticamente os empenhos do contrato.

Campos-chave:
- `id`
- `user_id` (ID do terceirizado)
- `user_matricula`
- `user_email` (legado/opcional)
- `contrato_id` (Opcional, FK para contratos)
- `empenho_id` (Opcional, FK para empenhos)

Consumido por:
- [requisicoesCompra.ts](../../src/services/requisicoesCompra.ts)
- [CadastroTerceirizados.tsx](../../src/pages/CadastroTerceirizados.tsx)
- [RequisicaoCompra.tsx](../../src/pages/RequisicaoCompra.tsx)
- [Empenhos.tsx](../../src/pages/Empenhos.tsx)

## Importacoes auxiliares

### `lc_saved_lists`

Finalidade:

- persistir listas de trabalho da Lista de Credores, incluindo as contas selecionadas e os arquivos PDF de origem

Campos-chave:

- `id`
- `org_id`
- `name`
- `source_pdf_names`
- `rows`
- `suap_id` (desde `20261112100000`): processo SUAP de origem quando a lista foi montada pela extensão. O índice único parcial `lc_saved_lists_org_suap_id_key (org_id, suap_id) WHERE suap_id IS NOT NULL` garante uma lista por processo e órgão.
- `process_number`: NUP do processo de origem, só para exibição
- `origin`: `manual` (padrão, salva na tela `/lc`) ou `extensao` (montada no SUAP)
- `extraction`: objeto com `method` (`script`/`ia`), `documents`, `expected`, `found`, `pendencias`, `warnings`, `builtAt`
- `created_by`
- `created_at`
- `updated_at`

Observacoes operacionais:

- `rows` e `source_pdf_names` sao JSONB para preservar o snapshot da grade e permitir a reabertura sem alterar `lc_credores`
- a RLS permite listar, inserir, atualizar e excluir listas para qualquer usuario autenticado do mesmo `org_id`; superadministrador pode operar em todos os orgaos
- `org_id` e preenchido por `public.default_org_id()` no insert e nao precisa ser enviado pelo frontend
- a tela `/lc` usa `lcSavedListsService.ts`; `localStorage` e somente fallback de contingencia e nao e fonte de compartilhamento entre orgaos

Consumido por:

- [lcSavedListsService.ts](../../src/services/lcSavedListsService.ts)
- [LC.tsx](../../src/pages/LC.tsx)

### `price_researches`

Finalidade:

- cabeçalho e estado das pesquisas de preços conduzidas pelo usuário

Campos-chave:

- `id`
- `object_description`
- `responsible_name`
- `institution_name`
- `institution_unit`
- `institution_details`
- `institution_logo`
- `report_servers`
- `research_date`
- `search_filters`
- `calculation_method`
- `methodology_justification`
- `status`
- `created_by`

Observações operacionais:

- os métodos aceitos são `median`, `mean` e `minimum`
- `institution_logo` guarda data URL do logotipo para exportação local; `report_servers` guarda JSONB com nome, função, matrícula/SIAPE e e-mail dos servidores exibidos no relatório
- a RLS restringe a pesquisa ao proprietário, com acesso global para superadministrador
- `search_filters` guarda os filtros avancados usados na busca oficial e na curadoria local para restaurar pesquisas salvas
- o status pode ser `draft`, `review` ou `completed`

### `price_research_items`

Finalidade:

- snapshot dos itens importados e das referências oficiais consideradas no relatório

Campos-chave:

- `research_id`
- `local_id`
- `catalog_type`
- `catalog_code`
- `quantity`
- `unit`
- `target_capacity`
- `target_measure_unit`
- `candidates`

Observações operacionais:

- `candidates`…1499 tokens truncated…reens.ts`
- `/auth` nao entra nesse catalogo porque e rota publica
- `/controle-usuarios`, `/design-system-preview` e `/modelos-documentos` ficam marcadas como telas administrativas

### `user_groups`

Finalidade:

- grupos de usuarios gerenciados pelo superadministrador

Observacoes operacionais:

- o seed inicial cria o grupo `Diretores`
- `Diretores` acessa as telas de producao e nao acessa `Controle de usuarios`

### `user_group_screen_permissions`

Finalidade:

- matriz de permissao entre grupos de usuarios e telas

Consumido por:

- `AuthContext` no frontend, via leitura das permissoes do usuario autenticado

### `user_group_memberships`

Finalidade:

- vinculo entre usuarios do Supabase Auth e grupos de usuarios

Observacoes operacionais:

- a migration inicial associa usuarios existentes, exceto o superadministrador, ao grupo `Diretores`
- escritas administrativas passam pela Edge Function `admin-users` com `SUPABASE_SERVICE_ROLE_KEY`

### `user_access_grants`, `user_access_grant_groups`, `user_access_grant_campi`

Finalidade:

- autorizacao de acesso por matricula SUAP (normalizada como em `terceirizados`): perfis (`user_groups`) e campi permitidos
- aplicada pela Edge Function `suap-token-exchange` a cada login SUAP; administrada pelo superadmin em Controle de usuarios (RLS `is_superadmin_jwt`)
- `set_user_campus_uasg` recusa campus fora de `user_access_grant_campi` para quem tem autorizacao com campi; sem autorizacao, nada muda

### `suap_access_settings`, `suap_access_requests`, `suap_campus_map`

- `suap_access_settings` (linha unica): `require_grant` liga a exigencia de autorizacao para novos acessos pelo SUAP; padrao `false` (regra antiga)
- `suap_access_requests`: quem entrou pelo SUAP sem autorizacao com `require_grant` ligado
- `suap_campus_map`: sigla do campus no SUAP -> UASG, editavel; leitura liberada para autenticados

### `user_profiles`

- foto (`foto_url`) e campus vindos do SUAP; `foto_visivel` controlada pelo proprio usuario via RPC `set_my_photo_visibility`
- leitura direta so do proprio registro; fotos de outros usuarios via RPC `get_visible_user_photos`, que nunca devolve foto oculta
- migration `20261127210000_suap_access_grants.sql` (aditiva, nao altera usuarios existentes)

## Preferencias de usuario

### `user_notification_reads`

Finalidade:

- guarda ate quando o usuario marcou as notificacoes do sino como lidas, valendo em qualquer navegador ou aparelho

Campos-chave:

- `user_id` (chave primaria, padrao `auth.uid()`)
- `last_read_at`
- `updated_at`

Consumido por:

- [notificationReads.ts](../../src/services/notificationReads.ts)
- [NotificationCenter.tsx](../../src/components/notifications/NotificationCenter.tsx)
- app celular: [notificationReads.ts](../../mobile/src/services/notificationReads.ts)

Observacoes operacionais:

- RLS: cada usuario le, insere e atualiza apenas o proprio registro
- migration `20261208130000_create_user_notification_reads.sql`; sem a tabela, o sino usa so a marcacao local

### `user_favorites`

Finalidade:

- favoritos pessoais de empenhos e contratos por usuario autenticado

Campos-chave:

- `id`
- `user_id`
- `entity_type`: `empenho` ou `contrato`
- `empenho_id`
- `contrato_id`
- `created_at`

Consumido por:

- [userFavorites.ts](../../src/services/userFavorites.ts)
- [Empenhos.tsx](../../src/pages/Empenhos.tsx)
- [Contratos.tsx](../../src/pages/Contratos.tsx)

Observacoes operacionais:

- a RLS permite que cada usuario leia, insira e remova apenas os proprios favoritos
- o `CHECK` da tabela garante que favoritos de empenho usem somente `empenho_id` e favoritos de contrato usem somente `contrato_id`
- FKs com `ON DELETE CASCADE` removem favoritos quando o empenho ou contrato local deixa de existir
- contratos favoritos sempre se referem a `contratos`; dados de `contratos_api*` apenas enriquecem a linha exibida

## Artefatos de licitacao

### `licitacao_document_artifacts`

Finalidade:

- armazenar versoes geradas no fluxo de documentos de licitacao sem reutilizar `documentos_gerados`
- cobrir `etp`, `mapa_riscos`, `termo_referencia` e `minuta_contrato`

Campos-chave:

- `artifact_type`
- `process_id`
- `process_number`
- `manual_object`
- `title`
- `html_content`
- `plain_text`
- `metadata`
- `source_artifact_ids`
- `template_id`
- `docx_export_plan`
- `docx_file_name`
- `created_by`
- `version`
- `created_at`
- `updated_at`

Consumido por:

- [licitacaoArtifacts.ts](../../src/services/licitacaoArtifacts.ts)
- [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx)
- [ArtefatosLicitacao.tsx](../../src/pages/ArtefatosLicitacao.tsx)

Observacoes operacionais:

- cada geracao cria nova versao; edicoes no editor atualizam a versao aberta com debounce
- `source_artifact_ids` guarda a linhagem entre ETP, Mapa de Risco, TR e Minuta
- RLS permite leitura a usuarios autenticados, insercao pelo usuario autenticado e update/delete apenas pelo criador ou superadmin
- anexos auxiliares do ETP continuam fora desta tabela; somente snippets e metadados derivados podem ser persistidos

## Licitacoes, pregoes PNCP e ARP

### `licitacoes_pncp`

Finalidade:

- espelho materializado das contratacoes do PNCP usadas na tela de pregoes IFRN
- fonte primaria da lista `/licitacoes-pregoes`

Campos-chave:

- `numero_controle_pncp`
- `cnpj_orgao`
- `ano_compra`
- `sequencial_compra`
- `numero_compra`
- `processo`
- `objeto_compra`
- `uasg_codigo`
- `situacao_compra_nome`
- `valor_total_estimado`
- `valor_total_homologado`
- datas de publicacao, abertura, encerramento e atualizacao
- `raw_data`, preservando o payload PNCP

Consumido por:

- [licitacoesPncp.ts](../../src/services/licitacoesPncp.ts)
- [LicitacoesPregoes.tsx](../../src/pages/LicitacoesPregoes.tsx)

Observacoes operacionais:

- a chave unica e `numero_controle_pncp`
- a v1 sincroniza pregao eletronico (`codigoModalidadeContratacao = 6`) no PNCP
- a sincronizacao geral consulta o CNPJ institucional sem restringir UASG, permitindo descobrir todas as unidades publicadas no PNCP; buscas dirigidas por UASG exigem tambem CNPJ
- quando a busca remota recebe `itemBusca`, `raw_data.itens` passa a guardar os itens retornados pelo PNCP para aquela contratacao; a pesquisa local por item depende desse cache materializado
- UASGs IFRN digitadas usam catalogo interno e UASGs externas usam resolucao best-effort via Compras.gov.br
- `Compras.gov.br` entra como enriquecimento best-effort no catalogo de UASG; a lista de pregoes vem do PNCP
- leitura fica liberada para usuarios autenticados; escrita ocorre pela Edge Function com service role

### `licitacoes_pncp_itens`

Finalidade:

- itens de cada pregao (endpoint PNCP `/itens`), um registro por `numero_controle_pncp` + `numero_item`

Campos-chave:

- `descricao`, `quantidade`, `unidade_medida`
- `valor_unitario_estimado`, `valor_total_estimado`
- `situacao_item` (ex.: Homologado, Fracassado), `tem_resultado`

Observacao:

- gravada pelo modo `rotate` de `sync-licitacoes-pncp`; `licitacoes_pncp.itens_sincronizados_em` diz quando os itens da compra foram lidos pela ultima vez
- alimenta a busca por item da tela de Pregoes e o painel "Resultado por item"

### `licitacoes_pncp_resultados`

Finalidade:

- resultado de cada item (endpoint PNCP `/itens/{n}/resultados`): fornecedor vencedor e cadastro reserva

Campos-chave:

- `numero_controle_pncp`, `numero_item`, `sequencial_resultado`
- `fornecedor_ni`, `fornecedor_nome`, `porte_fornecedor`
- `quantidade_homologada`, `valor_unitario_homologado`, `valor_total_homologado`, `percentual_desconto`, `data_resultado`

Funcoes relacionadas:

- `licitacoes_pncp_indicadores(p_unidade)`: sessoes nos proximos 15 dias, recebendo propostas, em julgamento, homologados em 12 meses e economia (estimado - homologado) somada so nos itens com resultado
- `licitacao_pncp_desdobramentos(p_numero_controle)`: atas (`atas_registro_precos`, por UASG gerenciadora + numero e ano da compra) e contratos (`contratos_api`, por `raw_data.licitacao_numero` + UASG, modalidade pregao) que sairam do pregao

### `ne_licitacao_vinculos` (tabela) e `ne_licitacao_vinculos_fonte` (view)

Armazenamento (migration `20261205190000_ne_licitacao_vinculos_tabela.sql`):

- `ne_licitacao_vinculos` e uma tabela com o resultado da view `ne_licitacao_vinculos_fonte`, recalculada por `refresh_ne_licitacao_vinculos()` (security definer, so service role/cron) no cron `refresh-ne-licitacao-vinculos-daily` as 08:00 UTC, depois do sync de contratos
- motivo: a view varria todos os empenhos com regex e todos os contratos a cada chamada e passava do `statement_timeout` de 8 s do papel `authenticated` (HTTP 500 nas telas de pregao e ata). Com a tabela, as funcoes respondem em dezenas de ms
- NEs importadas do SIAFI durante o dia so aparecem como vinculo `provavel` depois do proximo recalculo
- leitura: `select` para `anon` e `authenticated` (mesma visibilidade que a view tinha); a view fonte nao e mais exposta

Finalidade:

- liga cada nota de empenho a uma licitacao (UASG da compra + numero/ano + modalidade e, quando houver, o item da compra) sem o Portal da Transparencia
- `origem = exato`: NE registrada no Contratos.gov como instrumento do tipo Empenho (`contratos_api.raw_data->>'tipo' = 'Empenho'`), com `raw_data.unidade_compra`, `raw_data.licitacao_numero`, `raw_data.modalidade` (Pregao = 05, Dispensa = 06) e `contratos_api_itens.numero_item_compra`
- `origem = exato` tambem para NEs registradas dentro de contratos (e outros instrumentos) do Contratos.gov (`contratos_api_empenhos`), com a licitacao do contrato e `contrato_numero` preenchido (migration `20261203222931_vinculo_ne_contratos.sql`)
- `origem = provavel`: NE do SIAFI (`empenhos.descricao`) que cita pregao/SRP/ARP com numero/ano e UASG (e o item, quando citado); so entra quando a NE nao tem vinculo exato
- chave com a NE do SIAFI: `empenhos.numero = empenho` e `campus_uasg` = UG emitente (ou UG de origem do instrumento)

Funcoes relacionadas:

- `ata_registro_precos_empenhos(p_ata_key)`: NEs da ata, pela compra da ata (UASG gerenciadora + numero + ano + modalidade), fornecedor da ata (CNPJ so digitos) e item, com valores da NE no SIAFI
- `licitacao_pncp_execucao(p_numero_controle)` (migration `20261202100000_vinculo_ne_licitacao.sql`): passou a usar esta tabela; empenhado/liquidado/pago vem da NE no SIAFI (ou do valor do instrumento no Contratos.gov quando a NE nao esta na base)

### `licitacoes_pncp_empenhos`

Finalidade:

- legado: empenhos ligados a cada pregao pelo Portal da Transparencia (UG + numero NNNNNAAAA + modalidade). Desde `20261202100000_vinculo_ne_licitacao.sql` nao e mais lida pela tela nem alimentada pelo cron (o vinculo vem de `ne_licitacao_vinculos`)

Campos-chave:

- `numero_controle_pncp`, `empenho` (codigo completo), `empenho_resumido` (`AAAANE000000`), `ug_emitente` (6 primeiros digitos do codigo completo)
- `data_emissao`, `valor`, `observacao`, `fonte = portal-transparencia`

Funcoes relacionadas:

- `licitacao_pncp_execucao(p_numero_controle)`: ver `ne_licitacao_vinculos`; o a empenhar e calculado no frontend como homologado - empenhado
- `atas_registro_precos_indicadores` passou a devolver `valorEmpenhado` = soma de (quantidade registrada - saldo para empenho) x valor unitario nas atas vigentes do campus

### `licitacoes_pncp_sync_runs`

Finalidade:

- trilha de execucao das sincronizacoes PNCP

Campos-chave:

- `started_at`
- `finished_at`
- `status`
- `cnpj_orgao`
- `unidade_codigos`
- `data_inicial`
- `data_final`
- `total_fetched`
- `total_upserted`
- `details`

### `licitacoes_pncp_uasgs`

Finalidade:

- cache do endpoint de UASG dos Dados Abertos Compras.gov.br para rotulo e contexto institucional

Observacao:

- a tabela nao e fonte de verdade da lista de pregoes; ela apenas melhora exibicao e filtros quando disponivel
- a migration `20260505213000_seed_ifrn_licitacoes_pncp_uasgs.sql` materializa o cache interno IFRN com 19 UASGs unicas, todas com `cnpj_orgao = 10877412000168` e `codigo_orgao = 26435`, evitando consultar o endpoint instavel de UASG do Compras.gov.br para as unidades conhecidas

### `atas_registro_precos`

Finalidade:

- espelho materializado das Atas de Registro de Precos/ARP retornadas pelos Dados Abertos Compras.gov.br
- base da tela `/atas-registro-precos`

Campos-chave:

- `ata_key`
- `numero_ata`
- `numero_compra`
- `ano_compra`
- `unidade_gerenciadora_codigo`
- `unidade_gerenciadora_nome`
- `objeto`
- `data_vigencia_inicial`
- `data_vigencia_final`
- `raw_data`

Consumido tambem por:

- [minutasAtaRegistroPrecos.ts](../../src/services/minutasAtaRegistroPrecos.ts): le `numero_ata` da UASG no ano para sugerir o numero das novas minutas de ARP

Observacoes operacionais:

- a chave unica e `ata_key`, derivada de unidade gerenciadora e numero da ata
- leitura fica liberada para usuarios autenticados e publico anonimo (via migration `20260909212000_grant_anon_atas_read.sql` para consumo no aplicativo mobile); escrita ocorre pela Edge Function com service role

### `atas_registro_precos_itens`

Finalidade:

- itens das ARPs, com fornecedor, descricao, quantidade e valores quando retornados pela API

Campos-chave:

- `item_key`
- `ata_key`
- `numero_item`
- `codigo_item`
- `descricao_item`
- `fornecedor_ni`
- `valor_total`

### `atas_registro_precos_unidades`

Finalidade:

- unidades participantes por item de ARP, vindas de `modulo-arp/3_consultarUnidadesItem`
- preserva `raw_data.tipoUnidade`, usado pela view de resumo para nao tratar a unidade gerenciadora como participante
- a API devolve `quantidadeRegistrada`, `saldoRemanejamentoEmpenho` (saldo para empenho), `saldoAdesoes`, `aceitaAdesao` e `qtdLimiteAdesao`; desde 2026-12 o mapper grava `quantidadeRegistrada` em `quantidade_autorizada`, `saldoRemanejamentoEmpenho` em `saldo_quantidade` e a diferenca em `quantidade_utilizada` (antes essas colunas ficavam nulas porque o mapper procurava nomes inexistentes; a view `atas_registro_precos_itens_saldo` le o `raw_data` primeiro para cobrir linhas antigas)
- quando o item tem mais de um fornecedor, so e gravada a linha de unidade cujo campo `fornecedor` comeca pelo CNPJ do item

Campos-chave:

- `unidade_item_key`
- `item_key`
- `ata_key`
- `unidade_codigo`
- `quantidade_autorizada`
- `saldo_quantidade`

### `atas_registro_precos_adesoes`

Finalidade:

- adesoes por item de ARP, vindas de `modulo-arp/5_consultarAdesoesItem`

Campos-chave:

- `adesao_key`
- `item_key`
- `ata_key`
- `unidade_codigo`
- `quantidade_aderida`
- `valor_aderido`
- `data_adesao`

### `atas_registro_precos_resumo`

Finalidade:

- view agregada para listar atas com totais de itens, participantes e adesoes por unidade
- `unidades_participantes` exclui linhas cujo `raw_data.tipoUnidade = GERENCIADORA`, mantendo o filtro `Participante` separado do filtro `Gerenciadora`
- expoe `itens_texto_pesquisa`, agregado de numero/codigo/descricao do item e fornecedor, para pesquisa local da lista sem consulta externa em tempo real

Consumido por:

- [atasRegistroPrecos.ts](../../src/services/atasRegistroPrecos.ts)
- [AtasRegistroPrecos.tsx](../../src/pages/AtasRegistroPrecos.tsx)
- [mobile/src/services/api.ts](../../mobile/src/services/api.ts) (Aba Licitações / Atas no App Mobile)

### `atas_registro_precos_itens_saldo`

Finalidade:

- view (`security_invoker`) com uma linha por item de ata e unidade (gerenciadora ou participante) e os dados oficiais do Compras.gov; itens sem unidades sincronizadas aparecem uma vez com `unidade_codigo` nulo
- expoe `quantidade_registrada`, `saldo_empenho`, `saldo_adesoes`, `aceita_adesao`, `qtd_limite_adesao` (adicionada em `20261229010130_atas_qtd_limite_adesao.sql` a partir de `unidades.raw_data->>'qtdLimiteAdesao'`), `percentual_saldo`, `valor_saldo` (saldo x valor unitario), `dias_para_vencer`, `vigente`, `maximo_adesao` e os links PNCP da ata e da compra
- `linha_principal` marca uma linha por item (uma linha por `item_key`): a da gerenciadora; quando a gerenciadora nao registrou quantidade (nao tem linha), a primeira unidade participante; ou a linha sem unidade (migration `20261204023104_atas_itens_linha_principal.sql`)
- a tela `/atas-registro-precos` consome `linha_principal = true` via `listAdesaoResumoDasAtas` para exibir `aceita_adesao`, `qtd_limite_adesao` e `saldo_adesoes` (campos de escopo do item, repetidos nas unidades), e deixou de exibir saldos de empenho porque a API de ARP nao abate `saldoRemanejamentoEmpenho` em atas de 2026
- funcao `atas_registro_precos_indicadores(p_unidade)` resume a view para um campus (mantida para compatibilidade)

Consumido por:

- [atasRegistroPrecos.ts](../../src/services/atasRegistroPrecos.ts) (`listAdesaoResumoDasAtas`, `listItensCorrespondentesDasAtas`, `listItensSaldoDaAta`, `listItensSaldo`, `getIndicadores`)
- [AtasRegistroPrecos.tsx](../../src/pages/AtasRegistroPrecos.tsx)

### `atas_registro_precos_sync_runs`

Finalidade:

- trilha de execucao das sincronizacoes de ARP

Campos-chave:

- `started_at`
- `finished_at`
- `status`
- `unidade_codigos`
- `data_inicial`
- `data_final`
- `total_fetched`
- `total_upserted`
- `details`

### `preco_referencia_itens`

Finalidade:

- base materializada de pesquisa de preços oficial (Compras.gov.br e PNCP sob Lei 14.133/2021 e IN SEGES/ME 65/2021)
- suporte a pesquisa vetorial semântica com pgvector (`embedding vector(768)` e índice HNSW `idx_preco_ref_embedding_hnsw`)
- suporte a busca Full-Text (`search_tsv tsvector` com dicionário português e índice GIN) e similaridade fonética/trigrama (`pg_trgm`)
- consumida prioritariamente pelo Assistente Gerencial (`executeConversationalPriceResearch`) antes de consultar APIs externas lentas
- **desativada em 03/11/2026**: a tabela foi esvaziada (`TRUNCATE`) e os jobs `sync-precos-referencia-daily`, `sync-precos-referencia-resume` e `precos-embeddings-pending` foram desagendados para manter o banco abaixo de 500 MB (plano Free). Para reativar, reagende os jobs (ver `20260907011000_price_sync_authenticated_jobs.sql`) e rode o backfill; considere `halfvec` ou apenas FTS/trigrama para limitar o tamanho
- era alimentada pela Edge Function `sync-precos-referencia` e pelo job cron diário `sync-precos-referencia-daily`

Campos-chave:

- `id`
- `numero_controle_pncp`
- `numero_item`
- `codigo_item_catalogo`
- `tipo_catalogo`: `material` ou `servico`
- `descricao_item`
- `descricao_detalhada`
- `unidade_medida`
- `quantidade`
- `valor_unitario` (preço homologado / cotação limpa)
- `valor_total`
- `marca`
- `fornecedor_nome`
- `fornecedor_cnpj`
- `orgao_nome`
- `orgao_cnpj`
- `orgao_esfera`
- `orgao_uf`
- `uasg_codigo`
- `modalidade_nome`
- `ano_compra`
- `data_publicacao_pncp`
- `data_resultado`
- `link_pncp`
- `amostra_valida`
- `embedding`: `vector(768)`
- `search_tsv`: `tsvector` gerado automaticamente
- `sync_run_id`: FK para `preco_referencia_sync_runs(id)`

Função RPC associada:

- `match_preco_referencia_hibrido(query_text, query_embedding, match_threshold, match_count, filter_uf, filter_esfera, max_lookback_days)`: calcula score ponderado (50% semântica vetorial, 30% FTS português, 20% trigrama)

Consumido por:

- [precoReferencia.ts](../../src/services/precoReferencia.ts)
- [assistente-gerencial/index.ts](../../supabase/functions/assistente-gerencial/index.ts)

### `preco_referencia_sync_runs`

Finalidade:

- trilha e controle de sincronizações da base de preços de referência (backfill mês a mês e delta diário de 24h/48h)

Campos-chave:

- `id`
- `tipo_sync`: `backfill_mensal`, `daily_delta`, `manual`
- `ano`
- `mes`
- `data_inicial`
- `data_final`
- `status`: `running`, `completed`, `partial_success`, `error`
- `escopo`
- `total_compras_consultadas`
- `total_itens_ingeridos`
- `total_embeddings_gerados`
- `cursor_data`: JSONB com paginação e progresso
- `started_at`
- `finished_at`

## Energia Campus

### `energia_import_runs`

Finalidade:

- trilha das cargas XLSX do painel de energia.

Campos-chave:

- `id`
- `source_file`
- `imported_by`
- `imported_by_email`
- `totals`
- `imported_at`

### `energia_consumo_faturas`

Finalidade:

- faturas/previsões de energia por fonte, competência, subestação e valor.

Campos-chave:

- `fonte`: `cosern` ou `mercatto`
- `competencia`
- `leitura_inicio`
- `leitura_fim`
- `consumo_ativo_fp_kwh`
- `consumo_ativo_np_kwh`
- `consumo_total_kwh`
- `valor_faturado`
- `fatura_numero`
- `parcela`
- `processo`

Observacoes operacionais:

- Mercatto usa kWh real quando a base importada traz essa informação; quando só houver previsão/fatura sem kWh direto, esses campos ficam nulos e a UI exibe `N/D` nas abas específicas.

### `energia_solar_geracao`

Finalidade:

- geração anual ou mensal das UFVs do campus.

Campos-chave:

- `ufv_nome`
- `data_referencia`
- `ano`
- `mes`
- `granularidade`: `anual` ou `mensal`
- `energia_gerada_kwh`
- `observacao`

### `energia_contratos`

Finalidade:

- resumo das fontes/contratos de energia derivados da planilha importada.

Campos-chave:

- `fonte`
- `modalidade`
- `fornecedor`
- `contrato_numero`
- `volume_contratado_kwh`
- `valor_contratado`
- `situacao`

### `energia_contrato_execucoes`

Finalidade:

- execução financeira por parcela quando disponível na planilha.

Campos-chave:

- `fonte`
- `contrato_numero`
- `parcela`
- `valor_executado`
- `valor_previsto`
- `percentual_execucao`

Consumido por:

- [energiaCampusService.ts](../../src/services/energiaCampusService.ts)
- [EnergiaCampus.tsx](../../src/pages/energia/EnergiaCampus.tsx)

Observacoes operacionais:

- leitura liberada para usuarios autenticados; escrita restrita ao superadministrador por RLS.
- métricas ambientais são calculadas no frontend em `energyMetrics.ts`.

## Automacoes e economia de tempo

### `automation_savings_scenarios`

Finalidade:

- catalogo das interacoes automatizadas usadas pela pagina `/economia-tempo`
- guarda tempo manual, tempo com o sistema, estimativa mensal de execucoes, modulo, origem e ordenacao

Consumido por:

- [automationSavingsService.ts](../../src/services/automationSavingsService.ts)
- [EconomiaTempo.tsx](../../src/pages/EconomiaTempo.tsx)

Observacoes operacionais:

- quando a tabela estiver vazia ou indisponivel, o frontend usa o catalogo local em `DEFAULT_AUTOMATION_SAVINGS_SCENARIOS`
- o seed inicial cadastra os cenarios de SIAFI, relatorios, liquidacoes, PFs/LC, contratos, SUAP, importacoes e geracao de documentos

### `automation_savings_events`

Finalidade:

- eventos reais de uso registrados pelo app, extensoes ou automacoes externas
- cada evento replica os minutos vigentes do cenario no momento do registro para preservar o calculo historico

Consumido por:

- [record-automation-savings-event/index.ts](../../supabase/functions/record-automation-savings-event/index.ts)
- [automationSavingsService.ts](../../src/services/automationSavingsService.ts)

Observacoes operacionais:

- `metadata.count` multiplica as execucoes reais de um evento em lote
- a escrita passa pela Edge Function `record-automation-savings-event`, com `AUTOMATION_EVENT_SECRET` para extensoes ou JWT para chamadas internas autenticadas

## Limpeza e Manutenção

### `manutencao_ambientes`

Finalidade:

- Cadastro de espaços físicos monitorados por QR Code no campus.

Campos-chave:

- `id`
- `codigo` (ex: SALA-101)
- `nome`
- `bloco`
- `tipo`
- `status`

Observações operacionais:

- Leitura pública liberada; escrita restrita a administradores autenticados.
- O vínculo com o mapa usa diretamente o nome armazenado em `bloco`; o módulo não classifica mais ambientes por zona funcional.

### `manutencao_blocos_mapa`

Finalidade:

- Configuração dos blocos interativos exibidos no mapa do campus.

Campos-chave:

- `id`
- `nome`
- `badge_x`
- `badge_y`
- `geometria_tipo`
- `geometria_data`

Observações operacionais:

- Cada bloco é selecionado e destacado individualmente.
- A coluna legada `zona` foi removida; cores, filtros e estatísticas não dependem mais de zona funcional.

### `manutencao_ocorrencias`

Finalidade:

- Ocorrências e pesquisas de satisfação de limpeza enviadas por usuários.

Campos-chave:

- `id`
- `ambiente_id`
- `respondente_tipo`
- `avaliacao` (1 a 5)
- `problemas` (Array de tags)
- `observacao`
- `foto_path` (caminho opcional no bucket privado `manutencao-ocorrencias`)
- `status` (pendente/resolvido)

Observações operacionais:

- Inserção anônima pública liberada; leitura e resolução restritas a usuários autenticados.
- A foto opcional aceita JPEG, PNG ou WebP com até 5 MB. O banco persiste apenas o caminho; a tela administrativa gera URL assinada temporária para visualização.
- Ocorrências pendentes geram alerta no bloco informado pelo ambiente relacionado em `manutencao_ambientes.bloco`.

### `manutencao_checkins`

Finalidade:

- Registro de passagens e limpezas realizadas pelas equipes.

Campos-chave:

- `id`
- `ambiente_id`
- `responsavel_nome`
- `acao_realizada`
- `observacao`

Observações operacionais:

- Inserção anônima pública liberada (validação de PIN); leitura restrita a usuários autenticados.

### `manutencao_consumo_insumos`

Finalidade:

- View analítica que unifica os materiais de check-ins e os itens de requisições de compra não-rascunho.

Campos-chave:

- `origem` (`checkin` ou `requisicao_compra`)
- `consumo_em`, `ambiente_*`, `material`, `quantidade`, `unidade`, `valor_unitario`, `valor_total`
- `requisicao_compra_id`, `requisicao_numero`, `requisicao_status` (quando a origem é requisição)

Observações operacionais:

- A view usa `security_invoker`; portanto, a leitura respeita as permissões das tabelas de origem.
- Requisições sempre são associadas ao Refeitório e não geram linhas físicas de check-in.
- Em linhas de requisição, `consumo_em` é a data de cadastro da requisição (`requisicoes_compra.created_at`); em linhas de check-in, é a data do check-in.

## Módulo do SUAP (Processos Eletrônicos)

### `processos`

Finalidade:

- Persistir metadados preliminares e resultados de extrações de processos do SUAP.

Campos-chave:

- `id` (UUID)
- `tenant_id` (UUID, mapeado para `auth.users.id`)
- `suap_id` (ID interno do SUAP)
- `url` (Link direto para o processo no SUAP)
- `num_processo` (Número de processo formatado)
- `beneficiario` (Interessado)
- `cpf_cnpj` (Documento do beneficiário)
- `valor_nf` (Valor financeiro bruto identificado)
- `contrato` (Contrato associado)
- `assunto` (Assunto principal do processo)
- `status` (pending_extraction, pdf_uploaded, concluido etc.)
- `dados_completos` (JSONB com a estrutura de notas, empenhos, dados bancários e dados preliminares)
- `pdf_url` (Caminho para o PDF armazenado no bucket `suap-pdfs`)

Observações operacionais:

- Isolamento por Tenant (RLS `tenant_isolation`): `(auth.uid() = tenant_id)`. O usuário só pode ver e editar processos criados por ele mesmo.
- O inventário preserva os dados em `processos`, mas a visibilidade na UI depende de pelo menos um vínculo ativo em `suap_processo_caixas`. Os PDFs seguem a retenção do bucket `suap-pdfs` descrita abaixo.
- Processos ausentes de uma caixa lida com sucesso perdem apenas esse vínculo; se retornarem a qualquer caixa cadastrada, reaparecem com o mesmo histórico.

### `process_mappings`

Finalidade:

- Publicar o mapeamento BPMN e o guia operacional usado para explicar o caminho esperado de cada tipo de processo.

Campos-chave:

- `id`, `org_id`, `code`, `slug`, `title`, `category` e `version`;
- `status` (`draft`, `published` ou `archived`);
- `definition` (JSONB com raias, nos, conexoes, responsaveis, prazos, checklists e links);
- `created_by`, `created_at`, `updated_at` e `published_at`.

Observacoes operacionais:

- O isolamento e feito por `org_id` com `current_user_org_id()`.
- Usuarios autenticados leem mapas do proprio orgao; insercao, edicao e exclusao exigem papel `admin` do orgao ou superadmin.
- A extensao recebe somente um resumo derivado do mapa publicado. A pagina `/mapeamentos/:mappingId` renderiza a definicao completa em modo somente leitura.

### `suap_processo_caixas`

Finalidade:

- Relação N:N entre processos e caixas SUAP ativas, usada para reconciliar o inventário e filtrar a interface.

Campos-chave:

- `processo_id` e `caixa_id` (chave primária composta, ambos com remoção em cascata)
- `tenant_id` (isolamento por usuário)
- `last_seen_at` (última confirmação do processo na caixa)

Observações operacionais:

- Apenas caixas selecionadas e lidas com sucesso são reconciliadas; falhas e caixas não selecionadas não alteram vínculos.
- Uma caixa vazia é um inventário válido e remove seus vínculos anteriores.

### `suap_processo_documentos`

Finalidade:

- Inventário por processo dos PDFs individuais localizados no HTML do SUAP para o piloto manual de extração.

Campos-chave:

- `tenant_id`, `processo_id`, `suap_documento_id` (únicos por documento);
- `ordem`, `titulo`, `tipo`, `url_original`;
- `classificacao` e `motivo_classificacao`;
- `download_status`, `storage_path`, `byte_size`, `page_count`, `download_error` e `downloaded_at`.

Observações operacionais e RLS:

- A política de `FOR ALL` restringe leitura e escrita a `auth.uid() = tenant_id`.
- Somente documentos `included` e `downloaded` podem entrar em uma extração `eligible_documents`; os títulos desconhecidos entram por padrão.

### `process_extraction_runs`

Finalidade:

- Histórico imutável de cada solicitação de extração, separado do job reutilizável por processo.

Campos-chave:

- `job_id`, `tenant_id`, `suap_id`, `input_strategy`, `input_document_ids` e `status`;
- contagem, bytes e páginas da entrada; métricas de etapas; provedor; fallback; snapshot do resultado e erro.

Observações operacionais e RLS:

- A RLS de leitura permite somente o próprio `tenant_id`.
- `process_extraction_jobs.current_run_id` aponta para a execução ativa/mais recente, sem substituir os históricos anteriores.
- `process_extraction_jobs.next_retry_at` guarda quando um job `retryable` volta a ser chamado pelo pg_cron `process-pdf-retry-dispatch`; `rate_limit_retries` conta as novas tentativas por cota do Gemini e volta a 0 quando o job é reenfileirado manualmente (trigger `process_extraction_jobs_reset_retry`).
- `process_extraction_jobs.pdf_text` guarda o texto do PDF (por página, ou só a nota fiscal e o texto de apoio) para as novas tentativas não baixarem o PDF de novo; é apagado quando o job termina. `pdf_text_meta` resume a leitura: `scope` (`processo`, `nota_fiscal` ou `nota_escaneada`), páginas sem texto, `invoice_pages`/`scan_pages`, `run_id` da rodada e se o resultado pelo texto veio incompleto (migration `20261211122544_process_extraction_job_pdf_text`).
- `dispatch_due_process_extraction_jobs` (migration `20261214132209_retomar_jobs_interrompidos`) também retoma jobs que ficaram em `processing` com o lease vencido há mais de 5 min (worker encerrado no meio por tempo ou memória), dos últimos 4 dias e com tentativas sobrando; sem tentativas, marca o job como `failed` com `last_error_code = 'worker_interrompido'`, a execução como falha e o processo como `extraction_failed`.
- `expire_stale_process_extraction_jobs(interval '2 days')` (migration `20261215111214_expirar_fila_extracao_2_dias`, pg_cron `process-pdf-expire-stale-queue` de hora em hora, minuto 7) retira da fila o job em `queued`, `retryable` ou `processing` (sem lease ativo) cujo último acionamento (`process_extraction_runs.created_at` da execução atual, ou `created_at` do job) passou de 2 dias: job e execução viram `failed` com `fila_expirada`, chunks abertos falham e o processo fica `extraction_failed`. Acionar a leitura de novo reabre o job pelo `enqueue_process_extraction_job`.

### Storage Bucket: `suap-pdfs`

Finalidade:

- Armazenamento do PDF completo canônico em `{tenant_id}/{suap_id}.pdf` e, no piloto, das peças elegíveis em `{tenant_id}/{suap_id}/documents/{suap_documento_id}.pdf`.

Observações operacionais e RLS:

- **Isolamento por pasta**: O caminho do arquivo segue a estrutura `{tenant_id}/{suap_id}.pdf`.
- **INSERT**: Permitido para usuários autenticados na própria pasta: `((bucket_id = 'suap-pdfs'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))`.
- **SELECT**: Leitura permitida para o próprio usuário autenticado que enviou o arquivo.
- **UPDATE**: Atualização permitida para o próprio usuário autenticado dono da pasta (RLS `Tenant can update their own PDFs`), essencial para a funcionalidade de `upsert` na sincronização.
- **DELETE**: Remoção permitida para o próprio usuário autenticado dono da pasta (RLS `Tenant can delete their own PDFs`).
- **Retenção**: a rotina `cleanup-suap-pdfs` roda uma vez por dia às 03h15 de Brasília e remove, em lotes de até 50, os PDFs com mais de 72 horas desde a última gravação, inclusive peças e arquivos sem referência. PDFs em uso por extração na fila ou em andamento, ou com atividade nos últimos 30 minutos, são pulados. Depois da remoção, `pdf_url`/`storage_path` são limpos e os dados extraídos ficam preservados; extrações interrompidas recebem `pdf_expired`. Para usar o PDF de novo, basta baixá-lo outra vez do SUAP. Detalhes em [SUPABASE_FUNCTIONS](../ops/SUPABASE_FUNCTIONS.md#cleanup-suap-pdfs).

## Fundação operacional e Almoxarifado

A migration 20260706110000 cria cadastros compartilhados e o razão imutável de estoque.

- operational_entities / operational_entity_memberships: instituição operacional, papel e isolamento RLS.
- operational_units, cost_centers e physical_locations: estrutura comum da Fase 4.
- measurement_units e catalog_items: catálogo único de consumo, permanente e serviços.
- warehouses e warehouse_items: depósitos, estoque mínimo e bloqueio.
- stock_movements e stock_movement_items: eventos imutáveis de entrada, saída, transferência, ajuste e devolução.
- stock_balances: view derivada com quantidade e valor por depósito/item.
- post_stock_movement: RPC idempotente que valida entidade, depósito, bloqueio e saldo; saídas usam custo médio da origem.

Consumido por src/services/inventory.ts e src/pages/Almoxarifado.tsx.

- `quantity` aceita zero para rascunhos e impressao; valores negativos continuam invalidos na RPC `save_requisicao_compra`.
- A RLS de `terceirizados` e `terceirizado_permissions` tambem reconhece o grupo `assistencia`, que possui acesso explicito ao cadastro e a gestao de vinculos em `/cadastro-terceirizados`.

- A política de exclusão de `requisicoes_compra` permite ao criador remover suas próprias requisições enquanto não liquidadas (`draft` e `enviada_fornecedor`), mantendo a exclusão irrestrita por gestores, fiscais (`fiscais-de-contratos`, `fiscal-contratos`, `diretores`, `teste`) e superadministradores.
- `default_org_id()` obtém o id do órgão padrão consultando `orgs` diretamente com `SECURITY DEFINER` e nunca invoca `current_user_org_id()`, eliminando o risco de recursão mútua (`stack depth limit exceeded`).

## Sincronização do Plano SUAP

### `suap_connections`
Sessões SUAP cifradas, de curta duração, vinculadas ao usuário e ao órgão. A tabela tem RLS e não concede leitura ao cliente; somente a Edge Function usa o conteúdo cifrado.

### `suap_plan_sync_runs`
Histórico das capturas do Plano 8: modo (`preview`/`apply`), status, checksum, contagens, tempos, erro, `batch_id`, `suap_unit_code` e `campus_uasg`. Registros legados sem unidade continuam representando Currais Novos (`19`/`158366`).

### `suap_plan_sync_batches`
Agrupa a sincronização de todas as unidades do seletor do Plano 8. Registra quantidade solicitada, sucessos, falhas, prévias, status (`running`/`preview`/`success`/`partial`/`failed`) e metadados da execução. A aplicação usa `apply-batch` e não mistura snapshots de unidades diferentes.

### `suap_plan_activity_snapshots`
Snapshot normalizado e bruto de cada atividade capturada, por execução, unidade (`suap_unit_code`), UASG-pai (`campus_uasg`) e ID estável do SUAP. Preserva `saldo_disponivel`, lido da coluna "Saldo disponível para empenho da atividade".

Retenção: só o snapshot da execução `success` mais recente por organização/plano/unidade é mantido (mais prévias das últimas 24 h, ainda aplicáveis). O trigger `trg_prune_suap_plan_snapshots` em `suap_plan_sync_runs` apaga os snapshots anteriores da mesma unidade quando uma execução passa a `success`. As linhas de `suap_plan_sync_runs` continuam como histórico. Migrations `20261103100000` e `20261103100100`.

### Campos de sincronização em `atividades`
`sync_source`, `suap_plan_id`, `suap_unit_code`, `suap_activity_id`, `campus_uasg`, `sync_active` e `sync_last_seen_run_id` permitem upsert idempotente e arquivamento lógico dos itens ausentes. A chave é composta também pela unidade SUAP, evitando colisão entre campi com o mesmo ID de atividade. Para registros `suap_plan_8`, `saldo_disponivel` é a fonte oficial do saldo exibido no drill-down do Dashboard.
`origem_recurso_raw` guarda a origem como o Plano 8 mostra (ex.: `AD.20RL.231796.3`); o último segmento é o GND (3 custeio, 4 capital), já que `natureza_despesa` vem vazia do SUAP. É gravada por `apply_suap_plan_snapshot` e foi preenchida a partir do último snapshot aplicado (migration `20261208191927`). O painel da PROAD usa o campo para separar custeio e capital em "A descentralizar por campus e PTRES".

### `suap_document_reviews`

Finalidade:

- Persistir cada analise concluida de TR/ETP iniciada pela extensao do SUAP, permitindo consultar a mais recente sem baixar o PDF novamente.

Campos-chave:

- `id`, `created_by`, `created_at`;
- `suap_id`, `document_id`, `document_type`, `document_title`, `process_number`;
- `checked_at` e `result` (JSONB normalizado da analise).

RLS e indices:

- leitura e insercao ficam restritas a `created_by = auth.uid()`;
- indice por usuario, processo, documento e `checked_at` decrescente suporta a consulta do ultimo resultado.

## Observabilidade e Ingestão de Dados

### `data_import_runs`

Finalidade:

- Rastrear execuções de importação manual de dados (CSV, XLSX, JSON) para observabilidade, auditoria e detecção de falhas.

Campos-chave:

- `id`, `org_id`, `user_id`, `user_email`;
- `pipeline` (identificador do pipeline, ex: `descentralizacoes`, `empenhos_siafi`, `financeiro_fontes`, `energia_campus`);
- `pipeline_name` (rótulo amigável);
- `source_type` (`manual_upload`, `email_csv`, `api_sync`);
- `source_name` (nome do arquivo ou identificador da origem);
- `status` (`processing`, `success`, `warning`, `failed`, `skipped`);
- `rows_detected`, `rows_written`, `rows_skipped`, `rows_updated`;
- `error_message`, `metadata` (JSONB com contagens e detalhes);
- `started_at`, `finished_at`, `created_at`, `updated_at`.

RLS e índices:

- RLS por `org_id` permitindo `SELECT`, `INSERT`, `UPDATE` para usuários autenticados do órgão ou superadmin;
- Índices em `(org_id, created_at DESC)`, `(pipeline, created_at DESC)` e `status`.

Consumido por:

- [dataImportLogsService.ts](../../src/services/dataImportLogsService.ts)
- [ImportacaoDados.tsx](../../src/pages/ImportacaoDados.tsx)
- [ObservabilityCenter.tsx](../../src/components/observabilidade/ObservabilityCenter.tsx)

## Controle de sincronização PNCP em contratos_api

A migration 20260905173000 adiciona pncp_sync_attempted_at e pncp_sync_error.
Tentativas são independentes dos marcos de sucesso por documentos/instrumentos.
A função enqueue_pncp_contract_sync é restrita a service_role e ao proprietário;
usa credencial do Vault, sem segredo no texto do cron. Ver [operação](../ops/PNCP_CONTRACT_SYNC.md).

## Infraestrutura e Portaria

### `portaria_eventos`

Finalidade:
- Cadastro e acompanhamento de eventos nos espaços físicos do campus para controle de acesso na portaria e recepção.

Campos-chave:
- `id`, `org_id`, `campus_uasg`, `titulo`, `descricao`;
- `local`, `ambiente_id` (vínculo opcional com `manutencao_ambientes`);
- `data_inicio`, `data_fim`;
- `responsavel_nome`, `responsavel_contato`;
- `tipo` (`academico`, `cultural`, `esportivo`, `reuniao`, `palestra`, `externo`, `outro`);
- `status` (`confirmado`, `em_andamento`, `concluido`, `cancelado`);
- `observacoes_portaria` (instruções operacionais diretas para os porteiros e controle de cancelas/estacionamento);
- `created_at`, `updated_at`.

RLS e índices:
- `authenticated`: controle total (CRUD);
- `anon`: leitura (`SELECT`) autorizada para exibição na portaria mobile/totens do campus;
- Índices em `(campus_uasg, data_inicio)` e `status`.

Consumido por:
- [mobile/src/services/api.ts](../../mobile/src/services/api.ts)
- [InfraestruturaScreen.tsx](../../mobile/src/screens/InfraestruturaScreen.tsx)

### `portaria_evento_participantes`

Finalidade:
- Registro de participantes autorizados ou inscritos em eventos do campus, com suporte a controle de acesso de veículos e confirmação de presença (check-in).

Campos-chave:
- `id`, `evento_id` (FK para `portaria_eventos` ON DELETE CASCADE);
- `nome`, `documento`, `instituicao`;
- `tipo` (`participante`, `palestrante`, `organizador`, `autoridade`, `convidado`);
- `presente` (boolean, status de check-in);
- `horario_entrada` (timestamp registrado na confirmação de entrada);
- `veiculo_placa` (placa do veículo para liberação do estacionamento);
- `observacao`, `created_at`.

RLS e índices:
- `authenticated`: controle total (CRUD);
- `anon`: leitura (`SELECT`) e atualização de presença (`UPDATE` em `presente` e `horario_entrada`) para check-in instantâneo via mobile/guarita;
- Índices em `evento_id`, `(evento_id, presente)` e `nome`.

Consumido por:
- [mobile/src/services/api.ts](../../mobile/src/services/api.ts)
- [ParticipantesModal.tsx](../../mobile/src/components/ParticipantesModal.tsx)

## Requisições de despesas SUAP

| Objeto | Uso |
| --- | --- |
| `suap_rd_units` | Catálogo de unidade SUAP / UASG. Migration `20261211110000`: DG/MC (15) → Macau 158375 e DG/MO (23) → Mossoró 158365, que estavam trocadas; a mesma migration acerta `campus_uasg` em `atividades`, `suap_plan_activity_snapshots` e `suap_plan_sync_runs` |
| `suap_rd_sync_runs` | Cobertura, cursores, resumo e lease; `state.reuse` guarda versão, base aplicada e contadores de reaproveitamento por usuário/órgão/campus/unidade |
| `suap_rd_snapshots` | Revisões estruturadas por execução, com fontes e checksum; cópias de evidências mantêm `captured_at` original |
| `suap_rd_partial_apply_backups` | Estado anterior de cada RD publicada durante coleta incompleta; permite atualização idempotente e reversão parcial |
| `suap_requisicoes_despesa` | Revisão ativa de cada RD |
| `suap_rd_movimentacoes` | Linhas, NE/RO, resolução local e `data_cadastro` de origem SUAP; view security_invoker |
| `atividade_empenho_vinculos` | Líquido confirmado por atividade / NE; view security_invoker |

Chaves, autorização e RPCs de aplicação/reversão: [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).

## Documentação Mensal IMR

Migration `20261204120000_create_imr_documentacao.sql`. Nenhuma destas tabelas expõe leitura ou escrita ao papel `anon`; o portal externo do fornecedor acessa exclusivamente via Edge Function `fornecedor-imr-portal` com `service_role`.

| Objeto | Uso |
| --- | --- |
| `imr_contratos` | Configuração de contratos habilitados para coleta mensal do IMR (`org_id`, `campus_uasg`, vínculo opcional `contrato_api_id`, CNPJ do fornecedor, `fornecedor_cpfs_autorizados` para login SUAP por CPF ou matrícula, preposto, dia limite mensal e processo SUAP padrão) |
| `imr_contrato_itens_padrao` | Checklist padrão de documentos por contrato (`formatos_aceitos`, `obrigatorio`, `anexar_no_suap`, `planilha_acao_suap`, metadados SUAP `suap_tipo_conferencia`/`suap_tipo_documento`/`suap_assunto_template`) |
| `imr_checklist_modelos` | Modelos de checklist reutilizáveis por órgão/campus (`nome`, `padrao`); índice único parcial garante no máximo um padrão por campus. RLS igual a `imr_contratos` (migration `20261209193000`) |
| `imr_checklist_modelo_itens` | Documentos de cada modelo (`titulo`, `anexar_no_suap`, `suap_tipo_conferencia`, `suap_tipo_documento`, `suap_assunto_template`, `sort_order`); cascade ao excluir o modelo. Ao configurar contrato, os itens são **copiados** para `imr_contrato_itens_padrao` |
| `imr_competencias` | Competência mensal (`ano`, `mes`) aberta por contrato, com hash SHA-256 do link revogável (`access_token_hash`), validade/revogação, verificação de CNPJ, protocolo de entrega e status derivado (`aguardando_fornecedor`, `em_conferencia`, `com_pendencias`, `pronto_suap`, `anexando_suap`, `anexado_suap`, `concluido`) |
| `imr_competencia_documentos` | Snapshot de cada linha de documento da competência: arquivo original (`storage_path`), versão, PDF tabular convertido para SUAP (`suap_pdf_storage_path`), parecer do fiscal (`review_status`, `review_note`) e estado de anexação no SUAP (`suap_upload_status`, `suap_uploaded_at`, `suap_upload_error`). Desde `20261205104959` todo item é obrigatório (`obrigatorio = true`) e `enviado_em_documento_id` (FK para outra linha da mesma competência) marca que o fornecedor indicou que o documento está no arquivo de outro item; essa linha fica sem arquivo próprio e com `anexar_no_suap = false` |
| `imr_documento_eventos` | Trilha de auditoria append-only (`SELECT` e `INSERT` apenas para `authenticated`) registrando geração/revogação de link, envios do fornecedor, aprovações/rejeições, notificações por e-mail e anexações no SUAP |
| `imr_suap_upload_batches` | Fila de anexação automática no SUAP por usuário (`requested_by = auth.uid()`), com `document_ids`, `auto_advance_step1`, `open_requested` e `opened_at` para claim condicional pela extensão |
| Bucket `imr-fornecedor-docs` | Storage privado (40 MB; PDF/XLSX/XLS/CSV/ODS) com retenção histórica dos arquivos originais e PDFs convertidos; policies autenticadas por órgão (`org_id` no prefixo do caminho) |

Consumido por:
- [imrDocumentacaoService.ts](../../src/services/imrDocumentacaoService.ts)
- [ImrDocumentacao.tsx](../../src/pages/ImrDocumentacao.tsx)
- [ImrCompetenciaDetalhe.tsx](../../src/pages/ImrCompetenciaDetalhe.tsx)
- [imr-upload-bridge.js](../../SUAP-Atividades-Scraper-1.9/imr-upload-bridge.js)

## Módulo Projetos (ProTAD)

Migration `20261207160000_projetos_protad.sql`. Todas as tabelas têm RLS com a mesma policy: leitura e escrita para quem `public.projetos_pode_acessar()` (superadmin ou membro de grupo com a tela `projetos` liberada). Nada é exposto ao `anon`. Gatilho `projetos_touch_updated_at` grava `updated_at`/`updated_by`. A migration já carrega o ProTAD (3 eixos, 16 metas, 108 entregas, orçamento, 2 parcelas e 30 indicadores) a partir do documento assinado; não grava dados pessoais da equipe.

| Objeto | Uso |
| --- | --- |
| `projetos_programas` | Programa (`codigo` único, ex. `PROTAD`), vigência `inicio`/`fim`, `doa_percentual` e `fundacao` |
| `projetos` | Eixo/projeto do programa e centro de custo (`codigo` por programa, `valor_doa`, `unidades_previstas` quando a implantação é por unidade) |
| `projetos_metas` | Metas com `inicio_previsto`, `fim_previsto`, `valor_previsto` (já com DOA proporcional), `suspensa`; a situação (prevista, em andamento, atrasada, concluída) é calculada no cliente |
| `projetos_entregas` | Entregas de cada meta (`letra`, `descricao`) com `concluida`, `concluida_em`, `responsavel` e evidência (`evidencia_url` http/https) |
| `projetos_orcamento_itens` | Orçamento por item e `natureza` (inclui a linha `DOA FUNCERN`); soma por eixo = custo global do eixo |
| `projetos_lancamentos` | Execução financeira registrada à mão: `data`, `valor > 0`, ligação opcional a `orcamento_item_id` e `meta_id`, documento e link do comprovante |
| `projetos_parcelas` | Parcelas de desembolso do programa (`valor_previsto`, `previsao_rotulo`) e recebimento (`recebida_em`, `valor_recebido`, `documento`) |
| `projetos_indicadores` | Indicadores I1–I30 com `metas` vinculadas, `valor_meta` e `valor_atual`; `projeto_id` nulo = indicador institucional |
| `projetos_unidades` | Implantação por unidade (AMARES): campus, responsável local, `status` (`nao_iniciada`, `diagnostico`, `instalacao`, `testes`, `implantada`), aparelhos e pontos de luz previstos/automatizados, eletricista contratado |
| `app_screens.projetos` | Tela `/projetos` no grupo `projetos` (não é só de admin; liberar por grupo em Controle de usuários) |

Consumido por:
- [projetos.ts (service)](../../src/services/projetos.ts)
- [Projetos.tsx](../../src/pages/Projetos.tsx) e [ProjetoDetalhe.tsx](../../src/pages/ProjetoDetalhe.tsx)

## Servidor MCP

Migration `20261205200000_mcp_access_tokens.sql` (aditiva). Usada pela Edge Function `mcp`; detalhes em [MCP_SERVER](../integrations/MCP_SERVER.md).

| Objeto | Uso |
| --- | --- |
| `mcp_access_tokens` | Tokens pessoais: só `token_hash` (SHA-256), `token_prefix`, validade, último uso e revogação. Criados por `create_mcp_token(token_name, valid_days)` (fase 1: só superadmin, 1 a 365 dias) e revogados por `revoke_mcp_token(target_id)` (dono ou superadmin). O navegador lê só as colunas descritivas dos próprios tokens; `token_hash` não tem `GRANT` para `authenticated` |
| `mcp_session_cache` | Sessão Supabase do dono do token reaproveitada pela função; sem policies nem grants (só service role); apagada ao revogar |
| `mcp_audit_log` | Uma linha por chamada de tool (usuário, token, tool, argumentos resumidos, sucesso, erro, duração). Leitura do próprio registro (superadmin vê todos); escrita só pela função |

## Agregações por campus do painel da PROAD

Funções `SECURITY INVOKER` (a RLS de `atividades`, `empenhos`, `descentralizacoes`, `descentralizacoes_conta_saldos` e `documentos_habeis` vale para quem chama), com `EXECUTE` só para `authenticated`. Migrations `20261209145135` (criação) e `20261209194500` (descentralizado só com PTRES do plano do campus, regra do #136). Substituem o cálculo que o navegador fazia depois de baixar as tabelas inteiras.

| Objeto | Uso |
| --- | --- |
| `execucao_por_campus()` | Uma linha por campus (sem a Reitoria): `descentralizado` (saldo das contas quando importado, senão as notas, sem o PTRES 230446 e só de PTRES do plano do campus; campus sem plano conta tudo), `empenhado` (NEs do exercício não canceladas, sem 230446, só PTRES do plano do campus e sem folha) e `liquidado` (documento hábil da NE, senão `valor_liquidado_oficial`, senão `valor_liquidado`). Alimenta o mapa "Execução por campus" |
| `saldo_a_descentralizar_por_pi()` | Uma linha por campus, PTRES e plano interno com planejado e descentralizado (total, custeio e capital) e `sem_descentralizacao`. Fora: folha (PTRES só da DIGPE, unidade SUAP 6) e PTRES 230446; notas e saldos de conta só entram nos PTRES que o campus planejou (TED e outras fontes externas ficam de fora). O GND vem do último segmento de `atividades.origem_recurso_raw` e da natureza da nota. Alimenta a matriz "A descentralizar por campus e PTRES" |
| `atividades_plano_vigente()` | Atividades não arquivadas e, se vierem do Plano 8 (`sync_source = suap_plan_8`), só da unidade consolidada da UG. Base das duas funções acima |
| `suap_unidade_consolidada_do_campus(uasg)` | Unidade SUAP principal de cada UG (Reitoria: PROAD, `5`). Repete `getConsolidatedSuapPlanUnitsForCampus`; há teste comparando os dois (lê a última migration que redefine a função; hoje `20261211110000`) |
| `plano_interno_codigo(texto)` | Primeira palavra do plano interno ("L20RLP23AEN - DIAE-Ações..." vira "L20RLP23AEN"); vazio vira "Sem PI" |
| `normalizar_empenho_numero(texto)` | Mesma regra de `normalizeEmpenhoNumero` (maiúsculas, só `0-9A-Z`, termina em `AAAANEnnnnnn` quando casa) |

## Pagamento de bolsas

Migration `20261215120000_create_bolsas_pagamento.sql`. Todas as tabelas têm RLS com `(select auth.uid())` nas funções auxiliares, `REVOKE ALL` do `anon` e nada liberado sem login. O escopo é órgão + campus (`org_id`, `campus_uasg`, herdados do projeto por gatilho). Papéis, decididos por funções `SECURITY DEFINER` com `search_path = ''`:

- **Coordenação** do tipo de bolsa (`bolsa_eh_coordenacao`): grupo `coordenacao-bolsas` (todos os tipos) ou `coordenacao-bolsas-ensino` / `-pesquisa` / `-extensao`. Cadastra projetos, bolsistas e documentos pedidos, abre e avalia as parcelas e monta os lotes.
- **COFIN** (`bolsa_eh_cofin`, grupo `cofinc`): vê lotes, bolsistas dos lotes e registra a OB.
- **Orientador** (`bolsa_eh_orientador`): vinculado ao projeto por `orientador_user_id` ou pela matrícula SUAP (`user_profiles.suap_matricula`). Não precisa de grupo. Vê só os seus projetos, envia os PDFs de cada parcela e não lê CPF nem dados bancários (usa a RPC `bolsa_bolsistas_resumo`).

| Objeto | Uso |
| --- | --- |
| `bolsa_projetos` | Projeto: título, tipo (`ensino`/`pesquisa`/`extensao`), edital, processo SUAP, empenho, vigência, orientador (usuário, nome, matrícula, e-mail), `orcamento_total` e situação |
| `bolsa_projeto_documentos_modelo` | Documentos pedidos ao orientador em cada parcela (título, instruções, obrigatório, `anexar_no_suap`, ordem); copiados para cada parcela aberta |
| `bolsa_bolsistas` | Aluno do projeto: nome, matrícula, CPF (11 dígitos), e-mail, `recebe_bolsa`, `valor_mensal`, `numero_parcelas` (0 a 60), `primeira_parcela` (parcela do projeto em que começa), chave Pix ou banco/agência/conta, situação. Leitura direta só para coordenação e COFIN |
| `bolsa_parcelas` | Uma linha por parcela de bolsa; `numero` é a parcela do projeto (1ª, 2ª...), sem mês (`prevista` → `liberada` → `em_processo` → `paga`, ou `cancelada`). Só leitura para `authenticated`: geradas por `bolsa_gerar_parcelas` e mudadas pelas RPCs |
| `bolsa_competencias` | Parcela do projeto (`numero`, único por projeto, e `prazo`), situação `aberta` / `enviada` / `com_pendencia` / `aprovada` / `cancelada` e observação da coordenação |
| `bolsa_competencia_documentos` | PDF enviado para cada documento pedido na parcela: `storage_path`, `sha256`, avaliação, nota, `anexado_suap_em`, `apagar_em` (calculado por `bolsa_calcular_apagar_em`) e `apagado_em` |
| `bolsa_lotes_pagamento` | Lote por empenho (sem mês; parcelas de números diferentes): total, processo SUAP, `despachos_gerados_em`, `lista_gerada_em`, situação `aberto` / `enviado_cofin` / `pago` / `cancelado`, `ob_numero`, `pago_em`. `authenticated` só atualiza as colunas `processo_suap`, `despachos_gerados_em` e `lista_gerada_em` |
| `bolsa_suap_upload_batches` | Fila de anexação no SUAP (aba Financeiro → "Anexar no processo"): `projeto_id`, `competencia_ids`, `document_ids` (PDFs aprovados e não anexados), processo (`suap_processo_numero`/`_key`/`_id`), `status` `pending`/`in_progress`/`completed`/`paused`/`cancelled`, `open_requested`, `opened_at` (claim da extensão), `ultimo_erro`. RLS: `SELECT`/`INSERT`/`UPDATE` só para `bolsa_pode_gerir_projeto`; a extensão usa o JWT de quem pediu. Lida por `bolsa-upload-bridge.js` |
| `bolsa_eventos` | Trilha append-only (`SELECT`/`INSERT`) de envio, avaliação, aprovação, lotes e pagamento |
| Bucket `bolsas-docs` | Privado, só PDF, até 10 MB. Caminho `org/campus/projeto/competência/arquivo.pdf`, checado por `bolsa_storage_pode` |

Prazo de guarda dos PDFs (`bolsa_calcular_apagar_em`): 30 dias depois de marcado como anexado no SUAP; se nunca for marcado, 90 dias depois do envio. Os despachos gerados não são guardados como arquivo.

RPCs: `bolsa_bolsistas_resumo`, `bolsa_gerar_parcelas`, `bolsa_cancelar_parcela`, `bolsa_abrir_competencia`, `bolsa_registrar_documento`, `bolsa_enviar_competencia`, `bolsa_aprovar_competencia`, `bolsa_criar_lote`, `bolsa_enviar_lote_cofin`, `bolsa_cancelar_lote`, `bolsa_registrar_pagamento`, `bolsa_sou_orientador`, `bolsa_pode_gerir_projeto`. Só `service_role`: `bolsa_pdfs_vencidos` e `bolsa_marcar_pdf_apagado` (limpeza).

Telas registradas: `bolsas` (`/bolsas`), `bolsas-lotes` (`/bolsas/lotes`) e `bolsas-orientador` (`/bolsas/orientador`), grupo `projetos`.

Consumido por:
- [bolsasService.ts](../../src/services/bolsasService.ts)
- [Bolsas.tsx](../../src/pages/Bolsas.tsx), [BolsaProjetoDetalhe.tsx](../../src/pages/BolsaProjetoDetalhe.tsx), [BolsaCompetencia.tsx](../../src/pages/BolsaCompetencia.tsx), [BolsasLotes.tsx](../../src/pages/BolsasLotes.tsx), [BolsaLoteDetalhe.tsx](../../src/pages/BolsaLoteDetalhe.tsx), [BolsasOrientador.tsx](../../src/pages/BolsasOrientador.tsx)
- Edge Function `cleanup-bolsas-pdfs`

## Intenções de Registro de Preços (IRP)

### `irp_acompanhamentos`

Sem uso desde a migration `20270101203500_irp_avisos_por_participacao.sql`: a lista vem de `irp_participacoes_ifrn`; os registros antigos ficam como histórico.

Migration `20261230210812_create_irp_acompanhamentos.sql`. Armazenava a lista de IRPs acompanhadas manualmente por campus (especialmente IRPs gerenciadas por órgãos externos fora do IFRN), para que a visão **Minhas participações** em `/irps` consulte automaticamente situação e manifestações da UASG participante.

- Chave única: `(org_id, campus_uasg, uasg_gerenciadora, ano_irp, sequencial_irp)`
- Colunas principais: `id`, `org_id` (FK `orgs`, default `default_org_id()`), `campus_uasg` (FK `licitacoes_pncp_uasgs.codigo_uasg`), `uasg_gerenciadora` (6 dígitos), `ano_irp`, `sequencial_irp`, `numero_irp`, `nome_uasg_gerenciadora`, `titulo`, `observacao`, `ultima_situacao`, `ultima_data_conclusao`, `ultima_verificacao_em` (adicionadas na migration `20261231014546_irp_status_notificacoes.sql`), `created_by` (default `auth.uid()`), `created_at`, `updated_at` (trigger `trg_update_irp_acompanhamentos_updated_at`).
- RLS habilitada para `authenticated` (SELECT/INSERT/UPDATE/DELETE) isolada por `org_id = public.current_user_org_id()`.

### `irp_varredura`

Migration `20270101193000_irp_participacoes_rede.sql`. Fila da varredura diária de participações: uma linha curta por IRP do país (ano atual, anterior e anos com IRP ainda não finalizada).

- Chave: `(uasg_gerenciadora, ano_irp, sequencial_irp)`
- `situacao` (catálogo do dia), `situacao_verificada` (situação quando as manifestações foram lidas), `vista_em` (último dia no catálogo), `verificada_em`, `tentativas`, `proxima_tentativa_em` (reserva de lote e espera após falha), `erro`
- Entra na fila (`irp_varredura_fila()`): nunca verificada, situação mudou, ou não finalizada e ainda não lida hoje (fuso `America/Fortaleza`). IRP finalizada é lida uma última vez.
- RLS: leitura para `authenticated`; escrita só por `service_role` (`irp_varredura_catalogar`, `irp_varredura_reservar`, `irp_varredura_concluir`, `irp_varredura_falhar`).

### `irp_participacoes_ifrn`

Mesma migration. Participações dos 19 campi do IFRN em IRPs de qualquer órgão, uma linha por campus e IRP, com o resumo da IRP e as contagens de manifestações (`total_manifestacoes`, `itens_manifestados`, `aceitas`, `em_analise`, `recusadas`, `quantidade_total`). Participações de outros órgãos não são gravadas.

- Chave: `(uasg_participante, uasg_gerenciadora, ano_irp, sequencial_irp)`; FK para `irp_varredura` com `ON DELETE CASCADE`
- RLS: leitura para `authenticated`; escrita só por `service_role`
- Alimentada pela Edge Function `sync-irp-participacoes`; consumida por `irpsComprasService.listParticipacoesGravadas` em `/irps`.

### `irp_pregoes`

Contratação gerada por cada IRP finalizada com participação do IFRN ou gerenciada por um campus dele (migrations `20270101200416` e `20270101203500`).

- Chave: `(uasg_gerenciadora, ano_irp, sequencial_irp)`; FK para `irp_varredura` com `ON DELETE CASCADE`
- `ligacao` diz como a compra foi encontrada: `numero-e-processo` (mesmo número da IRP na UASG, com processo igual), `numero` (processo diferente; a tela pede conferência) ou `processo` (outro número, achada na UASG pelo processo; também usada quando a compra de mesmo número foi revogada). `publicado = false` enquanto nenhuma é encontrada.
- Conferência de 01/01/2027 com 400 IRPs finalizadas: 266 com número e processo iguais, 3 só com o número (mesmo objeto), 16 só pelo processo e 115 sem compra localizada.
- `itens` (jsonb) guarda a situação atual de cada item; `encerrado` indica que nenhum item está em andamento, ou que a compra foi revogada ou anulada.
- Fila `irp_pregoes_fila()`: em aberto, uma leitura por dia; encerrado, uma por semana; falha, nova tentativa em 1 hora.
- RLS: leitura para `authenticated`; escrita só por `service_role` (Edge Function `sync-irp-participacoes`). Consumida por `irpsComprasService.listPregoes` e `getPregao`, e por `licitacoesPncpService` e pelas funções `licitacao_pncp_desdobramentos` e `licitacao_pncp_execucao` para abrir o pregão de outro órgão (migration `20270101210000`).

### `irp_status_eventos`

Migration `20261231014546_irp_status_notificacoes.sql`. Registra cada mudança de `situacao` detectada nas IRPs com participação do campus (ex.: `Aberta → Em Divulgação NDC` ou `Aberta → Finalizada`) para exibição na `NotificationCenter` do campus correspondente.

- Colunas principais: `id`, `org_id` (FK `orgs`, default `default_org_id()`), `campus_uasg` (FK `licitacoes_pncp_uasgs.codigo_uasg`), `acompanhamento_id` (FK `irp_acompanhamentos.id` `ON DELETE CASCADE`), `uasg_gerenciadora`, `ano_irp`, `sequencial_irp`, `numero_irp`, `nome_uasg_gerenciadora`, `titulo`, `situacao_anterior`, `situacao_nova`, `detected_at`.
- RLS habilitada para `authenticated` (SELECT/INSERT) isolada por `org_id = public.current_user_org_id()`.
- Alimentada por `irp_varredura_concluir` na rotina diária `sync-irp-participacoes` (migration `20270101203500_irp_avisos_por_participacao.sql`). A primeira leitura da IRP não gera evento.

Consumido por:
- [irpsCompras.ts](../../src/services/irpsCompras.ts)
- [Irps.tsx](../../src/pages/Irps.tsx), [IrpDetalheSheet.tsx](../../src/components/licitacoes/IrpDetalheSheet.tsx) e [NotificationCenter.tsx](../../src/components/notifications/NotificationCenter.tsx)
- Edge Function `consultar-irps-compras` (`action: "participacoes"`)
