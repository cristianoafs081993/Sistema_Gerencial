# SCHEMA_OVERVIEW

Referências históricas de retenção: `naturezas_rendimento_reinf` contém as naturezas R-4020 e seus códigos de receita da tabela DCF/UFMG de janeiro/2024; `referencias_retencao_documentos`, `referencias_retencao_paginas` e `referencias_retencao_aliquotas` preservam as fontes e os percentuais da orientação COAD. Leitura autenticada, escrita somente administrativa. Não há vínculo com contratos nem validação de vigência.

Extensão SIAGES, `printup`: `extension_siafi_uploads` e o bucket privado `siafi-capturas` levam o PDF da captura SIAFI ao upload do mesmo processo no SUAP. A ponte funciona também entre perfis do Chrome. RLS por usuário; dados do mesmo dia, apagados ao salvar no SUAP e pela limpeza diária `cleanup-siafi-capturas`. Ver [TABLE_CATALOG](TABLE_CATALOG.md).

Extensão SIAGES: `extension_process_registry` compartilha entre perfis do Chrome do mesmo usuário os processos SUAP abertos, para o menu Alt+V. RLS por usuário; registros efêmeros (leitura de 12 h, limpeza de 24 h). Ver [TABLE_CATALOG](TABLE_CATALOG.md).
Cadastro dos campi: `campi_cadastro` guarda CNPJ da filial, endereço, quem assina os contratos (CPF só descaracterizado) e a vara do foro de cada UASG do IFRN para os documentos gerados (minutas de ata e de contrato). Leitura por qualquer usuário autenticado, escrita só superadmin. Ver [TABLE_CATALOG](TABLE_CATALOG.md).
Extensão SIAGES: `extension_minuta_modelos` guarda os modelos de minuta de contrato de cada usuário (nome e texto com variáveis), criados nas configurações da extensão e lidos pela tela de Pregões do SIAGES para gerar a minuta. RLS por usuário, com DELETE. Ver [TABLE_CATALOG](TABLE_CATALOG.md).
Extensão SIAGES: `extension_snippets` guarda uma linha por usuário com os atalhos de texto (`/cn`, `/ifrn`...), para que perfis do Chrome sem sincronização do Google compartilhem os mesmos atalhos. RLS por usuário (sem DELETE); `updated_at` carimbado pelo servidor. Ver [TABLE_CATALOG](TABLE_CATALOG.md).

Extensão SIAGES: `extension_flows` guarda uma linha por usuário com os fluxos do editor visual (etapas encadeadas e decisões), no mesmo molde de `extension_snippets`. Ver [TABLE_CATALOG](TABLE_CATALOG.md).

Conferência SIAFI: `siafi_liquidacao_analises` (jobs e snapshots) e `siafi_liquidacao_revisoes` (revisão humana separada do parecer), com FK ao processo e RLS por usuário. PDFs de entrada são preservados no bucket privado existente. Ver [contrato e implantação](../integrations/SIAFI_CHECKLIST.md).

## Aviso importante

Este documento e um mapa operacional do schema, nao um dicionario exaustivo de colunas.
Para mudancas sensiveis, confirme sempre nas migrations em [supabase/migrations](../../supabase/migrations).

## Multi-Org (Multi-Tenant) — migration 20260712000000 / 20260712010000

O sistema suporta múltiplos órgãos (tenants) completamente isolados. Cada usuário pertence a exatamente **um** órgão.

### Tabelas de controle de acesso

