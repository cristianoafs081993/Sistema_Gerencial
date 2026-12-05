# DATA_LINEAGE

Referências de retenção: PDF DCF/UFMG de janeiro/2024 → extração da tabela → `naturezas_rendimento_reinf`; PDF de orientação COAD → texto por página e tabela de percentuais → `referencias_retencao_paginas` e `referencias_retencao_aliquotas`. `referencias_retencao_documentos` registra a origem e ressalva de vigência. Nenhum contrato é vinculado ou classificado nesta etapa.

printup: DH no SIAFI (`siafi-evidence.js`, PDF + campo Processo de Dados Básicos) → cópia local em Downloads + `stage-upload` no `background.js` → `siafi-upload-bridge.js` grava o PDF em `siafi-capturas/<usuário>/<NUP>/<DH>.pdf` e faz upsert em `extension_siafi_uploads`. Na mesma janela com SUAP, ou no perfil que focar uma aba do SUAP, o worker reivindica `opened_at` e resolve o SUAP ID. Fontes do SUAP ID: registro local, `extension_process_registry` ou `processos`. Em seguida abre `documento_upload/<id>/#siagesUpload=` → `upload-document.js` baixa o PDF e preenche o campo Arquivo. Ao salvar, o worker apaga linha e objeto; sobras do dia saem em `cleanup-siafi-capturas` (00:05 em Brasília).

Alt+V entre perfis: página de processo no SUAP (`process-document.js`, snapshot do processo + campos do painel) → `register-process` no `background.js` → `process-registry-sync.js` faz upsert em `extension_process_registry` → `get-active-processes` em outro perfil do mesmo usuário lê os registros recentes de outros perfis → `process-paste-picker.js` (selo "outro perfil").

Atalhos de texto entre perfis: painel de atalhos do SUAP (`process-document.js`) grava em `chrome.storage.sync` → `storage.onChanged` no `background.js` aciona `snippets-sync.js`, que faz upsert em `extension_snippets`. Em outro perfil, `text-expander.js` pede `refresh` ao carregar a aba principal (no máximo a cada 5 min) e o alarme de 15 min também reconcilia: a cópia remota é gravada no `chrome.storage.sync` local e o expansor/painel recebem por `onChanged`. A primeira sincronização do perfil une as cópias sem perder atalhos personalizados; depois vence o lado que mudou.

Checklist SIAFI: captura JSON original + processo autorizado + snapshot da extração + documentos originais preservados/hash + listas autorizadas → IA Gemini → validação de citações/cálculos/cobertura → resultado imutável. Revisões humanas são eventos separados; não alteram parecer nem treinam automaticamente. Citações vinculam documento/página ou campo/registro; fontes sem comprovação geram pendência. [SIAFI_CHECKLIST](../integrations/SIAFI_CHECKLIST.md).

## Objetivo

Mostrar a linhagem operacional dos dados de forma curta:

- origem
- parser ou service
- tabela ou view
- pagina consumidora

## Linhagens principais

### Recorte por campus

- preferência do usuário: `AuthContext` -> `user_campus_preferences` / RPC `set_user_campus_uasg` -> chaves de consulta do frontend
- planejamento, empenhos, descentralizações e créditos: importação/sincronização -> `campus_uasg` -> `useDataQueries` -> Dashboard e telas orçamentárias
- contratos Comprasnet: `sync-contratos-comprasnet` -> `contratos_api_campus_scope` por UASG, empenho ou fatura -> `contratosApiService` -> lista e detalhes de Contratos
- ausência de lote no campus selecionado: estado de indisponibilidade orienta nova sincronização; não há cópia de dados de Currais Novos

### Orcamento base

- entrada manual de atividades
  - pagina: [Atividades.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/Atividades.tsx)
  - service: [atividades.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/atividades.ts)
  - tabela: `atividades`
  - observacao: normaliza `componente_funcional` sem prefixo numerico, limpa labels legados de atividades da dimensao `EN` e persiste `tipo_atividade` para definir a aba de planejamento

- entrada manual de empenhos e imports auxiliares
  - pagina: [Empenhos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/Empenhos.tsx)
  - service: [empenhos.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/empenhos.ts)
  - tabela: `empenhos`
  - observacao: normaliza `componente_funcional` sem prefixo numerico antes de persistir

### Financeiro

- arquivo `4 - Financeiro.csv`
  - parser: [financeiroImportService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/financeiroImportService.ts)
  - tabela: `financeiro_fonte_vinculacao`
  - pagina: [Financeiro.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/Financeiro.tsx)

### Credito disponivel

- arquivo `3 - Credito Disponivel.csv`
  - parser e persistencia: [creditosDisponiveisDetalhes.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/creditosDisponiveisDetalhes.ts)
  - tabelas:
    - `creditos_disponiveis_detalhes`, snapshot por PTRES/PI para consulta
    - `creditos_disponiveis`, agregado por PTRES para compatibilidade
  - pagina: [CreditoDisponivel.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/CreditoDisponivel.tsx)
  - observacao: aceita o layout tabulado com descricao e valor sem cabecalho, alem do formato agregado legado

### LC

- arquivo `7 - LC.csv`
  - parser: [lcImportService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/lcImportService.ts)
  - tabela: `lc_credores`
  - pagina: [LC.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/LC.tsx)

