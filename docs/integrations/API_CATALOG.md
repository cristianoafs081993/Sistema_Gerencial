# API_CATALOG

Conferência SIAFI estruturada: `analisar-liquidacao-siafi` oferece prepare/start/status/retry/review, validando JWT e fontes autorizadas no servidor. `analisar-liquidacao-siafi-worker` é interno e exige service role. Captura/escopo → runId/progresso → checklist 2.0.0, mantendo análise legada por imagens. [Contrato, regras, segurança e limites](SIAFI_CHECKLIST.md).

Este catalogo resume as integracoes externas e internas relevantes para o frontend.

## 1. Supabase Database

Uso:

- cliente principal do app

Arquivos:

- [supabase.ts](../../src/lib/supabase.ts)
- [env.ts](../../src/lib/env.ts)

Credenciais necessarias:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Observacao:

- o app usa tanto `supabase-js` quanto fallback REST.
- artefatos gerados no fluxo de licitacao usam a tabela `licitacao_document_artifacts`, lida e escrita por `licitacaoArtifactsService`; ela nao reutiliza `documentos_gerados`.

## 1A. Supabase Auth

Uso:

- sessao global do app
- login por e-mail e senha
- convite controlado por e-mail
- protecao global das rotas do frontend

Arquivos:

- [supabase.ts](../../src/lib/supabase.ts)
- [AuthContext.tsx](../../src/contexts/AuthContext.tsx)
- [Auth.tsx](../../src/pages/Auth.tsx)
- [ControleUsuarios.tsx](../../src/pages/ControleUsuarios.tsx)
- [SetupPasswordPanel.tsx](../../src/components/auth/SetupPasswordPanel.tsx)
- [Suap.tsx](../../src/pages/Suap.tsx)

Configuracao operacional:

- provider `Email` habilitado no Supabase Auth
- usuarios provisionados no Supabase Auth com convite ou senha
- a rota publica de entrada e `/auth`
- o superadministrador atual do app e `cristiano.cnrn@gmail.com`

Observacao:

- o app depende de sessao persistida pelo `supabase-js` no navegador
- o login SUAP via `suap-token-exchange` grava `user_metadata.matricula`; para usuarios cadastrados em `terceirizados`, essa matricula e usada para sincronizar `user_id`, aplicar permissoes e atribuir o grupo `terceirizado` em vez de `Diretores`
- o redirect OAuth do login SUAP e montado por `getSuapRedirectUri`: usa `VITE_APP_ORIGIN` quando configurada e cai para `window.location.origin` apenas como fallback; a mesma URI precisa ser enviada no authorize e na troca de token para evitar `Mismatching redirect URI`
- o login SUAP em localhost deve usar um client OAuth separado via `VITE_SUAP_CLIENT_ID`; a Edge Function seleciona `SUAP_DEV_CLIENT_SECRET` quando o `clientId` recebido corresponde a `SUAP_DEV_CLIENT_ID`, sem alterar o client de producao
- links de convite e recuperacao retornam para `/auth` com token na URL
- ao perder a sessao, qualquer rota protegida redireciona novamente para `/auth`
- botoes de upload/importacao no frontend so aparecem para o superadministrador autenticado