| Tabela | Descrição |
|--------|-----------|
| `orgs` | Cadastro de órgãos/tenants (slug, name, cnpj, is_active) |
| `org_users` | Vínculo 1:1 usuário ↔ órgão (`UNIQUE user_id`). Campo `role` = admin/member |
| `org_module_permissions` | Quais telas (screen_id) cada órgão pode acessar. Controlado pelo superadmin |
| `audit_log` | Trilha de auditoria (login, logout, ações admin). Requisito legal — inciso V. `ip_address` preenchido pelo trigger `audit_log_fill_request_ip` |
| `usage_sessions`, `usage_screen_daily`, `usage_feature_daily`, `usage_error_events` | Observabilidade de uso (sessões, telas, funções, extensão e erros). Escrita por `record_usage_batch`, leitura do superadmin. Ver [USAGE_OBSERVABILITY](../ops/USAGE_OBSERVABILITY.md) |
| `ai_model_prices`, `ai_model_price_history`, `ai_usage_events` | Preços de IA por provedor e tokens gastos por chamada, para a simulação de custo `get_ai_cost_simulation` |

### Função RLS de isolamento

```sql
public.current_user_org_id() → uuid
```
Retorna o `org_id` do usuário autenticado. Usada em **todas** as policies de isolamento de dados — o frontend não precisa passar `org_id` nas queries; o banco filtra automaticamente.

A migration `20260716103000` adiciona `public.default_org_id()` como default de `org_id` nas tabelas transacionais multi-org. Inserts feitos por usuarios autenticados usam o orgao do usuario; jobs com service role sem `auth.uid()`, como a ingestao automatica de CSV por e-mail, caem para o orgao legado `ifrn-cn`.

### Tabelas com isolamento por org_id (RLS automático)

`atividades`, `empenhos`, `descentralizacoes`, `descentralizacoes_conta_saldos`,
`creditos_disponiveis`, `creditos_disponiveis_detalhes`, `rap_historico_anual`,
`documentos_habeis`, `retencoes`, `pf_solicitacao`, `pf_aprovacao`, `pf_liberacao`,
`contratos`, `requisicoes_compra`, `financeiro_fonte_vinculacao`, `lc_credores`,
`retencoes_efd_reinf`, `energia_import_runs`, `energia_consumo_faturas`,
`energia_solar_geracao`, `energia_contratos`, `energia_contrato_execucoes`,
`price_researches`, `suppliers`, `supplier_certificates`, `irp_acompanhamentos`, `irp_status_eventos`, `irp_varredura`, `irp_participacoes_ifrn`, `irp_pregoes`

`process_mappings` tambem e isolada por `org_id`; somente mapas publicados sao consumidos pela extensao, enquanto a escrita e a publicacao ficam restritas ao administrador do orgao ou superadmin.

`lc_saved_lists` tambem e isolada por `org_id`; as listas de trabalho da Lista de Credores ficam disponiveis para todos os usuarios autenticados do mesmo orgao. Desde `20261112100000`, listas montadas pela extensao em processos de bolsa guardam `suap_id`, `process_number`, `origin = 'extensao'` e `extraction`, com no maximo uma lista por `(org_id, suap_id)`.

`data_import_runs` tambem e isolada por `org_id`; registra auditoria e metricas de cada execucao de importacao manual por usuario e orgao.


### Tabelas globais/compartilhadas (sem org_id)

`contratos_api*`, `licitacoes_pncp*`, `atas_registro_precos*`, `price_research_ead_videos`, `normativos*`, `system_settings`,
`document_templates`, `dimensoes`, `componentes_funcionais`, `naturezas_despesa`,
`origens_recurso`

## Escopo IFRN por campus — migration `20260907150000`

O vínculo `org_users` continua sendo o isolamento entre órgãos. A função `current_user_org_id()` utiliza `coalesce` com `default_org_id()` ('ifrn-cn') para que novos usuários autenticados não fiquem sem escopo antes do vínculo explícito; adicionalmente, a trigger `fn_handle_new_auth_user_sync` insere automaticamente novos usuários no órgão padrão. Dentro do órgão IFRN, `user_campus_preferences` guarda uma UASG ativa por usuário; o padrão para usuários e registros legados é `158366` (Campus Currais Novos). A função `set_user_campus_uasg` valida a escolha contra `licitacoes_pncp_uasgs` e as políticas permitem leitura/alteração apenas da própria preferência.