- lista de trabalho nomeada na grade da LC
  - pagina: [LC.tsx](/C:/Users/3128880/Desktop/Programação/Sistema_Gerencial/src/pages/LC.tsx)
  - service: [lcSavedListsService.ts](/C:/Users/3128880/Desktop/Programação/Sistema_Gerencial/src/services/lcSavedListsService.ts)
  - tabela: `lc_saved_lists`
  - observacao: o `org_id` e aplicado pelo banco e as policies RLS permitem acesso compartilhado somente entre usuarios do mesmo orgao; o espelho em `localStorage` serve apenas como fallback offline

- lista de trabalho montada pela extensao em processo de bolsa do SUAP (1.9.92)
  - origem: documentos do processo lidos por `process-document.js` com a sessao do SUAP (texto de `conteudo_documento/<id>/` ou PDF `?original=sim`)
  - orquestracao: iframe `/suap-extensao/processo-info` -> [suapLcAutoBuildService.ts](/C:/Users/3128880/Desktop/Programação/Sistema_Gerencial/src/services/suapLcAutoBuildService.ts)
  - extracao: `extractFromText`/`extractBolsistasFromPdfFiles` (script); IA de reserva `extrair-bolsistas-documento` somente quando o script falha
  - cruzamento: `lc_credores` mais recente via [lcWorkListBuilder.ts](/C:/Users/3128880/Desktop/Programação/Sistema_Gerencial/src/services/lcWorkListBuilder.ts)
  - tabela: `lc_saved_lists` com `suap_id`, `origin = 'extensao'` e `extraction`; uma lista por processo e orgao

- PDFs de pagamento
  - extracao: [bolsistasPdfService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/bolsistasPdfService.ts)
  - comparacao: [lcComparisonService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/lcComparisonService.ts)
  - saida operacional: macro em [siafiMacroService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/siafiMacroService.ts)

### PFs

- arquivos de solicitacao e aprovacao/liberacao
  - parser e correlacao: [pfImportService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/pfImportService.ts)
  - tabelas:
    - `pf_fonte_recurso`
    - `pf_solicitacao`
    - `pf_aprovacao`
    - `pf_liberacao`
  - views de consumo:
    - `vw_controle_pfs_pendentes`
    - `vw_documentos_pendentes_pagamento`
    - `vw_rastreabilidade_pf`
  - pagina: [RastreabilidadePFs/index.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/RastreabilidadePFs/index.tsx)

### Contratos locais

- cadastro legado em `contratos` e `contratos_empenhos`
  - persistencia: [contratos.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/contratos.ts)
  - tabelas:
    - `contratos`
    - `contratos_empenhos`
- observacao: o upload manual XLSX deixou de ser o fluxo operacional da tela de contratos. A base local permanece para favoritos, CNPJ e saldos/vinculos locais quando casar por numero normalizado com `contratos_api`. Linhas vindas apenas da API aparecem sem favorito local. O contrato legado `00089/2016` da CAERN continua como excecao operacional fora da exibicao
  - pagina: [Contratos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/Contratos.tsx)

### Requisicoes de compra

- cadastro por `/requisicao-compra`
  - pagina: [RequisicaoCompra.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/RequisicaoCompra.tsx)
  - service: [requisicoesCompra.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/requisicoesCompra.ts)
  - RPC transacional: `save_requisicao_compra`
  - tabelas:
    - `requisicoes_compra`
    - `requisicao_compra_empenhos`
    - `requisicao_compra_itens`
    - `terceirizado_permissions`
  - observacao: a requisicao pode vincular multiplas NEs em `requisicao_compra_empenhos`; cada item carrega seu proprio `empenho_id`. Os campos legados `requisicoes_compra.empenho_id/empenho_numero` continuam preenchidos com a primeira NE para compatibilidade. O fluxo opera com 3 status (`draft`, `enviada_fornecedor`, `liquidada`). Em `enviada_fornecedor`, a RPC valida permissao de terceirizado e deduz do saldo concorrente outras requisições enviadas ao fornecedor da mesma NE. Em `liquidada`, o desconto temporário cessa para evitar duplicidade com as liquidações do SIAFI.

### Contratos API Comprasnet

- API `https://contratos.comprasnet.gov.br/api`
  - sincronizacao automatica: [sync-contratos-comprasnet/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/sync-contratos-comprasnet/index.ts)
  - service de leitura no frontend: [contratosApi.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/contratosApi.ts)
  - tabelas:
    - `contratos_api`
    - `contratos_api_historico`
    - `contratos_api_empenhos`
    - `contratos_api_faturas`
    - `contratos_api_itens`
    - `contratos_api_fatura_itens`
    - `contratos_api_fatura_empenhos`
    - `contratos_api_documentos`
    - `contratos_api_compras_documentos`
    - `contratos_api_recursos`
    - `contratos_api_sync_runs`
  - pagina: [Contratos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/Contratos.tsx)
