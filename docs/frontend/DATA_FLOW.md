# DATA_FLOW

Paleta `Ctrl+K` no Google e em páginas com PDF embutido (SUAP): `command-palette.js` usa `setElementHtml` compatível com Trusted Types CSP, captura `Ctrl+K` na `window` e em `all_frames` (com forwarder nos frames filhos e deduplicação no topo), guarda de foco para retirar o foco preso em `<embed>`/`<object>`/`<iframe>` de PDF sem depender de clique externo e comando `open-command-palette` no `background.js` com injeção sob demanda e fallback `#siagesOpenPalette=1` na Nova Guia. Detalhes: [SUAP_COMMAND_PALETTE](../integrations/SUAP_COMMAND_PALETTE.md).

Extensão 1.9.92, lista de credores automática: em processo de bolsa, `process-document.js` passa `tipoProcesso` e o `Assunto` lidos dos `dt`/`dd` dos dados gerais. O iframe `/suap-extensao/processo-info` então segue estes passos:
1. pede os documentos (`siages:suap-lc-documents-request`);
2. a extensão responde com o texto dos documentos eletrônicos e o PDF dos anexados (`siages:suap-lc-documents-result`);
3. `runSuapLcAutoBuild` extrai os alunos por script e chama a IA `extrair-bolsistas-documento` só se o script falhar;
4. cruza com `lc_credores` e salva em `lc_saved_lists` (`suap_id`, `origin = 'extensao'`);
5. publica `siages:suap-lc-status` para o card do painel.
Se já há lista do processo, ela é mantida. `siages:suap-lc-rebuild` remonta. O link do card abre `/lc?lista=<id>`, que abre a grade direto e remove o parâmetro da URL. Contrato: [LC](../data-import/LC.md#montagem-automática-pela-extensão-processos-de-bolsa-1992) e [API_CATALOG](../integrations/API_CATALOG.md).

Extensão 1.9.91: `Ctrl+K → Preencher dedução DOB035` abre uma entrada local para valores conferidos. A ação identifica o processo e a situação no formulário SIAFI, e preenche apenas os campos comuns do item DOB035 aberto, sem confirmar ou registrar; opção local lê valor explicitamente rotulado em trecho colado pelo usuário. Detalhes e limites: [SIAFI_DEDUCOES_MAPEAMENTO](../integrations/SIAFI_DEDUCOES_MAPEAMENTO.md).

Extensão 1.9.131: no painel do processo, o bloco "Documento e pagamento" avisa quando fornecedor, nota, valor e empenho vieram do Contratos.gov.br (`dados_completos.contratos_instrumento_cobranca`), com as divergências em relação à leitura do PDF e o número de nota corrigido pela chave de acesso.

Extensão 1.9.130: menu da conta do popup ganha "Chave do Gemini (IA)" para cadastrar, trocar e apagar a chave própria do Gemini, com as mesmas RPCs do site. Detalhes em [Chave do Gemini (IA)](#chave-do-gemini-ia).

Extensão 1.9.129: `solrecfin` guarda as capturas em `chrome.storage.local` por 13 meses e ganha o botão **Relatório mensal**, uma tela no mesmo diálogo com as liquidações do mês (uma linha por NP/RP, processo, credor, empenho, código/fonte e valor), totais por código e fonte e download CSV. **Limpar acumulado de hoje** só esconde do resumo diário (`cleared: true`). Sem backend. Detalhes em [SUAP_COMMAND_PALETTE](../integrations/SUAP_COMMAND_PALETTE.md#relatório-mensal-de-liquidações-solrecfin).

Extensão 1.9.78: as linhas de código/fonte de `solrecfin` expandem/recolhem o detalhamento ao clicar em qualquer célula. O botão nativo integrado ao código oferece Enter/Espaço e indica o estado na seta, sem coluna de ações. O detalhamento filtra as mesmas entradas locais por dia, código e fonte usadas na agregação. Cada captura mostra documento, empenho, PTRES, horário de Brasília e valor, com subtotal. Capturas repetidas permanecem separadas; registros legados sem identificação usam indicação explícita. Expansão e recolhimento são locais, sem novas consultas. Contrato: [paleta global](../integrations/SUAP_COMMAND_PALETTE.md).

Extensão 1.9.75: `solrecfin` consulta o acumulado diário e histórico de sete dias em `chrome.storage.local` de qualquer página compatível, sem exigir DH ou login SIAGES. No SIAGES, a ponte observa somente o comando exato no input da paleta nativa e encaminha ao diálogo local após fechar o original; consultas nativas e Ctrl+K permanecem disponíveis. A coleta continua restrita ao SIAFI. Operação: [paleta global](../integrations/SUAP_COMMAND_PALETTE.md).

Conferência SIAFI 1.9.72: detalhes SUAP exibem `SiafiLiquidacaoPanel`, consumindo jobs e revisões por processo via `siafiLiquidacaoService`. Captura JSON é selecionada/contextual; backend resolve processo/PDFs/listas com JWT/RLS. Checklist prioriza divergências, registra revisão sem mudar parecer e conserva histórico. Na extensão, o evento de captura também alimenta o acumulador local do comando `solrecfin`, agrupado por código EXE/RAP e fonte. Fluxo, limites e contrato: [SIAFI_CHECKLIST](../integrations/SIAFI_CHECKLIST.md).

## Comprovantes SIAFI (extensão 1.9.70)

Paleta Ctrl+K → comando `print` → API do coletor no mundo isolado → abas/situações e pré-docs preenchidos no DOM SIAFI → worker de screenshots da aba ativa → PDF sem capa e JSON locais para download explícito em diálogo temporário. O diálogo é criado somente sob comando, oculta-se nos screenshots e permanece fechado após AJAX quando dispensado. Campos/tabelas e referências de páginas preservam a origem. Janelas fixas dos pré-docs são deslocadas por trecho durante a captura e restauradas ao final. Abrir a paleta no SIAFI e digitar `print` não consulta APIs SIAGES. Sem gravação no Supabase ou análise LLM. Contrato: [SIAFI_EVIDENCE](../integrations/SIAFI_EVIDENCE.md).

Este documento resume como os dados chegam ao frontend e circulam pelas paginas.

## Camada 1: rotas

As rotas sao lazy-loaded em [App.tsx](../../src/App.tsx).

Cada rota cai em uma pagina em `src/pages`.

Os limites `Suspense` usam `RouteLoadingFallback` em vez de fallback vazio. Rotas publicas exibem o carregamento em tela cheia; rotas dentro do `Layout` preservam o shell e mostram o feedback somente na area de conteudo.

As paginas usam `lazyWithReload` ([chunkReload.ts](../../src/lib/chunkReload.ts)) no lugar de `React.lazy`. A cada deploy os arquivos JS antigos deixam de existir; uma aba aberta antes do deploy, ao abrir outra tela, recebia erro de importacao e so voltava com refresh. Agora a pagina recarrega sozinha uma vez (protecao de 30 s em `sessionStorage` contra laco), e o evento `vite:preloadError` faz o mesmo em `main.tsx`, sem `preventDefault()` (com ele o Vite engole o erro, o `import()` resolve `undefined` e o aviso de erro piscava antes da recarga). Enquanto a recarga esta pedida, a tela fica no carregamento. Outros erros de tela caem no `RouteErrorBoundary`, que mantem menu e cabecalho e oferece **Recarregar pagina**; o erro e limpo ao trocar de rota.

A carga inicial nao deve puxar `xlsx` nem `pdfjs-dist`: o Assistente Gerencial (no `Layout`) e a ficha do contrato aberta pela busca (`CommandPalette`) sao carregados sob demanda, e os ajudantes CommonJS do Rollup ficam no `react-vendor` (`vite.config.ts`). Os arquivos em `/assets/` tem nome com hash e sao servidos com cache `immutable` (`vercel.json`).

## Camada 0: sessao e autenticacao

Antes das paginas protegidas ou autenticadas, o app passa por:

- [AuthContext.tsx](../../src/contexts/AuthContext.tsx)
- [ProtectedRoute.tsx](../../src/components/auth/ProtectedRoute.tsx)
- [Auth.tsx](../../src/pages/Auth.tsx)
- [supabase.ts](../../src/lib/supabase.ts)

### Campus ativo do usuário

`AuthContext` carrega `user_campus_preferences`, inicia em Currais Novos (`158366`) quando não há preferência e permite trocar a UASG pelo seletor das configurações. A mudança atualiza o estado, invalida as consultas em memória e inclui a UASG nas chaves de `useDataQueries`, Dashboard, Contratos, crédito disponível e histórico de RAP. O cabeçalho identifica o campus ativo.

Importações administrativas gravam o campus ativo em `data_import_runs` e exibem o campus de destino antes do upload. Um campus sem lote sincronizado mostra orientação explícita de indisponibilidade, sem reutilizar valores de outro campus.

Esse fluxo agora concentra:

- leitura inicial de sessao via `supabase.auth.getSession`
- sincronizacao de mudancas por `onAuthStateChange`
- login por e-mail e senha via `signInWithPassword`
- aceite de convite ou recuperacao de acesso na rota publica `/auth`
- definicao de senha inicial por `supabase.auth.updateUser`
- encerramento da sessao no cabecalho global do layout
- protecao de todas as rotas por um guard central antes do `Layout`
- derivacao local de permissoes de superadministrador pelo e-mail autenticado
- carregamento das permissoes de tela do usuario em `AuthContext`
- bloqueio de acesso direto por rota em `ProtectedRoute`
- filtro dos itens da sidebar pelo catalogo central de telas em `src/lib/appScreens.ts`

### Controle de usuarios

A tela `/controle-usuarios` e exclusiva do superadministrador. Ela usa a Edge Function `admin-users` para listar usuarios do Supabase Auth, criar usuarios com senha inicial definida pelo superadministrador, redefinir senha de usuarios existentes, excluir usuarios, enviar convites, criar grupos e gravar permissoes por tela.

O grupo inicial `Diretores` recebe acesso as telas de producao e nao recebe acesso ao controle de usuarios. Uploads e importacoes continuam dependentes de `isSuperAdmin`, portanto o grupo `Diretores` nao libera botoes de upload.

Usuarios autenticados podem trocar a propria senha pelo botao de chave no cabecalho global. Ao trocar a senha, o metadado `uses_default_password` e limpo no Supabase Auth para encerrar o aviso de senha padrao em contas antigas.

### Consentimento OAuth para assistentes de IA

A rota publica `/oauth/consentimento` (`src/pages/OAuthConsentimento.tsx`, fora do `ProtectedRoute`) atende o servidor OAuth 2.1 do Supabase Auth quando alguem conecta o SIAGES ao Claude, ao ChatGPT ou a outro cliente MCP. Sem sessao, redireciona para `/auth?next=...` e volta. Com `authorization_id`, chama `supabase.auth.oauth.getAuthorizationDetails`, mostra o aplicativo, os escopos e o host de retorno (aviso para `localhost`) e decide com `approveAuthorization`/`denyAuthorization` (`skipBrowserRedirect`), seguindo so para URLs http(s) (`src/lib/oauthConsent.ts`). Sem `authorization_id`, lista as conexoes com `listGrants` e revoga com `revokeGrant`. Servidor MCP: [MCP_SERVER](../integrations/MCP_SERVER.md).

### Controle de orgaos e identificacao no layout

A tela `/controle-orgaos` usa a mesma Edge Function `admin-users` para cadastrar orgaos, habilitar modulos por orgao e vincular usuarios em `org_users`.

O `AuthContext` carrega o orgao primario do usuario autenticado via `fetchUserAccess`. O chip institucional no menu de perfil do usuario em `Layout.tsx` exibe `userOrg.name`, inclusive para superadministrador; quando nao houver vinculo cadastrado, exibe estado neutro de orgao nao vinculado em vez de assumir um campus fixo. O topo da sidebar mantem altura padronizada (`h-14`) alinhada a linha horizontal do header principal.

Permissoes de modulo podem incluir subpaginas funcionais derivadas pelo catalogo `appScreens`. Autorizar `pesquisa-precos` tambem libera `cadastro-fornecedores` e `pesquisa-precos-ead`; essa expansao e aplicada tanto nas permissoes de grupo quanto nas permissoes do orgao, para que paginas filhas operacionais nao exijam marcacao separada no controle de orgaos.

O cadastro de fornecedores do modulo Pesquisa de Precos usa `suppliers` e `supplier_certificates` com isolamento por `org_id`. Fornecedores cadastrados por um orgao nao devem aparecer para outro orgao; registros legados anteriores ao isolamento ficam associados ao orgao padrao `ifrn-cn`.

## Camada 2: origem do dado

### Disponibilidade das leituras centrais

`useDataQueries` preserva os últimos resultados em memória quando uma atualização falha e expõe `dataError`, `hasInitialDataError` e `isRefreshing` pelo `DataContext`. `DataAvailabilityBoundary`, no Layout, avisa que os dados estão indisponíveis e oferece tentativa manual. Quando a primeira leitura falha, as páginas centrais de orçamento/contratos não mostram indicadores ou tabelas vazias como se fossem um resultado válido; páginas de recuperação/importação continuam acessíveis. Com resultado anterior, ele permanece visível com aviso de possível desatualização. O cache mantém o recorte de campus/unidade e não persiste dados entre sessões. O `refreshData` resolve antes de o novo `dataError` aparecer no contexto (o estado da consulta é publicado no tick seguinte); quem depende do aviso logo após a atualização, como os testes, deve esperar por ele (`waitFor`).

Essas sete consultas usam cache fresco por 60 segundos, sem repetição automática após falha nem atualização ao focar a janela. Timeout, indisponibilidade de conexão/pool ou HTTP 5xx não acionam uma segunda leitura REST ao mesmo backend. Resultado vazio bem-sucedido é aceito sem consulta duplicada. O fallback de compatibilidade restante usa o JWT da sessão ativa e limita o fetch a 15 segundos. A paleta nativa só carrega a busca de contratos (`getContratosApi`, `getEmpenhosApi`, `getHistoricosApi`, `getFaturasApi` e `getLastSyncRun`) quando aberta, consolidando a execução por contrato via `src/utils/contractExecutionSummary.ts` (mesma regra de `/contratos`) e abrindo o dossiê completo com 5 abas em `ContratoApiDetailsSheet`. Diagnóstico e recuperação: [SUPABASE_RECOVERY](../ops/SUPABASE_RECOVERY.md).

O frontend hoje usa tres padroes principais:

### Padrao A: DataContext

Usado para os dados mais centrais do sistema:

- atividades
- empenhos
- descentralizacoes
- descentralizacoes_conta_saldos
- contratos
- contratos_empenhos
- creditos_disponiveis

Arquivos:

- [DataContext.tsx](../../src/contexts/DataContext.tsx)
- [useDataQueries.ts](../../src/contexts/useDataQueries.ts)
- [useCrudMutations.ts](../../src/contexts/useCrudMutations.ts)

Paginas que dependem fortemente disso:

- [Dashboard.tsx](../../src/pages/Dashboard.tsx)
- [Atividades.tsx](../../src/pages/Atividades.tsx)
- [Empenhos.tsx](../../src/pages/Empenhos.tsx)
- [Descentralizacoes.tsx](../../src/pages/Descentralizacoes.tsx)

Consulta dedicada com React Query:

- [CreditoDisponivel.tsx](../../src/pages/CreditoDisponivel.tsx) consulta o snapshot mais recente em `creditos_disponiveis_detalhes`, com filtro e paginacao por PI; seu upload atualiza tambem o agregado `creditos_disponiveis`. A tela de Empenhos nao apresenta mais cards nem importacao de credito disponivel. Ao clicar em qualquer linha do relatório, o modal `CreditoDisponivelMovimentacoesModal` abre diretamente na aba de empenhos do ano corrente (desconsiderando RAPs/anos anteriores e ordenando do mais recente para o mais antigo).

Exportacao de empenhos:

- `/empenhos` possui o botao `Exportar Excel` no painel da tabela. Ele gera um `.xlsx` (via `src/lib/empenhosExport.ts`) com **todos** os empenhos da aba ativa (Execucao ou Restos a Pagar) que passaram pelos filtros atuais (busca, status, dimensao, componente, origem, PI, periodo e favoritos), independentemente de paginacao ou agrupamento. As colunas de valores seguem os mesmos calculos da tabela (Execucao: Empenhado/Liquidado/Pago/A Liquidar; RAP: Inscrito-Reinscrito/Pago no Ano/Saldo Atual). Exportacao e 100% client-side; nao ha alteracao de schema, API ou Edge Function.

Observacao:

- a pagina [Atividades.tsx](../../src/pages/Atividades.tsx) agora atende a rota `/planejamento/:scope`
- as visoes `campus`, `sistemico` e `emendas-parlamentares` filtram a tabela `atividades` pelo campo `tipo_atividade`
- cadastro manual e importacao JSON na pagina de planejamento persistem o `tipo_atividade` correspondente a aba atual
- o modal [EmpenhoDialog.tsx](../../src/components/modals/EmpenhoDialog.tsx) exibe a secao de liquidações da API publica do Comprasnet via `contratosApiService.getLiquidacoesPublicasPorEmpenho`
- as liquidações do modal vêm do banco: `contratosLiquidacoes.ts` consulta `contratos_api_fatura_empenhos` (com `contratos_api_faturas`, `contratos_api_empenhos` e `contratos_api` embutidos) pelo número da NE e mantém só as linhas da UG do campus exibido. Não há chamada à API pública nem Edge Function nesse fluxo.

- o mesmo modal consulta `transparenciaService.getItensEmpenhoPortal` para ler `portal_transparencia_empenho_itens_cache*` e exibir somente descricao e subelemento dos subitens. Quando o cache esta ausente, vazio ou em erro, o service pede `returnRows: true` a Edge Function `refresh-portal-transparencia-itens-cache` e usa consulta direta pelo browser como fallback; quando o cache vencido possui linhas, elas continuam visiveis enquanto a atualizacao ocorre em background. O service retorna `valorAtual` e historico do item para uso posterior, e a UI carrega o saldo detalhado separadamente.
- no [Dashboard.tsx](../../src/pages/Dashboard.tsx), a tabela "Detalhamento por Origem" da aba Exercício Corrente permite drill-down via `DashboardOrigemAtividadesModal.tsx`, exibindo as atividades planejadas daquela origem com o saldo oficial `saldo_disponivel` do Plano 8 do SUAP (`saldo > 0`) e o empenhado da atividade derivado dele (`valor_total - saldo_disponivel`; sem saldo SUAP, usa a soma dos empenhos identificados), além do empenhado total da origem no SIAFI, correlacionando empenhos SIAFI às atividades por vínculos diretos, processos, siglas e termos-chave via `atividadeEmpenhoMatching.ts` (os empenhos correlacionados ficam acessíveis pelo contador de empenhos de cada atividade, que abre o `EmpenhoDialog.tsx` em modo leitura), com busca textual e abertura de `AtividadeDialog.tsx` para edição direta sincronizada com `refreshData`.
- a tabela "Detalhamento por origem" e o modal da origem usam o mesmo cálculo (`src/utils/origemSaldo.ts`) e mostram dois saldos lado a lado: **A empenhar** = planejado − empenhos do exercício no SIAFI (não cancelados) e **Livre no SUAP** = soma do `saldo_disponivel` das atividades no Plano de Ação do SUAP (vazio quando falta esse saldo em alguma atividade com valor planejado). No celular, a lista compacta da tabela mostra só o **A empenhar**; o **Livre no SUAP** fica na coluna do desktop e no modal. O SUAP já desconta requisições (RDs) ainda sem empenho, como as "Aguardando emissão do CDO", então a diferença entre os dois é o valor em requisição; o modal exibe essa diferença no card **Requisições em andamento** do resumo. No modal, o resumo do topo traz os totais da origem inteira (iguais à linha da tabela), as linhas mostram o consumido e o livre de cada atividade no SUAP, e o rodapé soma as atividades exibidas pelo filtro "Com saldo / Todas" e pela busca; no celular o modal ocupa a tela e as atividades viram cartões. Observação: os empenhos não têm unidade SUAP, então com o filtro de unidade o empenhado SIAFI continua sendo o do campus.
- no [Dashboard.tsx](../../src/pages/Dashboard.tsx), a aba Orçamento mostra, logo abaixo de "Detalhamento por origem", o painel **RAP por origem de recurso** (`DashboardRapOrigemPanel.tsx`), alimentado pelo mesmo `dadosRapPorOrigem` e `empenhosRap` da aba RAP, com o mesmo modal de empenhos. No celular, as duas tabelas por origem são exibidas como listas compactas (`DashboardOrigemMobileList.tsx`).
- no [Dashboard.tsx](../../src/pages/Dashboard.tsx), o PTRES `230446` (PNAE/recurso externo) é excluído do card **Descentralizado** e dos indicadores de **Empenhado**, **Liquidado** e **Pago**, incluindo percentuais e velocímetros, mesmo com filtro explícito dessa origem. Seus empenhos permanecem na tabela **Detalhamento por origem** e no modal de detalhes.
- no [Dashboard.tsx](../../src/pages/Dashboard.tsx), o card **Liquidado/Descentralizado** resolve o numerador por empenho tentando primeiro as liquidações vinculadas de `documentos_habeis`; sem esse detalhe, preserva o valor oficial de `empenhos`, usa a API pública de contratos como fallback e, por fim, o valor legado. O `refreshData` também invalida essas consultas auxiliares após importações para que o gauge e a evolução mensal reflitam a mesma atualização. Essas consultas são feitas em lote para todas as NEs da tela: `transparenciaService.getLiquidacoesPorEmpenhos` lê `documentos_habeis` em lotes de 40 NEs (`or(ilike…)`) e `contratosApiService.getLiquidacoesPublicasPorEmpenhos` lê `contratos_api_fatura_empenhos` com `in(...)` em lotes de 100 NEs, em vez de consultas por NE. Ambas usam `staleTime` de 15 min e não refazem a busca ao focar a janela, para não consumir Disk IO do Supabase com o Dashboard aberto.
- no [Dashboard.tsx](../../src/pages/Dashboard.tsx), a aba Orçamento mostra o painel **Gasto mensal por contrato** (`DashboardContractSpendPanel.tsx`), que lê contratos ativos do campus (`getContratosApi`), faturas emitidas no período do filtro (`getFaturasApi`, mesmas chaves de cache da aba Contratos) e os favoritos do usuário (`user_favorites`, tanto `contrato_api` quanto `contrato` local casado pelo número) e permite favoritar ou remover favoritos diretamente no painel (pela estrela de cada item da legenda e pelo modal **Favoritar contratos**), preferindo o registro local `contrato` quando houver correspondência pelo número normalizado ou `contrato_api` caso contrário, em paridade com `/contratos`. A agregação fica em `src/utils/contractSpendChart.ts`: soma por contrato e mês (valor líquido, com fallback para o bruto), agrupa as faturas mensais detalhadas em `invoicesByMonth` (com nome/tipo do instrumento, processo, empenhos de `dados_empenho`, datas e observações já presentes no retorno de `getFaturasApi`, sem novas consultas) para alimentar o tooltip e o modal `DashboardContractSpendDetailDialog.tsx`, exibe 5 contratos em destaque pelo critério escolhido (5 maiores ou favoritos) e o resto em "Outros". Em "5 maiores" só entram contratos recorrentes (fatura em 3 ou mais meses e nenhum mês com mais de 60% do total do contrato); repasses pontuais, como os da fundação de apoio, vão para "Outros" e o painel avisa quantos ficaram de fora. O mês corrente sem fatura não é desenhado. "Ver todos" abre `/contratos` ou `/contratos?visao=favorites`, que já entra com a visão correspondente.
- `contratosApiService.getFaturasApi` consulta em lotes de 100 contratos e pagina cada lote de 1000 em 1000 linhas (`fetchAllSupabasePages`). Antes, campi com mais de 100 contratos (Reitoria, Natal Central) buscavam todas as faturas sem filtro de contrato e o PostgREST cortava a resposta em 1000 linhas sem erro.
- no [Dashboard.tsx](../../src/pages/Dashboard.tsx), o painel de filtros lateral (`DashboardFiltersSheet.tsx`) disponibiliza como primeiro critério a **Origem de Recurso**, seguido pelo **Plano Interno (PI)** (em substituição ao filtro de dimensão) e pelo intervalo de datas. No celular, o botão que abre esse painel fica na mesma linha das abas Orçamento / RAP / Contratos; abaixo de 400px de largura ele mostra só o ícone e o contador de filtros ativos. O filtro de Plano Interno aplica correspondência flexível via `planoInternoFilters.ts`, cobrindo códigos SIAFI de 11 caracteres, descrições compostas do SUAP e variações alfanuméricas em atividades planejadas, empenhos e descentralizações.

### Padrao B: pagina + service proprio

Usado quando a pagina tem pipeline proprio de importacao ou consulta:

- [Financeiro.tsx](../../src/pages/Financeiro.tsx)
- [LC.tsx](../../src/pages/LC.tsx)
- [RetencoesFdReinfDesign.tsx](../../src/pages/RetencoesFdReinfDesign.tsx)
- [LiquidacoesPagamentos.tsx](../../src/pages/LiquidacoesPagamentos.tsx)
- [RastreabilidadePFs/index.tsx](../../src/pages/RastreabilidadePFs/index.tsx)
- [EnergiaCampus.tsx](../../src/pages/energia/EnergiaCampus.tsx)
- [RequisicaoCompra.tsx](../../src/pages/RequisicaoCompra.tsx)

Na tela `/lc`, a grade e a comparação continuam locais até o usuário salvar uma lista. O `lcSavedListsService.ts` persiste o snapshot no Supabase (`lc_saved_lists`); as policies RLS filtram automaticamente pelo órgão do usuário, de modo que colegas do mesmo órgão visualizam e reabrem as listas compartilhadas. O espelho em `localStorage` só é usado quando a consulta ou a gravação remota falha.

### Padrao C: pagina + Edge Function ou API externa

Usado em modulos com IA ou integracoes externas:

- [AIAssistantWidget.tsx](../../src/components/ai/AIAssistantWidget.tsx)
- [ConsultorSessions.tsx](../../src/pages/ConsultorSessions.tsx)
- [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx)
- [Suap.tsx](../../src/pages/Suap.tsx)
- [Auth.tsx](../../src/pages/Auth.tsx)
- [EconomiaTempo.tsx](../../src/pages/EconomiaTempo.tsx)

## Camada 3: services

### Central de notificações

O `NotificationCenter` recebe empenhos e descentralizações do `DataContext` e consulta requisições de compra pelo service próprio. A lista une os três tipos, ordena pela data decrescente e só então seleciona os 20 eventos mais recentes, sem alternância ou prioridade por categoria/número do documento. Empenhos usam `dataEmpenho`, descentralizações usam `dataEmissao` e requisições enviadas ao fornecedor (`enviada_fornecedor`, `review`, `approved`) usam `updatedAt`. Se a data principal estiver ausente ou inválida, usa `createdAt`; sem data válida, o evento fica no final e mostra `-`. A data exibida acompanha a usada na ordenação. Datas iguais são desempatadas pelo identificador em ordem crescente, para manter estabilidade após recargas. Importar um documento antigo não o promove se a emissão for válida. Não há expiração por idade; o indicador de leitura e a persistência do último instante lido continuam usando a data efetiva.

Exceção para emissão provisória de empenhos SIAFI: os importadores de saldos cadastram `YYYY-01-01` quando não recebem a emissão. A central identifica esse padrão quando a data é 1º de janeiro do ano do número `YYYYNE...` e há `ultimaAtualizacaoSiafi`; nesse caso, usa `createdAt` para ordenar, exibir a data e determinar leitura. A última sincronização de saldo (`ultimaAtualizacaoSiafi`/`updatedAt`) não renova a notificação. Datas manuais sem marca SIAFI e outras datas de emissão permanecem prioritárias. Essa regra é local à central, sem alterar a data armazenada ou os importadores. Regressão real: `2026NE000099` a `2026NE000101` entraram em 09/10/2026 com emissão provisória `2026-01-01` e devem aparecer acima da NC de 08/10/2026.

Os services em [src/services](../../src/services) fazem:

- query em tabela ou view do Supabase
- upsert/importacao
- chamada de API externa
- chamada de Edge Function
- enriquecimento e mapeamento de dados
- normalizacao de labels exibidos no frontend, como `componente_funcional` sem prefixo numerico e atividades de Ensino sem prefixo `NN - COMPONENTE FUNCIONAL (PROEN):`

## Camada 4: fallback REST

Alguns services usam fallback para REST quando `supabase-js` falha ou retorna vazio:

- [atividades.ts](../../src/services/atividades.ts)
- [empenhos.ts](../../src/services/empenhos.ts)
- [descentralizacoes.ts](../../src/services/descentralizacoes.ts)
- [rastreabilidadePFs.ts](../../src/services/rastreabilidadePFs.ts)
- [suapProcessos.ts](../../src/services/suapProcessos.ts)

## Exemplos de fluxo

### SUAP Processos

`Layout` (menu do usuário) -> `SuapSyncPanel` / `suapScraperService` -> `suap-proxy` / `process-pdf` -> `processos` / `suap_processo_caixas` / `suap-pdfs`

Observacoes:

- a configuracao da integracao fica no menu do usuario, em `Configurar integração com o SUAP`; nela o usuario cadastra caixas adicionais e executa sincronizacoes manuais
- o fluxo e modular: o usuario pode sincronizar somente o inventario, baixar PDFs selecionados, executar somente a extracao por IA ou rodar o fluxo completo para processos escolhidos
- a extensao cria como padrao as caixas do usuario SUAP 304806 e do setor 857, se ainda nao existirem, e sincroniza somente as que estiverem habilitadas em `sync_automatica`, nos dias uteis as 07h, 10h, 13h e 15h. O service worker MV3 le as listagens por `suap-proxy`, atualiza inventario/vinculos e abre abas inativas para processos novos ou ainda pendentes de PDF/IA; o comando `Sincronizar processos agora` na paleta SUAP executa o mesmo fluxo. Chrome aberto, sessao SIAGES da extensao e sessao SUAP valida sao necessarios. Cada inventario reconcilia somente caixas lidas com sucesso, removendo vinculos ausentes em `suap_processo_caixas` sem apagar processos, PDFs ou historico
- antes da IA o frontend persiste apenas `suap_id`, `url`, `caixa` e `num_processo` quando o numero aparece na listagem do SUAP; a tabela continua exibindo os processos durante fila/processamento da IA, mas beneficiario, contrato, valores, dados bancarios, empenhos e retencoes ficam no detalhe aberto pelo ícone de olho e so aparecem depois de extraidos pela IA
- a tela /suap filtra visualmente apenas entre processos em andamento e concluidos; etapa operacional, PDF, atualizacao e metadados extraidos pela IA aparecem na propria linha do processo
- a tela permite gerar o `Despacho de Liquidacao` avulso pelo cabecalho, alem da geracao por processo ou em lote na tabela, sem sair de `/suap`; a fila da geracao fica em `sessionStorage` para sobreviver a atualizacoes acidentais da pagina
- o despacho avulso abre o formulario manual vazio e aceita numero de processo opcional: a minuta so cita `Processo n.` quando esse campo for informado
- nas paginas `processo/{id}` e `visualizar_processo/{id}` do SUAP, a extensao (1.9.171+, tema e tamanho adaptativo em 1.9.172+) injeta `Gerar documento` e incorpora `/suap-extensao/despacho` em `SuapExtensionFrameShell` (fora de `ProtectedRoute`, evitando redirecionamento para `/auth` quando o Storage Partitioning do navegador isola a sessao web no iframe); o modal abre compacto (`700 × 400 px`, ajustado automaticamente à altura real do conteúdo para evitar barra de rolagem) na escolha dos 4 documentos e nos estados de carregamento/aviso, expandindo automaticamente para `1240 × 920 px` (`siages:suap-dispatch-resize`) quando o usuario abre despacho, ata, contrato ou lista de verificacao (e voltando ao compacto ao trocar de documento). O modal acompanha o tema visual ativo no SUAP (`?theme=`, `suapTheme` no contexto e `siages:suap-dispatch-theme` para trocas em tempo real, aplicados via `applySuapThemeToDocument`), inclusive no editor do `SuapDocumentGeneratorDialog` (renderizado em modo embutido sem modal duplicado, sem barra superior — com o título "Despacho de Liquidação" na lateral esquerda, o botão de fechar na barra do editor e sem o botão "Outro documento", compactado para caber sem barra de rolagem; desde a 1.9.173, oferece **Editar** e **Novo** ao lado do seletor de modelo para personalizar qualquer finalidade padrão ou criar/excluir novos modelos de despacho com variáveis diretamente na tela, sincronizados via `siages:suap-dispatch-model-save` com `siages-user-preferences` e `siages-despacho-custom-models` na extensão e fallback em `localStorage` no `/suap` web). O iframe anuncia `siages:suap-dispatch-ready` e recebe por `postMessage` validado para `https://suap.ifrn.edu.br` o contexto do processo com `extensionSession` (`accessToken`, `expiresAt` e `campusUasg`, nunca `refreshToken`). Sem sessao web propria no iframe, `SuapExtensionDispatch` valida o JWT efemero com `authenticateExtensionAccessToken`, ativa o token apenas em memoria via `setExtensionAccessToken` (para `DataProvider`, consultas Supabase REST/RPC e Edge Functions filhas, limpo ao desmontar) e propaga usuario/campus em `ExtensionAuthOverlay`; sem sessao web nem token valido, exibe aviso para entrar pela extensao sem consultar dados. Processos existentes sao carregados por `suap_id` mesmo fora de caixas ativas e processos ausentes iniciam o formulario avulso com o numero ja preenchido; o despacho usa o campus vinculado (`campusUasg` da extensao, `fetchUserCampus` ou `userCampus.nome`) e, quando enviados, os textos de `despachoModelo` personalizados no popup da extensao (um modelo por finalidade, com variaveis como `{favorecido}` e `{valor}` trocadas pelos dados do processo; modelo nao personalizado mantem o texto atual)
- `/suap-extensao/despacho` gera tres documentos: **Despacho de liquidacao**, **Ata de registro de precos** e **Minuta de contrato**. Etapa de fluxo ou processo ja extraido pela IA abre direto no despacho (com **Gerar outro documento**); nos demais a tela pergunta qual documento. Ata e contrato nao usam IA nem dependem do espelho do processo: [GeradorPorPregao](../../src/components/suap/GeradorPorPregao.tsx) pede campus, numero e ano em campos separados (aceita colar `90006/2026` e mostra sempre `NNNNN/AAAA`), sugere o pregao cujo `processo` e o do SUAP e so gera depois que a pessoa confirma objeto, processo e campus. A busca (`buscarPregoesPorNumero`) tenta o numero exato e, sem ele, o equivalente com ou sem o 90000 do Compras.gov
- a ata do SUAP usa o mesmo modelo da AGU da tela de pregoes: `montarMinutasAta` preenche o `.docx`, [docxParaHtml](../../src/lib/docxParaHtml.ts) escreve a numeracao das clausulas (que no Word vem dos estilos) e o texto abre no [MinutaEditorDialog](../../src/components/licitacoes/MinutaEditorDialog.tsx), compartilhado com o contrato. **Baixar .docx** entrega o arquivo da AGU quando nada foi editado e, depois de editar, um `.docx` montado do texto. **Criar no SUAP** clona o documento modelo informado com `documentType: 'contrato'` (aceito pelas versoes ja instaladas da extensao); o ultimo ID fica no navegador, separado para ata e contrato
- **Lista de verificacao (IA)**, na mesma janela ([ListaVerificacaoPainel](../../src/components/suap/ListaVerificacaoPainel.tsx)): os itens saem do proprio `.docx` da AGU em `public/modelos/lista-verificacao-*.docx` (compras e servicos; servicos continuados com mao de obra). A pagina pede a extensao (1.9.170+) a relacao de documentos (`siages:suap-checklist-list-request`) e depois um documento por vez (`siages:suap-checklist-document-request`), le o PDF no navegador (OCR local em ate 40 paginas escaneadas) e envia so o texto para `gerar-lista-verificacao`. Listas de verificacao anteriores sao ignoradas
- a resposta da IA so vale depois de conferida em [listaVerificacao.ts](../../src/lib/listaVerificacao.ts): o trecho precisa existir no documento citado (a pagina errada e corrigida); senao o item vira **Conferir**. "N/A" sai apenas das exclusoes escritas no modelo da AGU, e o que nao foi achado fica `[Nao localizado]`, nunca "N/A". Registro de precos vem do PNCP quando o pregao do processo ja foi publicado e, antes disso, dos documentos; a pessoa pode corrigir na tela. O rascunho nao e gravado: vai para o `MinutaEditorDialog` (**Criar no SUAP** ou **Baixar .docx**)
- nas mesmas paginas de processo, a extensao tambem injeta um card SIAGES de empenhos do beneficiario e usa um iframe oculto em `/suap-extensao/processo-info`. O JWT autenticado no popup da extensao e entregue ao iframe somente por `postMessage` validado para `https://suap.ifrn.edu.br`; assim, o resumo nao depende de cookies de terceiros no iframe. A sessao privada fica em `chrome.storage.local` e o service worker a renova em segundo plano antes do vencimento; falhas temporarias de rede ou HTTP 429/5xx preservam a sessao. Revogacao confirmada pelo Auth (incluindo o campo REST error_code desde a 1.9.76) ou a acao Sair encerram a sessao local; o usuario deve entrar novamente pelo popup quando a renovacao for recusada definitivamente. Respostas 400/401 do endpoint de senha sao tratadas como credenciais invalidas; se o content script tiver sido invalidado por uma atualizacao da extensao, a tela orienta recarregar a pagina do SUAP (e o popup pode ser reaberto). O iframe desativa sua renovacao propria para nao invalidar o refresh token guardado pela extensao. A rota usa a sessao efemera para consultar o processo sob RLS e devolve por `postMessage` o resumo de empenhado, saldo e liquidacoes em cache detalhadas por empenho. Quando o processo tem contrato identificado, o resumo fica restrito aos empenhos daquele contrato; sem beneficiario identificado, o card nao e exibido. O card e o botao `Gerar documento` compartilham um painel fixo no canto inferior direito, para nao depender da estrutura ou da coluna da timeline do SUAP. A conciliacao das liquidacoes usa as chaves resumida e longa do empenho, evitando perder linhas quando o cache armazena o prefixo da UG/gestao
- a mesma ponte `/suap-extensao/processo-info` publica `siages:suap-process-flow`: `process-document.js` extrai os tramites visiveis da timeline, envia a sequencia com o `suap_id` e o iframe resolve os mapas BPMN publicados em `process_mappings`, mesclados com prioridade às edições operacionais locais do usuário (`siages_process_mappings_v2`) e mapas padrão de contingência. As edições realizadas em `/mapeamentos` são persistidas localmente no `localStorage` e sincronizadas no Supabase via `processMappingsService.saveMapping`/`saveAll`. O fluxo é emitido imediatamente após a recepção do contexto na ponte e revalidado na conclusão da carga do processo. O painel compacto da extensão exibe o rótulo "Mapeamento aplicado" e o seletor na mesma linha horizontal (`suape-flow-chooser`), além da etapa atual, da próxima etapa, de evidências do SUAP e do link para `/mapeamentos/:mappingId`; a seleção manual do mapa fica em `chrome.storage.local` por processo e sempre prevalece. Sem seleção manual, assuntos que contenham `bolsa` ou `bolsista` usam automaticamente o mapa de liquidação e pagamento de bolsas; os demais processos continuam no mapa de nota fiscal.
- a mesma ponte `/suap-extensao/processo-info` publica `siages:suap-process-beneficiary-docs` consultando `documentos_habeis` (`transparenciaService.getDocumentosPorFavorecido`) pelo CPF/CNPJ do beneficiário com o `extensionClient` autenticado. Na aba `Resumo`, o card `RPs / NPs (N)` aparece logo após `Beneficiário` exibindo até 4 documentos em destaque (priorizando pendentes); quando há mais itens, o botão `Ver todas (N)` abre um modal com busca, filtros (`Todas`, `Pendentes`, `Pagas/Realizadas`) e carregamento sob demanda (`siages:suap-process-beneficiary-docs-more`).
- a origem publica do SIAGES e configurada no popup da extensao; o iframe pode autenticar no proprio modal quando nao houver sessao, e `Clonar no SUAP` continua abrindo uma nova aba com a automacao de assunto, injecao de conteudo no TinyMCE (no contexto principal da pagina), atualizacao de textareas e sincronizacao protegida antes do salvamento
- processos com extracao `success` ou `incomplete_extraction` alimentam o despacho com o contexto extraido pela IA; a lateral permite trocar o modelo da minuta (sem textos explicativos, apenas os campos e o botao "Aplicar modelo"), como servico, aquisicao, projeto, bolsa sem projeto e auxilios, regenerando o HTML com os dados ja extraidos antes de copiar ou clonar. Servico preserva o texto de prestacao, enquanto aquisicao usa o ateste de recebimento do objeto adquirido. Na extracao parcial, os campos ausentes ficam marcados no texto para revisao. Processos sem IA concluida abrem somente os campos manuais pendentes, ja preenchidos com os dados basicos do processo
- cada item da fila pode ser editado, copiado e clonado individualmente no SUAP. A clonagem abre diretamente em modo de revisao para que o usuario possa validar o assunto e o texto no TinyMCE antes de salvar no SUAP.
- a edicao usa o mesmo `RichTextEditor` de `/editor-documentos`: negrito, italico, sublinhado, listas, alinhamento, desfazer e refazer ficam disponiveis sem sair do SUAP. A minuta preserva a apresentacao serifada, o recuo e o alinhamento justificado; placeholders entre colchetes, como `[favorecido]`, continuam destacados em vermelho ate serem revisados
- a chamada padrao para `process-pdf` envia somente `{ suap_id }` e retorna assim que a extracao entra na fila; o resultado real chega depois pelo worker, que altera `processos.status`. Enquanto houver IA em fila ou processamento, a tela consulta os processos a cada cinco segundos; fora disso, a atualizacao volta ao intervalo normal
- o botão opt-in `Extrair com PDFs individuais — piloto` inventaria os anexos da página do processo, inclui por segurança os títulos não reconhecidos e ignora apenas IMR, certidões/documentação complementar, conta vinculada, relatório de recebimento provisório e folhas de pagamento; até quatro PDFs elegíveis são baixados em paralelo. Ao menos uma peça útil disponível, sobretudo a nota fiscal, já enfileira a IA; peças que falharem são registradas no log sem bloquear essa primeira extração. A geração do PDF completo começa ao mesmo tempo, continua canônica para o Editor de Documentos e só entra como complementação após a primeira extração se ela ficar incompleta ou não trouxer nota fiscal utilizável.
- a UI não anuncia conclusão quando a IA está apenas enfileirada. Limites temporários do Gemini ficam visíveis na linha do processo para evitar tentativas repetidas sem resultado.
- `notas_fiscais` e uma lista completa: a extracao percorre todos os documentos, a persistencia mescla notas novas com as ja salvas e as telas `/suap`, `/editor-documentos` e a extensao exibem todas as notas, datas e valores disponiveis

### Economia de tempo

`App.tsx` -> `EconomiaTempo.tsx` -> `automationSavingsService` -> `automation_savings_scenarios` / `automation_savings_events`

Observacoes:

- a pagina combina eventos reais e estimativas proporcionais ao periodo filtrado
- quando um cenario nao possui evento real no periodo, a estimativa mensal do catalogo e usada como fallback daquele cenario
- extensoes e automacoes externas registram eventos pela Edge Function `record-automation-savings-event`
- a extensao local `suap-atividades-extension` envia evento `atividades_sincronizadas` para o cenario `suap-processos` quando novas atividades sao inseridas

### Assistente Gerencial IA

`Layout.tsx` -> `AIAssistantWidget.tsx` -> `assistenteGerencialService` -> Edge Function `assistente-gerencial` -> Supabase + Gemini

Observacoes:

- o widget aparece nas rotas protegidas porque e montado dentro do `Layout`; a rota publica `/auth` nao passa por esse shell
- o historico do widget fica em `localStorage` com chave derivada do usuario autenticado
- a function valida o JWT recebido, consulta tabelas/views allowlisted com o mesmo token do usuario e calcula agregacoes deterministicas antes de chamar o Gemini
- o widget pode exibir `warnings` e `sources` retornados pela function para indicar fontes consultadas e limitacoes discretamente junto da resposta
- **Pesquisa de preços conversacional**: `PriceResearchChatCard` apresenta uma pesquisa preliminar, requisitos atendidos/ausentes e evidência documental apenas quando o PDF foi processado. O salvamento produz rascunho; exportações exigem revisão humana.
- **Base local de preços**: `match_preco_referencia_v2` combina rankings por RRF, identifica o modelo de embedding e filtra dados por item. A ingestão usa cursor transacional e autenticação. Consulte [precisão e implantação](../ops/PRECOS_PRECISAO.md).
- **Diálogo de Esclarecimento Técnico**: quando a descrição da demanda for preliminar ou vaga, o agente retorna perguntas objetivas e botões de sugestões rápidas no chat; ao responder ou clicar na sugestão, o contexto anterior é unificado contextualmente e a cotação prossegue sem perda de dados
- **GovFlow Core SDK & Conciliação Orçamentária/Contratual**: o sistema conta com a biblioteca em `src/sdk/` com módulos de Orçamento, Empenhos, Descentralizações, Contratos e Conciliação. Na Edge Function `assistente-gerencial`, quando a pergunta cita uma Origem de Recurso/PTRES (ex: `231798`), o backend consulta diretamente o conjunto completo de atividades do SUAP, notas de crédito do SIAFI e notas de empenho daquele PTRES. O algoritmo de conciliação trilateral separa o saldo do planejamento no SUAP (`Planejado - Empenhado`) do saldo financeiro real no SIAFI (`Descentralizado - Empenhado`), identificando a nível de Plano Interno (PI) quais empenhos foram emitidos sem previsão de atividade correspondente no Plano 8 e munindo a IA com o diagnóstico contábil exato.

### Chave do Gemini (IA)
Menu do usuário > "Chave do Gemini (IA)" abre `GeminiKeyDialog` (`src/components/ai/GeminiKeyDialog.tsx`), que usa `src/services/geminiKey.ts`: testa a chave no Google (`GET /v1beta/models` com `x-goog-api-key`) e salva pela RPC `ai_salvar_minha_chave`; depois disso o navegador só vê os 4 últimos caracteres. O cliente Supabase (`src/lib/supabase.ts` e `extensionSupabase.ts`) passa por `createGeminiKeyAwareFetch`: um `403` de `/functions/v1/` com `code: GEMINI_KEY_REQUIRED` dispara um aviso com o botão "Cadastrar chave", sem alterar a resposta. Chamadas com `fetch` direto usam `notifyIfGeminiKeyRequired` (ex.: `ConsultorSessions`, que agora envia o token da sessão).

Na extensão (1.9.130+), o menu da conta no cabeçalho do popup tem o item "Chave do Gemini (IA)", que abre a seção `gemini-key` do popup (`SUAP-Atividades-Scraper-1.9/gemini-key.js` + `popup.js`). Ela chama as mesmas RPCs (`ai_minha_chave_status`, `ai_salvar_minha_chave`, `ai_apagar_minha_chave`) por `/rest/v1/rpc/` com a sessão da extensão, testa a chave no Google pelo cabeçalho antes de salvar e não grava a chave no `chrome.storage`. Apagar pede um segundo clique. A chave cadastrada vale para o site e para a extensão.


### Energia Campus

`App.tsx` -> `EnergiaCampus.tsx` -> `energiaCampusService` -> `energia_import_runs` / `energia_consumo_faturas` / `energia_solar_geracao` / `energia_contratos` / `energia_contrato_execucoes`

Complemento por contratos:

`contratos_api*` -> `energiaCampusService.loadMercattoContratosApiData()` -> KPIs, graficos e paineis de Mercatto

Observacoes:

- a tela importa XLSX pelo browser, faz parse local das abas `Consumo`, `Previsao - Mercatto`, `UFV's`, `Valor Executado` e abas anuais, e persiste um novo `energia_import_runs`
- a leitura sempre carrega a ultima importacao de energia e tambem consulta contratos/faturas/liquidacoes Mercatto ja sincronizados no modulo de contratos
- a Visao Geral usa kWh real de Mercatto quando existir na base; se houver apenas valor financeiro de contratos API, pode estimar kWh por tarifa media conhecida somente para KPIs e graficos agregados
- as abas especificas mantem valores sem dado-fonte direto como `N/D` e nao persistem estimativas derivadas

### Dashboard

`App.tsx` -> `Dashboard.tsx` -> `useData()` -> `DataContext` -> `useDataQueries` -> services -> Supabase

Observações para o Dashboard:

- os indicadores de **Empenhado**, **Liquidado** e **Pago**, seus percentuais, o funil e os velocímetros de execução excluem os empenhos do PTRES `230446`, inclusive quando essa origem é selecionada no filtro. O liquidado aplica esse recorte antes de resolver valores de documentos hábeis, saldos oficiais, API de contratos ou campos legados; o pago usa o mesmo conjunto de empenhos. A evolução mensal também respeita essa exclusão. A tabela **Detalhamento por origem** e seu modal preservam os empenhos do PTRES e respeitam os filtros selecionados; o planejamento e a aba RAP mantêm suas regras próprias.
- os cards de topo da aba RAP devem usar os campos proprios de RAP do empenho
- a tabela "Resumo de RAPs por Origem" permite drill-down via clique em cada linha de origem de recurso / PTRES, abrindo o modal `DashboardRapOrigemEmpenhosModal` com os empenhos daquela origem filtrados com saldo > 0 por padrão, busca e visualização detalhada via `EmpenhoDialog`
- separar `…6485 tokens truncated…peracionais, mostrando uma orientacao curta e o campo original do modelo em uma caixa fixa compacta
- no modal do Termo de Referencia, a tela mostra apenas copy resumida e operacional; o texto original do modelo AGU, com artigos e redacao integral, fica disponivel na dica nativa do navegador ao passar o mouse ou focar perguntas e opcoes, evitando duplicacao visual
- quando uma clausula exclusiva ou opcional traz lacunas no proprio texto, o modal permite escolher a alternativa e preencher esses placeholders na mesma etapa, antes de avancar para a proxima pergunta; quando a alternativa exige complemento operacional mas nao traz placeholder explicito, como `As parcelas serao entregues nos seguintes prazos e condicoes`, o modal abre um campo suplementar e a Edge Function anexa esse complemento ao texto final; se a propria clausula trouxer alternativas inline separadas por `OU`, como `Estudo Tecnico Preliminar` ou `Nota Tecnica`, o modal troca os campos livres por uma escolha direta; ao escolher `Nota Tecnica`, abre campo para informar o numero da nota e a resposta final segue para a Edge Function com `selectedOptionId` e os valores inline da clausula
- no parser do TR, um `OU` entre clausulas pode agrupar varios paragrafos consecutivos da mesma alternativa, como uma clausula principal seguida de incisos `I)`, `II)` e similares; o questionario e o DOCX final tratam esse conjunto como uma unica opcao logica, sem quebrar os subitens
- quando esses subitens agrupados repetem placeholders genericos como `[...]`, o modal cria um campo separado para cada inciso com rotulo contextual; se o modelo vier como um unico bloco longo, a inferencia usa o trecho local de cada ocorrencia para evitar campos genericos como `Trecho complementar da clausula`
- placeholders vazios ou apenas pontilhados, como `[...]` sem contexto util no bloco, deixam de virar pergunta; quando o marcador e generico, como `ANO`, o sistema tenta usar o texto do bloco para montar um rotulo compreensivel
- no fluxo de Termo de Referencia, perguntas puladas permanecem pendentes; a IA nao escolhe clausulas alternativas no lugar do usuario
- o DOCX exportado pelo Termo de Referencia preserva trechos nao adotados com tachado/comentario e destaca preenchimentos feitos pela IA
- a geracao de contrato exige `pdf_url` no processo e bloqueia quando o PDF nao traz texto pesquisavel, porque esta versao ainda nao faz OCR
- a geracao do Termo de Referencia tambem bloqueia PDFs sem texto pesquisavel e nao tenta OCR
- quando o processo contem mais de um termo/minuta de contrato, o editor pede selecao manual do modelo antes de chamar a IA
- a tela administrativa `/modelos-documentos` publica novas versoes do DOCX, arquiva a versao ativa anterior e aparece apenas para superadmin
- as telas [EditorDocumentos.tsx](../../src/pages/EditorDocumentos.tsx) e [Suap.tsx](../../src/pages/Suap.tsx) expõem no header o botao `Baixar extensão`, apontando para a extensao SUAP Scraper no GitHub
- a tela [Suap.tsx](../../src/pages/Suap.tsx) passou a reutilizar a sessao global do app vinda de `AuthContext`
- na página SUAP `plan_estrategico/plano_concluido/8/`, a extensão injeta o resumo por dimensão e consulta diretamente o Supabase REST, sem iframe nem dependência de uma guia do SIAGES. O usuário autentica a extensão uma vez no popup; o JWT de curta duração fica no armazenamento privado da extensão, é renovado por refresh token e é enviado ao banco nas consultas de `atividades`, `descentralizacoes` e `empenhos`. As RLS dessas tabelas aplicam o `org_id` contido no JWT, sem chave de serviço no navegador.
- o resumo do plano usa `atividades.valor_total` como planejado, os lançamentos detalhados de `descentralizacoes.valor` como descentralizado e `empenhos` de exercício não cancelados como empenhado. Por dimensão, `A descentralizar = planejado - descentralizado` e `A empenhar = descentralizado - empenhado`; valores negativos permanecem visíveis para evidenciar execução acima da base. O payload inclui os registros de cada drill-down: planejado, descentralizado e empenhado vêm dessas tabelas; `A descentralizar` identifica na própria página do SUAP as atividades cujo campo `Saldo disponível para empenho da atividade (R$)` seja positivo. A extensão também injeta uma barra local, isolada por CSS, para filtrar todas as linhas por texto, ordenar por qualquer cabeçalho e ocultar apenas linhas cujo saldo disponível da atividade seja zero; os controles não alteram dados nem navegação do SUAP.
- a pagina [Auth.tsx](../../src/pages/Auth.tsx) centraliza login, convite e redefinicao de senha
- convites e criacao direta de usuarios ficam centralizados em `/controle-usuarios` e usam a Edge Function `admin-users`
- a origem do link de convite usa `VITE_APP_ORIGIN` quando configurada; se o resultado apontar para `localhost` ou loopback, o envio é bloqueado no frontend
- o cliente Supabase ficou com `detectSessionInUrl` habilitado para consumir o token do link de convite ou recuperacao
- no estado atual, uploads e importacoes do frontend so aparecem para `cristiano.cnrn@gmail.com`
- o Consultor salva sessoes em `localStorage`, mas agora com chave isolada por usuario autenticado em vez de um historico global compartilhado
- no Consultor, o upload de PDF fica liberado para qualquer usuario autenticado; a restricao de superadmin continua apenas nos uploads/importacoes CSV das demais telas

### Pesquisa de preços

`App.tsx` -> `PesquisaPrecos.tsx` -> `priceResearch.ts` -> `pesquisar-precos` -> Dados Abertos Compras.gov.br

Persistência:

`PesquisaPrecos.tsx` -> `priceResearchService` -> `price_researches` / `price_research_items`

Capacitação EAD:

`App.tsx` -> `PriceResearchEad.tsx` -> `priceResearchEadService` -> `price_research_ead_videos` -> iframe `youtube-nocookie.com`

Observações:

- XLSX/XLS/CSV ou PDF pesquisável é lido localmente, sem upload do arquivo bruto para Storage;
- o PDF usa a posição dos textos para recompor colunas; arquivos escaneados sem camada de texto ainda não passam por OCR;
- quando CATMAT/CATSER não vem no arquivo, `priceCatalog.worker.ts` carrega sob demanda o catálogo compactado correspondente e ranqueia até cinco códigos semelhantes sem bloquear a interface;
- o usuário confirma uma sugestão ou informa manualmente o código antes de chamar a Edge Function;
- filtros avancados da pesquisa sao mantidos no estado editavel, enviados a `pesquisar-precos` quando a busca oficial e executada e reaplicados localmente na aba PNCP sem remover candidatos do snapshot;
- a função retorna até 100 preços homologados por item e preserva fonte, compra, fornecedor e unidade;
- a IA é opcional e apenas reordena aderência;
- seleção, exclusões e justificativas permanecem no estado editável e no snapshot salvo; ao desconsiderar uma cotação, a UI exige justificativa em modal antes de gravar `selected=false`, e achados antigos de exclusão sem justificativa abrem a mesma correção antes de finalizar o relatório;
- a personalização institucional do relatório permanece no estado editável e é salva em `price_researches`: nome da instituição, unidade/setor, dados complementares, logotipo em data URL e servidores responsáveis/equipe de apoio;
- o modal `SupplierEmailDialog` concentra a solicitacao de cotacao por e-mail; nele o usuario configura orgao, unidade, setor responsavel, Reply-To, prazo, observacoes e instrucoes de envio da proposta; os campos institucionais iniciam vazios, usam placeholders e passam a persistir localmente depois do primeiro preenchimento real; o historico de disparos fica em modal secundario aberto pela acao `Historico de e-mails` no rodape, evitando um segundo painel contextual fora do fluxo;
- a curadoria exibe um painel compacto de métodos de cálculo com menor preço, média e mediana como opções principais, além de média ponderada, média saneada, dispersão e preços excluídos em menor hierarquia visual; a atualização monetária global fica no fim desse painel, usa o mês atual como competência de cálculo e informa essa competência por aviso transitório ao ser ativada;
- enquanto a consulta oficial esta pendente, a curadoria mantem breadcrumb, wizard, painel de calculos e tabela visiveis com mensagem acessivel e skeletons; exportacao e avancos dependentes ficam bloqueados, estado vazio so aparece apos sucesso sem cotacoes e falhas exibem nova tentativa inline;
- a etapa final exibe em `iframe` isolado uma previa somente leitura gerada pelo mesmo HTML usado nas exportacoes PDF e HTML; o campo `Observacoes` e editado na etapa de identificacao e aparece no rodape do documento;
- a etapa final executa verificacao automatica de alertas baseada somente na IN SEGES/ME n?65/2021, agrupando achados por severidade e bloqueando a conclusao apenas quando houver achados `error`; essa secao operacional fica fora da previa e nao e incluida em PDF, HTML, XLSX ou CSV;
- relatório HTML, impressão/PDF, exportação XLSX e arquivos CSV são gerados no navegador a partir da pesquisa revisada;
- o relatório final inclui cabeçalho institucional personalizado, tabela de servidores, sumário gerencial consolidado, curva ABC, mapa comparativo e QR Code de autenticação com hash determinístico do snapshot revisado;
- o QR Code abre `/pesquisa-precos/validar?id=<pesquisa>&auth=<hash>`; a tela chama a Edge Function pública `validar-pesquisa-precos`, que usa service role para recalcular o hash do snapshot salvo e retorna apenas metadados mínimos e o resultado autenticado/divergente.

### Requisições de Compra (Perfil Terceirizado e Fiscal de Contratos)

`App.tsx` -> `RequisicaoCompra.tsx` / `CadastroTerceirizados.tsx` -> `requisicoesCompra.ts` -> `requisicoes_compra` / `requisicao_compra_empenhos` / `requisicao_compra_itens` / `terceirizado_permissions`

Observações:
- O perfil `Terceirizado` acessa as rotas `/requisicao-compra` e `/contratos`; gerencia suas próprias requisições e, na tela de contratos, vê somente os vínculos autorizados para si.
- A tabela de `/contratos` exibe o ícone de detalhes para todos os contratos autorizados; em contratos locais, a consulta oficial da API é feita somente sob demanda e há fallback para os dados locais quando não existe correspondência.
- Um terceirizado so pode usar contratos e empenhos previamente associados a ele na tabela `terceirizado_permissions` por um gestor/fiscal. Na selecao de NE, somente vinculos explicitos por `empenho_id` liberam empenhos; vinculo de contrato nao expande automaticamente os empenhos disponiveis.
- Em `/cadastro-terceirizados`, o ícone de edição do prestador abre uma página inteira de edição com os dados cadastrais e a seção `Vincular Contratos e Empenhos`; `Empenho / NE` é o tipo de vínculo padrão e usa seletor pesquisável com múltipla seleção, criando uma linha de `terceirizado_permissions` para cada empenho escolhido, sem alteração de schema.
- Perfis gestores (`fiscais-de-contratos` — slug canônico atual —, `fiscal-contratos` por compatibilidade, `diretores` e `teste`) cadastram e editam terceirizados em `/cadastro-terceirizados`; a rota `/requisicao-compra` permanece focada na criação, auditoria e aprovação/rejeição das requisições de compra.
- Ao criar ou editar uma requisicao, o formulario nao expoe processo nem contrato. O campo separado de favorecido filtra o combobox de NEs; a busca prioriza o numero completo da NE antes de prefixos, ocorrencias parciais, descricao e valor. Para terceirizados, a lista continua limitada a permissoes diretas por `terceirizado_permissions.empenho_id`.
- Cada NE selecionada cria um grupo proprio de itens em `/requisicao-compra`. A tela le os subitens com estrategia cache-first por `transparenciaService.getItensEmpenhoPortal(...)`; no primeiro acesso, a atualizacao server-side ou a consulta direta devolve os itens basicos mesmo sem cache. Cada grupo exibe `#`, descricao, unidade, quantidade, valor unitario e subtotal; nao existe coluna de saldo por item. As liquidacoes da NE sao lidas de forma assincrona apenas para compor o snapshot (`source_snapshot`) dos itens gerados a partir dos subitens, sem exibir nem bloquear nada na tela. Em falha de atualizacao, o ultimo valor materializado permanece visivel; o saldo global do empenho continua calculado pela mesma regra de `/empenhos`. O cache desses subitens e pre-aquecido diariamente no Supabase em dois estagios, RAP e empenhos do exercicio, para todas as NEs com saldo positivo.
- `/requisicao-compra` **não calcula, não exibe e não bloqueia por saldo de item**: a única trava de saldo é o **saldo total da NE** (saldo oficial SIAFI menos o comprometido em requisições já enviadas ao fornecedor — `enviada_fornecedor`, `review` ou `approved` —, excluindo a requisição em edição). Um item pode ultrapassar o valor do próprio subitem da NE desde que o total da NE caiba no saldo disponível; ao enviar ao fornecedor, a tela só recusa com `Saldo insuficiente no empenho …` quando o total do grupo da NE excede esse saldo. Requisições em rascunho (`draft`) não reservam nem consomem saldo de outra requisição. A origem do item fica persistida em `requisicao_compra_itens.source_*` (o `source_snapshot` guarda valor atual, liquidado e saldo do subitem no momento da geração, apenas como histórico); a NE do item fica em `requisicao_compra_itens.empenho_id/empenho_numero`; itens manuais continuam permitidos quando a API/cache não retorna subitens.
- O redirect OAuth SUAP usa `VITE_APP_ORIGIN` como origem canonica do callback `/suap-callback` quando configurada; sem ela, usa a origem atual. A mesma URI e enviada para o SUAP no authorize e para `suap-token-exchange` na troca do code.
- O login SUAP grava `user_metadata.matricula` no Supabase Auth; permissões de terceirizados são resolvidas por essa matrícula, com fallback por e-mail apenas para registros legados.
- O módulo opera com **3 status principais**: `draft` (Rascunho), `enviada_fornecedor` (Enviada ao Fornecedor) e `liquidada` (identificado na interface do usuário como **Encaminhado para pagamento**). A transição de situação na listagem é realizada diretamente pelo menu suspenso interativo **Situação** posicionado na coluna de **Ações** (ou no formulário de edição), enquanto a coluna **Situação** exibe o badge visual de status correspondente. Na tabela de requisições, todos os botões da coluna de ações permanecem organizados em linha única horizontal sem quebra (`flex-nowrap`, `whitespace-nowrap` e `shrink-0`).
- Rascunhos (`draft`) permitem edição livre sem crítica bloqueante de saldo e não abatem saldo dos empenhos.
- Ao mudar para `enviada_fornecedor`, o valor da requisição passa a ser **descontado do saldo disponível do empenho exibido no módulo de Requisição de Compra**, garantindo transparência operacional com exibição estruturada: **Saldo Oficial (SIAFI)**, **(-) Enviado ao Fornecedor** e **(=) Saldo Disponível Efetivo**. Além disso, requisições nessa situação passam a ser listadas ativamente na **Central de Notificações (`NotificationCenter`)**, com badge de status e atalho de navegação direta para `/requisicao-compra`, sempre isoladas pelo `campus_uasg` ativo (chave de cache `['requisicoes-compra', campusUasg]` no web e filtro `.eq('campus_uasg', campusUasg)` em `requisicoesCompraService` e `mobile/src/services/api.ts`).
- Ao mudar para `liquidada` (ação "Encaminhado para pagamento" na UI), o desconto temporário deste módulo deixa de existir, considerando que a liquidação oficial registrada no SIAFI já reduz diretamente o saldo do empenho (evitando duplicidade de desconto).
- O salvamento e transições de situação utilizam a RPC transacional `save_requisicao_compra`, que grava `requisicao_compra_empenhos`, mantém `requisicoes_compra.empenho_id/empenho_numero` preenchidos com a primeira NE por compatibilidade e valida as regras de saldo e permissões no banco.
- **Exclusão de requisições**: Gestores e fiscais podem excluir qualquer requisição diretamente na listagem (botão de lixeira na coluna Ações). Criadores (inclusive terceirizados) podem excluir suas próprias requisições enquanto estiverem em Rascunho (`draft`) ou Enviadas ao Fornecedor (`enviada_fornecedor`), sendo bloqueada a exclusão de requisições Liquidadas (`liquidada`). Ao excluir uma requisição enviada ao fornecedor, os registros vinculados (`requisicao_compra_empenhos` e `requisicao_compra_itens`) são excluídos em cascata e o saldo temporariamente comprometido no empenho é liberado imediatamente.
- Ao sair de `draft`, a requisição recebe `consumo_iniciado_em`. Seus itens passam a alimentar automaticamente o consumo de insumos em `/manutencao`, no ambiente canônico Refeitório; se retornar a rascunho, deixam de compor o consumo e a data é limpa. Nos gráficos de insumos, o consumo da requisição é datado pelo cadastro da requisição (`created_at`).
- Quando o contrato possui dados sincronizados, a tela exibe o saldo contratual por item como `contratado - executado`. A execução considera apenas faturas `Pago` ou `Siafi Apropriado` com item oficialmente vinculado; esse saldo por item é complementar e não substitui o saldo total do empenho usado no bloqueio.
- O superadministrador também possui permissão para criar e gerenciar requisições de compra diretamente na mesma tela, com acesso irrestrito a todos os contratos e empenhos.
- A geração de PDF é feita de forma estritamente local (no cliente), carregando os dados da requisição e dos itens em um template timbrado institucional em um iframe para impressão direta via `window.print()`. O PDF lista todas as NEs vinculadas e mostra a NE de cada item.

### Refeitório

`App.tsx` -> `RefeitorioInsumos.tsx` (`/refeitorio/insumos`) & `RequisicaoCompra.tsx` (`/requisicao-compra`) -> `InsumosDashboardView.tsx` / `requisicoesCompra.ts` -> `manutencaoService` / `requisicoesCompraService`

- O módulo **Refeitório** foi posicionado logo após **Licitações** na sidebar (`appScreens.ts`, sortOrder: 36), exibido com destaque e expandido por padrão (`Layout.tsx`), contendo dois itens de acesso imediato:
  1. **Dashboard**: aponta para `/refeitorio/insumos`, renderizando o componente autônomo e reutilizável `<InsumosDashboardView defaultBloco="refeitorio" />` (posicionado acima com sortOrder: 10).
  2. **Requisição de Compra**: aponta para `/requisicao-compra` (com redirecionamento automático de `/refeitorio` e `/refeitorio/requisicoes`, posicionado com sortOrder: 20).
- Apresenta os mesmos indicadores e gráficos especializados de consumo e requisições do refeitório (KPIs de Total de Requisições e Valor Total Gasto, gráficos de Distribuição por Categoria, Valor Gasto com Insumos em barras, Consumo Geral com alternância Top 8/Todos e Top 5 Ambientes, além do modal de Detalhamento Analítico com busca e filtros).
- **Acesso e Perfis**:
  - Todo usuário que visualiza o menu **Refeitório** pode consultar a lista completa de requisições de compra do órgão e seus itens/empenhos vinculados, independentemente de quem criou a requisição. Essa ampliação é somente de leitura; criação, edição, exclusão e mudança de situação continuam sujeitas às permissões operacionais existentes.
  - Usuários terceirizados atuantes no refeitório (`tipo === 'refeitorio'`) recebem automaticamente permissões para as telas `refeitorio`, `refeitorio-insumos`, `requisicao-compra` e `empenhos`, visualizando o grupo **Refeitório** expandido com ambos os itens e o acesso à rota de **Empenhos**. Na rota `/empenhos`, o terceirizado visualiza estritamente os empenhos atribuídos a ele por vínculos diretos na tabela `terceirizado_permissions` (`empenho_id`), com o detalhamento completo (`EmpenhoDialog`) aberto em modo somente leitura (`readOnly`), sem acesso a edições ou classificações estratégicas orçamentárias.
  - No catálogo central de telas (`appScreens.ts`), `refeitorio`, `refeitorio-insumos` e `requisicao-compra` possuem resolução cruzada em `impliedScreenAccess`, garantindo sincronismo entre autorizações e rotas.

### Limpeza e Manutenção

`App.tsx` -> `ManutencaoAdmin.tsx` -> `manutencao.ts` -> `manutencao_ambientes` / `manutencao_ocorrencias` / `manutencao_checkins` / `manutencao_consumo_insumos` / `manutencao_blocos_mapa`

Observações:

- A interface é estruturada em 3 abas principais: `Dashboard` (painel analítico com seletor Radio entre **Avaliações** e **Insumos**, filtros por período, bloco, tipo de espaço e tipo de insumo/material no modo Insumos, KPIs executivos dedicados, gráficos analíticos e rankings executivos), `Visão Geral / Mapa` (mapa interativo do campus com editor de blocos e tabela consolidada de ambientes contendo código, nome, bloco, tipo, status, última limpeza, situação, geração de QR Code individual/em lote e exclusão) e `Ocorrências` (com listagem, fotos e resolução de chamados).
- O Dashboard conta com um seletor Radio com opções **"Avaliações"** (apresentando Satisfação Média, Total de Ocorrências, Taxa e Tempo Médio de Resolução, Gráfico de Avaliações, Pareto de Falhas e Salas com Atenção Prioritária) e **"Insumos"** (apresentando **Total de Requisições**, **Valor Total Gasto** em R$ com quantitativo consolidado de itens consumidos no período, gráfico em rosca de **Distribuição por Categoria** com participação percentual e monetária por grupo de alimentos/insumos, **Valor Gasto com Insumos** em barras, **Consumo Geral de Insumos** em barras horizontais com sanitização automática de descrições longas/códigos CATMAT e alternância Top 8/Todos, e **Top 5 Ambientes**, com filtragem dedicada e dinâmica por Tipo de Insumo).
- O detalhamento analítico de **Limpezas Realizadas** foi transformado em um recurso de **Detalhamento interativo**, acionado pelo botão **Detalhar** ou por clique na curva do gráfico `Evolução Temporal de Limpezas`, abrindo um modal analítico com busca instantânea, filtragem por tipo de ação de limpeza e filtro por data.
- O detalhamento analítico de **Consumo de Insumos** funciona como um recurso de **Detalhamento interativo**, acionado pelo botão **Detalhar** no gráfico `Distribuição por Categoria` e por clique nos gráficos `Valor Gasto com Insumos`, `Consumo Geral de Insumos` e `Top 5 Ambientes`, abrindo modal completo com agrupamentos por ambiente/dia, busca instantânea, colunas de quantidade física e valor total financeiro em R$, e filtros por data/material. Linhas de requisição identificam número e situação e são sempre atribuídas ao Refeitório.
- Todas as tabelas de listagem (`Ocorrências` e `Visão Geral / Mapa`) contam com barra de busca e filtros rápidos na toolbar (`actions`), sem poluição de títulos redundantes ou inputs no cabeçalho das colunas. Na aba `Ocorrências`, o filtro de status é inicializado por padrão como **Pendentes**, permitindo focar imediatamente nos chamados que requerem atendimento. A tabela da aba `Visão Geral / Mapa` integra a gestão de ambientes, status operacional, histórico de última limpeza, indicadores de situação e ações de impressão individual e em lote de QR Code no layout oficial do cartaz institucional (com o QR Code renderizado perfeitamente sobre o espaço reservado no template visual) e exclusão.
- O mapa seleciona cada bloco pelo próprio `id` e relaciona ambientes pelo nome de `bloco`.
- O cadastro, os filtros, as estatísticas e a geometria do mapa não usam zona funcional.
- A rota pública `feedback-ambiente/:codigo` permite anexar uma foto opcional JPEG, PNG ou WebP de até 5 MB; o arquivo vai para o bucket privado `manutencao-ocorrencias` e a ocorrência guarda apenas `foto_path`.
- A tela administrativa cria uma URL assinada temporária ou consome URL de demonstração para exibir a miniatura e abrir a foto em modal interativo.

### Execução e Projeção Orçamentária de Contratos (Dashboard)

`Dashboard.tsx` -> `DashboardContractExecutionTab.tsx` -> `contractProjection.ts` -> `contratosApiService` (`contratos_api`, `contratos_api_faturas`, `contratos_api_historico`, `contratos_api_empenhos`)

- **Modelo de Parcelas e Vigência**:
  - O total de parcelas previsto no ciclo de vida é derivado do histórico (`contratos_api_historico.novo_num_parcelas` ou `num_parcelas` do termo mais recente) ou da contagem de meses de vigência (`vigencia_inicio` a `vigencia_fim`).
  - As faturas são segregadas por situação oficial do Comprasnet / SIAFI:
    - **Executadas / Apropriadas**: (`Pago`, `Siafi Apropriado`, `Pagamento Parcial`) — já consumiram saldo dos empenhos e compõem o `liquidado`.
    - **Pendentes de Apropriação**: (`Pendente`, `Em análise`, `Em ateste`) — registradas no Comprasnet mas ainda não apropriadas no SIAFI; **não consumiram saldo** e compõem o passivo futuro a liquidar.
    - **A Emitir / Futuras**: $\max(0, \text{Parcelas Restantes} - \text{Faturas Pendentes})$.
  - $\text{Parcelas Restantes Contrato} = \max(0, \text{Total Parcelas Previstas} - \text{Faturas Apropriadas})$.
- **Cálculo da Projeção e Cobertura**:
  - `mesAtualTemNota`: só é considerado `true` se houver fatura no mês atual com status **liquidado/apropriado**. Se a fatura estiver `Pendente`, o mês atual continua aberto para pagamento e consome saldo.
  - $\text{Custo Futuro} = \text{Valor das Faturas Pendentes} + (\text{Parcelas a Emitir no Horizonte} \times \text{mediaNota})$.
  - $\text{Projetado} = \text{Liquidado} + \text{Custo Futuro}$.
  - $\text{Capacidade Vigente} = \text{Liquidado} + \text{Saldo Empenhos}$.
  - $\text{Cobertura Ratio} = \frac{\text{Capacidade Vigente}}{\text{Projetado}} \times 100$.
- **Interface e Rastreamento**:
  - O HoverCard e o Drawer exibem o ciclo de vida completo: Total Previsto, Liquidadas, Pendentes de apropriação, A emitir e Total restante a pagar/liquidar.

## Regras de cautela

- nem toda pagina relevante usa o `DataContext`
- parte do fluxo depende de imports manuais, nao so de query
- fallback REST pode mascarar diferencas de schema e permissao
- views e Edge Functions devem ser confirmadas no banco quando nao estiverem versionadas no repo

## Extensao Comprasnet ETP

`SUAP-Atividades-Scraper-1.9/comprasnet-etp.js` -> `/comprasnet-extensao/etp` -> `comprasnetEtpService` -> `gerar-etp-comprasnet`.

- O content script lê somente a tela ETP oficial, identifica as 13 seções textuais permitidas e envia o contexto ao iframe por `postMessage` com origem fixa.
- O processo é buscado pelo número normalizado em `suapProcessosService`; quando há PDF sincronizado, a análise local alimenta a geração.
- A geração também recebe o contexto institucional fixo do Campus Currais Novos como snippet `sourceType: "institucional"`, sem solicitar pesquisa ou validação externa durante a chamada.
- Anexos auxiliares são processados em memória por `preliminaryStudySupplementalAttachments`; os arquivos originais não são persistidos.
- A prévia pode cobrir o ETP completo como referência, mas a aplicação aceita exatamente a seção ativa no Comprasnet; não navega nem grava outras seções automaticamente. Após autosave bem-sucedido, o modal fecha e devolve o foco ao Comprasnet; `Concluir ETP` nunca é acionado.
- Preferências de redação e checklist por seção são normalizados no iframe, content script e Edge Function. Apenas preferências não sensíveis são sincronizadas por `chrome.storage.sync`; processo, anexos, conteúdo atual e rascunhos ficam temporários em memória.
- O modal usa tokens `--comprasnet-*` derivados dos estilos computados do Comprasnet e não altera o `body` ou tokens `suape-*`.

## Extensao Suape 1.9

Desde a versao 1.9.44, o service worker da extensao agenda as duas caixas padrao do SUAP em quatro horarios locais de segunda a sexta (07h, 10h, 13h e 15h), sem exigir que a pagina `/suap` do SIAGES esteja aberta. O Chrome precisa continuar aberto; a autenticacao do SIAGES fica na sessao privada da extensao e o cookie `sessionid` do SUAP e lido sob demanda, sem persistencia. O popup informa o proximo horario e o resultado recente. Em qualquer pagina do SUAP, a paleta `Ctrl+K` inclui `Sincronizar processos agora`, que inicia o mesmo trabalho imediatamente. A extensao respeita `sync_automatica` das caixas padrao, mantem caixas extras para uso manual, reconcilia apenas inventarios lidos com sucesso e encaminha processos pendentes pelo fluxo existente de PDF e extracao.

Desde a versao 1.9.30, o login da extensao fica persistido em `chrome.storage.local` enquanto o Supabase aceitar o refresh token. O service worker centraliza e serializa a renovacao e e o unico contexto que conhece o `refresh_token`; popup e content scripts recebem somente `accessToken` e `expiresAt`. Os iframes do SIAGES usam um cliente Supabase descartavel, sem persistencia nem auto-refresh, autenticado pelo bearer token. Falhas temporarias nao removem a sessao; revogacao confirmada pelo Supabase ou `Sair` a encerram.

Na versao 1.9.31, a consulta financeira do iframe passou a propagar esse cliente descartavel ate os servicos de processos, empenhos, contratos, contratos API e liquidacoes. A consulta nao depende do estado de Auth do cliente global da aplicacao; se nao terminar em 30 segundos, o iframe publica um status de erro e o content script substitui o indicador de carregamento por uma mensagem com nova tentativa.

Quando existem duas ou mais notas fiscais validas, o resumo da extensao oculta regime e valores de retencoes tributarias e identifica a secao apenas como Empenhos; com zero ou uma nota, a secao continua exibindo Retencoes e empenhos.

`process-document.js` injeta o painel somente nas duas rotas de processo do SUAP. Desde a 1.9.169, `process-classifier.js` decide antes se o processo é de liquidação ou pagamento; nos demais o iframe não é aberto, salvo por **Refazer extração** ([regras](EXTENSION_POPUP.md#quais-processos-são-lidos-sozinhos-19169)). O iframe oculto `/suap-extension/process-info` recebe contexto e sessao por `postMessage`, valida origem e janela, consulta ou cadastra o processo, solicita o PDF ao content script quando necessario, armazena-o no bucket `suap-pdfs` e enfileira a extracao existente `process-pdf`. Snapshots e progresso retornam ao painel sem bloquear Orcamentario (antiga aba Financeiro), Atalhos ou IA. No resumo, empenhos sao normalizados para `AAAANExxxxxx`, inclusive quando chegam com prefixo UG/gestao ou como objeto, e equivalentes sao exibidos uma unica vez; entradas que nao contenham o padrao completo sao ignoradas. O resumo remove os metadados operacionais `Status` e `Atualizado` e renderiza cada nota fiscal em sua propria linha. A lista do card financeiro mostra somente empenhos com saldo maior que zero e nao exibe cards de totais Empenhado/Saldo. As liquidacoes do card financeiro ficam recolhidas por empenho e so sao exibidas quando o usuario expande o empenho.

`command-palette.js` continua especializado no SUAP, com buscas e atalhos de processo e pré-carregamento em segundo plano. Em páginas web comuns, o manifesto injeta uma instância genérica da paleta, acionada por `Ctrl/Cmd+K`, que consulta Empenhos e Contratos somente após abertura explícita e abre módulos e ações em `https://www.siages.com.br`; resultados e navegação específicos do SUAP permanecem ocultos. A injeção genérica exclui SIAGES, SUAP e Comprasnet, preservando os content scripts e fluxos institucionais atuais desses domínios.

O script `plan-summary.js` permanece isolado na rota exata do Plano de Atividades concluido 8. Desde a 1.9.128, o manifesto usa `https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/*`, porque o filtro `Unid. Administrativa` do SUAP envia o formulário por GET e acrescenta a query string (`?unidade_gestora=...&relatorioplanoatividade_form=...`); como o Chrome compara caminho e query, o padrão sem curinga só injetava o script na URL sem parâmetros. O próprio script confere o caminho exato (`PLAN_PATH`) antes de agir. Ele acrescenta o filtro local `Exibir somente atividades com saldo` ao card de filtros nativo do SUAP e transforma os cabeçalhos das tabelas originais em controles de ordenação. `text-expander.js` e global e atua apenas no campo textual em edicao, sem ler nem modificar filtros, metricas ou drill-downs do plano.

Os atalhos de texto personalizados são salvos por `process-document.js` na chave `siages-snippets` de `chrome.storage.sync`; `text-expander.js` lê essa mesma chave em cada perfil. Eles não são enviados ao Supabase nem associados à sessão SIAGES. Outro perfil com outra conta Google possui um dicionário independente, mesmo usando a mesma conta SIAGES. O `/retiss` não faz parte dos quatro atalhos padrão (`/ifrn`, `/cn`, `/lei14133`, `/atpub`): precisa estar cadastrado também no perfil de destino. A sincronização Chrome depende da conta/sincronização do navegador e da identidade da extensão; trocar apenas a conta dentro do site Gmail não altera o dicionário do perfil. [Contrato do Chrome storage](https://developer.chrome.com/docs/extensions/reference/api/storage).

Diagnóstico em 16/10/2026: execução do `text-expander.js` real em dois contextos com armazenamentos independentes confirmou `/retiss` expandindo somente no contexto onde foi cadastrado, enquanto `/cn` funciona no contexto novo. As 15 regressões existentes de expansor e manifesto passaram. Para uso imediato, copiar o texto do atalho no painel SUAP → Atalhos do perfil de origem e cadastrá-lo no mesmo painel do perfil de destino; digitar o comando seguido de espaço em um campo editável. A expansão não exige login SIAGES. Nenhuma alteração de comportamento ou pacote foi feita neste diagnóstico.

Na versão 1.9.88, o popup consulta as listas compartilhadas da LC e localiza o frame que contém `cpr-table-itens-lista`. Reinjeta o script atual nesse frame sem recarregar/navegar e envia `siafi:fill-favorecidos` v4; listeners v1/v2/v3 ainda presentes na aba ignoram essa mensagem. O script valida CPF/valor/duplicidades antes de alterar a tabela, processa até dez registros, reutiliza linhas abertas do mesmo CPF e preserva as demais. Os valores usam vírgula e duas casas (`300,00`). Para CPF permanece `input/change/blur`; para moeda a extensão foca o campo, atribui o texto, emite `paste`, cede ao callback de 1 ms da máscara e à atualização do Angular, emite `change` e retira o foco. Confere o valor numérico após a máscara antes de confirmar. Após a consulta do credor, mantém uma chave `Chave: …` já selecionada ou seleciona a única opção Pix habilitada no dropdown da própria linha. Sem Pix ou com várias chaves, a linha fica preenchida e pendente para seleção manual, com motivo no popup. Somente o botão `button[ptooltip="Confirmar"]` da linha é acionado, após conferir CPF, valor e Pix; o avanço exige a linha sair do modo de edição com o mesmo CPF e valor. Não aciona Registrar ou outros botões globais. Timeout, mudança de valor e confirmação não verificada interrompem o lote; só o progresso efetivamente processado é persistido. Linhas já confirmadas e visíveis com o mesmo CPF/valor não são duplicadas.

O botão **Concluir linhas abertas** usa a lista salva selecionada como fonte dos valores e atua apenas nas linhas editáveis visíveis cujo CPF consta nessa lista (até dez). Corrige valores antigos em centavos sem separador e preserva chaves Pix já selecionadas. Não inclui alunos, não muda a paginação nem avança o cursor dos blocos; fica disponível mesmo depois do preenchimento de todos os blocos. Em tabelas paginadas, a conferência limita-se à página atual: o usuário deve exibir a página a concluir. O HTML copiado por `outerHTML` não inclui necessariamente o valor vivo dos inputs; a extensão lê `.value` diretamente. Teste local com fixture sanitizada do HTML fornecido; operação autenticada no SIAFI ainda requer validação no navegador do usuário.

Na versão 1.9.46, a extensão injeta `siafi-predoc-alert.js` apenas no frame superior das páginas SIAFI. Em edições de DH, ela reconhece o estado do pré-doc pelos controles nativos de cada favorecido e de cada dedução visíveis na aba `Dados de Pagamento`, mantendo a pendência conhecida durante a troca de abas AJAX. O alerta de pendência só fica ativo quando essa aba está selecionada; nas demais abas, a navegação e os registros seguem livres. Se qualquer favorecido ou dedução estiver sem pré-doc enquanto `Dados de Pagamento` estiver ativa, a extensão intercepta a navegação para abas internas, links, cancelamento, `Registrar`, `Registrar Alterações` e `Salvar Rascunho`, oferecendo permanecer na página ou continuar; `Verificar Consistência` e os controles internos `Confirmar`/`Descartar` das listas de favorecidos e deduções não são bloqueados, pois são necessários para concluir a inclusão antes de abrir o pré-doc. Voltar, recarregar e fechar a guia usam o alerta nativo de saída do navegador enquanto houver pendência. O preenchimento ou a exclusão do pré-doc é observado pelo DOM, e a decisão de continuar executa uma única vez a ação original. O modal de empenho da paleta `Ctrl+K` mantém seu grid de métricas isolado dos estilos da página: quatro colunas no desktop, duas em janelas estreitas e uma no celular.

O content script `process-paste-picker.js` (com `process-paste-picker.css`) é acionado pelo atalho `Alt + V` em qualquer página e dentro de editores/iframes. Desde a 1.9.135 ele só é pré-carregado (`all_frames: true`) no SIAGES, SUAP, SIAFI e Comprasnet; nos demais sites, o primeiro `Alt+V` da aba injeta o menu só no frame do campo em foco (`triggerProcessPasteInTab` no `background.js`, ou o gatilho leve `on-demand-shortcuts.js` quando o comando do Chrome não está associado à tecla). Detalhes em [SUAP_COMMAND_PALETTE](../integrations/SUAP_COMMAND_PALETTE.md#escopo-e-segurança). Ele fornece um menu flutuante inteligente (estilo *Windows + V*) para colagem rápida de dados de processos abertos no SUAP. O service worker (`background.js`) rastreia abas de processos ativos (`suape_active_processes`) e ordens de ativação. Quando há múltiplos processos abertos, o menu organiza os dados agrupados por processo: primeiro todas as informações do Processo 1 (aba em foco/mais recente), depois todas as do Processo 2 e subsequentes. Apenas dados válidos identificados (Processo, SUAP ID, Beneficiário, CPF/CNPJ, Valor, NS, Contrato, Notas Fiscais, Dados Bancários, Empenhos, Retenções, Conclusão) são disponibilizados; campos vazios, nulos ou hífens isolados são estritamente omitidos. Ao confirmar com Enter ou clique, o valor é inserido no campo ativo (input, textarea ou contenteditable) e copiado para a área de transferência com feedback visual (toast).

Na 1.9.81, o comando `printup` da paleta no SIAFI liga a captura ao upload do SUAP. `siafi-evidence.js` salva a cópia local e envia `stage-upload` com o PDF em base64. `background.js`/`siafi-upload-bridge.js` grava em `siafi-capturas` + `extension_siafi_uploads` e abre `documento_upload/<id>/#siagesUpload=` com `siafiUploadId`. Isso acontece na mesma janela, se o perfil tem SUAP aberto, ou no perfil que focar uma aba do SUAP (`windows.onFocusChanged`/`tabs.onActivated`, com reconferência a cada 4 s por cerca de 20 s enquanto o SUAP segue em foco; pedidos valem 10 min). `upload-document.js` usa `find-siafi-capture`, `download-siafi-capture` e `consume-siafi-capture`. O worker só responde a mensagens da página `documento_upload/<id>/`; `stage-upload` só é aceito do frame principal do SIAFI. Detalhes: [SIAFI_EVIDENCE](../integrations/SIAFI_EVIDENCE.md#printup-captura-e-upload-no-suap).

Desde a 1.9.74, o Alt+V também lista processos abertos em **outro perfil do Chrome** (por exemplo, um perfil dedicado ao SIAFI e outro ao SUAP), desde que os dois estejam logados na extensão com a mesma conta SIAGES. Cada perfil gera um `siages-extension-profile-id` em `chrome.storage.local`. Ao receber `register-process`, o `background.js` publica o registro em `extension_process_registry` via `process-registry-sync.js` (upsert por perfil e processo, sem reenviar conteúdo igual em menos de 60 s; `process.dadosCompletos` é omitido se o payload passar de 200 KB). Em `get-active-processes`, a consulta remota roda em paralelo à leitura das abas, com prazo de 1,8 s. Ela traz até 20 processos de outros perfis das últimas 12 h, adicionados após os processos locais e sem duplicar o mesmo SUAP ID ou número. Em caso de falha, usa a última cópia em `suape_remote_processes`, que é apagada no logout. Sem sessão, nada remoto é exibido. Fechar a aba do processo apaga o registro do perfil quando nenhuma outra aba local mantém o mesmo processo. O picker espera até 2,5 s pela resposta e marca esses grupos com o selo **outro perfil**.

Alt+V entre perfis (1.9.84): o menu abre com os processos deste perfil e consulta o SIAGES em seguida (`get-remote-processes`), acrescentando os de outros perfis sem bloquear a abertura. Quando nada de outro perfil aparece, uma faixa explica o motivo: sem sessão SIAGES neste perfil, erro de consulta ou nenhum processo publicado. O prazo da consulta passou de 1,8 s para 6 s e inclui a renovação do token, pois redes lentas descartavam a leitura. O `background.js` republica as abas de processo já abertas (com o snapshot carregado) ao iniciar, ao entrar no SIAGES e a cada 15 min, cobrindo abas abertas antes do login e renovando o registro lido por 12 h. A resposta do SUAP a `get-process-data` agora inclui os campos lidos da página.

Enter no Alt+V (1.9.93): o Enter só marca o item no `keydown`; a colagem acontece no `keyup`, que o menu consome (assim como o `keypress`). Antes, colar no `keydown` levava o foco ao campo de destino e o `keyup` do Enter chegava nele, acionando handlers da página (autocomplete, máscara, busca) que descartavam o valor; o clique não tinha esse problema. Se o `keyup` não chegar, cola após 500 ms; a repetição da tecla segurada é ignorada. Os listeners ficam na fase de captura da `window`. O comando `open-process-paste` do Chrome é enviado a todos os frames da aba: agora só o frame com o foco abre o menu (o frame cujo foco está num iframe filho ignora; sem foco, só o topo abre), evitando menus empilhados disputando o Enter.

Ordem do Alt+V (1.9.85): os processos aparecem do aberto mais recentemente para o mais antigo, misturando os deste perfil e os de outros. A base é `openedAt`, marcado pelo `process-document.js` quando a página do processo é carregada, enviado em `register-process` e publicado no `payload` de `extension_process_registry`; recarregar a página renova o momento. Registros sem `openedAt` usam `activeAt`/`updatedAt` como reserva. O processo da página atual, quando ainda não listado, entra como o mais recente. Enquanto `get-remote-processes` está em andamento (e o filtro de busca está vazio), `process-paste-picker.js` exibe um skeleton com a opção **Mostrar apenas este perfil**, evitando que um processo local apareça no topo e seja deslocado segundos depois quando chegam registros mais recentes de outro perfil.

### Almoxarifado

App.tsx → Almoxarifado.tsx → inventoryService → tabelas operacionais e RPC post_stock_movement.

A página carrega contexto e workspace em consultas separadas; os dados independentes do workspace são buscados em paralelo. O cadastro de itens é restrito a gestores e a postagem de movimentos é validada novamente no banco.

- Ao clicar em `Imprimir`, a requisicao e salva como rascunho pela RPC antes da abertura da janela de impressao; `Salvar Rascunho` permanece separado e quantidades zero nao bloqueiam nenhuma das duas acoes.

- O relatorio impresso lista apenas itens com quantidade maior que zero (inclusive valores decimais como 0,1) e identifica o sistema como `SIAGES - Sistema Integrado de Administração e Gestão Estratégica`.
- A RLS de `terceirizados` e `terceirizado_permissions` tambem reconhece o grupo `assistencia`, que possui acesso explicito ao cadastro e a gestao de vinculos em `/cadastro-terceirizados`.

- Para o login via SUAP, a identificacao do perfil prioriza user_id, matricula normalizada e entao e-mail legado; quando o grupo terceirizado estiver presente, a rota inicial e sempre /requisicao-compra.

- A exclusao de requisicoes valida o numero de linhas afetadas; quando a RLS impede a operacao, a interface exibe o motivo em vez de confirmar uma exclusao inexistente.

- O fluxo de itens da requisicao nao aceita um status de cache not_found isolado como vazio definitivo: revalida pela Edge Function e usa o Portal diretamente antes de habilitar o cadastro manual.

### Subitens do Empenho (Portal da Transparência)

`EmpenhoDialog` / `RequisicaoCompra` -> `transparenciaService.getItensEmpenhoPortal` -> `portal_transparencia_empenho_itens_cache` / Edge Function `refresh-portal-transparencia-itens-cache` -> `/api-de-dados/despesas/itens-de-empenho`.

- A resolução da UASG de cada empenho prioriza a tabela local `empenhos` pelo prefixo institucional do processo (ex: `23035` -> `158366`, `23421` -> `158155`) e descrição, antes de consultar tabelas de contratos complementares.
- Isso impede contaminação de cache com empenhos de outros campi que compartilham o mesmo número serial (ex: `2026NE000080`).
- Se o empenho do campus não tiver subitens no Portal da Transparência, o estado é tratado limpa e corretamente como vazio sem carregar itens de outras UGs.

### Empenhos anulados (valor original)

`Empenhos` / `EmpenhoDialog` -> `useEmpenhoAnulado` -> `transparenciaService.getEmpenhoAnulado` -> Portal (`itens-de-empenho` e `itens-de-empenho/historico`).

- `empenhos.valor` vem do SIAFI já líquido de anulações; a NE toda anulada chega com valor zero.
- Só para NE do exercício com valor zero, a lista e o detalhe mostram o maior saldo que a NE teve e "Anulado em dd/mm/aaaa". A consulta usa a UG emitente (`campus_uasg`), não o cache de itens, que é por número resumido.
- Totais, "A liquidar", ordenação, Dashboard e exportação continuam com o valor líquido (zero). Sem histórico no Portal, ou se ele não fechar em zero, a tela mantém R$ 0,00.

## Revisão de TR e ETP nos cards do SUAP

Nas rotas de processo do SUAP, `process-document.js` observa links de documentos e classifica somente Termo de Referência (`TR`) ou Estudo Técnico Preliminar (`ETP`). O classificador ignora termos de aprovação, anexos e documentos sem identificação segura.

O botão `siages-suap-document-ai-button` é inserido dentro do mesmo card/linha do link original. O clique abre `/suap-extensao/documento-analise`, envia o contexto validado por `postMessage` e responde à solicitação do iframe baixando o documento com os cookies da aba SUAP. O PDF não é gravado no SUAP nem em storage; o resultado da análise é salvo em `suap_document_reviews`.

A rota estabelece uma sessão efêmera, chama `analisar-documento-licitacao` e exibe achados, sugestões, limitações e fontes. Os achados aparecem em acordeões fechados inicialmente; a tela permite baixar uma análise HTML independente, alternar o modo claro/escuro e imprimir mesmo quando o navegador bloqueia a abertura de popup, usando uma janela ou iframe de impressão próprio. A análise não edita o documento nem consulta `normativos`, `normativos_chunks` ou `buscar_normativos`.

Ao abrir um documento relacionado a partir do processo, a nova instancia de `process-document.js` recupera da sessao da aba o snapshot, o resumo financeiro, a aba ativa e o status ja conhecido, identificados pelo `suap_id`. Assim, os dados permanecem visiveis durante a navegacao enquanto a consulta de atualizacao ocorre em segundo plano. O contexto continua usando o processo encontrado no `referer`; uma pagina de documento aberta diretamente nao trata o ID do documento como ID de processo.

## Sincronizacao do Plano SUAP no Campus

A central de importação de dados (`/importacao-dados`), no Módulo Orçamentário, monta `SuapPlanSyncCard`. Ao entrar, o card chama `sync-suap-plan` em segundo plano; ao concluir, os dados são recarregados. A primeira captura é uma prévia com contagem de novas, atualizadas e arquivadas; a aplicação ocorre após a confirmação do espelho inicial. Na tela de planejamento de atividades (`/planejamento/campus`), o card não é exibido diretamente, mantendo a visualização da tabela limpa.

O seletor de unidade usa o catálogo completo do Plano 8 (`1` a `44`) e permite uma sincronização individual da UASG ativa ou a ação `Sincronizar todas as unidades`. A ação em lote cria prévias independentes em blocos de até quatro unidades, retorna `batchId` e avança automaticamente até o lote terminar; exibe sucessos e falhas e só materializa os snapshots após a confirmação. A seleção padrão de Currais Novos continua em `DG/CN` (`19`, UASG-pai `158366`) e usa a URL histórica sem query string.

O parser le todas as tabelas de atividades do Plano 8, inclusive linhas com `hidden`, usando o ID do link `listar_requisicoes_despesa/8/<id>/` como chave estavel. Tambem captura a coluna oficial `Saldo disponível para empenho da atividade (R$)` e a sincronização a persiste em `atividades.saldo_disponivel`; o modal do Dashboard usa esse campo para exibir e filtrar o saldo. A extensao continua opcional para o fluxo automatico do Campus.

Na leitura do planejamento, `atividadesService` mantém somente linhas ativas (`sync_active <> false`). O `DataContext` (Dashboard e demais consumidores de `useData`) lê com `ALL_SUAP_PLAN_UNITS` e consolida o plano da UG (`getConsolidatedSuapPlanUnitsForCampus`): a unidade principal do campus mais as unidades sistêmicas, porque a NE é emitida pela UG e não identifica a unidade. A Reitoria (`158155`) é exceção: o escopo do SIAGES lá é só a PROAD (unidade SUAP `5`, `PROAD_SUAP_UNIT`), então o planejado consolidado e a unidade padrão (`getSuapPlanUnitForCampus`, usada também pela página de Atividades e pelo `sync-suap-plan` quando recebe só `campusUasg`) são os da PROAD, e o Dashboard recorta os empenhos dos seus cálculos (exercício e RAP) com `scopeEmpenhosToCampus` (`src/lib/reitoriaProadScope.ts`); a lista de Empenhos e o painel de contratos continuam com todas as NEs da UG. Nos cálculos ficam só as NEs com Plano Interno da área `AD` da Administração (`L20RLP01ADN`, `L20RGP60ADN`, `L00PWP99ADN` etc.). Folha da DIGPE, demais pró-reitorias, Zona Leste e TEDs saem dos indicadores, e com eles o cartão "Pessoal e benefícios". Na Reitoria o Dashboard mostra o aviso "PROAD · Pró-Reitoria de Administração", tira o filtro "Unidade do SUAP", esconde o card "Descentralizado" (quem descentraliza é a própria PROAD), separa "Liquidado / Pago" em dois cards e troca os velocímetros pelo mapa de calor "Execução por campus" (`semDescentralizacao` e `campiHeatmap` em `DashboardCurrentTab`). O mapa (`DashboardCampiHeatmap`) reproduz os velocímetros do painel de cada campus: "Empenhado / Descentralizado" e "Liquidado / Descentralizado", limitados a 100% como no `GaugeChart`. `execucaoPorCampusService` (`src/services/execucaoPorCampus.ts`) lê, de todas as UGs e com colunas mínimas, `atividades`, `empenhos` do exercício, `descentralizacoes`, `descentralizacoes_conta_saldos` e `documentos_habeis` vinculados a NE, e aplica as regras do painel: descentralizado por `buildDescentralizacaoSummaryRows` sem o PTRES 230446; empenhado do card de execução; liquidado pelo documento hábil, senão a coluna oficial do SIAFI, senão o liquidado local (a liquidação da API de Contratos, último recurso do painel, não é consultada). A PROAD fica fora do mapa; campus sem descentralização importada aparece com "—" no fim. Abaixo do mapa, a matriz "A descentralizar por campus e PTRES" (`DashboardSaldoADescentralizar`, `saldoADescentralizarService` em `src/services/saldoADescentralizar.ts`) mostra em cada célula o planejado no Plano 8 menos o descentralizado (mesma regra do card: saldo das contas quando importado, senão as notas de crédito), sem a Reitoria, a folha da DIGPE e o PTRES 230446. O seletor Total/Custeio/Capital usa o GND de `atividades.origem_recurso_raw` no planejado e a natureza (`3…`/`4…`) das notas no descentralizado; com saldo de conta, o valor é repartido pelo peso das notas do PTRES (ou do planejado, se não houver nota). Campus sem descentralização importada recebe `*`. No celular a matriz rola na horizontal com a coluna de campus fixa; clicar em qualquer célula de campus (PTRES ou Total da linha) abre direto o drawer lateral `DashboardSaldoADescentralizarAuditoriaSheet` com memória de cálculo (planejado do Plano 8 + saldo disponível no SUAP, descentralizado com fonte explícita entre saldo da conta contábil e soma das NCs, divergência entre conta e NCs, período das NCs da UG e falta ou excesso em custeio/capital com aviso de rateio quando a conta difere das NCs) e consulta sob demanda (`saldoADescentralizarService.getAuditoriaCelula`, filtrada só para aquele campus/PTRES) com abas de **Atividades** e **Notas de crédito** (incluindo o saldo da conta contábil). As células agregadas do rodapé (`Total`) continuam usando popover rápido. A matriz permanece consolidada no nível de PTRES (sem expandir colunas nem calcular "falta/excesso por PI", pois a descentralização ocorre concentrada em PIs genéricos como `L20RLP01ADN` e o campus detalha por PI depois no SIAFI). Ordem do maior para o menor. A matriz usa só três cores: verde (✓) recebeu tudo, amarelo (valor que falta) ainda falta receber e vermelho (+valor) recebeu a mais que o planejado, inclusive PTRES descentralizado sem planejamento; diferenças abaixo de R$ 0,50 contam como zero e, nas células de total do campus e do PTRES, o excesso tem precedência sobre o amarelo. Os dois blocos não baixam mais as tabelas: o cálculo roda no Postgres e o navegador recebe só o agregado (migrations `20261209145135` e `20261209194500`, que leva às funções o recorte do descentralizado pelos PTRES do plano do campus; `SECURITY INVOKER`, então a RLS das tabelas continua valendo). O mapa chama `execucao_por_campus()` (uma linha por campus com descentralizado, empenhado e liquidado) e a matriz chama `saldo_a_descentralizar_por_pi()` (uma linha por campus, PTRES e plano interno, paginada e ordenada). `montarExecucaoPorCampus` e `montarSaldoADescentralizar` só dão nome, percentuais e a lista de campi (`IFRN_CAMPUSES`, sem a Reitoria). `buildExecucaoPorCampus` e `buildSaldoADescentralizar` continuam no código como especificação executável das regras (testes) e não rodam em produção: mudou a regra, mude a função SQL e o builder juntos. A célula de cada PTRES na matriz soma os PIs retornados pela RPC (sem expandir colunas por PI na UI). A leitura entre campi depende das policies de SELECT abertas em `atividades` e `empenhos`. Para quem está no escopo PROAD (campus dos dados = Reitoria) ou é superadministrador, cada linha do mapa (menos a PROAD) abre `/painel-campus/:uasg` (`src/pages/PainelCampus.tsx`) e começa uma consulta daquele campus. A consulta mora no `CampusConsultaProvider` (`src/contexts/CampusConsultaContext.tsx`), que fica no `AppShell` acima do `DataProvider` e do `Layout`: enquanto ela vale, envolve a árvore em `CampusViewProvider` (troca `userCampus` só na tela), então o painel e as telas orçamentárias leem os dados daquele campus sem alterar o "Campus dos dados" salvo do usuário. A consulta continua ao navegar para as telas de `CAMPUS_CONSULTA_PATHS` (painéis reservados, Planejamento, Descentralizações, Crédito disponível, Empenhos, Contratos e Documentação IMR; a RLS das tabelas `imr_*` só libera o campus salvo, então a IMR de outro campus aparece só para o superadministrador). Cadastro de Terceirizados e Liquidações (documentos hábeis) ficam de fora porque os dados não são separados por campus, guardada em `sessionStorage` (`siages-campus-consulta`) para sobreviver à recarga; ir ao Dashboard da PROAD (`/`) ou a qualquer outra tela (importação, liquidações, documentos etc.) encerra a consulta, e trocar o "Campus dos dados" no menu do usuário também. Não há faixa de aviso: a trilha `CampusConsultaTrail` (PROAD › campus › tela), renderizada pelo `Layout`, aparece em todas as larguras (inclusive no celular) e é o indicador de onde se está; "PROAD" volta ao painel da PROAD e o nome do campus volta ao painel do campus. Só quem está no escopo PROAD (campus salvo = Reitoria) ou é superadministrador consulta (`canOpenCampusPanel`, avaliado sobre o campus salvo, não sobre o consultado); para os demais o endereço é ignorado e `/painel-campus/:uasg` redireciona para `/`. A rota usa a permissão de tela do Dashboard (`getScreenForPath`). O planejado do painel segue o mesmo recorte (`scopeAtividadesToCampus`): as atividades que a PROAD planeja no SUAP em PIs de outras unidades (R$ 0,92 mi em `L21IVP23AEN` e `L2994P23AEN`, da DIAE, PTRES 261941 e 231802) ficam fora do painel, porque as NEs desses PIs são da DIAE; a página de Planejamento continua listando o plano completo da PROAD. Campi que só compartilham o UASG-pai ficam fora da soma: em `158366` o planejado do painel é só Currais Novos (`19`), sem Jucurutu (`25`) e o Polo de Inovação (`36`), que têm plano próprio (somá-los levou o planejado de ~R$ 3,41 mi para R$ 7,12 mi em 27/11/2026). O Dashboard oferece o filtro "Unidade do SUAP", que recorta só o planejado e avisa que o empenhado continua sendo o da UG. Leituras com unidade explícita (página de Atividades, resumo da extensão, RDs) seguem isoladas: para registros de `suap_plan_8`, aplicam `suap_unit_code` além de `campus_uasg`; isso é necessário porque Currais Novos, Jucurutu e o Polo de Inovação compartilham o UASG-pai `158366`. Parelhas (`29`), Lajes (`21`), Touros (`43`), São Miguel (`42`) e Umarizal (`44`) emitem NE pela UG própria e gravam o planejamento nela (migration `20261127220000`), para que planejado e empenhado fiquem no mesmo UASG. Atividades manuais continuam visíveis e o legado do Plano 8 sem unidade é tratado como Currais Novos (`19`), evitando que o valor planejado seja inflado por unidades irmãs ou versões arquivadas.

- No acionamento manual pelo popup, estando na pagina do Plano 8, a extensao captura `document.documentElement.outerHTML` da aba SUAP ja autenticada e envia apenas `{ action: "sync-html", html, sourceUrl }` para `sync-suap-plan` com o JWT do SIAGES. Nao abre outra aba e nao pede novo login SUAP.
- Se a resposta for `preview`, o popup guarda o `runId` e habilita `Aplicar atividades desta unidade`; a aplicacao explicita chama `action: "apply"` sem abrir o SIAGES. Para lote, o botão identifica `Aplicar atividades das unidades conferidas` e chama `apply-batch`.
- Ao usar `Sincronizar todas as unidades` diretamente na aba SUAP, a extensao reutiliza a sessao `sessionid` da aba somente quando o backend solicitar reautenticacao, cria a conexão cifrada via `connect-cookie` e repete o lote; o valor nunca aparece no log.
- Na pagina Campus, a extensao permanece apenas como acionador da mensagem `siages:suap-plan-sync-request`; o card e o backend continuam funcionando sem a extensao.
- O HTML aceito e limitado ao host e caminho canonicos do Plano 8 e a 15 MB; o parser rejeita tabela ausente, ID duplicado ou captura sem atividades.



- Apos a conclusao, `suapDocumentReview` grava o resultado em `suap_document_reviews`. O segundo icone do card envia `reviewMode = latest` e a rota consulta a ultima analise salva sem solicitar o PDF novamente.

## Consulta visual de contratos e empenhos

A apresentação em página reutiliza `EmpenhoDialog` e `ContratoApiDetailsSheet`
com `presentation="page"`. Lista e detalhe de contratos compartilham agregações
financeiras e datas derivadas. Nenhum novo endpoint ou escrita automática foi
introduzido. A inspeção de empenhos pelo contrato usa o registro local existente
em modo somente leitura; dados exclusivos da API continuam na tabela com a
fonte identificada. O detalhamento da revisão está em
[CONTRATOS_EMPENHOS_UI.md](CONTRATOS_EMPENHOS_UI.md).

## Documentos e notas de contratos PNCP

ContratoApiDetailsSheet → sincronizarContratoPncp → Edge Function autenticada
sync-contratos-pncp-documentos → contratos_api_documentos / contratos_api_instrumentos_cobranca.
Atualizações retornam somente recursos persistidos; falhas preservam a tela e são
exibidas. Checagens negativas expiram e respostas de outro contrato são ignoradas.
Ver [operação](../ops/PNCP_CONTRACT_SYNC.md).

## Atividades, empenhos e RDs oficiais

Desde a extensão 1.9.56, atividades e RDs têm blocos, controles e progresso independentes no popup, ambos com ações para a unidade atual ou todas as unidades. Os botões de atividades chamam somente `sync-suap-plan`; os de RDs acionam somente o worker de RDs. Nenhum fluxo inicia ou aguarda o outro. A coleta de RDs consulta relações oficiais de atividades para formar vínculos, sem aplicar o plano. Cada botão de aplicação identifica o tipo de dado e o escopo correspondente.

Na 1.9.57, uma nova coleta de RDs usa a última aplicação completa do mesmo usuário/órgão/campus/unidade. Concluídas e seus IDs oficiais são reaproveitados permanentemente; novas e pendentes são consultadas. Canceladas têm conferência periódica. Inventário e conferência final continuam completos, e snapshots copiados preservam a data original. `Revalidar tudo` na extensão envia `forceFull` por unidade ou para todo o lote; não muda o modo de uma execução já em andamento. Popup e cartão exibem `syncMode`, contagens de detalhes relidos/reaproveitados e relações reaproveitadas. O cartão mantém aplicação explícita como `Aplicar conferência das RDs`.

Pendentes que concluem durante a captura não bloqueiam a retomada: o detalhe atualiza a situação validada, e divergências posteriores de pendentes acionam até três reconferências dos detalhes afetados mais inventário completo. Concluídas originalmente imutáveis e identidades divergentes continuam protegidas. `SuapRdCaptureNotice` → `suapRdService.captureStatus` → metadados de `suap_rd_sync_runs` com RLS/órgão/campus/unidade → estado compartilhado de coleta/aplicação. Dashboard e detalhe explicam coleta incompleta ou prévia não aplicada quando não existem dados ativos, antes de afirmar ausência de RD específica. Não há coleta nem aplicação automática por essa consulta.

Popup Suape → worker `rd-sync.js` → GET na aba SUAP autenticada → `sync-suap-rds` (`sync-extension` + HTML da etapa esperada) → snapshots/prévia por unidade. O lote percorre as 44 unidades do catálogo do servidor; falhas e aplicações permanecem separadas por campus/unidade. `SuapRdSyncCard` → `suapRdService.action` (`status`/`apply`/`discard`/`revert`) → conferência/aplicação → invalidação de `suap-rds`. O cartão não inicia coleta backend. `DashboardOrigemAtividadesModal` consulta `atividade_empenho_vinculos` com órgão/campus/unidade e resolve vínculos oficiais antes do filtro de origem; pontuação textual não atribui valores nessa tela. `SuapRdMovements` consulta movimentos confirmados e pendentes no detalhe do empenho e apresenta o `data_cadastro` obtido do inventário SUAP; a antiga tabela visual de histórico SIAFI foi removida. `atividadesService` preserva IDs oficiais necessários para a conferência. Contrato: [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).


### Correção do modelo monetário SIAFI (1.9.87)

A 1.9.86 podia exibir o valor correto enquanto o formulário ainda mantinha valor nulo, causando ER0070/ER0007. A leitura do [bundle público SIAFI](https://siafi.tesouro.gov.br/siafi2026/cpr-comp-ng/main-es2015.65dc1260563c757bc659.js) confirmou que `SiafiCurrencyDirective.handleInput` atua somente no Chrome Android. No desktop, `handlePaste` agenda `updateFieldValue`, `setValue` e `onModelChange` em 1 ms; `blur` apenas chama `onModelTouched`. Por isso emitir somente `input/change/blur` não sincroniza o modelo. A correção utiliza o evento de colagem do componente, sem clipboard do sistema nem APIs privadas Angular. O seletor Pix e a confirmação por linha permanecem iguais. A versão de mensagem sobe para v3 para permitir reinjeção sem recarregar a página.

O motor monetário extraído desse bundle foi executado em DOM local: a sequência antiga deixou o modelo nulo; a nova publicou 0,01, 1,50, 80,50, 250,00 e 1.234,56 como números corretos antes da confirmação simulada. Artefatos de diagnóstico ficam em `outputs/siafi-main.js`, `outputs/siafi-currency-engine.cjs` e `outputs/verify-siafi-currency-engine.cjs`; o teste é local, sem chamadas ao servidor autenticado e sem movimentações reais. SHA-256 do bundle lido: `14e0305fc4adc17a91732f14231fbeaf8984c02e1da5c621d585a6396ade0324`.

### Carregamento Pix e tempo de espera (1.9.89)

O dropdown carrega os domicílios em onFocus. A extensão aguarda o nome do credor, dá foco ao input acessível e abre o menu; relê o painel a cada atualização, pois o Angular pode substituir o painel vazio. Aguarda o fim do indicador Carregando antes de escolher a única chave Pix. Um menu sem opções e sem indicador de carregamento após quatro segundos interrompe o lote na linha atual, preservando apenas o progresso concluído; não é classificado como ausência de Pix e não repete dez timeouts.

No bundle do SIAFI, `carregarDomicilios` consulta em paralelo `chaves-pix/{codigo}` e `domicilios/{codigo}` e só preenche o menu quando as duas respondem; o resultado fica em cache por credor durante a página. Até a 1.9.88, esses quatro segundos incluíam o tempo de resposta do SIAFI, e credores mais lentos interrompiam o lote com o menu ainda em Carregando. Desde a 1.9.89, enquanto o spinner ou o placeholder Carregando estiver ativo, a extensão espera até 20 segundos pelo fim da consulta e então mais quatro segundos pelas opções. Se o carregamento passar de 20 segundos, o lote é interrompido na linha com mensagem própria, sem avançar; após o fim da consulta, Concluir linhas abertas aproveita o cache do SIAFI. A resposta explícita Nenhum item cadastrado continua pendente para seleção manual. As esperas reagem a mutações do DOM, com sondagem de reserva para mudanças de propriedades. Mensagem v4 permite reinjeção sem recarregar a página. A validação autenticada permanece pendente no navegador do usuário.

### Bloco inicial e continuação automática (1.9.90)

O popup exibe o seletor **Bloco inicial** com os blocos fixos de dez posições (`Bloco 1/3: posições 1-10`, …). Se o progresso salvo parou no meio de um bloco, aparece também `Retomar da posição N`. O padrão é o progresso salvo para a mesma lista, marcado como `(próximo)`.
- O progresso é reconhecido pela **assinatura das linhas** (CPF e valor, em ordem), não pelo `updated_at`.
- Regravar a lista sem mudar as linhas (salvar no modal da LC no SUAP, renomear, remontar igual) não perde mais o progresso. Antes, isso fazia o seletor voltar ao Bloco 1. Se as linhas mudarem, o progresso é descartado.
- Aba e URL do SIAFI não são mais exigidas. Se o progresso veio de outra aba ou página, o seletor continua marcando o próximo bloco e o texto avisa a origem e o horário (`savedAt`), indicando o Bloco 1 para uma transação nova.
- O progresso no formato antigo, sem assinatura, continua valendo enquanto o `updated_at` for o mesmo. O usuário pode escolher qualquer bloco; o envio começa no início desse bloco e o progresso passa a ser salvo a partir dele. Escolher um bloco anterior ao progresso exibe aviso: o script só reconhece linhas confirmadas na página visível, então linhas de outra página do SIAFI podem ser duplicadas. Quando o progresso chega ao fim da lista, o seletor mostra `Fim da lista alcançado` e **Preencher SIAFI** fica desabilitado até a escolha de um bloco.

A opção **Seguir para o próximo bloco…** vem marcada. Após um bloco com `ok` e sem pendências, o popup salva o progresso e envia o bloco seguinte no mesmo frame. O primeiro registro do novo envio não encontra linha vazia e aciona `Incluir Favorecido`. Com a página cheia e sem itens em edição, `incluirItem` do SIAFI chama `addNewItem` e abre a página seguinte. Pendência de Pix interrompe a sequência, pois o SIAFI bloqueia a troca de página com itens em edição; o status pede a confirmação manual das linhas antes do próximo bloco. Erro interrompe a sequência e informa quantos blocos foram concluídos antes da falha. A opção é lida a cada bloco: desmarcá-la durante o lote encerra a sequência ao fim do bloco atual. O popup deve ficar aberto durante a sequência. Se ele fechar, o bloco em andamento termina no SIAFI, mas seu progresso não é salvo. Nesse caso, ao reabrir, o padrão volta ao início desse bloco e as linhas já confirmadas na página visível são ignoradas.


### Paginação das leituras de planejamento e execução

`atividadesService.getAll`, `empenhosService.getAll` e `descentralizacoesService.getAll` percorrem todas as páginas de 1000 linhas do PostgREST (`src/lib/supabasePagination.ts`, com desempate por `id`); o fallback REST usa `fetchAllSupabaseRestRows`. Sem isso, a Reitoria (mais de 1000 empenhos e atividades) tinha os totais cortados sem erro.

### Empenhado fora do plano (TED e fontes externas)

Na aba corrente do Dashboard, `Empenhado`, `Liquidado`, `Pago`, o percentual executado e a série mensal usam só os empenhos do exercício cujo PTRES (`origemRecurso`) aparece em alguma atividade do plano do campus (`src/utils/empenhosForaDoPlano.ts`). As NEs de PTRES sem atividade planejada, como as de TED executadas via FUNCERN em Natal Cidade Alta, vão para o cartão "Fora do plano", com totais por PTRES. Elas continuam na tabela por origem e na contagem de empenhos. O PTRES `230446` segue fora de ambos os indicadores. Um campus sem nenhuma atividade sincronizada mantém todos os empenhos no indicador principal.

A mesma regra vale para as descentralizações (`isOrigemNoPlano`): o card "Descentralizado", o "a descentralizar" e os velocímetros "Empenhado / Descentralizado" e "Liquidado / Descentralizado" só somam notas de crédito e saldos de conta de PTRES do plano do campus. O ranking "Execução por campus" da PROAD (`execucaoPorCampus.ts`) e a matriz "A descentralizar por campus e PTRES" (`saldoADescentralizar.ts`, que deixa de abrir colunas para PTRES não planejados) seguem o mesmo recorte. A lista de descentralizações continua mostrando tudo. Motivo: a importação de 09/12/2026 trouxe notas de TED de todos os campi, e o descentralizado de Parnamirim chegou a R$ 30,1 mi para R$ 3,5 mi planejados.

### Pessoal e benefícios

Os PTRES planejados exclusivamente pela DIGPE (unidade SUAP `6`, UG `158155`) e qualquer NE de natureza `31` (pessoal e encargos) saem de Planejado, Empenhado, Liquidado, Pago, percentual e série mensal e vão para o cartão "Pessoal e benefícios", com planejado e empenhado próprios (`getOrigensDePessoal` em `src/utils/empenhosForaDoPlano.ts`). O crédito de folha é suplementado ao longo do ano: em 27/11/2026 a Reitoria tinha R$ 887,8 mi planejados e R$ 921,5 mi empenhados em pessoal, contra R$ 41,2 mi planejados e R$ 36,9 mi empenhados (89,5%) no restante.

## Observabilidade de uso

- `src/components/UsageTelemetry.tsx`, montado em `App.tsx` dentro do `BrowserRouter`, liga o rastreador (`src/lib/usageTelemetry.ts`, `src/services/usageTelemetry.ts`) quando há usuário logado e informa a tela atual por `getScreenForPath`.
- O cliente Supabase (`src/lib/supabase.ts`) usa `observedFetch` (`src/lib/supabaseFetchObserver.ts`): mede chamadas a `/functions/v1/*` e `/rest/v1/rpc/*` sem alterar requisição nem resposta, e registra só falhas 5xx/rede de tabelas.
- Os dados vão a `record_usage_batch` a cada minuto e ao esconder/fechar a aba. `signOut()` do `AuthContext` audita o logout e encerra a sessão de uso antes do `supabase.auth.signOut()`.
- Leitura: `src/pages/UsoSistema.tsx` via `get_usage_report` (`src/services/usageReportService.ts`), com exportação XLSX. Detalhes em [USAGE_OBSERVABILITY](../ops/USAGE_OBSERVABILITY.md).
- Custo da IA: `src/components/observabilidade/AiCostSimulationPanel.tsx`, no fim de `UsoSistema.tsx`, lê `get_ai_cost_simulation` (`src/services/aiCostService.ts`) e mostra o custo por modelo, usuário, campus e mês, com o câmbio editável (padrão R$ 5,68). O botão "Atualizar preços agora" chama a Edge Function `sync-ai-model-prices` (`syncAiModelPrices`).

## Sugestões de melhoria

- Botão "Sugerir melhoria" no rodapé do menu lateral (`src/components/Layout.tsx`) abre `SugerirMelhoriaDialog` (`src/components/sugestoes/`). A tela de origem vem de `getScreenForPath`; autor e campus são definidos no banco.
- Envio, listagem e status em `src/services/sugestoesMelhoria.ts` (tabela `sugestoes_melhoria`, bucket `sugestoes-capturas`).
- `/sugestoes` (`src/pages/Sugestoes.tsx`): o usuário vê as próprias sugestões, status e resposta. Também acessível pelo menu do usuário.
- `/sugestoes/recebidas` (`src/pages/SugestoesRecebidas.tsx`, tela `sugestoes-recebidas`, só superadmin): filtra por status, muda status e responde.

## Diagnóstico da implantação

- `/diagnostico` (`src/pages/DiagnosticoImplantacao.tsx`, link "Questionário de diagnóstico" no menu do usuário): questionário respondido antes das capacitações. Carrega a resposta anterior do usuário e reenviar atualiza a mesma (upsert por `user_id`).
- `/diagnostico/resultados` (`src/pages/DiagnosticoResultados.tsx`, tela `diagnostico-resultados`, só superadmin): lê todas as respostas, filtra por campus e setor no cliente, exporta CSV e tem modo de dados de exemplo gerados na tela (nunca salvos).
- Perguntas e cálculos em `src/lib/diagnosticoImplantacao.ts`; leitura e gravação em `src/services/diagnosticoImplantacao.ts` (tabela `diagnostico_implantacao_respostas`). Detalhes em [DIAGNOSTICO_IMPLANTACAO](../product/DIAGNOSTICO_IMPLANTACAO.md).

## Projetos (ProTAD)

- `/projetos` (`src/pages/Projetos.tsx`, tela `projetos`, grupo Projetos): visão geral do programa com valor global, executado, recebido e entregas; um cartão por eixo com semáforo e barras de entregas, gasto e prazo; lista "Precisa de atenção" (metas atrasadas, que vencem ou começam em 30 dias, entregas sem evidência, parcela atrasada); desembolso (marcar parcela recebida); cronograma consolidado e indicadores institucionais.
- `/projetos/:codigo` (`src/pages/ProjetoDetalhe.tsx`): abas Metas (checklist de entregas com evidência), Cronograma (rótulo "Prazos" no celular), Financeiro (por natureza, gastos registrados, orçamento por item), Indicadores e, quando o eixo tem `unidades_previstas`, Unidades.
- Uma única consulta React Query (`['projetos', 'programa', codigo]`, `carregarPrograma` em `src/services/projetos.ts`) traz o programa inteiro; toda gravação invalida essa chave. Cálculos puros (situação da meta, semáforo, % de tempo, execução por natureza, cronograma) ficam em `src/lib/projetos.ts`.
- Semáforo: vermelho com meta atrasada ou entregas mais de 25 p.p. atrás do prazo; amarelo com entregas mais de 10 p.p. atrás ou gasto mais de 20 p.p. à frente das entregas; neutro antes do início.

## Listagens no celular

- Empenhos, Descentralizações e as demais telas de tabela leem os mesmos dados do `DataContext`/serviços no celular e no desktop. Abaixo de 768px (`useIsMobile`) a apresentação troca a tabela por cards (`MobileDataCard`); filtros, ordenação, paginação e totais usam o mesmo estado da tabela, sem consulta extra. Padrão em [PAGE_PATTERNS](../design-system/PAGE_PATTERNS.md).

## Documentação Mensal IMR

- Rotas protegidas (`appScreens.ts`, tela `imr-documentacao` no grupo `contratos`):
  - `/imr-documentacao` (`ImrDocumentacao.tsx`): lista só os contratos habilitados (sem seletor Contratos/Medições, sem título/descrição redundantes no painel da tabela e sem seletor de mês/ano no cabeçalho); permite incluir contrato (`ImrContratoConfigDialog` em modo criação, já preenchido com o modelo padrão do campus; também lista os outros modelos salvos e os modelos prontos DEMO, Serviços Continuados, Em Branco), gerenciar modelos de checklist pelo botão **Modelos de checklist** ao lado de `+ Contrato` (`ImrChecklistModelosDialog`: abre na lista de modelos (nome, selo Padrão e quantidade de documentos) com `Novo modelo`; tocar num modelo abre os documentos dele para editar, marcar padrão ou excluir, e salvar volta para a lista; o seletor **Copiar de checklist já criado** lista só os outros modelos salvos do campus (sem os modelos prontos) e some quando não há outro modelo; tabelas `imr_checklist_modelos`/`imr_checklist_modelo_itens`) e clicar em **Abrir mês** (`ImrAbrirMesDialog`) para primeiro escolher o mês/ano da competência e em seguida marcar as empresas/contratos ativos ainda sem medição naquele mês. Clicar no contrato abre a tela do contrato. Atalho direto também disponível no cabeçalho de `ContratoApiDetailsSheet` (`/imr-documentacao?contratoApiId=<id>`): contrato já configurado vai para a tela do contrato; senão abre a criação.
  - `/imr-documentacao/contrato/:imrContratoId` (`ImrContratoDetalhe.tsx`, `imrDocumentacaoService.getContratoImrDetalhe`): dados do contrato só para leitura (vêm do Contratos.gov.br, sem subtítulo explicativo; preposto e dia de vencimento não aparecem), checklist de documentos com botão `Editar checklist` (título sem contagem e sem subtítulo; no celular o botão é só o ícone, na linha do título; o acesso pelo SUAP não é exibido na tela) acima da lista de medições do contrato (sem seletor de mês/ano; cada linha mostra o processo SUAP da própria medição ou `Sem processo SUAP`: clicar numa medição abre a conferência, onde o processo é informado; novas medições são abertas pelo `Abrir mês` da lista de contratos; link revogável do fornecedor via `ImrLinkFornecedorDialog` → `imr-notificar-fornecedor`) (sem botão de remover o contrato do módulo na tela). Sem botão Voltar nas telas de contrato e de medição: a partir de 640px aparece a trilha `PageBreadcrumb` (Documentação IMR › Contrato › Mês); no celular vale o voltar do aparelho. Processo SUAP é por medição: `openCompetencia` cria a medição com processo vazio (não herda `suap_processo_padrao`/`suap_processo_id_padrao` do contrato) e o fiscal informa NUP e ID na conferência (`updateCompetenciaSuapProcess`); o upload usa sempre o processo da medição. Em modo edição, `ImrContratoConfigDialog` mostra só o checklist (metadados SUAP de cada linha atrás da engrenagem), CPFs/matrículas autorizadas e ativo; número, fornecedor, CNPJ, processo e objeto não são editáveis. Preposto e dia de vencimento não são mais pedidos no editor (o preposto ainda é importado em silêncio da API e o dia de vencimento fica no padrão já salvo).
  - `/imr-documentacao/:competenciaId` (`ImrCompetenciaDetalhe.tsx`): conferência linha a linha com prévia de PDF e planilhas (`ImrDocumentoPreviewSheet` + `spreadsheetToPdf.ts`), check **OK** / **Pedir ajuste** / **N/A**, edição de metadados SUAP (`Tipo de Conferência`, `Tipo`, `Assunto`) e conversão automática de planilhas configuradas como `converter_pdf` (o botão Voltar leva à tela do contrato) antes de criar o lote em `imr_suap_upload_batches` e disparar `siages:imr-start-suap-upload` para a extensão `1.9.117`.
- Rotas públicas controladas do fornecedor:
  - `/portal-fornecedor` (`PortalFornecedorSuap.tsx`) e `/portal-fornecedor/imr/competencia/:competenciaId`: login OAuth SUAP (`state = imr-fornecedor:*` tratado em `SuapCallback.tsx` sem alterar a sessão interna do SIAGES), lista contratos e competências liberadas pelo CPF ou matrícula SUAP cadastrados em `imr_contratos.fornecedor_cpfs_autorizados` e permite envio direto via `supplierSession`.
  - `/portal-fornecedor/imr/:token` (`PortalFornecedorImr.tsx`): consulta `fornecedor-imr-portal` via `imrPortalFornecedorService`, aceita login SUAP autorizado ou confirmação de CNPJ + remetente, envia arquivos direto ao bucket privado `imr-fornecedor-docs` por `uploadToSignedUrl` + `confirm_upload` e emite protocolo `IMR-AAAAMM-XXXXXX`.

## Minutas de Ata de Registro de Preços (tela de Pregões)

No painel lateral de `/licitacoes-pregoes`, pregões SRP com pelo menos um item com vencedor mostram o botão **Gerar minutas de ata**. O fluxo roda todo no navegador e não grava nada no banco:

1. `PregaoDetalheSheet` já tem os itens e resultados de `licitacoesPncpService.getDetalhe` (`licitacoes_pncp_itens` + `licitacoes_pncp_resultados`).
2. [minutasAtaRegistroPrecos.ts](../../src/services/minutasAtaRegistroPrecos.ts) baixa o modelo oficial da AGU (Lei 14.133, nov/2025) de `public/modelos/modelo-ata-registro-precos-agu-nov25.docx` e lê `atas_registro_precos.numero_ata` da UASG no ano corrente para sugerir os próximos números.
3. [ataRegistroPrecosMinuta.ts](../../src/lib/ataRegistroPrecosMinuta.ts) agrupa os itens pelo vencedor (primeiro resultado de cada item), pega o CATMAT/CATSER de `raw_data.itens` e preenche o próprio `.docx`: preâmbulo, objeto, tabela de preços, gerenciador, adesão (versão que admite adesão), fecho e assinaturas. Retira os comentários e o rodapé do modelo AGU e passa para preto o texto opcional que vinha em vermelho.
3a. Para cada fornecedor, `consultarCadastroCnpj` consulta a BrasilAPI (`brasilapi.com.br/api/cnpj/v1/{cnpj}`, dados da Receita Federal, timeout de 8 s) e `mapCadastroBrasilApi` monta endereço, e-mail/telefone, situação cadastral e o representante sugerido pelo QSA (sócio-administrador, diretor, presidente ou titular). O representante sai em azul com aviso `[conferir...]`, porque quem assina pode ser procurador; se a API falhar, os campos ficam em amarelo e a tela avisa quantos fornecedores ficaram sem cadastro. Esses dados são da Receita, não do SICAF.
4. Um fornecedor baixa um `.docx`; vários baixam um `.zip` com uma minuta por fornecedor.

Endereço, CNPJ e quem assina pelo campus (cargo, nome, portaria por extenso e CPF descaracterizado, o mesmo cadastro da minuta de contrato) vêm de `campi_cadastro` (`cadastroDoCampus`, em azul quando cadastrados). O modelo guardado é o da AGU nov/2025, com as duas mudanças da atualização nov/2026 aplicadas pelo gerador: CPF descaracterizado de quem assina no lugar da matrícula e a nova redação da vigência (item 5.1). Convenção no documento: azul veio do PNCP ou dos cadastros, `[amarelo]` deve ser preenchido à mão (endereço/CNPJ do campus sem cadastro, signatário do campus sem cadastro, marca/modelo, quantidade mínima, garantia, dados SICAF do fornecedor, participantes da IRP, cadastro de reserva). O `.vercelignore` exclui `*.docx` do deploy, com exceção de `public/modelos/*.docx`; sem essa exceção o modelo não chega ao site publicado e o botão falha com "Não foi possível carregar o modelo de ata da AGU". Para trocar o modelo, substitua o arquivo em `public/modelos` mantendo os trechos-âncora que o gerador procura (ex.: `O(A) [órgão`, `Além do gerenciador, não há`); se o modelo mudar, o gerador falha com mensagem indicando o trecho ausente.

## Minuta de contrato por modelo (tela de Pregões)

Na janela de escolha da minuta de contrato, [CampusCadastroInfo](../../src/components/licitacoes/CampusCadastroInfo.tsx) mostra o CNPJ do campus que entra nos documentos (`campi_cadastro`), quem assina pelo campus e a cidade da Justiça Federal do foro. Para superadmin, **Quem assina e foro** abre um formulário (nome, cargo, número da portaria, data da portaria, data no DOU, CPF e cidade do foro) gravado por `salvarSignatarioCampus`; o CPF digitado é gravado só descaracterizado (`cpfDescaracterizado`), e CPF incompleto é recusado. O endereço do campus não aparece na tela: entra só na minuta gerada. Para superadmin, **Atualizar campi pela Receita** roda `atualizarCampiPelaReceita` ([campiCadastro.ts](../../src/services/campiCadastro.ts)): consulta na BrasilAPI as filiais 0001–0030 do IFRN, casa cada uma ao campus pelo nome fantasia (`campusDaFilial`; a 0001 é a Reitoria) e grava CNPJ e endereço; avisa os campi sem filial e as filiais sem campus.

No mesmo painel lateral de `/licitacoes-pregoes`, qualquer pregão com item com vencedor mostra a seção **Minuta de contrato**, no formato dos despachos de liquidação (modelo de texto com variáveis, editado antes de usar). Nada é gravado além dos modelos:

1. Os botões verdes **Minutas de ata** e **Minuta de contrato** ficam na primeira linha, acima dos links **Edital no PNCP** e **Compras.gov** (duas colunas no celular). [MinutaContratoButton](../../src/components/licitacoes/MinutaContratoButton.tsx) abre uma janela com a lista de fornecedores com checkbox (todos marcados; sai uma minuta por fornecedor marcado), o modelo e o CNPJ, quem assina e o foro do campus, e depois o editor; com mais de uma minuta, o editor mostra uma aba por fornecedor e **Baixar todas**. Ele agrupa os itens pelo vencedor (`fornecedoresDoPregao`, a mesma regra das minutas de ata) e lista os modelos com `listarModelosMinutaContrato` ([minutasContrato.ts](../../src/services/minutasContrato.ts)): os do usuário em `extension_minuta_modelos` (`tipo = 'contrato'`, RLS por `auth.uid()`) e, por último, o padrão do SIAGES. Se a leitura falhar, segue só o padrão.
2. **Gerar minuta de contrato** consulta a BrasilAPI pelo CNPJ (`consultarCadastroCnpj`, best-effort) e monta o HTML com [minutaContrato.ts](../../src/lib/minutaContrato.ts): `variaveisMinutaContrato` (campus, CNPJ e endereço do campus de `campi_cadastro`, quem assina pelo campus — nome, cargo, portaria de nomeação por extenso com `portariaDoSignatario` e CPF descaracterizado `XXX.456.789-XX` — e a cidade da Justiça Federal do foro, também de `campi_cadastro`, UASG, processo, pregão, objeto, contratada, CNPJ, endereço, contatos, representante, porte, valor total e por extenso, data por extenso, controle PNCP) e `renderMinutaContrato` (`{variavel}`, `**negrito**`, `[[ trecho opcional ]]`, `# título centralizado`, `## título de cláusula`, `{itens}` sozinho numa linha vira a tabela de itens). Variável vazia vira `[rótulo]`.
3. O texto abre num `RichTextEditor` com `highlightPendingFields`, `highlightBracketPlaceholders` e `permiteTabelas` (pendências entre colchetes destacadas). **Criar no SUAP** faz como o despacho: `buildSuapContratoCloneUrl` abre `documento_eletronico/clonar_documento/{id}/#siagesClone=` com `documentType: 'contrato'`, o assunto editável (`Minuta de Contrato - Pregão NNNNN/AAAA - Fornecedor`) e o HTML da minuta; o `clone-document.js` da extensão preenche o assunto e cola o texto no editor do SUAP, sem salvar. O `{id}` é o documento modelo do SUAP gravado no modelo de minuta (`suap_modelo_id`) ou, se faltar, o digitado no diálogo (o último fica em `localStorage`, chave `siages-minuta-contrato-suap-modelo`). **Copiar** usa `copySuapDocumentToClipboard`; **Baixar .docx** gera um Word de verdade a partir do HTML do editor ([minutaContratoDocx.ts](../../src/lib/minutaContratoDocx.ts): parágrafos com alinhamento, negrito, itálico, quebras, listas, tabela de itens com bordas, campos `[...]` destacados em amarelo; pacote montado com `cfb`), no lugar do HTML com extensão `.doc` que o Word abria com aviso; **Regerar** descarta as edições.

Os quatro modelos da AGU estão na versão **nov/2026** (`MINUTA_CONTRATO_AGU_VERSAO`). Em relação à dez/2025 entraram: CPF descaracterizado de quem assina (no lugar da matrícula), comunicação de exclusão do Simples Nacional, transparência no Contratos.gov.br e no PNCP (LGPD), registro no Contratos.gov.br do termo de extinção e dos aditivos e apostilamentos; saiu a obrigação de manter preposto. Prazos para decidir requerimentos e responder ao reequilíbrio saem com 1 (um) mês. O conversor (`scripts/minutas-agu/converter_modelos_contrato_agu.py`) aceita o .docx da AGU ou o texto exportado dele; com o texto, herda da versão gerada antes o itálico (`~`) e as alternativas (`{{se}}`).

Os modelos são criados nas configurações da extensão (**Modelos de documentos → Minutas de contrato do SIAGES**, `minuta-modelos.js`). Ficam no banco, e não no `chrome.storage.sync`, porque um contrato passa do limite de 8 KB por item do Chrome. O texto padrão e a lista de variáveis existem nos dois lados e `minutaContrato.test.ts` compara.

## Pagamento de bolsas

- Rotas protegidas (`appScreens.ts`, grupo `projetos`):
  - Tela `bolsas` (coordenação): `/bolsas` (`Bolsas.tsx`: lista de projetos com orçamento, pago, a pagar e saldo por projeto, ícone de alerta na linha; sem lápis de edição, porque editar o projeto fica na aba "Dados básicos"; o botão "Novo projeto" fica na barra da tabela, ao lado da busca e do filtro de tipo, e não há mais exportação em planilha; sem cartões de total nem quadro de pontos de atenção, e sem atalhos para avaliação e pagamentos: Pagamentos fica no menu e "Avaliar parcelas" fica na tela de lotes), `/bolsas/projeto/:projetoId` (`BolsaProjetoDetalhe.tsx`: abas Dados básicos (`BolsaProjetoForm`, o mesmo formulário do cadastro, só leitura para quem não gere o projeto, sem título nem texto explicativo no quadro, como na aba Bolsistas, e embaixo o card "Documentos pedidos em cada parcela" com a lista que o orientador envia em toda parcela), Bolsistas e Financeiro (os cartões de orçamento, previsto, pago, a pagar e saldo livre e, embaixo, uma linha por parcela com a situação dos documentos pedidos ao orientador e o pagamento de cada bolsista; o botão "Pedir documentos" fica à direita, no cabeçalho do quadro, e pede de uma vez os documentos das parcelas marcadas, sem campo de prazo; cancelar parcela também fica aqui; cada parcela tem caixa de marcar e "Ver anexos" (`BolsaDocumentosParcelaDialog`, PDFs com link assinado), e no topo ficam "Gerar despacho" (`gerarDespachoOrientadorDirecao` com as parcelas marcadas, em `BolsaDespachosDialog`) e "Anexar no processo" (pede o ID do processo no SUAP a cada clique, aceitando o endereço colado (`idDoProcessoSuap`) → `bolsasService.iniciarAnexacaoSuap` → fila da extensão)); sem mês em nenhuma tela), `/bolsas/avaliacao` (`BolsasAvaliacao.tsx`: parcelas enviadas primeiro; aberta pelo botão "Avaliar parcelas" da tela de lotes, só para a coordenação) e `/bolsas/competencia/:competenciaId` (`BolsaCompetencia.tsx` em modo coordenação: aprovar ou devolver cada PDF, marcar anexado no SUAP, escolher quem recebe e aprovar a parcela).
  - Tela `bolsas-lotes` (coordenação e COFIN; a tela `bolsas` implica esta): `/bolsas/lotes` (`BolsasLotes.tsx`: botão "Avaliar parcelas" com o número de parcelas enviadas, só para a coordenação; bolsas liberadas agrupadas por empenho, `Criar lote`, alerta de lote na COFIN há mais de 30 dias sem OB) e `/bolsas/lotes/:loteId` (`BolsaLoteDetalhe.tsx`: despacho único à Direção com os projetos do lote escolhidos em `BolsaDespachoUnicoDialog` ou despachos por projeto, lista Pix em Excel/CSV, processo SUAP, envio à COFIN, cancelar, registrar OB; CPF aparece mascarado na tela e completo só na lista).
  - Tela `bolsas-orientador`: `/bolsas/orientador` (`BolsasOrientador.tsx`) e `/bolsas/orientador/competencia/:competenciaId` (`BolsaCompetencia.tsx` em modo orientador: enviar ou trocar PDFs, gerar o despacho à coordenação e enviar a parcela). Liberada por `bolsa_sou_orientador()` em `fetchUserAccess`, sem grupo.
- Serviço único `bolsasService.ts`; regras puras em `lib/bolsas.ts` (parcelas, orçamento, alertas, guarda, agrupamento de lotes), `lib/bolsaDespachos.ts` (despacho orientador → coordenação do tipo, orientador → Direção de Administração e despacho único do lote da coordenação → Direção, HTML escapado e texto puro para o SUAP) e `lib/bolsaListaPagamento.ts` (formato da lista Pix isolado num só arquivo, porque o modelo da COFIN ainda não foi definido).