As tabelas orçamentárias e auxiliares (`atividades`, `empenhos`, `descentralizacoes`, saldos de conta, créditos, RAP, `contratos`, `requisicoes_compra` e `data_import_runs`) recebem `campus_uasg`, preenchido antes de `NOT NULL`, com índice e FK para o catálogo IFRN. As políticas RLS combinam `org_id` e `current_user_campus_uasg()` (migration `20261210150000` para `requisicoes_compra` e dependências).

Contratos do espelho Comprasnet usam `contratos_api_campus_scope`: contratos diretos são associados pela UASG; contratos da Reitoria somente quando houver empenho ou fatura comprovadamente vinculada ao campus. A ausência de importação/sincronização não usa Currais Novos como fallback.

---

## Grupos principais

### Orcamento e execucao

- `atividades`
- `empenhos`
- `descentralizacoes`
- `creditos_disponiveis`
- `creditos_disponiveis_detalhes`

### Dominios auxiliares

- `dimensoes`
- `componentes_funcionais`
- `naturezas_despesa`
- `origens_recurso`

### Documentos e pagamentos

- `documentos_habeis`
- `documentos_habeis_itens`
- `documentos_habeis_situacoes`
- `document_templates`
- `licitacao_document_artifacts`
- `liquidacoes`
- `liquidacoes_empenhos`

### PFs

- `pf_fonte_recurso`
- `pf_solicitacao`
- `pf_aprovacao`
- `pf_liberacao`

### Contratos

- `contratos`
- `contratos_empenhos`
- `contratos_api`
- `contratos_api_historico`
- `contratos_api_empenhos`
- `contratos_api_faturas`
- `contratos_api_itens`
- `contratos_api_fatura_itens`
- `contratos_api_fatura_empenhos`
- `contratos_api_empenho_liquidacoes_cache_status` (legado, não é mais atualizada)
- `contratos_api_empenho_liquidacoes_cache` (legado, não é mais atualizada)
- `contratos_api_documentos`
- `contratos_api_instrumentos_cobranca`
- `contratos_api_sync_runs`
- `requisicoes_compra`
- `requisicao_compra_empenhos` (relacao N:N entre requisicao e NEs selecionadas)
- `requisicao_compra_itens` (inclui origem opcional do item da NE e `empenho_id` para validacao do saldo total por NE; nao ha validacao de saldo por subitem)
- `terceirizados`
- `terceirizado_permissions`

### Licitacoes, pregoes PNCP e ARP

- `licitacoes_pncp` (com `licitacoes_pncp_itens` e `licitacoes_pncp_resultados`; RPCs `licitacoes_pncp_indicadores` e `licitacao_pncp_desdobramentos`)
- `atas_registro_precos`
- `atas_registro_precos_itens`
- `atas_registro_precos_unidades`
- `atas_registro_precos_adesoes`
- `atas_registro_precos_sync_runs`
- `irp_acompanhamentos` (sem uso desde 01/01/2027; acompanhamento manual de IRPs por campus/órgão com última situação monitorada, migrations `20261230210812` e `20261231014546`)
- `irp_status_eventos` (mudanças de situação das IRPs com participação do campus para a Central de Notificações, gravadas pela rotina diária, migrations `20261231014546` e `20270101203500`)
- `contratacoes_14133`, `contratacoes_14133_itens`, `contratacoes_14133_resultados` e `contratacoes_14133_sync_runs` (cache espelho das contratações da Lei 14.133/2021 — Dispensas, Inexigibilidades, Concorrências, Credenciamentos e Pregões — com itens/resultados para o controle de fracionamento Art. 75 e dossiê de fornecedores no IFRN, sincronizados rotineiramente a cada 4 h pelo cron `sync-contratacoes-14133-periodico`, migration `20261231220240`)
- `pca_unidades`, `pca_itens` e `pca_sync_runs` (cache espelho do PCA oficial do PNCP enriquecido pelo PGC/Compras.gov.br para todos os campi do IFRN, sincronizado diariamente pelo cron `sync-pca-compras-diario`, migration `20261231220240`)
- view `atas_registro_precos_resumo`
- view `atas_registro_precos_itens_saldo` (saldo oficial por item e unidade) e funcao `atas_registro_precos_indicadores`
- `price_researches`
- `price_research_items`
- `price_research_ead_videos`
- `price_research_suppliers`
- `price_research_email_dispatches`