- observacao: a tela principal de contratos vem de `contratos_api` filtrada por `situacao_derivada = true`. A sincronizacao diaria busca UGs `158366` e `158155`; o endpoint de "ativos" do Comprasnet nao e confiavel sozinho, portanto a vigencia real e derivada do historico (`vigencia_fim_derivada` = maior `vigencia_fim` valida). Rescisao/cancelamento inativa o contrato; sem historico, `vigencia_fim` da listagem e fallback com motivo registrado. Como excecao para evitar falsos inativos por atraso no cadastro de aditivos, se a vigencia do historico estiver vencida mas o contrato constar como ativo no Comprasnet e possuir faturas emitidas ou pagas nos ultimos 120 dias, ele e reativado com o motivo `historico_vencido_com_fatura_recente`. Contratos da UG `158155` so entram com evidencia operacional estruturada do campus `158366`, como empenho ou fatura com UG/contratante do campus. Valor Total usa `contratos_api_historico` como fonte principal quando houver API, somando `valor_inicial` de cada termo; `valor_global` da API nao entra nessa metrica. Sem historico com `valor_inicial`, usa `contratos.valor` como fallback. A execucao por item soma faturas com situacao `Pago` ou `Siafi Apropriado` que tenham `dados_item_faturado`. O valor contratado por item no drawer soma `contratos_api_itens.historico_item[].valor_total` quando existir e cai para `contratos_api_itens.valor_total` sem historico do item. Em contratos, Valor Empenhado usa `contratos_api_empenhos.valor_empenhado` quando houver API, com fallback para o valor original do empenho local; os badges/popovers da lista principal mostram empenhos locais e completam com `contratos_api_empenhos` quando a API trouxer numeros ainda ausentes no vinculo local. Para RAP da API, `raw_data.rppago` e `raw_data.rpliquidado` alimentam o liquidado/pago de RAP, e o saldo atual vem de `rp_a_pagar` ou da diferenca derivada sobre a base RAP.
  - agendamento: um job `pg_cron` por UASG (`sync-contratos-comprasnet-uasg-<codigo>`) entre 03:00 e 04:40 de Brasilia; a UASG `158369` (Natal - Central) roda em 3 partes (`api_contrato_id % 3`, jobs `...-158369-parte-1..3`) para caber no limite de CPU da Edge Function (migration `20261204200000_split_contratos_sync_158369_em_partes.sql`)
  - compatibilidade de deploy: se as colunas complementares de faturas ou as tabelas de arquivos/recursos ainda estiverem em propagacao, a tela preserva a lista e os detalhes essenciais; os blocos opcionais ficam vazios ate a migration concluir. As quantidades de itens e de itens faturados usam cinco casas decimais e colunas `numeric(20,5)` para suportar o payload da API sem interromper a sincronizacao.

### Liquidações Comprasnet por empenho

- fonte: tabelas do sync de contratos (`sync-contratos-comprasnet`)
  - service de leitura no frontend: [contratosLiquidacoes.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/contratosLiquidacoes.ts), exposto por `contratosApiService.getLiquidacoesPublicasPorEmpenho(s)`
  - tabelas:
    - `contratos_api_fatura_empenhos` (vínculo fatura × empenho, filtrado por `numero_empenho`)
    - `contratos_api_faturas`
    - `contratos_api_empenhos` (UG emitente do empenho)
    - `contratos_api`
  - consumidores: `EmpenhoDialog.tsx`, `RequisicaoCompra.tsx`, `Dashboard.tsx` (reserva do Liquidado quando a NE não tem liquidação SIAFI) e o resumo financeiro do processo SUAP (`suapProcessFinance.ts`)
- observacao: o número do empenho só é único dentro da UG; a linha vale para o campus exibido quando a UG do empenho é a dele (sem empenho vinculado, vale a UG contratante da fatura). O antigo cache `contratos_api_empenho_liquidacoes_cache*` e a function `refresh-comprasnet-liquidacoes-cache` foram aposentados. Contratos inativos há mais de 180 dias não têm faturas sincronizadas, então faturas novas desses contratos não aparecem.

### Pregoes PNCP

- APIs `https://pncp.gov.br/api/consulta` e `https://pncp.gov.br/api/pncp`
  - sincronizacao automatica: [sync-licitacoes-pncp/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/sync-licitacoes-pncp/index.ts)
  - service de leitura no frontend: [licitacoesPncp.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/licitacoesPncp.ts)
  - tabelas:
    - `licitacoes_pncp`
    - `licitacoes_pncp_itens`
    - `licitacoes_pncp_resultados`
    - `licitacoes_pncp_empenhos` (legado)
    - `ne_licitacao_vinculos` (tabela recalculada diariamente as 08:00 UTC a partir da view `ne_licitacao_vinculos_fonte`: `contratos_api`, `contratos_api_itens`, `contratos_api_empenhos`, `empenhos`)
    - `licitacoes_pncp_sync_runs`
    - `licitacoes_pncp_uasgs`
  - pagina: [LicitacoesPregoes.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/LicitacoesPregoes.tsx)