Extensão SIAGES 1.9.76: a renovação por `/auth/v1/token?grant_type=refresh_token` reconhece `error_code` no JSON REST (o campo `code` pode ser numérico). Token/sessão definitivamente inválidos encerram a sessão local e orientam novo login no popup; rede, 429 e 5xx preservam o refresh token privado para tentar novamente. [Contrato e recuperação](../frontend/EXTENSION_POPUP.md#recuperação-de-sessão-1976).

## 1B. Validação de relatório de pesquisa de preços

Uso:

- validação do QR Code emitido nos relatórios de pesquisa de preços

Arquivos:

- [PriceResearchValidation.tsx](../../src/pages/PriceResearchValidation.tsx)
- [priceResearch.ts](../../src/services/priceResearch.ts)
- [validar-pesquisa-precos/index.ts](../../supabase/functions/validar-pesquisa-precos/index.ts)

Contrato:

- o frontend chama a Edge Function `validar-pesquisa-precos` com `id` e `auth`
- a function usa service role para ler o snapshot salvo, recalcular o hash e devolver somente o resultado da conferência
- a rota `/pesquisa-precos/validar` não exige que o usuário autenticado seja o dono da pesquisa

Credenciais necessárias:

- `SUPABASE_SERVICE_ROLE_KEY` no ambiente da Edge Function

## Chave do Gemini por usuário

Edge Functions de IA aceitam a chave institucional ou a chave própria do usuário (Supabase Vault), conforme `ai_key_policy`. Sem chave quando exigida, respondem `403` com `{ "code": "GEMINI_KEY_REQUIRED", "error": "..." }`. RPCs para o navegador: `ai_minha_chave_status`, `ai_salvar_minha_chave(p_api_key)`, `ai_apagar_minha_chave`. A tela testa a chave no Google com `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1` e o cabeçalho `x-goog-api-key` (consulta gratuita). Detalhes em `docs/ops/SUPABASE_FUNCTIONS.md`.


## 2. Supabase REST fallback

Uso:

- fallback quando `supabase-js` falha ou retorna vazio em alguns carregamentos

Arquivo:

- [supabaseRest.ts](../../src/lib/supabaseRest.ts)

Headers usados:

- `apikey`
- `Authorization: Bearer <anon key>`

Risco:

- se a politica RLS ou o schema mudarem, o fallback pode divergir do comportamento principal.

## 3. Portal da Transparencia

Uso:

- consulta de documentos, historicos e empenhos impactados

Proxy local:

- `/api-transparencia`

Configuracao:

- [vite.config.ts](../../vite.config.ts)

Service:

- [transparencia.ts](../../src/services/transparencia.ts)

Endpoints observados:

- `/api-de-dados/despesas/documentos`
- `/api-de-dados/despesas/itens-de-empenho`
- `/api-de-dados/despesas/itens-de-empenho/historico`
- `/api-de-dados/despesas/empenhos-impactados`
- `/api-de-dados/despesas/documentos-relacionados` (por empenho, `fase=1`; sem paginação) e `/api-de-dados/despesas/documentos/{codigo}` (observação e processo), usados pela Edge Function `sync-portal-documentos-empenho` para ligar NS/OB às NPs/RPs. O detalhe da NS traz `valor: "-"`; o valor vem de `empenhos-impactados`. Estornos aparecem como `"- 227,15"`

Credenciais:

- o service atual usa `chave-api-dados`
- no desenvolvimento local, o proxy do Vite tambem injeta/sobrescreve `chave-api-dados` no servidor, usando `PORTAL_TRANSPARENCIA_API_KEY`, `VITE_PORTAL_TRANSPARENCIA_API_KEY` ou o fallback operacional atual do codigo

Observacao:

- existe chave de API embutida no service. Isso deve ser tratado como contrato operacional sensivel e idealmente sair do codigo.
- o modal de empenho e `/requisicao-compra` consultam subitens via cache Supabase em `portal_transparencia_empenho_itens_cache*`; quando o cache nao existe, esta vazio ou esta com erro, o frontend solicita a atualizacao server-side com `returnRows: true` e cai para `/despesas/itens-de-empenho` diretamente se a Edge Function nao responder. Quando o cache vencido possui linhas, elas permanecem visiveis enquanto a atualizacao roda em background. Em Requisicao de Compra, `valorAtual` do item e liquidacoes oficiais alimentam o saldo por item; o contrato e apenas enriquecimento opcional. A mesma function possui pre-aquecimento diario separado para todas as NEs com saldo positivo, em dois estagios: RAP e empenhos do exercicio.
- `/empenhos` e o modal de empenho consultam `/despesas/itens-de-empenho` e `/despesas/itens-de-empenho/historico` diretamente, pela UG emitente (`getEmpenhoAnulado`), so para NE do exercicio com valor zero, para mostrar o valor anterior a anulacao; resposta guardada por 1 hora no navegador

## 4. API de Contratos

Uso:

- sincronizacao de contratos ativos e inativos, historico, empenhos, faturas, itens, arquivos e vinculos fatura-item/fatura-empenho
- recursos complementares: cronograma, garantias, responsaveis, prepostos, ocorrencias, despesas acessorias e terceirizados
- as falhas dos recursos complementares são isoladas e não removem o último conteúdo válido

Proxy local:

- `/api-contratos`

Configuracao:

- [vite.config.ts](../../vite.config.ts)

Service:

- [contratosApi.ts](../../src/services/contratosApi.ts)
- [contratosApiMappers.ts](../../src/services/contratosApiMappers.ts)

Sincronizacao automatica:

- [sync-contratos-comprasnet/index.ts](../../supabase/functions/sync-contratos-comprasnet/index.ts)
- cron diario por UASG (`sync-contratos-comprasnet-uasg-<codigo>`), escalonado de 5 em 5 minutos a partir das `03:00` no horario de Brasilia (`06:00 UTC`), iniciando por `158366` e `158155`
- o botao administrativo "Atualizar Comprasnet" em `/contratos` (visivel para `isSuperAdmin`) antecipa a sincronizacao do campus ativo e da Reitoria (`[campusUasg, '158155']`)
- a sincronizacao aceita uma ou mais UASGs IFRN; o frontend consulta apenas a UASG ativa do usuário
- `contratos_api_campus_scope` registra a relação contrato-campus: UASG direta ou evidência operacional por empenho/fatura para contratos originados na Reitoria (incluindo projeção multi-campus durante a sincronização da UG `158155`)
- listas, detalhes, empenhos, faturas e liquidações filtram a UASG ativa; campus sem sincronização retorna estado vazio orientado, não dados de Currais Novos
- quando a API pública falha (desde 10/12/2026 todas as rotas `/api/contrato/*` sem autenticação devolvem 404), a função usa como reserva o Portal de Dados Abertos (`https://dadosabertos.compras.gov.br/modulo-contratos/1_consultarContratos`, exige `codigoOrgao` e janela de no máximo 365 dias em `dataVigenciaInicial`; sem `api_contrato_id`, sem empenhos, faturas ou histórico). Detalhes em `docs/ops/SUPABASE_FUNCTIONS.md`
- as faturas (instrumentos de cobrança) gravadas em `contratos_api_faturas` também alimentam a extração dos processos de pagamento: o `process-pdf-worker` casa a nota do processo com a fatura lançada pelo fiscal e usa fornecedor, nota, valor e empenho dela antes da IA (`_shared/contratos_invoice_match.ts`). Sem a API, as faturas param de atualizar e esse casamento só acha notas antigas

Base usada:

- `/api-contratos/api`

Endpoints observados:

- `/contrato/ug/{unidadeCodigo}`
- `/contrato/inativo/ug/{unidadeCodigo}`
- `/contrato/{api_contrato_id}/empenhos`
- `/contrato/{api_contrato_id}/faturas`
- `/contrato/{api_contrato_id}/itens`
- `/contrato/{api_contrato_id}/historico`
- `/contrato/{api_contrato_id}/arquivos`
- `/contrato/{api_contrato_id}/cronograma`
- `/contrato/{api_contrato_id}/garantias`
- `/contrato/{api_contrato_id}/responsaveis`
- `/contrato/{api_contrato_id}/prepostos`
- `/contrato/{api_contrato_id}/ocorrencias`
- `/contrato/{api_contrato_id}/despesas_acessorias`
- `/contrato/{api_contrato_id}/terceirizados`

Leitura de faturas sincronizadas (`contratosApiService.getFaturasApi`):

- le `contratos_api_faturas` em lotes de ate 100 `contrato_api_id` (`in(...)`) e pagina cada lote de 1000 em 1000 linhas com `range`, ordenando por `id`; o filtro de periodo (`data_emissao`) vai na propria consulta
- antes da mudanca, campi com mais de 100 contratos (Reitoria, Natal Central) consultavam todas as faturas do periodo sem filtro de contrato e o PostgREST devolvia so as primeiras 1000 linhas, sem erro
- o filtro de unidade contratante (`raw_data.contratante`) continua no cliente, como antes; o fallback para o select legado (coluna ausente) tambem foi mantido
- consumidores: tela de Contratos, abas Orcamento e Contratos do Dashboard e a paleta de comandos
- os lotes de ids rodam em paralelo (`Promise.all`); em serie, cada lote somava uma ida e volta ao banco
- modo resumo (`getFaturasApi(ids, periodo, uasg, { resumo: true })`): em vez do `raw_data` inteiro, seleciona so `raw_data->contratante`, `->contratante_codigo`, `->unidade_contrato`, `->numero`, `->tipolistafatura`, `->tipo_lista_fatura`, `->tipo_documento`, `->tipo` e `->dados_empenho` (aliases `rd_<chave>`) e remonta o `raw_data` no cliente; usado pelo card "Gasto mensal por contrato", onde o JSON completo era ~85% do download (Reitoria 2026: ~3,1 MB contra ~0,4 MB)

Liquidações por empenho no modal de empenho:

- o modal de [EmpenhoDialog.tsx](../../src/components/modals/EmpenhoDialog.tsx) usa `contratosApiService.getLiquidacoesPublicasPorEmpenho`, que lê `contratos_api_fatura_empenhos` + `contratos_api_faturas` (sincronizadas pelo `sync-contratos-comprasnet`); não há mais consulta à API pública nesse fluxo
- a Edge Function `refresh-comprasnet-liquidacoes-cache` e o cache `contratos_api_empenho_liquidacoes_cache*` foram aposentados porque a varredura por empenho estourava o limite de CPU/tempo
- `data_liquidacao` vem de `contratos_api_faturas.raw_data.data_liquidacao` quando existe; a UI deve tratá-la como opcional

Endpoints v1 avaliados nesta rodada:

- `/api/v1/contrato/faturas`
- `/api/v1/contrato/empenhoporuasg/{codigo_unidade_emitente}/{numero_empenho}`

Observacao operacional:

- os endpoints `v1` acima exigem `bearerAuth` no Swagger e responderam `401` nas chamadas diretas validadas em 23 de abril de 2026
- por isso, a descoberta de liquidações no modal ficou restrita aos endpoints publicos sob `/api/contrato/*`

Persistencia local:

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

Observacao:

- o endpoint `/contrato/ug/{unidadeCodigo}` nao e fonte confiavel de vigencia ativa sozinho; em maio/2026 ele ainda retornava como ativos contratos com `vigencia_fim` vencida
- a fonte de verdade operacional para exibicao de ativos e `contratos_api.situacao_derivada = true`, calculada pela maior `vigencia_fim` valida do historico; termos de rescisao/cancelamento tornam o contrato inativo. Como excecao, se o historico estiver vencido mas o contrato for ativo na API com faturas nos ultimos 120 dias, e reativado com motivo `historico_vencido_com_fatura_recente`
- quando nao ha termo com `vigencia_fim`, a sincronizacao preserva como ativo o contrato que a API informa ativo, desde que sua `vigencia_inicio` ja tenha ocorrido; esse caso fica registrado como `fallback_sem_historico_vigente_sem_data_final`. Nos demais casos sem historico, usa `vigencia_fim` da listagem como fallback
- contratos da UG `158366` entram no escopo se estiverem ativos pela regra derivada; contratos da UG `158155` entram somente com evidencia operacional estruturada do campus, como empenho ou fatura com UG/contratante `158366`, registrada em `campus_scope_reason`
- contratos em que a UASG `158366` aparece apenas como unidade de compra/origem, mas o objeto indica atendimento a outro campus avancado, como Parelhas ou Jucurutu, ficam fora do escopo com `campus_scope_reason = ug_campus_objeto_fora_currais_novos`
- para evitar limite de worker ao sincronizar a UG `158155`, a Edge Function busca primeiro historico e empenhos; faturas e itens so sao buscados para contratos ativos e dentro do escopo, ou quando a fatura ainda pode comprovar o escopo do campus
- a exibicao e os agregados operacionais usam somente empenhos da UG `158366`; empenhos de outros campi podem existir no contrato global da Reitoria, mas nao devem ser persistidos para a tela nem somados em valor empenhado ou saldo do campus
- execucao por item so deve ser exibida como oficial quando a fatura trouxer `dados_item_faturado[].id_item_contrato`; o total executado considera situacoes `Pago` e `Siafi Apropriado`
- a API fornece `aliquidar` no endpoint de empenhos e execucao contratual por item via `itens` + `faturas.dados_item_faturado`; ela nao garante rateio do saldo de um empenho entre itens, especialmente quando `dados_empenho` ou `dados_item_faturado` estiver ausente
- na Requisicao de Compra, o unico bloqueio de saldo usa o saldo local/SIAFI total do empenho (menos requisicoes enviadas ao fornecedor), igual a `/empenhos`; nao ha saldo nem bloqueio por item. Os subitens da NE no Portal da Transparencia e as liquidacoes historicas/cache da API publica de contratos (match por subelemento, sem exigir contrato selecionado) so alimentam a geracao dos itens e o `source_snapshot` historico
- o historico de contrato deve mostrar os valores originais da API; variacoes derivadas entre termos nao sao valor oficial de aditivo
- o Valor Total da lista deve usar `contratos_api_historico` como fonte principal, somando `valor_inicial` de cada termo. `valor_global` da API nao entra nessa metrica porque pode representar outro consolidado/periodo e distorcer a leitura. Sem historico com `valor_inicial`, usar `contratos.valor` como fallback
- em contratos com `codigo_unidade_origem = 158155`, a UI deve sinalizar origem Reitoria e diferenciar valores globais do contrato da execucao do campus `158366`
- empenhos da API da UG `158366` alimentam o agregado de Valor Empenhado pelo campo `empenhado` na lista principal e tambem aparecem como badges/popovers quando ainda nao existem em `empenhos` + `contratos_empenhos`; quando o mesmo numero existir nas duas fontes, o badge local prevalece para preservar os saldos CSV/SIAFI. O drawer nao exibe uma secao propria de empenhos para evitar misturar saldos da API com a regra local de `empenhos`
- `Saldo dos empenhos` soma saldos locais e saldos de empenhos que existem apenas em `contratos_api_empenhos`; isso evita ocultar saldo de empenhos novos da API, como empenhos de exercicio ainda nao vinculados localmente, e evita usar campos de exercicio como saldo RAP
- a conciliacao entre `contratos_api_empenhos.numero` e `empenhos.numero` deve usar chaves equivalentes do empenho, incluindo o sufixo `AAAA NEXXXXXX` quando a API vier com prefixo de UG/gestao. Se houver empenho local correspondente, o saldo do SIAFI local prevalece sobre `valor_a_liquidar` da API
- Em RAP vindo apenas da API, o popover usa `rp_inscrito`, `rp_a_pagar` e os campos especificos preservados em `raw_data` (`rpaliquidar`, `rpliquidado`, `rppago`, `rpapagar` quando presente), evitando usar `aliquidar`/`pago` do exercicio como saldo de RAP
- para empenho antigo vindo apenas da API, `rp_a_pagar = 0` e saldo zero valido e nao deve cair para `valor_a_liquidar`; esse campo de exercicio pode ficar defasado em restos a pagar ja quitados
- nos itens do drawer, o contratado deve somar `historico_item[].valor_total` quando a API trouxer historico por item; `valor_total` do item e fallback sem historico
- quando a API trouxer o `historico_item`, o drawer deve exibir tambem seus campos operacionais por termo: `tipo_historico`, `data_termo`, `quantidade`, `valor_unitario` e `valor_total`
- no resumo de itens do drawer, `Contratado` e `Executado` tambem devem mostrar quantidade agregada: contratado pela soma de `historico_item[].quantidade` quando houver historico, e executado pela soma de `quantidade_faturado` nas faturas `Pago` ou `Siafi Apropriado`
- quando houver `dados_item_faturado`, o drawer deve exibir tambem `quantidade_faturado` e `valor_unitario_faturado` na linha da fatura
- quantidades recebidas com ponto ou virgula como separador decimal sao normalizadas sem remover a fracao; `contratos_api_itens.quantidade` e `contratos_api_fatura_itens.quantidade_faturado` aceitam `numeric(20,5)` para que valores elevados nao interrompam a sincronizacao da UG
- a tela de contratos usa a lista sincronizada de `contratos_api` filtrada por `situacao_derivada`; dados locais de `contratos` e `contratos_empenhos` servem apenas como complemento para favoritos, CNPJ e saldos locais quando houver match por numero normalizado
- `getContratosApi` e a busca por número/id também trazem `modalidade`, `licitacao_numero` e `unidade_compra` (de `contratos_api.raw_data`). O detalhe do contrato usa esses campos em `licitacoesPncpService.findLicitacaoDeOrigem(uasg, numero)`, que procura em `licitacoes_pncp` por `uasg_codigo`, `ano_compra`, `numero_compra` (com e sem zeros à esquerda) e `modalidade_nome` de pregão, para ligar o contrato ao pregão de origem (`/licitacoes-pregoes?pncp=<numero_controle_pncp>`)
- o mês de referência de uma fatura vem de `contratos_api_faturas.raw_data.dados_referencia` (`anoref`, `mesref`, `valorref`); `mes_referencia`/`ano_referencia` costumam vir vazios do Comprasnet

Documentos PNCP e instrumentos de cobrança são consultados e persistidos no servidor
por `sync-contratos-pncp-documentos`, com paginação completa e resultados independentes
por recurso. Atualização manual autenticada por `contratoApiId`; cron em lotes de
todas as unidades, sem escrita direta do navegador. Consultar
[operação, ativação e erros](../ops/PNCP_CONTRACT_SYNC.md).

## 4A. Supabase Database para Energia Campus

Uso:

- painel `/energia` e rotas filhas de COSERN, Mercatto, geração solar, contratos, financeiro e ESG; os filtros de período e fonte ficam no topo da página (não no cabeçalho global) e agem só sobre os dados já carregados, sem nova consulta
- persistência da planilha XLSX `Levantamento de Consumo - COSERN.xlsx`

Service:

- [energiaCampusService.ts](../../src/services/energiaCampusService.ts)

Persistencia local:

- `energia_import_runs`
- `energia_consumo_faturas`
- `energia_solar_geracao`
- `energia_contratos`
- `energia_contrato_execucoes`
- `contratos_api`
- `contratos_api_faturas`
- `contratos_api_empenho_liquidacoes_cache`

Observacao:

- não há Edge Function nova neste corte
- leitura é liberada para usuarios autenticados
- escrita é restrita ao superadministrador por RLS
- Mercatto usa kWh real quando a coluna L da aba `Consumo` indica ambiente livre; na Visão Geral, contratos, faturas e liquidacoes do modulo de contratos também podem alimentar kWh estimado pela tarifa média conhecida quando não houver kWh direto no período

## 4B. PNCP e Dados Abertos Compras.gov.br para Pregoes

Uso:

- lista operacional de pregoes por qualquer UASG, periodo, objeto especifico e item PNCP materializado
- base futura para preenchimento de metadados em artefatos de licitacao
- consulta em tempo real de empenhos vinculados à licitação e cálculo do saldo restante de cada item via API do Portal da Transparência (`/api-de-dados/licitacoes/empenhos` e `/api-de-dados/despesas/itens-de-empenho`)

Fonte primaria:

- `https://pncp.gov.br/api/consulta` (editais e publicacoes)
- `https://pncp.gov.br/api/pncp` (itens e detalhes de compras)
- `https://api.portaldatransparencia.gov.br` (consulta de empenhos e itens de empenho)

Endpoints PNCP e CGU usados:

- `/api/consulta/v1/contratacoes/publicacao`
- `/api/consulta/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}`
- `/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens`
- `/api-de-dados/licitacoes/empenhos` (Portal da Transparência)
- `/api-de-dados/despesas/itens-de-empenho` (Portal da Transparência)

Parametros operacionais:

- UASG inicial da tela: vazia; a lista e a busca padrao consultam o banco local e sincronizam todas as 19 UASGs do catalogo do IFRN
- CNPJ da consulta PNCP: resolvido primeiro pelo catalogo interno IFRN em `IFRN_UASG_CATALOG`; para UASGs fora do catalogo, a function usa Dados Abertos Compras.gov.br; `LICITACOES_PNCP_CNPJ=10877412000168` fica como default operacional
- UASGs IFRN em cache interno: `152711`, `152756`, `152757`, `154582`, `154838`, `154839`, `154840`, `158155`, `158365`, `158366`, `158367`, `158368`, `158369`, `158370`, `158371`, `158372`, `158373`, `158374`, `158375`
- pregao eletronico: `codigoModalidadeContratacao = 6`
- datas PNCP em `yyyyMMdd`
- janela maxima de consulta: 365 dias
- o endpoint de publicacao nao recebe `tamanhoPagina`; enviar esse parametro produz `HTTP 400`
- o endpoint PNCP de publicacao e usado para UASG/data/modalidade; busca textual por objeto fica como filtro local sobre os dados retornados/materializados
- o endpoint PNCP de resultados (`/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens/{numeroItem}/resultados`) devolve um array com `niFornecedor`, `nomeRazaoSocialFornecedor`, `valorUnitarioHomologado`, `valorTotalHomologado`, `percentualDesconto`, `ordemClassificacaoSrp` e `dataResultado`; o modo `rotate` so o chama para itens com `temResultado = true`
- o endpoint de itens responde um array puro (sem `totalPaginas`); a sincronizacao pede a proxima pagina quando a atual vem cheia (100 itens)
- as datas do PNCP vem no horario de Brasilia sem fuso; a tela formata em UTC para mostrar o horario exato do edital
- o endpoint PNCP de itens (`/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens`) e chamado por padrao durante as sincronizacoes; os itens retornados sao gravados em `licitacoes_pncp.raw_data.itens` para permitir pesquisa local instantanea e alimentacao do drawer de detalhes com saldo de empenho

Fonte secundaria best-effort:

- `https://dadosabertos.compras.gov.br`
- `/modulo-uasg/1_consultar…4038 tokens truncated…ecoes copiaveis, campos, alertas e pendencias; se nao houver chave Gemini, monta um fallback local com as respostas e pendencias recebidas
- se a chamada a function falhar no frontend por indisponibilidade, CORS ou function ainda nao publicada, `preliminaryStudiesService` monta o mesmo tipo de rascunho por fallback local para nao bloquear o usuario
- a versao atual nao usa modelo DOCX para o ETP, nao grava rascunhos no banco, nao persiste anexos auxiliares e nao faz OCR de PDF escaneado
- snippets auxiliares chegam com `sourceType: "anexo"` e podem trazer `sourceName`, `sourceLabel`, `pageNumber` opcional, `kind` e `excerpt`; arquivos brutos nunca sao enviados para a function; contexto institucional chega separado como apoio de redacao e nunca deve ser citado como anexo, fonte, referencia ou trecho textual
- anexos auxiliares opcionais sao apoio para preencher informacoes especificas exigidas por perguntas/secoes; nao devem mudar o foco, o escopo ou a narrativa principal definidos pelo processo, objeto manual e respostas aprovadas
- contexto institucional do `Campus Currais Novos` identifica a unidade demandante real e nao deve ser convertido em exemplo dentro de marcador pendente

## 7G. Edge Function `sugerir-respostas-etp-servicos-continuos`

Uso:

- pre-preenchimento assistido do questionario fixo do ETP de servicos continuos
- chama Gemini antes da etapa manual para sugerir respostas com fonte explicita apenas no PDF/texto do processo; anexos auxiliares sao filtrados desse preenchimento automatico

Chamador:

- [preliminaryStudies.ts](../../src/services/preliminaryStudies.ts)
- [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx)

Implementacao no repo:

- [sugerir-respostas-etp-servicos-continuos/index.ts](../../supabase/functions/sugerir-respostas-etp-servicos-continuos/index.ts)

Dependencias externas:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_ETP_PREFILL_MODEL`
- opcional `GEMINI_ETP_MODEL`

Observacao:

- sugestoes sem `sourceExcerpt`, `justification` e `value` sao descartadas e tratadas como pendentes; fontes de processo devem trazer `sourcePage`
- anexos locais nao sao persistidos nem enviados brutos; no fluxo de sugestoes automaticas, snippets auxiliares e contexto institucional sao filtrados para nao virarem resposta com fonte explicita
- anexos auxiliares como CCT, planilhas ou memorias ficam disponiveis apenas como apoio pontual para geracao/revisao de secoes; eles nao devem preencher automaticamente perguntas do questionario
- quando nao houver trechos do PDF ou quando a function nao responder, o fluxo segue pelo questionario manual

## 7H. Edge Function `gerar-texto-etp-secao`

Uso:

- geracao assistida de texto para uma secao individual do questionario fixo do ETP de servicos continuos
- recebe a pergunta atual, notas digitadas pelo usuario quando houver, objeto manual, metadados do processo, respostas ja registradas, trechos do PDF sincronizado, snippets auxiliares de anexos locais opcionais e contexto institucional do campus para pano de fundo
- pode gerar texto mesmo quando `userNotes` vier vazio; dados concretos ausentes devem ser marcados como pendencia, sem inventar numeros, datas, valores ou fatos

Chamador:

- [preliminaryStudies.ts](../../src/services/preliminaryStudies.ts)
- [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx)

Implementacao no repo:

- [gerar-texto-etp-secao/index.ts](../../supabase/functions/gerar-texto-etp-secao/index.ts)

Dependencias externas:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_ETP_MODEL`

Observacao:

- se nao houver chave Gemini, a function devolve texto local de apoio para revisao
- se a chamada a function falhar no frontend por indisponibilidade, CORS ou function ainda nao publicada, `preliminaryStudiesService.generateQuestionText` devolve texto local de apoio para nao bloquear o preenchimento da secao
- anexos auxiliares opcionais entram apenas como apoio pontual da pergunta atual; se nao houver relacao clara com a secao, a function deve ignorar o anexo e manter o foco no objeto, processo, notas e respostas ja registradas
- a geracao orienta a IA a evitar repetir excessivamente dados contextuais ja estabelecidos em respostas anteriores, usando-os novamente apenas quando forem relevantes para a secao atual
- contexto institucional do `Campus Currais Novos` identifica a unidade demandante real e nao deve ser convertido em exemplo dentro de marcador pendente

## 6B. Edge Function `assistente-gerencial`

Uso:

- widget global de perguntas gerenciais sobre dados do sistema
- responde sobre orcamento, empenhos, creditos disponiveis, documentos habeis, financeiro, contratos API, PFs e conciliacao a partir de agregacoes deterministicas allowlisted
- nao substitui o `consultor`, que continua juridico/normativo

Chamador:

- [AIAssistantWidget.tsx](../../src/components/ai/AIAssistantWidget.tsx)
- [assistenteGerencial.ts](../../src/services/assistenteGerencial.ts)

Implementacao no repo:

- [assistente-gerencial/index.ts](../../supabase/functions/assistente-gerencial/index.ts)
- [assistente-gerencial/domain.ts](../../supabase/functions/assistente-gerencial/domain.ts)

Dependencias externas:

- `GEMINI_API_KEY` ou `GOOGLE_GENERATIVE_AI_API_KEY` ou `GOOGLE_API_KEY`
- opcional `GEMINI_ASSISTENTE_GERENCIAL_MODEL`

Observacao:

- o frontend chama `supabase.functions.invoke('assistente-gerencial')`, deixando o `supabase-js` enviar o JWT da sessao
- a function valida o usuario com `supabase.auth.getUser()` e consulta dados com o token do proprio usuario, respeitando RLS
- a function detecta intencao, calcula resumos por dominio e envia ao Gemini apenas os totais/evidencias/limitacoes ja apurados
- em descentralizacoes, o detalhamento por Campus Currais Novos usa o escopo natural dos dados do sistema e agrega por `origem_recurso` (PTRES) e `plano_interno` (PI)
- em contratos, a fonte principal e `contratos_api*`, com ativos por `situacao_derivada = true` e separacao entre Campus `158366` e Reitoria `158155` quando houver `campus_scope_reason`

## 7A. Edge Function `invite-user`

Uso:

- envio legado de convites de usuario
- validacao server-side do e-mail autorizador
- disparo do `auth.admin.inviteUserByEmail` com `redirectTo` para `/auth?mode=invite`

Chamador:

- [authInvites.ts](../../src/services/authInvites.ts)

Implementacao no repo:

- [invite-user/index.ts](../../supabase/functions/invite-user/index.ts)

Dependencias externas:

- `SUPABASE_SERVICE_ROLE_KEY`
- `VITE_APP_ORIGIN` no frontend, quando convites puderem ser enviados fora da URL pública de produção

Observacao:

- a function valida localmente o convidante e so aceita convites disparados por `cristiano.cnrn@gmail.com`
- o deploy atual usa `verify_jwt = false` para evitar rejeicao do gateway e deixar a validacao do token sob controle da propria function
- o frontend bloqueia o envio quando o `redirectTo` calculado aponta para `localhost` ou loopback, evitando convites com link local

## 7B. Edge Function `admin-users`

Uso:

- administracao de usuarios, grupos e permissoes por tela a partir de `/controle-usuarios`
- criacao direta de usuarios com senha padrao `ifrn`
- envio opcional de convite com associacao de grupo
- listagem dos usuarios do Supabase Auth com os grupos vinculados

Chamador:

- [userAdmin.ts](../../src/services/userAdmin.ts)

Implementacao no repo:

- [admin-users/index.ts](../../supabase/functions/admin-users/index.ts)

Dependencias externas:

- `SUPABASE_SERVICE_ROLE_KEY`

Observacao:

- a function valida localmente o JWT recebido pelo frontend e so aceita chamadas do superadministrador
- usuarios criados diretamente recebem `user_metadata.uses_default_password = true`, usado pelo frontend para exibir aviso de troca de senha

## 8. Supabase Storage

Uso:

- PDFs do modulo SUAP
- fotos opcionais de ocorrencias de limpeza e manutencao

Chamador:

- [suapProcessos.ts](../../src/services/suapProcessos.ts)
- [manutencao.ts](../../src/services/manutencao.ts)

Buckets observados:

- `suap-pdfs`
- `manutencao-ocorrencias`
- `siafi-capturas`

Contrato de `manutencao-ocorrencias`:

- bucket privado
- upload publico restrito por policy a um diretorio UUID de ambiente e arquivo UUID com extensao `jpg`, `png` ou `webp`
- limite de 5 MB e MIME types `image/jpeg`, `image/png` e `image/webp`
- leitura autenticada; o frontend administrativo usa URL assinada temporaria

Contrato de `siafi-capturas` (extensão 1.9.81, comando `printup`):

- bucket privado, somente `application/pdf`, até 40 MB
- chamador: `SUAP-Atividades-Scraper-1.9/siafi-upload-bridge.js`, no service worker, com o JWT da sessão SIAGES da extensão
- `POST /storage/v1/object/siafi-capturas/<usuário>/<NUP>/<DH>.pdf` com `x-upsert: true`; leitura por `GET /storage/v1/object/authenticated/...`; exclusão por `DELETE /storage/v1/object/siafi-capturas` (`prefixes`)
- policies: cada usuário grava, lê e apaga somente na própria pasta, com NUP de 17 dígitos e nome do DH `[0-9A-Za-z-]`
- metadados e vínculo com o processo em `extension_siafi_uploads` (REST, RLS por usuário); reivindicação da abertura por `PATCH ...?id=eq.<id>&opened_at=is.null`
- temporário: apagado ao salvar o upload no SUAP e pela limpeza diária `cleanup-siafi-capturas` (00:05 em Brasília)

## 9. Bibliotecas com contrato operacional relevante

### `pdfjs-dist`

Uso:

- leitura de PDFs no frontend
- extracao textual do PDF sincronizado do processo para os fluxos de contrato e Termo de Referencia no editor

Arquivo:

- [contractProcessPdf.ts](../../src/lib/contractProcessPdf.ts)
- [referenceTermProcessPdf.ts](../../src/lib/referenceTermProcessPdf.ts)

### `cfb`

Uso:

- leitura e regravacao do container ZIP do DOCX para preservar o modelo oficial do Termo de Referencia

Arquivos:

- [docxDocumentTemplate.ts](../../src/lib/docxDocumentTemplate.ts)

### `xlsx`

Uso:

- leitura de CSV/XLSX em importacoes

Arquivos:

- `financeiroImportService.ts`
- `lcImportService.ts`
- `pfImportService.ts`
- `retencoesEfdReinfImportService.ts`

## 10. Gmail + Google Apps Script + Edge Function `ingest-email-csv`

Uso:

- leitura automatica de e-mails com anexo `.csv`
- roteamento do arquivo para o parser correto
- persistencia com idempotencia e trilha de execucao

Documentacao detalhada:

- [GMAIL_CSV_INGESTION.md](GMAIL_CSV_INGESTION.md)

Arquivos:

- [ingest-email-csv/index.ts](../../supabase/functions/ingest-email-csv/index.ts)
- [emailCsvIngestion.ts](../../src/lib/emailCsvIngestion.ts)
- [gmailCsvIngress.gs](../../scripts/google-apps-script/gmailCsvIngress.gs)

Credenciais/segredos:

- `SUPABASE_ANON_KEY` no Apps Script para invocar a function
- `EMAIL_CSV_INGEST_SECRET` no Apps Script e na Edge Function
- `SUPABASE_SERVICE_ROLE_KEY` na Edge Function para gravacao no banco
- opcional `EMAIL_CSV_ALLOWED_SENDERS` para restringir remetentes

## 11. Sincronizacao Nativa SUAP

Uso:

- Sincronizacao direta e nativa da caixa de processos do SUAP para a tabela `processos`
- Download de PDFs e envio para o bucket `suap-pdfs`, como etapa independente ou dentro do fluxo completo
- Extracao por IA no backend via Gemini; antes da IA o frontend nao busca beneficiario, contrato, valores, dados bancarios ou outros metadados alem de ID e numero do processo
- Geracao local de `Despacho de Liquidacao` na propria tela `/suap`, avulso ou por processo/em lote; o modo avulso usa preenchimento manual e aceita processo opcional, enquanto os demais reaproveitam os dados do processo e o resultado ja persistido da extracao por IA

Fluxo Tecnico:

- O frontend realiza as chamadas de scraping e download fazendo requests ao SUAP atraves da Edge Function `suap-proxy` (evitando bloqueios de CORS).
- A sincronizacao de inventario, o download de PDF e a extracao por IA sao etapas modulares e podem ser repetidas separadamente para processos escolhidos pelo usuario.
- Processos já sincronizados e seus dados extraídos são preservados. Os PDFs do bucket `suap-pdfs` são apagados após 72 horas pela rotina diária `cleanup-suap-pdfs` (03h15 de Brasília, até 50 por vez, sem tocar nos que estão em uso), que também limpa o link do PDF no processo; ver [SUPABASE_FUNCTIONS](../ops/SUPABASE_FUNCTIONS.md#cleanup-suap-pdfs). O inventario reconcilia os vinculos em `suap_processo_caixas` apenas das caixas selecionadas e lidas com sucesso; processos ausentes deixam de aparecer sem exclusao permanente.
- As credenciais de acesso do SUAP sao mantidas no `localStorage` apos o login/cookie informado pelo usuario.
- O despacho nao aciona uma nova Edge Function ou uma nova chamada de IA: o frontend monta o documento com `documentGeneration`, permite trocar localmente o modelo da minuta a partir dos dados ja resolvidos, copia pelo `suapClipboard` e cria a URL de clonagem com `suapCloneAutomation`. A fila de documentos em andamento usa `sessionStorage` e cada clonagem e confirmada individualmente. Depois da confirmacao no formulario de clone, a extensao abre diretamente `/documento_eletronico/editar_documento/<id>/` quando o SUAP exibe a visualizacao; se houver redirecionamento para a listagem, localiza o rascunho com o assunto exato e abre a mesma rota para injetar o HTML, sem salvar o texto automaticamente.
- A extensao tambem atende `processo/{id}` e `visualizar_processo/{id}`: o content script abre `/suap-extensao/despacho` em iframe, aguarda `siages:suap-dispatch-ready` e envia `{ suapId, processNumber, processUrl }` por `postMessage`, mais `despachoModelo` opcional com os textos do despacho personalizados no popup: `modelos[finalidade]` (`servico`, `aquisicao`, `projeto`, `bolsa-sem-projeto`, `auxilio-transporte`, `pafe`, `auxilio-moradia`) com `destinatario`, `assunto`, `corpo`, `encaminhamento` e `fecho` em texto com variáveis, e os campos comuns do formato anterior (`destinatario`, `assunto`, `encaminhamento`, `fecho`); o SIAGES descarta finalidades e campos desconhecidos e corta pelo limite (corpo até 2.000 caracteres). O campus do texto vem de `userCampus.nome`. A rota aceita apenas mensagens da janela pai com origem `https://suap.ifrn.edu.br`, consulta `processos` pelo `suap_id` sob RLS do usuario e usa despacho avulso quando nao houver espelho. A rota possui `Content-Security-Policy: frame-ancestors https://suap.ifrn.edu.br`.
- Para apoiar a analise do processo sem troca de aba, o content script tambem cria um card financeiro no HTML do SUAP e um iframe oculto em `/suap-extensao/processo-info`. O iframe anuncia `siages:suap-process-info-ready`; a extensao responde com o contexto validado e a sessao de curta duracao que esta no armazenamento privado do popup. O service worker renova essa sessao com o refresh token antes do vencimento, inclusive com o popup fechado; a sessao e apagada somente no logout ou quando a renovacao for recusada. O iframe aceita essa sessao somente da janela pai `https://suap.ifrn.edu.br`, permitindo a consulta sob RLS sem depender de cookies de terceiros, e desativa o auto-refresh local para nao competir pelo refresh token. Ele monta o resumo com `empenhos`, `contratos`, `contratos_empenhos`, `contratos_api`, `contratos_api_empenhos` e cache local `contratos_api_empenho_liquidacoes_cache`. A leitura e local/cache: nao cria banco, Edge Function nova nem refresh automatico de APIs externas ao abrir a pagina. Se houver contrato no processo, filtra pelo contrato; se nao houver beneficiario identificado, nao exibe card. O payload do card expoe apenas empenhado, saldo e liquidacoes detalhadas por empenho, sem campos de pagamento. O card e o botao `Gerar documento` formam um unico painel fixo no canto inferior direito, independente da estrutura de colunas do SUAP; a chave de conciliacao aceita tanto o numero resumido quanto o numero longo do empenho da API.

Consumidores no app:

- [Suap.tsx](../../src/pages/Suap.tsx)
- [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx)

Observacoes:

- O componente `<SuapSyncPanel>` permite sincronizacao manual das caixas cadastradas. A extensao Chrome tambem inventaria, em segundo plano, as caixas de processos atribuidos ao usuario SUAP 304806 e do setor 857, nos dias uteis as 07h, 10h, 13h e 15h. Ela cria esses cadastros como caixas padrao por usuario quando necessario e respeita o campo `sync_automatica`; caixas adicionais continuam disponiveis para sincronizacao manual no painel.
- O agendamento e executado pelo service worker MV3. O Chrome precisa estar aberto, a extensao autenticada no SIAGES e o SUAP com sessao valida. O cookie `sessionid` e lido do armazenamento de cookies apenas para a chamada ao `suap-proxy`; nao e persistido pela extensao.
- O comando `Sincronizar processos agora`, na paleta `Ctrl+K` das paginas SUAP, inicia o mesmo inventario e fluxo de PDF/IA. O popup da extensao exibe o proximo horario e o estado da ultima execucao.
- Desde a extensao 1.9.170, a janela **Gerar documento** pode pedir por `postMessage` a relacao de documentos do processo aberto (`siages:suap-checklist-list-request`) e o conteudo de um deles (`siages:suap-checklist-document-request`, texto ou PDF de ate 20 MB). A extensao confere origem, janela e processo e so entrega documentos listados na pagina.
- Desde a extensao 1.9.169, a aba aberta pela fila so gera PDF e IA quando o processo e de liquidacao ou pagamento ([regras](../frontend/EXTENSION_POPUP.md#quais-processos-são-lidos-sozinhos-19169)); os demais continuam `pending_extraction` e nao voltam a fila antes do prazo de revisao.
- Processos novos ou ainda pendentes de PDF/extracao sao abertos em abas inativas do SUAP para reutilizar o fluxo existente da extensao (`process-info`, armazenamento em `suap-pdfs` e `process-pdf`). A reconciliacao remove somente vinculos de caixa ausentes em listagens lidas com sucesso; processos e histórico são preservados, e os PDFs seguem a retenção de 72 horas descrita acima.
- Na sincronizacao manual iniciada pelo painel do SIAGES, a aba do aplicativo deve permanecer aberta durante o fluxo de PDF, pois as requisicoes assincronas do Celery sao acompanhadas pelo proprio fluxo.

## 12. Edge Function `record-automation-savings-event`

Uso:

- registro de eventos reais de automacao para alimentar a tela `/economia-tempo`
- chamada por extensoes, automacoes externas ou pelo app autenticado

Chamador:

- [automationSavingsService.ts](../../src/services/automationSavingsService.ts)
- [suap-atividades-extension/popup.js](../../suap-atividades-extension/popup.js)

Implementacao no repo:

- [record-automation-savings-event/index.ts](../../supabase/functions/record-automation-savings-event/index.ts)

Credenciais/segredos:

- `SUPABASE_SERVICE_ROLE_KEY` para gravar `automation_savings_events`
- `AUTOMATION_EVENT_SECRET` para chamadas feitas por extensoes sem sessao do app
- chamadas internas podem usar `Authorization: Bearer <jwt_do_usuario>`

Payload:

```json
{
  "scenarioId": "suap-processos",
  "source": "suap-scraper",
  "eventName": "processos_sincronizados",
  "occurredAt": "2026-04-25T12:00:00.000Z",
  "userEmail": "usuario@ifrn.edu.br",
  "metadata": { "count": 3 }
}
```

Observacao:

- a function busca o cenario ativo em `automation_savings_scenarios`, copia os tempos vigentes para o evento e calcula `saved_minutes`
- `metadata.count` representa execucoes em lote e e aplicado pelo agregador do frontend

## YouTube embeds para EAD de Pesquisa de Precos

Uso:

- exibir aulas do catalogo `/pesquisa-precos/ead` por iframe incorporado

Arquivos:

- `src/pages/PriceResearchEad.tsx`
- `src/services/priceResearchEad.ts`
- `src/lib/youtube.ts`

Contrato:

- o sistema valida URLs `youtube.com`, `youtu.be`, Shorts e embed para extrair `youtube_video_id`
- o player usa `https://www.youtube-nocookie.com/embed/<video_id>`
- nao ha chamada a API do YouTube nem chave de ambiente
- metadados das aulas ficam em `price_research_ead_videos`; cadastro e manutencao sao restritos ao superadministrador por RLS
## Pesquisa de preços oficial

Uso:

- recuperar até 100 referências de preço homologado por item importado;
- apoiar a pesquisa exigida pela IN SEGES/ME nº 65/2021;
- ordenar aderência técnica sem modificar valores oficiais.

Fonte primária:

- `https://dadosabertos.compras.gov.br`
- `/modulo-pesquisa-preco/1_consultarMaterial`
- `/modulo-pesquisa-preco/3_consultarServico`

Par?metros principais:

- `codigoItemCatalogo`
- `dataCompraInicio`
- `dataCompraFim`
- `pagina`
- `tamanhoPagina`
- filtros opcionais enviados pelo frontend; somente `dataCompraInicio` e `dataCompraFim`, alem do codigo de catalogo e paginacao, entram na URL oficial quando informados; demais filtros sao aplicados sobre o payload retornado

Implementação:

- `supabase/functions/pesquisar-precos/index.ts`
- `src/services/priceResearch.ts`
- `src/pages/PesquisaPrecos.tsx`

Observações operacionais:

- a janela consultada é de 12 meses;
- CATMAT usa o endpoint de material e CATSER usa o endpoint de serviço;
- a função preserva a URL exata da consulta e o payload oficial no snapshot;
- o PNCP é usado como rastreabilidade complementar da contratação, não como substituto automático do preço homologado;
- quando houver segredo Gemini, a IA reordena no máximo 40 candidatos pela aderência técnica;
- quando não houver segredo ou a chamada Gemini falhar, a ordenação heurística determinística continua funcionando;
- a function exige sessão Supabase autenticada e limita a chamada a 25 itens.

## gerar-etp-comprasnet

Function chamada pela extensão na rota oficial de edição de ETP.

- Entrada: objeto/contexto manual, processo opcional, questionário geral com 13 seções textuais, conteúdo existente, snippets de processo/anexos e `generationPreferences` validado (extensão, formato, ênfases, fontes, tratamento do texto e checklist por seção).
- Saída: prévia com seções, alertas, pendências, campos e modelo utilizado.
- Usa Gemini `gemini-2.5-flash-lite` com fallback para `gemini-2.5-flash`; sem chave, retorna rascunho local determinístico.
- Não grava anexos, textos gerados, preferências, campos estruturados ou status de conclusão. Preferências persistentes são responsabilidade exclusiva da extensão em `chrome.storage.sync`.
- A extensão sanitiza o HTML e controla a aplicação; a function nunca acessa o certificado ou a sessão do Comprasnet.

## Ponte da extensao Suape 1.9

- Captura SIAFI (1.9.70): comando Ctrl+K → `print` no DH inicia o coletor local e oferece PDF/JSON em diálogo temporário, sem card permanente. O PDF não possui capa, cabeçalho ou rodapé e contém screenshots reais das abas/situações e pré-docs preenchidos; o JSON é versionado. Paleta, diálogo e seu fundo ficam fora das imagens. Pré-docs fixos são enquadrados por trecho, com restauração da apresentação original. Sem APIs SIAGES/LLM, persistência no servidor ou registro do DH. Contrato e operação: [SIAFI_EVIDENCE](SIAFI_EVIDENCE.md).

- Origem SIAGES fixa: `https://www.siages.com.br`.
- Entrada: contexto autenticado do processo SUAP enviado ao iframe `/suap-extension/process-info`.
- Saidas: snapshot do processo, resumo financeiro e progresso de sincronizacao.
- PDF: o iframe solicita a geracao ao content script; a resposta aceita somente a origem, a janela e o `suapId` esperados e transporta um `ArrayBuffer`, nunca tokens.
- Persistencia: `suapScraperService.storePdfBytesForProcess` grava o PDF no bucket existente `suap-pdfs`; a fila continua sendo a Edge Function existente `process-pdf`.
- Autenticacao da extensao: o popup e o painel usam o grant `password` de `/auth/v1/token` com a mesma anon key vigente do projeto; o campo deve receber o e-mail cadastrado no Supabase Auth do SIAGES (nao a matricula do SUAP). Respostas `401` sao exibidas como credencial SIAGES recusada.
- Persistencia da sessao (extensao 1.9.30): o service worker e o unico responsavel por armazenar e renovar o `refresh_token`, com serializacao para impedir renovacoes concorrentes. Popup e content scripts recebem somente um `accessToken` efemero com `expiresAt`; o refresh token nunca atravessa mensagens ou iframes. Falhas de rede/5xx preservam a sessao para nova tentativa; revogacao, token ja usado ou expiracao confirmada pelo Supabase encerram a sessao local com aviso explicito.
- Mapeamento de processo e fluxo BPMN (extensao 1.9.35 e 1.9.36): `buildContext` inclui os dados extraídos diretamente do DOM da página do SUAP (`assunto`, `beneficiario`, `cpfCnpj`, `caixa` e `route.assunto`) no payload enviado ao iframe `/suap-extensao/processo-info`. O iframe emite o snapshot inicial e seleciona o mapeamento correspondente (ex.: Bolsas vs Nota Fiscal) imediatamente no primeiro frame, autenticando com a sessão efêmera para carregar os mapeamentos publicados atualizados sem reverter indevidamente para o padrão de nota fiscal. Na versão 1.9.36, os títulos das etapas do fluxo padrão de Bolsas foram alinhados com o diagrama BPMN conciso do SIAGES, e o serviço `processMappingsService` passou a comparar timestamps (`updatedAt`) para impedir que dados obsoletos em cache sobrescrevam definições mais recentes.
- Interface do painel e seções colapsáveis (extensao 1.9.37): os botões de minimizar (−/+) e maximizar (⛶) foram alinhados horizontalmente na mesma linha do título "SIAGES" no cabeçalho (`.suape-brand-row`). As seções de dados do processo ("Processo", "Beneficiário", "Documento e pagamento", "Dados bancários", "Retenções e empenhos") e o card "Caminho do processo" passaram a ser colapsáveis interativamente, com chevron indicador de estado (`▾` / `▸`) e persistência no storage local (`siages-toolkit-sections-collapsed`) para manter a preferência do usuário entre atualizações e re-renderizações de snapshot.
- Na linha CPF/CNPJ do resumo do processo, a extensão mantém a ação de copiar o valor original e oferece uma segunda ação para copiar somente os dígitos, removendo pontos, barra, hífen e outros caracteres não numéricos.
- Ajuste manual da etapa atual do processo (extensao 1.9.38): o usuário pode clicar diretamente em qualquer etapa da lista de "Caminho do processo" para defini-la como a etapa atual (`status: 'current'`), corrigindo eventuais falhas de identificação automática pelos trâmites do SUAP. As etapas anteriores passam para "Concluída" e a seguinte para "Próxima etapa". O ajuste é persistido por processo e mapeamento (`siages-process-step:{suapId}:{mappingId}`). A seleção ocorre de forma limpa e direta sem barras de aviso intrusivas, e clicar novamente sobre a etapa selecionada restaura a detecção automática a qualquer momento.
- Automação de etapas e botão de check discreto (extensao 1.9.39): na gaveta de detalhes de etapas do mapeamento de processos (`ProcessMappingDetailDrawer`), foi adicionada a aba "Automações" após a aba "Checklist". Nela, o usuário pode habilitar e configurar ações acionadas pelo botão de check discreto (`.suape-flow-step-check`) exibido na etapa atual do "Caminho do processo" no SUAP. As ações configuráveis incluem avanço direto de etapa (`advance_step`), abertura de links/sistemas externos com preenchimento de variáveis dinâmicas (`open_url`), cópia de minutas e despachos com dados do processo (`copy_text`), criação direcionada de documentos no SUAP (`suap_document`) e disparo de webhooks HTTP (`custom_webhook`). As tags `{processNumber}`, `{suapId}`, `{beneficiario}`, `{cpfCnpj}`, `{assunto}`, `{valor}`, `{etapa}`, `{contrato}` e `{empenho}` são resolvidas em tempo de execução, e um toast transitório (`.suape-automation-toast`) fornece feedback visual da conclusão. Cada etapa aceita várias automações (`node.automations[]`; o campo legado `node.automation` é lido como lista de um item e migrado ao salvar pelo drawer): a extensão exibe um botão de check por automação ativa da etapa atual, e o resumo do fluxo (`SuapProcessFlowStep`) expõe `automations` além de `automation` (primeira automação, por compatibilidade).
- Alerta de pré-doc no SIAFI (extensao 1.9.40): o novo content script `siafi-predoc-alert.js` acompanha cada linha da edição de DH e bloqueia, com diálogo próprio, abas internas, links, cancelamento e `Registrar Alterações` quando houver qualquer favorecido sem pré-doc. `Verificar Consistência` permanece liberado, e saídas do navegador usam `beforeunload`. O alerta não grava dados, não chama endpoints e não altera a confirmação manual da liquidação.
- Correção do fluxo de edição do pré-doc no SIAFI (extensao 1.9.41): os controles AJAX `Confirmar` e `Descartar` da lista de favorecidos ficam liberados para que o usuário conclua a inclusão/alteração e habilite o botão `Pré-Doc`; a proteção passa a reconhecer também `Registrar` e `Salvar Rascunho`, sem bloquear submits internos não relacionados à saída da página.
- Correção visual da paleta da extensão (extensao 1.9.42): o modal de visualização de empenhos força o grid de métricas a ocupar toda a largura disponível e usa colunas responsivas, evitando que estilos globais do SUAP estreitem e empilhem os cards.
- Restrição do alerta de pré-doc à aba correta (extensao 1.9.43): `siafi-predoc-alert.js` só bloqueia saída, registro e `beforeunload` quando a aba `Dados de Pagamento` está ativa; as demais abas da edição de DH não exibem o aviso.
- Cobertura de pré-docs de deduções (extensao 1.9.46): na aba `Dados de Pagamento`, o alerta também conta linhas de dedução sem pré-doc e mantém liberados os controles internos `Confirmar`/`Descartar` necessários para concluir o preenchimento dessa lista.
- Alerta de pré-doc no Comprasnet (extensao 1.9.49): o content script `comprasnet-predoc-alert.js` acompanha favorecidos e deduções na rota de alteração de apropriação. Ele identifica o pré-doc preenchido pela presença do controle de remoção que o Comprasnet acrescenta à célula, bloqueia troca de abas, `Confirmar Dados de Pagamento`, `Apropriar SIAFI`, links e saída do navegador quando a aba `Dados de pagamento` está ativa, sem bloquear o botão que abre o editor do pré-doc.
- Automação de upload de documentos externos no SUAP (extensao 1.9.50 / 1.9.51): adicionada a ação editável `suap_upload_document` na aba "Automações" do mapeamento de processos (`ProcessMappingDetailDrawer`) e pré-configurada nas etapas de instrução e liquidação de bolsas (`DEFAULT_BOLSA_PROCESS_MAPPING`, cobrindo etapas 1 e 4). Ao clicar no botão de check discreto (`.suape-flow-step-check`) na etapa correspondente no SUAP, a extensão delega a abertura de aba ao background service worker (`chrome.tabs.create` imune a bloqueador de popups do Chrome) e armazena os parâmetros com fallback triplo (URL hash `#siagesUpload=`, `chrome.storage.local` e `sessionStorage`). O content script `upload-document.js` preenche automaticamente os três campos: Tipo de Conferência (`#id_tipo_conferencia` como "Cópia Simples" ou selecionado pelo usuário), Tipo de Documento (`#id_tipo` com sincronização nativa e Select2 v3/v4 como "Liquidação" ou personalizado) e Assunto (`#id_assunto`). Desde a correção do atalho `up`, o Tipo é escolhido pelo content script MAIN world `select2-bridge-main.js` (eventos `siages:select2-pick`/`siages:select2-picked`), que consulta o `dataAdapter` AJAX do Select2 da própria página com o termo do tipo e seleciona o ID retornado pelo SUAP; a automação não cria mais opção com o texto como valor e avisa quando o tipo não é encontrado. Ao final, abre o seletor de arquivo (`input[type=file]`) quando o Chrome permite (`navigator.userActivation.isActive`); como a navegação a partir da paleta não leva o gesto do usuário para a nova página, normalmente foca o campo e exibe o botão "Escolher documento (Enter)", que abre o seletor com Enter ou clique. Todos os campos e opções são 100% editáveis no editor de mapeamentos, sincronizados em tempo real do portal SIAGES para a extensão via `siages-portal-sync.js` (`chrome.storage.local`) e injetados de forma transparente no iframe bridge e no fluxo do SUAP.
- Nao foram adicionados endpoints, migrations ou Edge Functions.

- O callback suap-token-exchange tambem procura a matricula normalizada em registros legados de terceirizados; perfis do grupo terceirizado sao direcionados a /requisicao-compra e podem abrir /contratos. Nessa tela, o frontend filtra os contratos por `terceirizado_permissions.contrato_id`; na consulta de requisicao, a ausencia de cache de liquidacoes dispara atualizacao assincrona e nao bloqueia a tela.

- O consumo do cache de itens de empenho revalida registros not_found e faz fallback direto ao Portal da Transparencia para evitar que uma falha transitoria oculte subitens reais.

## Lista de credores automática em processos de bolsa (extensão 1.9.92)

`process-document.js` -> iframe `/suap-extensao/processo-info` -> `suapLcAutoBuildService` -> (script) `extractFromText`/`extractBolsistasFromPdfFiles` -> (só se falhar) `extrair-bolsistas-documento` -> `lc_saved_lists`.

- Gatilho: abrir no SUAP um processo de pagamento a estudantes, pelo Tipo ou Assunto (dados gerais, `dt`/`dd`). Valem `bolsa`/`bolsista` e auxílios estudantis (transporte, moradia, alimentação e outros), além de `programa de auxílio`, `assistência estudantil` e `PAFE`; a lista completa está em `isBolsaProcess`, em `suapLcAutoBuildService.ts`. O contexto passa a levar `tipoProcesso`.
- Mensagens da ponte, todas validadas por origem, `source` e `suapId`:
  - `siages:suap-lc-documents-request`, do iframe para a extensão;
  - `siages:suap-lc-documents-result`, da extensão para o iframe. Leva até 15 documentos com `{ id, title, type, kind: 'text'|'pdf', text?, bytes?, error? }`, e os PDFs vão por transferência;
  - `siages:suap-lc-status`, do iframe para a extensão. Leva `stage`, `message`, `listId`, `found`, `expected`, `pendencias`, `method` e `warnings`;
  - `siages:suap-lc-rebuild`, da extensão para o iframe;
  - `siages:suap-aluno-request`, do iframe para a extensão (1.9.94), com `{ suapId, matriculas[] }`: alunos que o documento identifica só pela matrícula;
  - `siages:suap-aluno-result`, da extensão para o iframe, com `{ suapId, alunos: [{ matricula, cpf?, nome?, error? }] }`. Até 50 matrículas de 10 a 15 dígitos; resposta com matrícula fora do padrão é ignorada inteira (`isValidSuapExtensionAlunoResult`).
- Desde a 1.9.174, a Lista de credores só é montada e salva quando há **dois ou mais estudantes** (ou quando `expected >= 2`). Com apenas 1 estudante, o iframe emite `siages:suap-lc-status` com `stage: 'single'` e `beneficiario: { nome, cpf }` (sem `listId`), não salva em `lc_saved_lists`, oculta o card **Lista de credores** no painel e consulta automaticamente as RPs/NPs (`siages:suap-process-beneficiary-docs`) pelo CPF do estudante, prevalecendo sobre o CPF do extrator geral.
- Página do aluno: a extensão lê `/edu/aluno/<matrícula>/` com a sessão do SUAP (`parseAlunoPage`). O CPF vem do rótulo exato `CPF` (não casa com "CPF do responsável") ou, como reserva, do primeiro `CPF: 000.000.000-00` do texto, sempre com DV válido. O nome vem do rótulo `Nome` ou do título `Nome (matrícula)`. Redirecionamento para fora de `/edu/aluno/` (sessão ou permissão) vira erro. CPFs encontrados ficam em cache em memória na aba.
- A extensão lê os documentos com a sessão do SUAP: o texto dos documentos eletrônicos vem de `/documento_eletronico/conteudo_documento/<id>/`, convertido em texto com uma linha por bloco, e os PDFs dos digitalizados vêm de `?original=sim`. Cookies do SUAP não saem da aba.
- Se já existe uma lista para o `suap_id`, nada é sobrescrito e o painel só aponta para ela. "Remontar" substitui as linhas, depois de confirmação.

## Revisão normativa de documentos SUAP

`process-document.js` -> iframe `/suap-extensao/documento-analise` -> `analisar-documento-licitacao` -> Gemini `generateContent` com PDF inline e grounding de busca (único provedor; o sistema não chama a OpenAI).

- A extensão fornece o PDF diretamente da aba autenticada do SUAP; não envia cookies ao SIAGES ou ao Gemini.
- O backend aceita somente tipos `tr`/`etp`, autentica o usuário pelo JWT e valida o PDF antes do processamento.
- Ausência de chave, erro HTTP, timeout, resposta sem conteúdo ou JSON inválido do Gemini retornam erro à extensão; não há fallback para outro provedor.
- Fontes permitidas para citações: Planalto, Portal de Compras do Governo Federal e Imprensa Nacional. A resposta informa data de consulta e limitações.
- O resultado nao altera documentos do SUAP e nao depende da base local de normativos; cada analise concluida e salva em `suap_document_reviews` para consulta futura pelo icone de historico ao lado do icone de geracao.
## Sincronizacao do Plano SUAP

- Endpoint: `POST /functions/v1/sync-suap-plan`, sempre autenticado pelo JWT do SIAGES.
- Acoes: `connect`, `connect-cookie`, `sync`, `sync-all`, `sync-html`, `apply`, `apply-batch`, `status` e `disconnect`.
- `sync` continua sincronizando somente a UASG ativa, enquanto `sync-all` sincroniza as 44 unidades não vazias do seletor do Plano 8 em lote. Currais Novos permanece como unidade `19`, com UASG-pai `158366` e URL sem `unidade_gestora` para compatibilidade retroativa.
- `sync` usa a sessao SUAP cifrada no backend. `sync-html` recebe somente o HTML capturado da URL canonica do Plano 8 e nao exige `suap_connections` nem novo login SUAP.
- O HTML enviado pela extensao e validado por host/caminho, tamanho maximo de 15 MB e parser com IDs estaveis; URLs arbitrarias e conteudo incompleto sao rejeitados.
- O parser captura a coluna oficial `Saldo disponível para empenho da atividade (R$)` e o snapshot/materialização preserva esse valor em `atividades.saldo_disponivel` para o drill-down do Dashboard.
- A primeira execucao fica em `preview`; depois da conferencia, `apply_suap_plan_snapshot` atualiza/inclui os registros e arquiva os ausentes sem exclusao fisica.
- O Campus nao depende da extensao. Quando a extensao e usada no popup, ela captura a aba SUAP atual e envia o HTML ao backend; na pagina Campus ela apenas dispara `siages:suap-plan-sync-request`.
- O popup mantem o `runId` da previa em `chrome.storage.local` e oferece a aplicacao explicita pelo mesmo endpoint, sem abrir uma aba do SIAGES.
- Para o lote, o popup/card mantém o `batchId`, processa até quatro unidades por chamada, continua automaticamente enquanto o status for `running`, mostra o resultado por unidade (incluindo `failedUnits` com sigla, nome, unidade SUAP e motivo de cada falha) e usa `apply-batch` somente após a prévia. Quando houver falhas, `sync-all` aceita `retryFailed: true` (com `batchId` e fila opcional `unitCodes`, avançando via `remainingRetryUnits`) para refazer apenas as unidades que falharam no mesmo lote, sem reprocessar as que já concluíram. A aplicação de cada unidade continua isolada pela dupla `suap_unit_code` + `campus_uasg`; uma falha pode gerar status parcial sem apagar dados dos demais campi.
- Quando o lote é solicitado diretamente em uma aba SUAP já autenticada, a extensão tenta primeiro a conexão existente; se o backend pedir reautenticação, lê o cookie `sessionid` via permissão `cookies`, chama `connect-cookie` e repete o lote. O cookie não é exibido em logs.

## 13. Assistente Gerencial - Pesquisa de Preços Textual e Auditoria de Editais (IN 65/2021)

> Atualização v2 de 07/09/2026: a especificação vigente está em [Pesquisa de preços: precisão e recuperação](../ops/PRECOS_PRECISAO.md). A recuperação usa RRF local e resultados homologados por item no PNCP. A análise de descrições é distinguida da leitura efetiva de PDFs. Não há fallback entre modelos de embedding, aprovação automática por falha da IA nem certificação de conformidade. As descrições de auditoria e desempenho abaixo documentam o fluxo anterior.

- Endpoint: `POST /functions/v1/assistente-gerencial`
- Busca Textual Direta no PNCP: `GET https://pncp.gov.br/api/search/?q={termo}&tipos_documento=edital` utilizando cabeçalhos de navegador (`User-Agent`, `Origin: https://pncp.gov.br`, `Referer: https://pncp.gov.br/app/editais`) para evitar bloqueios WAF (`ECONNRESET`).
- Recuperação de Documentos Oficiais: para cada contratação retornada, consulta `/arquivos` no PNCP para localizar PDFs de Edital, Termo de Referência ou Aviso de Dispensa com link de download direto.
- Recuperação de Itens e Preços: consulta `/itens` da contratação no PNCP para obter preços homologados e especificações técnicas oficiais.
- Auditoria Semântica Rigorosa via Gemini (com fallback entre `gemini-2.5-flash`, `gemini-2.5-flash-lite` e `gemini-1.5-flash`):
  - Auditoria em Lote (Batch Auditing): todos os candidatos coletados para um item são submetidos e auditados conjuntamente em uma única chamada de IA (`auditCandidatesBatchWithGemini`), reduzindo em mais de 75% as chamadas externas, imunizando o sistema contra limites de RPM/rate-limiting e acelerando a resposta multi-item.
  - Fusão Contextual Item + Objeto do Edital: para evitar falsos negativos decorrentes de cadastros sucintos na linha da tabela de itens (ex: "NOTEBOOK DELL"), o sistema funde a denominação do item com o objeto detalhado da contratação e do edital antes de submeter ao auditor de IA.
  - Confronta a demanda do usuário com o texto do item licitado e do TR/Edital.
  - Se pertencer a categoria distinta (ex: equipamento médico para demanda de informática) ou for acessório desarmônico, classifica como `INCOMPATIVEL`, zera o score de similaridade e exclui obrigatoriamente o item da cesta de cálculo da mediana/média da IN 65/2021.
- Se compatível, gera parecer técnico fundamentado com trecho da especificação extraído do documento.
- Interface e Transparência: componente `PriceResearchChatCard` exibe itens aprovados e desconsiderados com distinção visual explícita (riscado e badge vermelho para incompatíveis), e modal de inspeção com parecer da IA e botão para abrir o PDF do Edital/TR.
## 14. GovFlow Core SDK & MCP Tools (Inteligência Orçamentária e Contratual)

Camada determinística de domínio e ferramentas agênticas baseadas no Model Context Protocol (MCP) para conciliação trilateral e auditoria de despesas:

- **Localização dos Módulos**: `src/sdk/`
  - `orcamento.ts`: KPIs consolidados de execução (`getPainelExecucao`), raio-X do PTRES (`getPtresResumo`), detalhamento de atividades e agrupamento por dimensões/naturezas de despesa.
  - `empenhos.ts`: ficha cadastral/financeira de NEs (`getEmpenhoDetalhado`), pesquisa multifacetada de empenhos, consolidação de Restos a Pagar (`getRapPosicaoConsolidada`) e detecção de empenhos paralisados.
  - `descentralizacoes.ts`: extrato analítico de Notas de Crédito (`getExtratoNotasCredito`), confronto com saldos contábeis oficiais do SIAFI e identificação de créditos livres não empenhados.
  - `contratos.ts`: ficha do contrato com situações derivadas e aditivos (`getFichaContrato`), histórico de termos aditivos, empenhos vinculados, faturas e projeção financeira até o fim do exercício com detecção de insuficiência de saldo.
  - `conciliacao.ts`: conciliação trilateral forense (`conciliarPtresCompleto`), cruzamento contrato x orçamento (`conciliarContratoComOrcamento`), rastreabilidade da despesa ponta a ponta (`rastrearTrilhaDespesa`) e varredura preventiva (`auditarSaudeOrcamentariaCampus`).
  - `mcp/tools.ts`: definições com JSON Schema das ferramentas agênticas (`conciliar_saldo_ptres`, `consultar_painel_orcamentario`, `consultar_ficha_empenho`, `pesquisar_empenhos`, `consultar_extrato_descentralizacoes`, `consultar_ficha_contrato`, `projetar_necessidade_contrato`, `conciliar_contrato_orcamento`, `rastrear_trilha_despesa`, `auditar_inconsistencias_orcamentarias`) e despachante universal `dispatchMcpTool`.
- **Integração com Assistente Gerencial**: a Edge Function `assistente-gerencial` identifica menções a códigos de PTRES (ex: `231798`), executa a conciliação trilateral direta de dados do banco e fundamenta o diagnóstico do Gemini, eliminando alucinações sobre supostos déficits orçamentários quando se trata de mero descompasso com o cadastro de atividades no SUAP.

## 15. Servidor MCP do SIAGES (Edge Function `mcp`)

Servidor MCP remoto e somente leitura para assistentes de IA, com login OAuth do Supabase Auth (conectores do Claude e do ChatGPT, consentimento em `/oauth/consentimento`) ou token pessoal (`siages_mcp_...`) e leitura pela RLS do próprio usuário. Tools de licitações (PNCP), atas de registro de preços e resumo orçamentário do campus ativo. Contrato, autenticação e como conectar: [MCP_SERVER.md](MCP_SERVER.md). Não confundir com o catálogo `src/sdk/mcp/tools.ts` (item 14), usado pelo frontend e ainda não exposto pelo servidor.

## sync-suap-rds

`POST /functions/v1/sync-suap-rds`: ações `units`, `sync-extension`, `sync-html`, `status`, `apply`, `apply-partial`, `discard`, `revert`, `revert-partial` e `sync` (compatibilidade backend), com JWT SIAGES validado internamente e permissão superadmin. A extensão captura na aba SUAP autenticada; o backend determina a próxima URL (e anuncia até 10 páginas seguintes em `prefetchUrls`, para leitura paralela), aceita `sync-html` com uma página ou com `pages` (até 6, processadas em ordem, `consumedPages` na resposta), prioriza RDs novas em relação à base (`priorityTotal`/`priorityPublished`), valida HTML, campus e cursor e publica automaticamente os snapshots validados durante a coleta. O parser normaliza cabeçalhos de cadastro do inventário e datas locais/ISO no payload, expostos pela view como `suap_rd_movimentacoes.data_cadastro`; o horário de captura permanece separado. A conferência completa reconcilia toda a unidade. O lote da extensão percorre as 44 unidades, com aplicação por unidade e suporte de reversão parcial. A coleta por HTML dispensa `suap_connections`. Contrato, tipos e prévia: [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).

O parser aceita, sem linhas de empenho, somente RDs canceladas em que o detalhe SUAP exiba explicitamente “Nenhuma natureza de despesa cadastrada”. Outros detalhes sem tabela permanecem erro para proteger a cobertura da conferência. Para dotações provisórias canceladas, também lê o valor sob o rótulo “Valor provisório”.

Desde a 1.9.57, `forceFull` booleano opcional no início dispensa a última aplicação completa do mesmo usuário/órgão/campus/unidade. Respostas incluem `syncMode`, `reusedDetails`, `refreshedDetails`, `reusedActivities` e `canceledReuseMaxAgeDays`. Concluídas são reaproveitadas sem expiração; pendentes são relidas. `processed` soma detalhes reaproveitados e relidos. Prévia pronta ou coleta incremental em andamento exige aplicação/descarte antes de mudar para coleta completa (409); retomadas preservam o modo.

O coletor aceita transições de pendentes durante o detalhe e reconfere mudanças posteriores antes de liberar a prévia, com limite de três rodadas e preservação dos cursores legados. `suapRdService.captureStatus` lê somente metadados das execuções via Supabase autenticado/RLS, com filtros de órgão/campus/unidade; informa coleta/aplicação nas telas sem acionar o endpoint nem carregar snapshots.

## 16. Documentação Mensal IMR (Portal do Fornecedor e Notificações)

### Edge Function `fornecedor-imr-portal`

- Endpoint: `POST /functions/v1/fornecedor-imr-portal` (`verify_jwt = false`; acesso por login OAuth SUAP autorizado por CPF/matrícula em `imr_contratos.fornecedor_cpfs_autorizados` com `supplierSession` HMAC de 8h, ou por token revogável de 256 bits via SHA-256 + `portalSession` HMAC de 8h após confirmação do CNPJ).
- Ações: `suap_login`, `list_my_competencias`, `get_portal`, `verify_access`, `create_upload_url`, `confirm_upload` (validação de assinatura mágica via `Range` no Storage), `get_download_url`, `mark_sent_in_other` (fornecedor indica que o documento de um item está no arquivo de outro item que já tem arquivo; `enviadoEmDocumentoId: null` desfaz e restaura `anexar_no_suap` do item padrão) e `finalize_submission` (gera protocolo `IMR-AAAAMM-XXXXXX`; exige todos os itens enviados e a mensagem de erro lista os títulos faltantes).
- Chamador: `src/services/imrPortalFornecedorService.ts` (`/portal-fornecedor`, `/portal-fornecedor/imr/competencia/:competenciaId`, `/portal-fornecedor/imr/:token` e `/suap-callback` para `state = imr-fornecedor:*`).

### Edge Function `imr-notificar-fornecedor`

- Endpoint: `POST /functions/v1/imr-notificar-fornecedor` (`verify_jwt = false`; valida JWT do fiscal via `auth.getUser` e confirma acesso RLS à competência).
- Uso: dispara e-mail transacional via Resend (`RESEND_API_KEY`, `EMAIL_FROM`) com convite de entrega ou lista de pendências rejeitadas e grava evento `notificacao_email` em `imr_documento_eventos`.
- Chamador: `src/services/imrDocumentacaoService.ts` (`ImrLinkFornecedorDialog`).

### Storage `imr-fornecedor-docs` e Fila SUAP (extensão `1.9.117`)

- Bucket privado `imr-fornecedor-docs` (40 MB; PDF, XLSX, XLS, CSV, ODS), sem policies `anon`; arquivos originais e PDFs convertidos de planilhas ficam retidos para auditoria.
- Bolsas (1.9.143): a aba Financeiro de `/bolsas/projeto/:projetoId` cria a fila em `bolsa_suap_upload_batches` e dispara `siages:bolsa-start-suap-upload`. `bolsa-upload-bridge.js` reaproveita o fluxo IMR (mesmas mensagens `imr-*` da tela de upload, com `queueKind: 'bolsa'`), baixa de `/storage/v1/object/authenticated/bolsas-docs/...` e grava `bolsa_competencia_documentos.anexado_suap_em`.
- A página `/imr-documentacao/:competenciaId` cria o lote em `imr_suap_upload_batches` e dispara `siages:imr-start-suap-upload` (ouvido por `siages-portal-sync.js`). A extensão (`imr-upload-bridge.js`, `background.js`, `upload-document.js`, `command-palette.js`) faz claim condicional (`opened_at IS NULL`), baixa os arquivos via `/storage/v1/object/authenticated/imr-fornecedor-docs/...`, preenche `Tipo de Conferência`, `Tipo`, `Assunto` e `Arquivo` (via `DataTransfer`) em `documento_upload/<suapId>/`, oferece barra de fila (`#siages-imr-queue-bar`) com Pular/Pausar/Cancelar e, na Etapa 2 (`Assinar Documento`), foca a senha sem jamais lê-la ou preenchê-la.

## BrasilAPI — CNPJ (Receita Federal)

- Endpoint: `GET https://brasilapi.com.br/api/cnpj/v1/{cnpj}` (14 dígitos), público, sem chave, chamado direto do navegador.
- Consumidores: [supplierCompliance.ts](../../src/services/supplierCompliance.ts) (razão social, município e UF no cadastro de fornecedores) e [minutasAtaRegistroPrecos.ts](../../src/services/minutasAtaRegistroPrecos.ts) (`consultarCadastroCnpj`: endereço, contatos, situação cadastral e representante sugerido pelo QSA nas minutas de ARP) e [minutasContrato.ts](../../src/services/minutasContrato.ts) (mesma consulta para as variáveis da minuta de contrato) e [campiCadastro.ts](../../src/services/campiCadastro.ts) (`atualizarCampiPelaReceita`: filiais 0001–0030 do IFRN, nome fantasia e endereço para `campi_cadastro`; uma consulta por vez, timeout de 10 s).
- Campos usados: `descricao_tipo_de_logradouro`, `logradouro`, `numero`, `complemento`, `bairro`, `municipio`, `uf`, `cep`, `ddd_telefone_1/2`, `email`, `descricao_situacao_cadastral`, `qsa[].nome_socio`, `qsa[].qualificacao_socio`.
- Falhas: nas minutas a consulta é best-effort (timeout de 8 s); erro ou 404 deixa os campos para preenchimento manual. Os dados são da Receita, não do SICAF.