### Processos SUAP

- `process_mappings` armazena definicoes BPMN versionadas em `definition` (JSONB), com status `draft`, `published` ou `archived`; o visualizador completo e a extensao consomem apenas a versao publicada.
- `processos` preserva os dados extraídos e o histórico de cada processo.
- `suap_caixas` contém as caixas cadastradas pelo usuário.
- `suap_processo_caixas` mantém os vínculos ativos processo–caixa; a UI do SUAP exibe apenas processos com pelo menos um vínculo. Inventários de caixas lidas com sucesso removem somente os vínculos ausentes, sem apagar processos ou PDFs.

### Importacoes auxiliares

- `financeiro_fonte_vinculacao`
- `lc_credores`
- `lc_saved_lists`
- `retencoes_efd_reinf`
- `email_csv_ingestion_runs`

### Energia Campus

- `energia_import_runs`
- `energia_consumo_faturas`
- `energia_solar_geracao`
- `energia_contratos`
- `energia_contrato_execucoes`

### Limpeza e Manutenção

- `manutencao_ambientes`
- `manutencao_ocorrencias`
- `manutencao_checkins`
- `manutencao_blocos_mapa`
- Storage privado `manutencao-ocorrencias` para fotos opcionais vinculadas por `manutencao_ocorrencias.foto_path`

### Automacoes e economia de tempo

- `automation_savings_scenarios`
- `automation_savings_events`

### Base semantica do Consultor

- `normativos`
- `normativos_chunks`
- `normativos_log`
- RPC `buscar_normativos`

Observacao: esses objetos sao criados pelo SQL embutido em [normativos-pipeline/pipeline/ingest.py](../../normativos-pipeline/pipeline/ingest.py), nao pelas migrations principais inspecionadas nesta rodada. O fluxo e o backlog ficam em [NORMATIVOS_CONSULTOR_INGESTION.md](../integrations/NORMATIVOS_CONSULTOR_INGESTION.md).

### Chave do Gemini por usuário
`ai_key_policy` (política única) e `ai_user_api_keys` (referência ao segredo no Vault). Detalhes em `TABLE_CATALOG.md`.

### Autorizacao de telas

- `screen_groups`
- `app_screens`
- `user_groups`
- `user_group_screen_permissions`
- `user_group_memberships`

### Preferencias de usuario

- `user_favorites`
- `user_notification_reads`

### Projetos (ProTAD)

`projetos_programas`, `projetos`, `projetos_metas`, `projetos_entregas`, `projetos_orcamento_itens`, `projetos_lancamentos`, `projetos_parcelas`, `projetos_indicadores` e `projetos_unidades` (migration `20261207160000`). Acesso por `projetos_pode_acessar()` (superadmin ou grupo com a tela `projetos`). Detalhes no TABLE_CATALOG, seção "Módulo Projetos (ProTAD)".

## Views identificadas nas migrations

- `vw_conciliacao_documento_pf`
- `vw_conciliacao_diaria_pf`
- `vw_controle_pfs_pendentes`
- `vw_documentos_pendentes_pagamento`

## Views consumidas no frontend que exigem confirmacao

- `vw_rastreabilidade_pf`

Esta view aparece no frontend em [rastreabilidadePFs.ts](../../src/services/rastreabilidadePFs.ts), mas nao foi localizada nas migrations inspecionadas nesta rodada.

## Functions identificadas no repo