- observacao: o endpoint PNCP `/api/consulta/v1/contratacoes/publicacao` usa datas `yyyyMMdd` e limita cada consulta a ate 365 dias. O cron `sync-licitacoes-pncp-rotativo` (a cada 10 minutos) processa uma UASG por vez, grava a compra em `licitacoes_pncp` (payload integral em `raw_data`, itens em `raw_data.itens`), os itens em `licitacoes_pncp_itens` e o resultado por item em `licitacoes_pncp_resultados`, relendo so compras novas ou alteradas. A tela de Pregoes nao consulta mais o Portal da Transparencia nem faz casamento de empenhos por texto no navegador: indicadores e "o que saiu deste pregao" (atas e contratos ligados por UASG + numero e ano da compra) vem das funcoes `licitacoes_pncp_indicadores` e `licitacao_pncp_desdobramentos`. O vinculo com empenhos (pregoes e atas) vem da view `ne_licitacao_vinculos`: exato quando a NE esta registrada no Contratos.gov como instrumento Empenho (`contratos_api` + `contratos_api_itens`, com UASG, numero, modalidade e item da compra) ou dentro de um contrato (`contratos_api_empenhos`, com a licitacao do contrato) e provavel quando so o texto da NE no SIAFI cita pregao/UASG/item; valores da NE vem de `empenhos` (SIAFI). Funcoes `licitacao_pncp_execucao` e `ata_registro_precos_empenhos`. O Portal da Transparencia nao e mais usado (cron `sync-licitacoes-pncp-empenhos` desligado). Nas atas, o empenhado por campus nos indicadores continua derivado do saldo oficial da ARP: (quantidade registrada - saldo para empenho) x valor unitario.

### Pesquisa de preços

- planilha XLSX/XLS/CSV
  - parser e normalização: `src/lib/priceResearch.ts`
  - página: `src/pages/PesquisaPrecos.tsx`
- código CATMAT/CATSER
  - consulta autenticada: `supabase/functions/pesquisar-precos/index.ts`
  - fonte de preços homologados: Dados Abertos Compras.gov.br, módulo de pesquisa de preços
  - enriquecimento opcional: Gemini reordena aderência sem alterar valores
  - rastreabilidade complementar: link de pesquisa no PNCP por UASG/número/ano
- revisão humana
  - seleção ou exclusão justificada de cada referência
  - cálculo local de estatísticas e preço estimado
- persistência
  - `price_researches`
  - `price_research_items`
- saída
  - relatório HTML imprimível
  - workbook XLSX com resumo e detalhamento das cotações

- capacitacao EAD
  - pagina: `src/pages/PriceResearchEad.tsx`
  - service: `src/services/priceResearchEad.ts`
  - helper: `src/lib/youtube.ts`
  - tabela: `price_research_ead_videos`
  - saida: iframe `youtube-nocookie.com` montado localmente a partir do ID validado do video
  - observacao: nao usa API key do YouTube; cadastro e manutencao ficam restritos ao superadministrador

- API `https://dadosabertos.compras.gov.br`
  - enriquecimento best-effort: `/modulo-uasg/1_consultarUasg`
  - tabela: `licitacoes_pncp_uasgs`
  - observacao: os endpoints de pregoes/contratacoes dos Dados Abertos foram tratados como apoio futuro, pois responderam com instabilidade/timeout na validacao inicial. Para UASGs IFRN, a tabela `licitacoes_pncp_uasgs` tambem recebe seed local com CNPJ e codigo do orgao pela migration `20260505213000_seed_ifrn_licitacoes_pncp_uasgs.sql`; assim a resolucao de CNPJ das unidades conhecidas nao depende do endpoint de UASG do Compras.gov.br.

### Atas de Registro de Precos / ARP

- API `https://dadosabertos.compras.gov.br`
  - sincronizacao: [sync-atas-registro-precos/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/sync-atas-registro-precos/index.ts)
  - service de leitura no frontend: [atasRegistroPrecos.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/atasRegistroPrecos.ts)
  - endpoints:
    - `/modulo-arp/1_consultarARP`
    - `/modulo-arp/2_consultarARPItem`
    - `/modulo-arp/3_consultarUnidadesItem`
    - `/modulo-arp/5_consultarAdesoesItem`
  - tabelas:
    - `atas_registro_precos`
    - `atas_registro_precos_itens`
    - `atas_registro_precos_unidades`
    - `atas_registro_precos_adesoes`
    - `atas_registro_precos_sync_runs`
  - views de consumo: `atas_registro_precos_resumo` (lista de atas) e `atas_registro_precos_itens_saldo` (saldo oficial por item e unidade), mais a funcao `atas_registro_precos_indicadores`
  - agendamento: `pg_cron` `sync-atas-registro-precos-rotativo` a cada 30 minutos, modo `rotate` (1 UASG IFRN por chamada, a de sincronizacao mais antiga, com unidades e saldos das atas vigentes dos ultimos 2 anos)
  - pagina: [AtasRegistroPrecos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/AtasRegistroPrecos.tsx)
- observacao: desde 2026-12 a tela abre no campus do usuario e mostra o saldo oficial por item (`atas_registro_precos_itens_saldo`), com abas Itens, Atas e Carona. O saldo deixou de ser estimado no navegador por cruzamento de texto com contratos, empenhos SIAFI e cache do Portal da Transparencia; o vinculo com empenhos sera calculado no servidor numa fase posterior. O endpoint de ARP do Compras.gov.br pode oscilar; a Edge Function registra falhas por escopo em `details.errors`, preserva o payload bruto em `raw_data` e nunca apaga linhas ja gravadas.
- observacao: a aba Carona consulta o Compras.gov na hora (modo `carona` da function, `/modulo-arp/2_consultarARPItem` por `codigoItem`) e nao grava nada; uma busca por texto e convertida nos codigos CATMAT/CATSER mais frequentes entre os itens IFRN ja sincronizados.
- limite conhecido: a API nao permite listar atas de orgaos externos em que o IFRN e participante; o saldo do campus cobre as atas gerenciadas por UASGs IFRN.
- observacao: para filtro `participante`, a API nao possui parametro direto por UASG participante; o frontend materializa o cache das atas gerenciadas pelas UASGs IFRN com `includeParticipantes=true` e filtra localmente a view `atas_registro_precos_resumo`. Para filtro `aderente`, a API exige ata, gerenciadora e item antes de consultar adesoes; por isso o frontend varre gerenciadoras IFRN e envia a UASG alvo em `adesaoUnidadeCodigos`. A view exclui `raw_data.tipoUnidade = GERENCIADORA` do agregado `unidades_participantes`.

### Favoritos de empenhos e contratos

- acao do usuario nas telas:
  - [Empenhos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/Empenhos.tsx)
  - [Contratos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/Contratos.tsx)
- persistencia: [userFavorites.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/userFavorites.ts)
- tabela: `user_favorites`
- cruza com:
  - `empenhos`
  - `contratos`
- observacao: favoritos sao pessoais por `user_id`; o filtro `Favoritos` nas telas usa apenas os IDs do usuario autenticado e nao altera os dados originais de empenhos ou contratos.

### Documentos habeis

- arquivo de documentos/situacoes/itens
  - parser: [JsonImportDialog.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/components/JsonImportDialog.tsx)
  - transformacao: [transparencia.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/transparencia.ts)
  - tabelas:
    - `documentos_habeis`
    - `documentos_habeis_itens`
    - `documentos_habeis_situacoes`
  - pagina: [LiquidacoesPagamentos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/LiquidacoesPagamentos.tsx)

### Modelos de documentos e Termo de Referencia

- upload manual do modelo DOCX vigente
  - pagina: [ModelosDocumentos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/ModelosDocumentos.tsx)
  - parser local do DOCX: [docxDocumentTemplate.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/lib/docxDocumentTemplate.ts)
  - persistencia: [documentTemplates.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/documentTemplates.ts)
  - tabela: `document_templates`
  - saida derivada: `questionnaire_schema`, com perguntas de clausulas `OU`, lacunas e trechos opcionais do modelo AGU

- processo sincronizado do SUAP + modelo DOCX ativo
  - leitura do PDF do processo: [referenceTerms.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/referenceTerms.ts)
  - extracao de contexto do PDF: [referenceTermProcessPdf.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/lib/referenceTermProcessPdf.ts)
  - etapa intermediaria: [EditorDocumentos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/EditorDocumentos.tsx) apresenta o questionario do modelo, permitindo responder ou pular perguntas
  - geracao assistida: [gerar-termo-referencia-compras/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/gerar-termo-referencia-compras/index.ts)
  - consumidor frontend: [EditorDocumentos.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/EditorDocumentos.tsx)
  - saida operacional: HTML editavel no editor e download do DOCX final montado sobre o template ativo, com destaque para IA, pendencias e trechos nao adotados

### Artefatos de licitacao

- ETP gerado no Editor
  - geracao: [preliminaryStudies.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/preliminaryStudies.ts) + [gerar-etp-servicos-continuos/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/gerar-etp-servicos-continuos/index.ts)
  - persistencia: [licitacaoArtifacts.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/licitacaoArtifacts.ts)
  - tabela: `licitacao_document_artifacts`, `artifact_type = 'etp'`

- Mapa de Risco gerado a partir do ETP editado
  - geracao: [riskMaps.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/riskMaps.ts) + [gerar-mapa-riscos-licitacao/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/gerar-mapa-riscos-licitacao/index.ts)
  - entrada: snippets `sourceType: "etp"` montados do HTML atual do editor
  - persistencia: `licitacao_document_artifacts`, `artifact_type = 'mapa_riscos'`, com `source_artifact_ids` apontando para o ETP quando existir

- Termo de Referencia gerado a partir de ETP + Mapa de Risco
  - geracao: [referenceTerms.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/referenceTerms.ts) + [gerar-termo-referencia-compras/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/gerar-termo-referencia-compras/index.ts)
  - entrada: snippets `sourceType: "etp"` e `sourceType: "mapa_riscos"` montados dos HTMLs revisados
  - persistencia: `licitacao_document_artifacts`, `artifact_type = 'termo_referencia'`, com plano DOCX quando houver template ativo

- Consulta e reabertura
  - pagina: [ArtefatosLicitacao.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/ArtefatosLicitacao.tsx)
  - rota de reabertura: `/editor-documentos/:modelId?artifactId=<id>`
  - observacao: edicoes posteriores atualizam a versao aberta; uma nova geracao cria nova versao

### Pesquisa de Precos e Base Local de Referencia