- `analisar-liquidacao-siafi`
- `gerar-contrato-licitacao`
- `gerar-mapa-riscos-licitacao`
- `gerar-termo-referencia-compras`
- `record-automation-savings-event`
- `sync-atas-registro-precos`
- `sync-licitacoes-pncp`
- `pesquisar-precos`

## Functions invocadas no frontend que exigem confirmacao

- `verificar-conformidade`

Esta function aparece em [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx), mas nao foi localizada em `supabase/functions` nesta rodada.

## Revisoes de documentos SUAP

A migration `20260812100000_create_suap_document_reviews.sql` cria `suap_document_reviews`, que guarda o resultado JSONB, metadados do documento, processo, tipo e data da ultima analise. A RLS permite leitura e insercao somente pelo usuario autenticado que criou o registro.

## RDs SUAP (05/10/2026)

A migration `20261005120000` acrescenta catálogo de unidades, execuções, snapshots e projeção de RDs, com RLS por órgão/campus. As views `suap_rd_movimentacoes` e `atividade_empenho_vinculos` resolvem os IDs oficiais dinamicamente. Não alteram vínculos manuais ou saldos SIAFI. Contrato: [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).

O reaproveitamento da 1.9.57 utiliza o `state` JSONB existente das execuções e copia snapshots da última aplicação completa no mesmo usuário/órgão/campus/unidade. Guarda base, versão, hashes e contadores; preserva `captured_at` nas cópias. Concluídas não expiram; pendentes são relidas e canceladas têm auditoria/prazo. Não acrescenta migration nem modifica RPCs/RLS.

O mesmo JSONB persiste hash versão 2, IDs mutáveis, fila de reconferência de detalhes e limite de rodadas para pendentes que mudam durante a captura. As telas consultam metadados das execuções pela RLS existente para distinguir coleta parcial de ausência de movimentos. As views continuam consumindo somente a projeção aplicada.

A migration `20261007120000_apply_partial_suap_rd_snapshots.sql` cria `suap_rd_partial_apply_backups`, restrita ao `service_role`, para guardar a versão anterior de cada RD publicada durante a coleta. A função aplica snapshots validados incrementalmente; a função de aplicação completa reconcilia a unidade ao final e limpa esses backups. A RPC `revert_suap_rd_partial_snapshots` restaura os valores anteriores ou remove RDs que ainda não existiam.

A migration `20261007130000_add_rd_registration_date_to_movements.sql` acrescenta `data_cadastro` à view `suap_rd_movimentacoes`, obtida da coluna original `Data do cadastro` do inventário SUAP e propagada no payload da RD. Esse campo não usa `captured_at`.

## Documentação Mensal IMR (04/12/2026)

A migration `20261204120000_create_imr_documentacao.sql` cria o módulo de entrega mensal de documentos pelos fornecedores para emissão do IMR, conferência pelo fiscal e anexação automática em fila no processo SUAP:

- Tabelas: `imr_contratos`, `imr_contrato_itens_padrao`, `imr_checklist_modelos` + `imr_checklist_modelo_itens` (modelos de checklist por campus, copiados para o contrato), `imr_competencias`, `imr_competencia_documentos`, `imr_documento_eventos` (append-only) e `imr_suap_upload_batches` (escopo por `requested_by = auth.uid()`).
- Storage privado `imr-fornecedor-docs` (limite 40 MB; MIME types PDF, XLSX, XLS, CSV e ODS), sem policies `anon`: fornecedores operam exclusivamente via Signed URLs emitidas pela Edge Function `fornecedor-imr-portal`.
- Função `can_manage_imr_documentacao()` libera acesso autenticado por órgão/campus para superadmin, grupos `diretores`/`fiscais-de-contratos`/`fiscal-contratos`/`teste` ou permissão explícita na tela `imr-documentacao`.
- Registra a tela `imr-documentacao` (`/imr-documentacao`, grupo `contratos`) em `app_screens`, `org_module_permissions` e `user_group_screen_permissions`.
- A migration `20261204130000_add_imr_fornecedor_cpf_suap.sql` adiciona `imr_contratos.fornecedor_cpfs_autorizados` (`TEXT[]` + índice GIN) para autorizar login do fornecedor pelo SUAP via CPF ou matrícula SUAP cadastrados pelo fiscal.