- coleta e sincronizacao:
  - fonte oficial: Compras.gov.br Dados Abertos (API `/modulo-contratacoes/2_consultarItensContratacoes_PNCP_14133`) e PNCP
  - ingestao: Edge Function [sync-precos-referencia/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/sync-precos-referencia/index.ts)
  - agendamento: `pg_cron` diário (`sync-precos-referencia-daily`) executando delta diário de 24h a 48h — **desagendado em 03/11/2026**, tabela esvaziada (funcionalidade pausada)
  - embeddings vetoriais: gerados via Google AI Studio Gemini API (`gemini-embedding-001`, dimensão 768)
  - persistencia:
    - `preco_referencia_itens`: cotações homologadas, metadados de órgão/fornecedor, `search_tsv` e coluna vetorial `embedding vector(768)`
    - `preco_referencia_sync_runs`: controle de execução e métricas de sincronização
- consulta e recuperacao híbrida:
  - RPC SQL: `match_preco_referencia_hibrido`, combinando similaridade vetorial cosseno (50%), Full-Text Search em português (30%) e trigramas pg_trgm (20%)
  - service frontend: [precoReferencia.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/precoReferencia.ts)
  - consumidor conversacional: Edge Function [assistente-gerencial/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/assistente-gerencial/index.ts) consulta prioritariamente a base local antes de consultar APIs externas lentas

### Processos SUAP

- entrada: HTML das caixas SUAP lido por `SuapSyncPanel` e `suapScraperService`
- persistencia: `processos` guarda dados, extrações e PDF; `suap_processo_caixas` guarda a presença atual por caixa
- concorrência: cadastro usa `ON CONFLICT (tenant_id,suap_id) DO NOTHING`; a sincronização que encontra conflito lê e reutiliza o registro vencedor, preservando PDF/status/extração. IDs repetidos no mesmo inventário também reutilizam a linha recém-criada. Não é necessário remover a restrição única nem alterar o schema.
- reconciliação: somente caixas selecionadas e lidas com sucesso removem vínculos de processos ausentes; processos e PDFs não são apagados
- consumo: `suapProcessosService.getAll` retorna somente processos com vínculo ativo, agregando as caixas para a UI de `/suap`

### Processos SUAP: piloto por PDFs individuais

- entrada adicional: HTML da página de processo -> `parseSuapProcessDocumentManifest` -> `suap_processo_documentos`;
- seleção: títulos classificados como `included` -> até quatro downloads via `suap-proxy` -> `suap-pdfs/{tenant}/{suap}/documents/*`;
- prioridade: quando ao menos uma peça elegível fica disponível, ela entra imediatamente na estratégia `eligible_documents`; a geração do PDF completo segue em paralelo e só vira uma segunda extração `full` se a primeira ficar incompleta ou não trouxer nota fiscal utilizável;
- extração: `process-pdf` valida inventário e tenant -> `process_extraction_jobs`/`process_extraction_runs` -> worker une PDFs temporariamente -> `processos.dados_completos`;
- comparação A/B: usar `process_extraction_runs` para mediana até `success`/`incomplete_extraction`, bytes, páginas, provedor/fallback e completude de campos nos 10 processos representativos.

### Liquidacoes e fonte SOF

- arquivo de liquidacoes
  - transformacao: [transparencia.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/transparencia.ts)
  - atualiza: `documentos_habeis`
  - cruza com: `empenhos`

### Ordens bancarias

- arquivo de OBs/pagos
  - transformacao: [transparencia.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/transparencia.ts)
  - atualiza:
    - `documentos_habeis_itens`
    - `documentos_habeis`

### Energia Campus

- planilha `Levantamento de Consumo - COSERN.xlsx`
  - parser: [energiaCampusService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/energiaCampusService.ts)
  - métricas: [energyMetrics.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/utils/energyMetrics.ts)
  - tabelas:
    - `energia_import_runs`
    - `energia_consumo_faturas`
    - `energia_solar_geracao`
    - `energia_contratos`
    - `energia_contrato_execucoes`
  - pagina: [EnergiaCampus.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/energia/EnergiaCampus.tsx)
- observacao: a geração solar mensal é extraída das tabelas laterais `Período - AAAA` / `Geração (kwh)` na aba `Consumo`, além das bases anuais em `UFV's`.
- observacao: Mercatto usa kWh real quando a coluna L da aba `Consumo` estiver preenchida no periodo do ambiente livre. Na Visão Geral, quando o período não tiver kWh direto de Mercatto, `contratos_api_faturas` ou `contratos_api_empenho_liquidacoes_cache` podem alimentar kWh estimado pela tarifa média conhecida para exibir o contrato Mercatto nos KPIs e gráficos. Linhas de previsão sem base de kWh ou valor continuam como `N/D`.

### Limpeza e Manutencao

- avaliacao publica por QR Code
  - pagina: [PublicFeedback.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/PublicFeedback.tsx)
  - service: [manutencao.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/manutencao.ts)
  - persistencia: `manutencao_ocorrencias`
  - foto opcional: bucket privado `manutencao-ocorrencias`; o registro guarda `foto_path`
  - formatos: JPEG, PNG ou WebP, com limite de 5 MB
- acompanhamento administrativo
  - pagina: [ManutencaoAdmin.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/ManutencaoAdmin.tsx)
  - visualizacao da foto: URL assinada temporaria gerada pelo service
  - alerta do mapa: ocorrencias pendentes -> `ambiente_id` -> `manutencao_ambientes.bloco` -> `manutencao_blocos_mapa.nome`
  - observacao: o alerta pertence ao bloco exato do ambiente e nao depende de zona funcional
  - consumo de insumos: `manutencao_checkin_materiais` e itens de `requisicao_compra_itens` de requisições não-rascunho -> view `manutencao_consumo_insumos` (com projeção de `valor_unitario` e `valor_total`) -> Dashboard de Insumos (Card Valor Total Gasto e gráfico Valor Gasto com Insumos); requisições são posicionadas no ambiente `REFEITORIO` pela data de cadastro `requisicoes_compra.created_at` (migration `20261001120000_use_requisicao_created_at_in_consumo_insumos.sql`)

### Retencoes FD-Reinf

- arquivo CSV de auditoria
  - parser: [retencoesEfdReinfImportService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/retencoesEfdReinfImportService.ts)
  - tabela: `retencoes_efd_reinf`
  - pagina: [RetencoesFdReinfDesign.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/RetencoesFdReinfDesign.tsx)
  - observacao: a tela busca a OB de pagamento vinculada em `documentos_habeis_itens`, exibe o numero da OB usada no calculo e permite marcar `correcao_realizada` para retirar o item das pendencias abertas.

### Ingestao automatica por Gmail

- e-mail com anexo `.csv`
  - coleta: [gmailCsvIngress.gs](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/scripts/google-apps-script/gmailCsvIngress.gs)
  - roteamento e parse: [ingest-email-csv/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/ingest-email-csv/index.ts) + [emailCsvIngestion.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/lib/emailCsvIngestion.ts)
  - trilha operacional: `email_csv_ingestion_runs`
  - destino: tabela do pipeline detectado
  - observacao: a conta agregada de descentralizacoes recebida por e-mail grava `descentralizacoes_conta_saldos`, separada dos lancamentos detalhados; em credito disponivel e conta de descentralizacoes, linhas sem valor preenchido ou parseavel sao ignoradas para evitar sobrescrita com zero; o pipeline siafi_empenhos aplica a mesma regra do upload manual; quando recebe o CSV dedicado de RAP, atualiza apenas saldo_rap_oficial, e quando recebe o CSV legado combinado continua usando RESTOS A PAGAR NAO PROCES. LIQUIDADOS A PAGAR para compor o saldo operacional

### Economia de tempo

- catalogo de cenarios
  - seed: [20260425100000_create_automation_savings.sql](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/migrations/20260425100000_create_automation_savings.sql)
  - tabela: `automation_savings_scenarios`
  - fallback frontend: [automationSavings.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/utils/automationSavings.ts)

- eventos reais de automacao
  - entrada externa: [record-automation-savings-event/index.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/supabase/functions/record-automation-savings-event/index.ts)
  - primeira extensao local: [suap-atividades-extension/popup.js](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/suap-atividades-extension/popup.js)
  - tabela: `automation_savings_events`
  - service agregador: [automationSavingsService.ts](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/services/automationSavingsService.ts)
  - pagina: [EconomiaTempo.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/EconomiaTempo.tsx)
  - observacao: quando um cenario nao possui evento real no periodo, a pagina usa a estimativa mensal proporcional ao intervalo filtrado

### Normativos do Consultor

- fontes HTML oficiais e PDFs locais
  - extracao: [normativos-pipeline/pipeline/extract.py](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/normativos-pipeline/pipeline/extract.py)
  - chunking e embeddings: [normativos-pipeline/pipeline/process.py](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/normativos-pipeline/pipeline/process.py)
  - persistencia e log: [normativos-pipeline/pipeline/ingest.py](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/normativos-pipeline/pipeline/ingest.py)
  - tabelas:
    - `normativos`
    - `normativos_chunks`
    - `normativos_log`
  - busca: RPC `buscar_normativos`
  - consumidor frontend: [ConsultorSessions.tsx](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/src/pages/ConsultorSessions.tsx)
  - backlog: [NORMATIVOS_CONSULTOR_INGESTION.md](/C:/Users/crist/OneDrive/Desktop/Obsidian/01%20-%20Projetos/Apps/Sistema_Gerencial/docs/integrations/NORMATIVOS_CONSULTOR_INGESTION.md)

### Almoxarifado

App.tsx  Almoxarifado.tsx  inventoryService  post_stock_movement  stock_movements / stock_movement_items  stock_balances.

Cadastros seguem inventoryService  operational_entities / measurement_units / catalog_items / warehouses. O saldo é sempre derivado do razão; não existe edição direta.

## Plano 8 do SUAP → Campus

- origem: HTML autenticado de `/plan_estrategico/plano_concluido/8/`, com `unidade_gestora` controlada para as unidades do seletor;
- parser: `src/services/suapPlanParser.ts`, que ignora a tabela-resumo e lê as 12 tabelas de atividades, inclusive linhas ocultas, capturando também a coluna oficial `Saldo disponível para empenho da atividade (R$)`;
- auditoria: `suap_plan_sync_runs` e `suap_plan_activity_snapshots`;
- materialização: função SQL `apply_suap_plan_snapshot` grava `atividades` com `sync_source = suap_plan_8`, `suap_unit_code` e `campus_uasg`, persistindo o valor em `saldo_disponivel`;
- ação em lote: `suap_plan_sync_batches` agrupa as execuções, mantendo prévias, falhas e aplicação por unidade sem misturar campi;
- ausência na captura: `sync_active = false` somente dentro da mesma unidade e UASG-pai, preservando registros e histórico de Currais Novos e dos demais campi.
- leitura: `atividadesService.getAll` descarta linhas arquivadas e, para o Plano 8, filtra a unidade SUAP ativa além do UASG-pai. O caso legado sem `suap_unit_code` permanece associado a Currais Novos (`19`); atividades manuais não são excluídas por esse filtro.