## Pagamento de bolsas (15/12/2026)

As migrations `20261215120000_create_bolsas_pagamento.sql` e `20261215121000_schedule_bolsas_pdfs_cleanup.sql` criam o módulo de pagamento de bolsas de ensino, pesquisa e extensão, no molde da Documentação Mensal IMR:

- Tabelas: `bolsa_projetos`, `bolsa_projeto_documentos_modelo`, `bolsa_bolsistas`, `bolsa_parcelas`, `bolsa_competencias`, `bolsa_competencia_documentos`, `bolsa_lotes_pagamento`, `bolsa_eventos` (append-only) e `bolsa_suap_upload_batches` (fila da extensão para anexar os PDFs no processo do SUAP, `20261217170000_bolsas_fila_anexacao_suap.sql`). Detalhes em `TABLE_CATALOG.md`.
- Storage privado `bolsas-docs` (PDF, 10 MB), sem acesso `anon`.
- Grupos novos em `user_groups`: `coordenacao-bolsas`, `coordenacao-bolsas-ensino`, `coordenacao-bolsas-pesquisa`, `coordenacao-bolsas-extensao`. A COFIN usa o grupo `cofinc` que já existe.
- Telas `bolsas`, `bolsas-lotes` e `bolsas-orientador` em `app_screens`, liberadas em `org_module_permissions` para todos os órgãos; os grupos de coordenação recebem `bolsas` e `bolsas-lotes`, e `cofinc` recebe `bolsas-lotes`. A tela do orientador não depende de grupo: `fetchUserAccess` libera quando `bolsa_sou_orientador()` é verdadeiro.
- Limpeza diária dos PDFs vencidos: cron `bolsas-pdfs-cleanup-daily` (`20 3 * * *` UTC) → `dispatch_bolsas_pdfs_cleanup()` → Edge Function `cleanup-bolsas-pdfs`, com segredo `bolsas_pdfs_cleanup_secret` no Vault. O disparo não chama a função quando não há PDF vencido.
- Reversão: `siages/bolsas/reverter_bolsas.sql` na pasta do projeto.

Orçamento (`20261215140000_bolsas_bloquear_orcamento_excedido.sql`): as parcelas não canceladas de um projeto não passam de `orcamento_total`. `bolsa_gerar_parcelas` chama `bolsa_checar_orcamento` no fim e falha (`23514`) se o total passar do orçamento e tiver aumentado; projeto que já estava estourado pode reduzir parcelas. O trigger `bolsa_projetos_orcamento_guard` impede diminuir `orcamento_total` para baixo das parcelas previstas.

Sem mês (`20261215150000_bolsas_parcelas_sem_mes.sql`): o módulo passa a contar só parcelas. `bolsa_competencias` troca `ano`/`mes` por `numero` (a Nª parcela do projeto, única por projeto); `bolsa_parcelas.numero` vira o número da parcela no projeto e perde `ano`/`mes`; `bolsa_bolsistas` troca `inicio_ano`/`inicio_mes` por `primeira_parcela`; `bolsa_lotes_pagamento` perde `ano`/`mes` e agrupa só por empenho. Os dados existentes foram convertidos numerando os meses usados em cada projeto (1, 2, 3...). `bolsa_abrir_competencia(projeto, numero, prazo)` abre a parcela N (sem número, a próxima); `bolsa_aprovar_competencia` libera a parcela de mesmo número; `bolsa_gerar_parcelas` numera a partir de `primeira_parcela`, pulando números já usados pelo bolsista.