## Analise e historico de documentos SUAP

- entrada: PDF do TR/ETP baixado com os cookies da aba SUAP;
- processamento: iframe `/suap-extensao/documento-analise` -> service `suapDocumentReview` -> Edge Function `analisar-documento-licitacao`;
- persistencia: resultado normalizado em `suap_document_reviews`, associado ao usuario, `suap_id` e `document_id`;
- consulta: o icone de historico envia `reviewMode = latest` e carrega a ultima linha salva, sem solicitar o PDF novamente;
- exportacao: o resultado exibido pode ser baixado em HTML ou impresso no navegador.

## Documentos e instrumentos PNCP

PNCP → sync-contratos-pncp-documentos → contratos_api_documentos e
contratos_api_instrumentos_cobranca → ContratoApiDetailsSheet.
O navegador solicita a atualização autenticada; não persiste respostas públicas
diretamente. Falhas não avançam as datas de sucesso. Ver [operação](../ops/PNCP_CONTRACT_SYNC.md).

## Linhagem de RDs SUAP

Extensão na aba SUAP autenticada → inventário paginado da unidade + Plano 8 + relação oficial atividade/RD + detalhe RD → validação/parsing no backend → `suap_rd_snapshots` → aplicação incremental automática com backup reversível → `suap_requisicoes_despesa` → views de movimentos/vínculos → dashboard e detalhes do empenho. A data original de cada requisição vem da coluna `Data do cadastro` do inventário e segue no payload até `suap_rd_movimentacoes.data_cadastro`; `captured_at` continua exclusivo da auditoria de coleta. Ao fechar a conferência, a aplicação completa reconcilia a unidade e remove RDs ausentes do inventário atual. O lote percorre as 44 unidades e preserva órgão/unidade/UASG em cada execução. O ID da atividade vem da URL oficial, nunca do texto. Nenhuma linha dessa cadeia atualiza valores SIAFI. Conferências e limitações: [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).

Desde a 1.9.57, a última aplicação completa ou captura parcial com todos os detalhes do inventário do mesmo usuário/órgão/campus/unidade pode fornecer snapshots e fontes oficiais para a nova execução. Concluídas são imutáveis e reaproveitadas permanentemente, mantendo payload e data de captura; pendentes e novas vêm da leitura atual. Canceladas têm auditoria e prazo de sete dias. Inventário atual e final validam a cobertura antes da reconciliação completa. `state.reuse.baseRunId` identifica a base da cópia; `forceFull` dispensa essa fonte. Não atribui vínculos por nomes nem renova datas de evidências antigas.

## Documentação Mensal IMR (Fornecedor → Fiscal → SUAP)

- Configuração e abertura mensal: `ImrDocumentacao.tsx` → `imrDocumentacaoService` → `imr_contratos` / `imr_contrato_itens_padrao` / `imr_competencias` / `imr_competencia_documentos` (herda dados de `contratos_api` e `contratos_api_prepostos` quando vinculado).
- Entrega externa do fornecedor: `/portal-fornecedor` (`PortalFornecedorSuap.tsx`, login OAuth SUAP autorizado por CPF ou matrícula em `imr_contratos.fornecedor_cpfs_autorizados`, sessão HMAC de 8h) ou `/portal-fornecedor/imr/:token` (`PortalFornecedorImr.tsx`, link revogável via hash SHA-256 + confirmação de CNPJ ou SUAP) → `imrPortalFornecedorService` → Edge Function `fornecedor-imr-portal` → Signed Upload URL para bucket privado `imr-fornecedor-docs` → `confirm_upload` (verifica magic bytes por `Range`) → atualiza `imr_competencia_documentos` e registra `imr_documento_eventos`.
- Conferência e anexação no SUAP: `ImrCompetenciaDetalhe.tsx` (preview PDF/planilha via `spreadsheetToPdf.ts`, check OK/Rejeitar/N/A por linha) → planilhas com `planilha_acao_suap = 'converter_pdf'` são convertidas em PDF tabular A4 paisagem (`suap_pdf_storage_path`, preservando a planilha original) → `createSuapUploadBatch` grava `imr_suap_upload_batches` e dispara `siages:imr-start-suap-upload` → `siages-portal-sync.js` → `background.js` / `imr-upload-bridge.js` → abre `documento_upload/<suapId>/#siagesUpload=` em sequência (1..N) → `upload-document.js` preenche campos e anexa arquivo via `DataTransfer`; na Etapa 2 (`Assinar Documento`) apenas foca o campo de senha sem jamais preenchê-la; ao retornar ao processo, `command-palette.js` chama `imr-complete-doc`, marca `suap_upload_status = 'anexado'` e abre automaticamente o próximo item até concluir (`status = 'anexado_suap'`). Os arquivos permanecem retidos no bucket `imr-fornecedor-docs` para histórico e auditoria.
