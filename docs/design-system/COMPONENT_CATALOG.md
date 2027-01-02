# COMPONENT_CATALOG

`solrecfin` (extensão 1.9.78): a tabela mantém Código, Fonte e Valor, com linhas expansíveis/recolhíveis por clique em qualquer célula. O código contém botão nativo transparente com seta de estado e quantidade de capturas, `aria-expanded`/`aria-controls`, foco preservado e ativação por Enter/Espaço. Hover/foco destacam toda a linha com tokens da paleta. A composição aparece abaixo, com subtotal, cabeçalhos, legenda e rolagem horizontal acessível. Operação: [SUAP_COMMAND_PALETTE](../integrations/SUAP_COMMAND_PALETTE.md).

Este catalogo resume os blocos oficiais do design system do SIAGES.

Esta documentacao foi atualizada porque a mudanca altera comportamento visual real em area critica de design system.

## Blocos de pagina

### `DataAvailabilityBoundary`

Callout de indisponibilidade no Layout com `role="alert"` e botão de tentativa manual desabilitado enquanto uma leitura está em andamento. Impede que uma falha inicial seja exibida como orçamento zerado; em atualização com erro, preserva os resultados anteriores e avisa sobre possível desatualização. Páginas de importação/recuperação continuam acessíveis. Usa tokens de aviso existentes e não exibe detalhes técnicos do banco.

### `PageHeader`

Cabeçalho padrão de página: eyebrow (módulo), título `h1`, descrição, `actions` e `toolbar`. Sem `title`/`eyebrow`, usa o nome da tela e do grupo de `appScreens` para a rota atual. Com `compact`, omite eyebrow, título visível e descrição e mostra `toolbar` e `actions` numa única linha (título `sr-only`), inclusive no celular: a linha não quebra, e a `toolbar` encolhe e rola na horizontal se faltar espaço (a partir de `sm` volta a poder quebrar). Ao ser montado dentro do `Layout`, registra-se para suprimir o `AutoPageHeader`.

### `SegmentedControl`

Alternador segmentado com `aria-pressed` e contagem opcional por opção. Usado para trocar visões de uma mesma tabela (ex.: Empenhos: Execução × Restos a Pagar).

### `PageBreadcrumb`

Arquivo: `src/components/design-system/PageBreadcrumb.tsx`

Trilha de navegação para telas internas (detalhe aberto a partir de outra tela), no lugar de botões "Voltar". Recebe `items` (`{ label, to? }`); o último item é a página atual. Quando montada dentro do `Layout` (sem `alwaysVisible`), promove seus itens automaticamente para a trilha única do cabeçalho global (`Módulo › Tela › Detalhe`), evitando duplicação no corpo da página. Com `alwaysVisible` renderiza inline inclusive no celular, quando a trilha é o único indicador de onde se está (consulta de um campus pela PROAD, via `CampusConsultaTrail` no `Layout`: PROAD › campus › tela). Em uso no contrato e na medição da Documentação IMR, nas telas de Bolsas, no detalhe de projeto, na consulta de campus da PROAD e na Capacitação EAD da Pesquisa de Preços. Não substitui o "Voltar" de etapas de formulário.

### `SectionPanel`

Arquivo: `src/components/design-system/SectionPanel.tsx`

Container padrão para seções com título, descrição, ações, rodapé opcional e conteúdo. Usa superfície branca, borda clara, rodapé integrado com linha divisória e raio consistente.

### `FilterPanel`

Arquivo: `src/components/design-system/FilterPanel.tsx`

Area padronizada de filtros. Deve ser usada antes de tabelas e consultas operacionais. Suporta slot de rodapé opcional (`footer`) e não tem título por padrão: os próprios campos já identificam a busca, então não use a palavra "Filtros" como título. Informe `title` só quando ele disser algo específico (ex.: "Período"). Sem título nem `actions`, o cabeçalho não é renderizado e, no celular (< 640px), o espaçamento interno cai para 12px. Em telas de listagem, coloque a busca em largura total e agrupe os selects e o botão de filtros avançados em duas colunas no celular.

### `ActiveFilterChips`

Arquivo: `src/components/design-system/ActiveFilterChips.tsx`

Barra institucional de chips e tags para filtros ativos (Eixo 04). Exibe badges individuais com remoção (`X`), botão "Limpar filtros" e contador comparativo de registros filtrados (`totalCount` / `filteredCount`). O contador é opcional; a tela de Contratos não o usa. No celular (< 640px) o chip mostra só o valor do filtro (o rótulo fica disponível para leitores de tela) e encolhe com reticências, para o botão "Limpar filtros" ficar na mesma linha.

### `DataTablePanel`


Arquivo: `src/components/design-system/DataTablePanel.tsx`

Wrapper oficial de tabela baseado em `SectionPanel`, com overflow horizontal padronizado.

- `mobile`: versão para celular (normalmente `MobileCardList` + `MobileDataCard`). Abaixo de 768px ela substitui a tabela e o painel perde a moldura, o título e a descrição (as `actions` continuam), para os cards ocuparem a tela. Sem essa prop, a tabela continua no celular com rolagem horizontal.
- `footer`: conteúdo exibido abaixo da lista nas duas versões (use para `TablePagination`).

### `ResponsiveDataView`, `MobileCardList`, `MobileDataCard`, `MobileSortControl`

Arquivo: `src/components/design-system/ResponsiveDataView.tsx`

Padrão mobile first das telas de listagem. Abaixo de 768px (`useIsMobile`) as linhas da tabela viram cards; a tabela continua igual a partir do tablet. Só uma das versões entra no DOM.

- `ResponsiveDataView`: `table` e `mobile`, para listas que não usam `DataTablePanel`.
- `MobileCardList`: lista com estados de carregamento (skeleton) e vazio.
- `MobileDataCard`: `eyebrow` (data), `badges` (situação, dimensão), `title` (identificador: NE, documento, PTRES), `subtitle` (favorecido), `value` em destaque à direita com `valueLabel`, `description` em até 2 linhas e `fields` (pares rótulo/valor em 2 colunas; campos vazios somem). Com `onClick` o card vira botão acessível por toque e teclado; `actions` (favoritar etc.) não disparam o clique do card.
- `MobileSortControl`: ordenação no celular, onde não há cabeçalho de tabela: select do campo + botão que inverte a direção.

Em uso: Planejamento, Empenhos, Descentralizações, Crédito disponível, Liquidações e Pagamentos, Rastreabilidade de PFs, Conciliação de PFs, Financeiro, Pregões e Contratos.

### `ChartPanel`

Arquivo: `src/components/design-system/ChartPanel.tsx`

Painel para graficos. Deve aceitar a paleta analitica do dashboard quando o contexto pedir comparacao visual.

### `TableSkeletonRows`

Arquivo: `src/components/design-system/TableSkeletonRows.tsx`

Skeleton reutilizavel para linhas tabulares.

### Estados de carregamento

Três níveis, do mais amplo ao mais local:
- `AppSplash`: tela de abertura só com o ícone dentro de um anel verde girando (`.splash-ring`). A parte visual é `aria-hidden`; nome, `label` e `description` ficam em `sr-only`. Com `prefers-reduced-motion`, o anel fica parado. Usada na carga inicial, na validação de sessão (`ProtectedRoute`) e em rotas fora do `Layout`.
- `PageLoadingSkeleton`: esqueleto de página (seletor/ações, 4 indicadores e painel de tabela) exibido dentro do `Layout` enquanto a rota lazy carrega, sem mover sidebar nem header.
- `LoadingState` e `TableSkeletonRows`: carregamento dentro de painéis e tabelas já renderizados.

O `Skeleton` usa a classe `.skeleton` (brilho suave azul-céu que percorre o bloco; sem animação com `prefers-reduced-motion`). Todos os estados usam `role="status"`, `aria-live="polite"` e `aria-busy`; os blocos decorativos ficam `aria-hidden` e a mensagem fica em texto (`sr-only` no esqueleto). A página `/design-system-preview` exibe os três estados.

### `RouteLoadingFallback`

Arquivo: `src/components/design-system/RouteLoadingFallback.tsx`

Fallback acessivel para rotas carregadas sob demanda. O modo `screen` renderiza o `AppSplash` em tela cheia (paginas publicas e fora do shell) e o modo `content` renderiza o `PageLoadingSkeleton`, preservando o shell global nas paginas autenticadas. Ambos anunciam o carregamento com `role="status"`, `aria-live="polite"` e `aria-busy`.

### Blocos da Pesquisa de Preços (`src/components/price-research/`)

- `PriceBasketSidebar`: painel lateral fixo da cesta do item atual com troca rápida de método (`Mediana`, `Média`, `Menor`), CV% semântico (IN 65/2021), selos de Inciso I–IV, alerta de outlier (`±25%`), menu de exclusão com justificativas prontas e trilha recolhível de cotações desconsideradas.
- `MarketSearchDrawer`: `Sheet` lateral para pesquisa em lojas via Extensão SIAGES (`v1.9.184`) com captura automática de print/frete e fallback manual por link + colagem `Ctrl+V`.
- `LocalSupplierDrawer`: `Sheet` lateral para registro de proposta direta de fornecedor (Inciso IV) e atalho para `SupplierEmailDialog`.
- `ReportExportDrawer`: `Sheet` lateral sob demanda para formalização do processo (pré-preenchido com campus e servidor), correção monetária, checklist IN 65/2021, minuta de Despacho SUAP e exportação PDF/HTML (QR Code)/XLSX/CSV.
- `SavedResearchesDrawer`: `Sheet` lateral para listar, filtrar, retomar e excluir pesquisas salvas.

### `TablePagination`

Arquivo: `src/components/design-system/TablePagination.tsx`

Rodapé responsivo de tabela (`<nav aria-label="Paginação da tabela">`) com resumo tabular (`N registros` quando há 1 página; `start–end de total` no celular e `Mostrando start–end de total` em `sm+`), seletor compacto `N / pág` (omitido automaticamente quando há apenas 1 página e `totalItems <= menor opção`) e navegação adaptativa: oculta controles quando há apenas 1 página; abaixo de `sm` exibe barra simétrica `Anterior · página / total · Próxima` com alvos de toque de 36px; em `sm+` mantém botões de primeira/anterior/próxima/última com `aria-label` e chips numerados com `aria-current="page"`.

## Componentes base
# COMPONENT_CATALOG

Este catalogo resume os blocos oficiais do design system do SIAGES.

Esta documentacao foi atualizada porque a mudanca altera comportamento visual real em area critica de design system.

## Blocos de pagina

### `SectionPanel`

Arquivo: `src/components/design-system/SectionPanel.tsx`

Container padrão para seções com título, descrição, ações, rodapé opcional e conteúdo. Usa superfície branca, borda clara, rodapé integrado com linha divisória e raio consistente.

### `FilterPanel`

Arquivo: `src/components/design-system/FilterPanel.tsx`

Area padronizada de filtros. Deve ser usada antes de tabelas e consultas operacionais. Suporta slot de rodapé opcional (`footer`).

### `ActiveFilterChips`

Arquivo: `src/components/design-system/ActiveFilterChips.tsx`

Barra institucional de chips e tags para filtros ativos (Eixo 04). Exibe badges individuais com remoção (`X`), botão "Limpar filtros" e contador comparativo de registros filtrados (`totalCount` / `filteredCount`). O contador é opcional; a tela de Contratos não o usa. No celular (< 640px) o chip mostra só o valor do filtro (o rótulo fica disponível para leitores de tela) e encolhe com reticências, para o botão "Limpar filtros" ficar na mesma linha.

### `DataTablePanel`


Arquivo: `src/components/design-system/DataTablePanel.tsx`

Wrapper oficial de tabela baseado em `SectionPanel`, com overflow horizontal padronizado.

### `ChartPanel`

Arquivo: `src/components/design-system/ChartPanel.tsx`

Painel para graficos. Deve aceitar a paleta analitica do dashboard quando o contexto pedir comparacao visual.

### `TableSkeletonRows`

Arquivo: `src/components/design-system/TableSkeletonRows.tsx`

Skeleton reutilizavel para linhas tabulares.

### `RouteLoadingFallback`

Arquivo: `src/components/design-system/RouteLoadingFallback.tsx`

Fallback acessivel para rotas carregadas sob demanda. O modo `screen` renderiza o `AppSplash` em tela cheia (paginas publicas e fora do shell) e o modo `content` renderiza o `PageLoadingSkeleton`, preservando o shell global nas paginas autenticadas. Ambos anunciam o carregamento com `role="status"`, `aria-live="polite"` e `aria-busy`.

### Blocos da Pesquisa de Preços (`src/components/price-research/`)

- `PriceBasketSidebar`: painel lateral fixo da cesta do item atual com troca rápida de método (`Mediana`, `Média`, `Menor`), CV% semântico (IN 65/2021), selos de Inciso I–IV, alerta de outlier (`±25%`), menu de exclusão com justificativas prontas e trilha recolhível de cotações desconsideradas.
- `MarketSearchDrawer`: `Sheet` lateral para pesquisa em lojas via Extensão SIAGES (`v1.9.184`) com captura automática de print/frete e fallback manual por link + colagem `Ctrl+V`.
- `LocalSupplierDrawer`: `Sheet` lateral para registro de proposta direta de fornecedor (Inciso IV) e atalho para `SupplierEmailDialog`.
- `ReportExportDrawer`: `Sheet` lateral sob demanda para formalização do processo (pré-preenchido com campus e servidor), correção monetária, checklist IN 65/2021, minuta de Despacho SUAP e exportação PDF/HTML (QR Code)/XLSX/CSV.
- `SavedResearchesDrawer`: `Sheet` lateral para listar, filtrar, retomar e excluir pesquisas salvas.

### `TablePagination`

Arquivo: `src/components/design-system/TablePagination.tsx`

Rodapé responsivo de tabela (`<nav aria-label="Paginação da tabela">`) com resumo tabular (`N registros` quando há 1 página; `start–end de total` no celular e `Mostrando start–end de total` em `sm+`), seletor compacto `N / pág` (omitido automaticamente quando há apenas 1 página e `totalItems <= menor opção`) e navegação adaptativa: oculta controles quando há apenas 1 página; abaixo de `sm` exibe barra simétrica `Anterior · página / total · Próxima` com alvos de toque de 36px; em `sm+` mantém botões de primeira/anterior/próxima/última com `aria-label` e chips numerados com `aria-current="page"`.

## Componentes base

- `Button`: cantos de 8px (`rounded-lg`), peso `700`, 36px de altura padrão, com variantes `default` (azul-céu `primary`), `secondary`, `destructive`, `outline`, `ghost`, `link`, `suap` (alias legado do default), `brand` (alias de `primary`) e `gold`.
- `Card`: superfície limpa (`bg-card`) com bordas sutis (`border-border`), raio de 12px e sombra suave.
- `Input`, `Textarea`, `Select`: superfícies neutras, borda suave, foco no azul-céu (`ring-primary/20`).
- `Badge`: padrão `span.status`, formato pílula com borda de 1px, fundo translúcido e texto contrastado (`success`, `warning`, `danger`, `info`, `brand`).
- `Tabs`: abas segmentadas com realce ativo em card branco com texto escuro e sombra leve.
- `Dialog`, `Sheet`, `Popover`, `DropdownMenu`: superfícies de alta legibilidade com elevação suave.
- `RichTextEditor`: editor TipTap do fluxo de documentos; oferece negrito, itálico, sublinhado, listas, alinhamento, desfazer e refazer. Pode destacar marcadores `[CAMPO PENDENTE]` e, quando a página solicitar, placeholders entre colchetes com o token destrutivo. Com `permiteTabelas`, mantém as tabelas ao editar (minutas de ata e contrato); sem isso, a primeira edição as descarta.
- `ArtefatosLicitacao`: pagina operacional que combina `SectionPanel`, `FilterPanel`, `DataTablePanel`, badges de tipo e botoes iconicos para abrir, copiar, baixar DOCX e excluir artefatos.
- `LicitacoesPregoes`: pagina operacional que combina `FilterPanel` rotulado em grade responsiva com campos de UASG, objeto, item e busca geral, `DataTablePanel`, `TablePagination`, badges de prazo/status e modal centralizado de detalhe para compras PNCP; a UASG e opcional na consulta institucional e nao ha card de resumo acima dos filtros.
- `AtasRegistroPrecos`: pagina operacional com `FilterPanel` sem título (`Buscar`, `Campus` com opção `Todo o IFRN` e `Vigência`), lista única de atas em `DataTablePanel` com objeto resumido, coluna `Aceita adesão?` (ícones positivo verde / negativo vermelho) e `TablePagination`; ao digitar na busca, revela inline abaixo de cada ata os itens correspondentes com valor unitário e dados de adesão (`aceitaAdesao`, `qtdLimiteAdesao`, `saldoAdesoes`), oferecendo atalhos de continuação para todo o IFRN e para o painel lateral dedicado `CaronaSheet` (com botão `Verificar adesão` sob demanda), além do `AtaDetalheSheet` com adesão por item, unidades com `Qtd. registrada` e links diretos ao PNCP.
- `Irps`: pagina operacional do módulo Licitações (`/irps`) com `PageHeader compact` + `SegmentedControl` (`IFRN`, `Minhas participações`, `Abertas (Brasil)`, `Consulta geral`), `FilterPanel` sem título com `Período` (`Em acompanhamento` como padrão em `IFRN` e `Minhas participações`, `Todos os anos` ou um ano) e seletor de `Estado (UF)` em `Abertas (Brasil)`/`Consulta geral`, checkbox `Incluir prazo encerrado` em `Abertas (Brasil)` (exibindo apenas IRPs no prazo por padrão e diferenciando vencidas com selo `Prazo encerrado`), botão expansível de filtros avançados (exceto em `Minhas participações`), `DataTablePanel` responsivo (`MobileCardList` + `MobileDataCard` no celular), suporte a deep link `?irp=` vindo das notificações e `IrpDetalheSheet` em 4 abas, mais o selo do pregão gerado (`IrpPregaoBadge`) na lista e no cabeçalho do detalhe: pregão do IFRN abre `/licitacoes-pregoes?pncp=`; o de outro órgão, sem essa tela, fica na aba `Pregão` (`IrpPregaoTab`) (`Resumo`, `Itens`, `Locais`, `Manifestações` com pré-filtro automático da UASG participante ao abrir por `Minhas participações` e expansão de locais/valor estimado por manifestação) consumindo os 6 endpoints do `/modulo-irp` via `consultar-irps-compras`.
- `CreditoDisponivel`: pagina operacional que combina `FilterPanel`, `DataTablePanel` e `TablePagination` para leitura do saldo por PTRES/PI, permitindo clicar em qualquer linha ou botão de ação para abrir o modal de drill-down `CreditoDisponivelMovimentacoesModal`.
- `CreditoDisponivelMovimentacoesModal`: modal de drill-down do Relatório de Crédito Disponível. Ao clicar em uma linha da tabela, abre diretamente na aba de empenhos do ano corrente (desconsiderando RAPs/exercícios anteriores e ordenando os empenhos do mais recente para o mais antigo), exibindo os KPI cards da origem (Crédito Disponível SIAFI, Total Descentralizado, Empenhado no Ano e Saldo a Executar), busca textual, filtro rápido por PI e abas segmentadas para visualização detalhada dos empenhos do ano vinculados àquele PTRES (número/processo, favorecido, PI/ND, descrição, status, empenhado/liquidado, saldo e atalho de inspeção via `EmpenhoDialog`) e de todas as descentralizações (data, dimensão, NC/operação, PI, ND, descrição e valor).
- `ContratoApiDetailsSheet`: drawer lateral de detalhes de contratos API com resumo visual no topo e secoes em `Accordion`, fechadas inicialmente; faturas permitem alternar o agrupamento por item ou por fatura.
- `DashboardContractExecutionTab`: aba analitica dedicada a contratos no dashboard, com Heatmap inicialmente filtrado por `Servicos Continuados (Mao de Obra Exclusiva)`, seletor global por bolhas clicaveis, grafico mensal de faturas e bullet chart de projecao anual frente ao empenhado com hover de rastreabilidade.
- `DashboardRapAnnualEvolutionPanel`: painel da aba RAP com `ChartPanel`, seletor de UG, upload CSV restrito a superadmin, grafico anual combinado e tabela resumida do historico agregado.
- `DashboardRapOrigemEmpenhosModal`: modal de drill-down da tabela "Resumo de RAPs por Origem" da aba RAP do Dashboard. Ao clicar em qualquer linha de origem/PTRES, abre modal com KPI cards resumidos da origem e tabela direta com os empenhos que possuem saldo remanescente (NE, favorecido, processo/PI, descrição, inscrito/reinscrito, liquidado no ano, saldo atual em destaque e ação para inspecionar o empenho completo via `EmpenhoDialog`).
- `DashboardOrigemAtividadesModal`: modal de drill-down da tabela "Detalhamento por Origem" da aba Exercício Corrente do Dashboard. Ao clicar em qualquer linha de origem/PTRES, abre modal com cards financeiros da seleção atual (planejado, empenhado e saldo), sendo o saldo oficial `saldo_disponivel` capturado da coluna "Saldo disponível para empenho da atividade" do Plano 8 do SUAP e o "Empenhado (SUAP)" derivado dele (planejado − saldo), de modo que Planejado − Empenhado = Saldo em cards, linhas e rodapé; abaixo dos cards, uma linha mostra o empenhado total da origem no SIAFI e, clicável, os empenhos sem atividade identificada; inclui busca textual, alternador para visualizar apenas atividades com saldo remanescente ou todas as atividades, tabela com código, descrição, dimensão/componente, PI/ND, planejado, empenhado (com a quantidade de empenhos clicável, que abre um `Popover` com os empenhos identificados — número, favorecido e valor, com aviso quando a soma difere do consumo indicado pelo SUAP — e cada item abre o `EmpenhoDialog` em modo leitura), saldo em destaque e ação para visualização e edição direta da atividade via `AtividadeDialog`.
- `DashboardSaldoADescentralizarAuditoriaSheet`: drawer lateral (`Sheet`) aberto diretamente ao clicar em qualquer célula de campus da matriz "A descentralizar por campus e PTRES" (`DashboardSaldoADescentralizar`). Exibe a memória de cálculo (planejado no Plano 8 + saldo disponível no SUAP, descentralizado com identificação explícita da fonte — saldo da conta contábil ou soma das notas de crédito —, eventual divergência entre conta e NCs, período das NCs e falta ou excesso em custeio/capital com indicação de rateio quando a conta difere das NCs) e carrega sob demanda duas abas (`Tabs`) com os registros de origem daquele recorte: **Atividades** (com valor planejado e saldo SUAP) e **Notas de crédito** (com saldo da conta contábil e lista cronológica de NCs destacando ajustes/devoluções negativos).
- `EnergiaCampus`: pagina analitica-operacional que combina `StatCard`, `ChartPanel`, `SectionPanel`, `DataTablePanel`, filtros no `HeaderActions` e upload XLSX restrito a superadmin.
- `PesquisaPrecos`: fluxo operacional em etapas que combina breadcrumb contextual clicavel com wizard, menu de exportacao, `SectionPanel`, painel de personalizacao institucional do relatorio, painel compacto de metodos de calculo, seletor horizontal de itens, sugestoes CATMAT/CATSER confirmaveis, barra compacta com icone sanduiche para abrir/retrair o painel de filtros avancados da cesta oficial e aplicar filtros a selecao mediante justificativa obrigatoria, `DataTablePanel` para revisar ate 100 referencias e previa integral do documento PDF/HTML em `iframe` isolado; `Observacoes` e editado na identificacao, enquanto `Alertas e conformidade` permanece como painel operacional externo e ausente de todas as exportacoes. Quando um item esta aberto, o topo exibe `Itens > Nome do item`, o link `Itens` retorna a lista, a entrada normal na etapa Itens sempre abre a lista antes das cotacoes, a busca oficial pendente preserva a estrutura com skeletons e bloqueia acoes dependentes, falhas oferecem nova tentativa, motivos positivos da IA ou estados sem alerta nao geram cards ou avisos visuais, e a atualizacao monetaria global fica no rodape discreto do painel de metodos com aviso transitorio sobre o mes atual.
- `SupplierEmailDialog`: modal de solicitacao de cotacao de `PesquisaPrecos`, com cabecalho, corpo e rodape no mesmo padrao dos modais operacionais; o rodape oferece a acao secundaria `Historico de e-mails`, que abre um modal dedicado com os disparos registrados da pesquisa.
- `PriceResearchValidation`: tela operacional de validação do QR Code da pesquisa de preços, baseada em `HeaderSubtitle`, `SectionPanel`, badges de status e blocos compactos para comparar hash informado e hash recalculado.
- `PriceResearchEad`: subpagina operacional de capacitacao do modulo Pesquisa de Precos, com `HeaderSubtitle`, `SectionPanel`, lista de aulas, player responsivo 16:9 em iframe `youtube-nocookie.com` e painel de gestao exibido apenas para superadministrador.
- `RequisicaoCompra`: pagina operacional que apresenta "Gestão de Requisições de Compra" no header global por meio de `HeaderSubtitle`, sem repetir o titulo na area de conteudo. O formulario usa filtro separado de favorecido e `Empenho / Nota de Empenho` em `Popover + Command` com selecao multipla, relevancia para numero completo da NE e contador no trigger; os itens ficam agrupados por NE selecionada com saldo, detalhamento, botao de remocao do empenho no cabecalho do grupo e botao `Adicionar Item` em cada grupo, eliminando badges redundantes abaixo do combobox.
- `CommandPalette`: central de comandos e busca instantânea acionada por `Ctrl+K` ou `Cmd+K` e pelo cabeçalho global. Suporta busca direta por entidades com preview de saldos: pesquisa de Empenhos por número (ex: `2026NE...`), credor, processo ou PI com exibição de saldo disponível em tempo real, omitindo empenhos com saldo zero, e abertura imediata do `EmpenhoDialog`; pesquisa de Contratos por número, fornecedor, CNPJ ou objeto com indicadores executivos na linha (vigência, badge semântico de prazo, faturas pendentes, quantidade de NEs vinculadas ao campus e saldo `A liquidar`), subfiltros de escopo (`Vigentes`, `A vencer (90d)`, `Faturas pendentes`, `Vencidos (120d)`), carimbo da última sincronização e abertura imediata do dossiê completo em `ContratoApiDetailsSheet` (5 abas e NEs clicáveis para abrir o `EmpenhoDialog`); atalhos por prefixo (`ne `, `empenho `, `contrato `, `tela `, `acao `); atalhos para todos os módulos permitidos e ações rápidas (Nova Requisição, Pesquisa de Preços, Sincronizar SUAP).
- `ContratoApiDetailsSheet`: dossiê de detalhes de contratos API (`presentation="page"` ou `"dialog"`). Quando aberto pela tela `/contratos` ou pela `CommandPalette` (com `execution` consolidado por `buildContractExecutionSummary`), exibe o cabeçalho executivo do campus (Valor Global, Empenhado Campus, A Liquidar e Faturas Pendentes), barra de execução e 5 abas (`Resumo`, `Empenhos`, `Faturas`, `Termos`, `Documentos`) com tabela de empenhos clicável para inspeção via `EmpenhoDialog`. A aba `Documentos` mostra só a Documentação IMR do contrato (`ContratoImrDocumentacao`).
- `ContratoImrDocumentacao`: card da aba `Documentos` do detalhe do contrato; carrega por `imrDocumentacaoService.getDocumentacaoDoContrato` a configuração IMR e as 12 medições mais recentes (mês, status, enviados/OK, prazo), cada uma com link para `/imr-documentacao/:competenciaId`; sem configuração, oferece **Configurar** (`/imr-documentacao?contratoApiId=`).
- `Layout`: shell global com sidebar responsiva com suporte a modo expandido (`w-72`) e modo compacto (*Rail Mode* `w-18`) com persistência em `localStorage`, tooltips flutuantes nos ícones, campo de busca com atalho visual `Ctrl K`, item ativo destacado em `sidebar-accent` com ponto azul, menu em acordeão que abre só a seção da tela atual (abrir outra seção fecha a anterior; reabrir o drawer volta para a seção atual), agrupamento só de navegação definido em `src/lib/sidebarNavigation.ts` (Refeitório e Energia dentro de Operações, Automações dentro de Administração, Almoxarifado fora do menu), hover só em dispositivos com ponteiro (variante `hover-hover:`), selo "Beta" em `accent` junto ao logotipo, header branco de 64px e drawer mobile. Não há seletor de temas: o design system Céu é único.
- `NotificationCenter`: central de notificações ativa ancorada no cabeçalho global (`Layout`). Exibe menu suspenso (`Popover`) no padrão `br-card` com cabeçalho enxuto em 1 linha, indicador numérico de não lidas no ícone e feed unificado sem ícones repetitivos com os **últimos 20 eventos** (empenhos exibidos diretamente pelo número da NE sem prefixo "Empenho" nem selo de situação, descentralizações, requisições enviadas ao fornecedor e mudanças de status de IRPs com participação do campus em `irp_status_eventos` com selo `IRP` e deep link `/irps?irp=`), valores monetários em fonte tabular, inspeção direta de empenhos via `EmpenhoDialog` e ação de marcar todas como lidas.

- `AIAssistantWidget`: widget flutuante global de chat com IA para consultas gerenciais em linguagem natural sobre contratos, empenhos, orçamento, energia e conciliação; inclui alternador de tamanho (expandir/recolher), sugestões dinâmicas de perguntas, fontes consultadas, histórico persistido localmente por usuário autenticado e suporte completo a markdown.
- `SuapeCommandPalette` (extensão 1.9.53): central de comandos e busca flutuante acionada por `Ctrl+K` ou `Cmd+K`. No SUAP, preserva as buscas e atalhos especializados, o tema integrado e o pré-carregamento de Empenhos e Contratos. Suporta comandos diretos de processos com ID explícito (`up <id>`, `enc <id>`, `encs <id>`, `vis <id>`, `cie <id>`, `<id> <cmd>` ou apenas `<id>`), permitindo acionar uploads e tramitações a partir de qualquer tela ou site, convertendo para URL absoluta do SUAP quando invocado fora do domínio. No caso do atalho `up` (ou ação de upload de documento), aciona automaticamente a automação de preenchimento dos campos (padrão `tipoConferencia: 'Cópia Simples'`, `tipoDocumento: 'Liquidação'`, `assunto: 'Liquidação'`, configuráveis no popup) via fragmento de URL `#siagesUpload=` e persistência com TTL em storage. Os comandos fixos (como `condh`, `solrecfin`, `enc`) têm o atalho configurável em **Comandos da paleta** (separados em painéis por sistema: SUAP, SIAFI e SIAGES), e os atalhos de encaminhamento, de upload e de documento são configuráveis por servidor no popup (**Modelos e preenchimentos**, `user-preferences.js`, uma linha por atalho com Editar e Excluir); os iniciais são `encdg <id>`, `encs <id>` (sem despacho, com destino opcional) e `up <id>`, e `upload <id>` usa o primeiro upload da lista. Um atalho de documento (ex.: `despliq`, sem ID) abre a clonagem do documento modelo no SUAP com assunto e texto preenchidos. Cada atalho de encaminhamento abre `/processo_eletronico/processo/encaminhar/*` ou `/processo_eletronico/processo/encaminhar_sem_despacho/*` com `#siagesEncaminhar=` quando há campos configurados; o content script MAIN world `forward-process-main.js` (restrito a essas duas rotas) preenche Despacho (padrão "Ao Diretor geral para autorização de pagamento" no `encdg`, com parágrafos preservados; omitido quando sem despacho), busca por autocompletar, Campus (padrão `CN`, id 3), Setor (padrão `DG/CN`, id 841, opção criada no Select2) e Perfil (opcional, em branco por padrão; usa os perfis carregados do SUAP ou a ordem numérica `#1`..`#10`), foca a senha quando presente e nunca a preenche nem envia o formulário. Em páginas web comuns, disponibiliza a mesma consulta ao SIAGES e a navegação para seus módulos, sem consultar dados antes da abertura explícita da paleta.

- `SuapeProcessIdBadge` (`.suape-process-id-badge`, extensão 1.9.53): badge em formato pílula com tipografia monoespaçada compacta injetado automaticamente ao lado do número/título de cada processo na tela principal de caixas de processos (`caixa_processos`) e listagens do SUAP. Oferece clique simples para copiar o ID diretamente para a área de transferência com feedback visual ("Copiado!"), atalho `Alt + Clique` para abrir a tela de upload diretamente com a automação de preenchimento de campos ativada, suporte a `MutationObserver` para paginação dinâmica e destaque visual (`.suape-badge-synced`) para processos identificados no cache de sincronização do SIAGES.

- `SuapeClickHints` (extensão 1.9.52): modo global de dicas acionado por `Ctrl+;` ou `Cmd+;`. Desde a 1.9.135 só é pré-carregado no SIAGES, SUAP, SIAFI e Comprasnet; nos demais sites o primeiro `Ctrl+;` injeta o modo no frame em uso pelo gatilho leve `on-demand-shortcuts.js`. Exibe códigos mnemônicos determinísticos sobre os controles interativos visíveis da página, derivados prioritariamente do texto visível; siglas repetidas recebem sufixos numéricos na ordem visual. Partes visuais internas de um controle, como ícone/número de um botão ARIA e texto somente leitura de um combobox Select2, não geram dicas extras; ações internas independentes, como limpar a seleção, continuam acessíveis. Links com o mesmo destino completo e áreas sobrepostas significativamente compartilham uma única dica, posicionada no primeiro ponto visual; repetições em áreas distintas continuam com dicas próprias. Enquanto o modo está aberto, a digitação filtra os pontos (mesmo com `Ctrl` mantido para preparar `Ctrl+Enter`), `Enter` abre o link na aba atual, `Ctrl+Enter`/`Cmd+Enter` abre links em uma nova aba via service worker da extensão (com resolução de elementos filhos, links relativos e fallback robusto), e `Esc` cancela, sem interferir na digitação normal fora do modo.

- `ComprasnetEtpAssistant` (extensão 1.9.21): botão adicional `br-button secondary small` na tela oficial de ETP e modal responsivo com iframe isolado, dimensionado em harmonia com os botões nativos (`Voltar` e `Concluir ETP`). O cabeçalho dispõe de botão com ícone de engrenagem para abrir as configurações da minuta (`Configurar minuta`) e campo de número do processo com botão `Buscar processo` alinhado em linha. Usa `br-card`, `br-input`, alertas, estados de foco e tokens computados do próprio Comprasnet. A prévia completa marca as demais seções somente como referência e permite aplicar exclusivamente a seção atual. O painel não oferece modo escuro próprio, não altera o `body` da página e nunca aciona `Concluir ETP`.
- `SuapePlanTableHeaders` (extensão 1.9): cabeçalhos das tabelas originais do Plano de Atividades concluído 8 viram botões de ordenação acessíveis, com indicador visual reforçado. O filtro `Exibir somente atividades com saldo` permanece no card nativo de filtros do SUAP.

### Revisão de documentos SUAP

`siages-suap-document-ai-button` é um botão iconográfico compacto inserido dentro do card nativo do documento. Usa foco visível, `aria-label`, estado de carregamento e os mesmos tokens isolados `--suape-*` do toolkit. O modal de análise é exibido no iframe do SIAGES e mantém a página SUAP ao fundo. Os resultados são somente leitura: achados, fontes, limitações e texto sugerido, sem aplicação automática. Cada achado é exibido em uma seção colapsável fechada inicialmente; o resumo oferece ações para baixar a análise em HTML, imprimir e alternar entre os modos claro e escuro. O fechamento é feito por um único botão iconográfico dentro do iframe.

## Regra pratica

- `SuapeLcCard` (`.suape-lc-card`, extensão 1.9.92): card "Lista de credores" na aba Resumo do painel do processo SUAP. Aparece só em processos de bolsa com dois ou mais estudantes (desde a 1.9.174, fica oculto quando há apenas 1 estudante — `stage: 'single'` ou lista legada com `found === 1` e sem `expected > 1`).
  - Estado e conteúdo: `aria-live="polite"`, `data-stage` (`collecting`, `reading`, `ai`, `saving`, `ready`, `existing`, `empty`, `error`), a mensagem da etapa, a linha de fatos (`N aluno(s) · N declarado(s) · N pendência(s) · via IA · conferir`) e até 3 avisos em `.suape-lc-warning`.
  - Ações: `Abrir no SIAGES` (link `suape-button` para `/lc?lista=<id>`, em nova aba) e `Remontar`/`Tentar novamente` (`suape-button-secondary`, com `confirm` quando já existe lista). Durante as etapas de trabalho nenhum botão aparece.
  - Visual: usa só os tokens `--suape-*` do toolkit (`--suape-muted`, `--suape-primary-soft`, `--suape-danger` no erro). Na tela `/lc`, as linhas extraídas por IA ganham o selo `IA · conferir` (âmbar), ao lado do selo `OCR · conferir` (violeta).
  - Card **Beneficiário** em processo de bolsa (extensão 1.9.94, atualizado na 1.9.174): com um aluno só (`stage: 'single'`), mostra `Aluno` e `CPF` do estudante (`lcStatus.beneficiario`), não exibe o card **Lista de credores** e exibe o card **RPs / NPs** consultado diretamente pelo CPF do aluno (inclusive no subtítulo do modal); com dois ou mais alunos, mostra a linha `N alunos (ver Lista de credores)` e oculta o card RPs / NPs. Enquanto a leitura não termina, mantém o nome do extrator geral, sem nota.

- `SiagesSiafiEvidence` (extensão 1.9.70): diálogo isolado `#siages-siafi-evidence`, criado somente pelo comando Ctrl+K → `print` no DH SIAFI. Inclui opção de pré-docs, nova captura, cancelamento, progresso acessível, downloads PDF/JSON e Fechar/Esc, com retorno de foco e ciclo de Tab. Não há card permanente; o diálogo e seu fundo ficam ocultos nos screenshots. O PDF começa nas telas, sem capa, cabeçalho ou rodapé; avisos de captura parcial ficam no diálogo e no JSON. Usa a paleta clara e botões de 8px do Céu, sem sobrescrever o formulário do SIAFI. Contrato: [SIAFI_EVIDENCE](../integrations/SIAFI_EVIDENCE.md).

- Filtros: `FilterPanel`.
- Tabela: `DataTablePanel` + `TablePagination`.
- Secao: `SectionPanel`.
- Grafico: `ChartPanel`.
- KPI: `StatCard` no padrão "metric" do Paretto (card branco, rótulo discreto, valor `700` colorido no tom do card, sem subtítulo quando a informação já aparece em outro ponto da tela; barra de progresso de 4px com percentual e base de cálculo ao lado via `progress` + `progressLabel`, ex.: "76,8% do planejado"; o Total planejado usa barra cheia "100%" para manter o padrão visual da linha); `stitchColor` define apenas a cor do ícone e da barra (azul, azul-céu, âmbar, verde ou vermelho semânticos).



- Almoxarifado: página operacional que combina HeaderActions, StatCard, FilterPanel, DataTablePanel, Tabs e Dialog para catálogo, saldos e movimentos, com estados explícitos de estoque crítico.
- `InsumosDashboardView`: painel analítico autônomo e reutilizável (`src/components/refeitorio/InsumosDashboardView.tsx`) para gestão de insumos e consumo de materiais. Inclui toolbar de filtros (período, bloco, tipo de ambiente e insumo), cards executivos (Total de Requisições e Valor Total Gasto em R$), gráficos analíticos (Distribuição por Categoria em rosca, Valor Gasto com Insumos em barras, Consumo Geral de Insumos em barras com toggle Top 8/Todos e ranking Top 5 Ambientes), além de modal completo de Detalhamento Analítico com busca e paginação.
O acordeao Resumo financeiro por dimensao segue a estrutura nativa do SUAP e exibe os totais das quatro colunas financeiras agrupados por dimensao.

- Na revisão de documentos SUAP, o ícone de histórico fica ao lado do ícone de geração e carrega a última análise salva sem baixar novamente o PDF.

### Consulta de contratos e empenhos (setembro de 2026)

`RecordDetailsPage` apresenta detalhes dentro do shell com retorno e gestão de foco.
`EmpenhoDialog` e `ContratoApiDetailsSheet` aceitam `presentation="page"` para os
módulos de consulta; o padrão continua sendo modal nos demais consumidores.
Empenhos adota `DataTablePanel`, colunas financeiras separadas e edição explícita.
Contratos adota lista compacta, filtros de prazo/faturas e abas de detalhes.
Consulte [o fluxo completo](../frontend/CONTRATOS_EMPENHOS_UI.md).

## RDs SUAP

`SuapRdCaptureNotice` explica coleta incompleta e prévia ainda não aplicada no dashboard e no detalhe de empenho, antes de mostrar ausência específica de RD. Compartilha cache por órgão/campus/unidade e usa os tokens de texto/alerta existentes; falha de metadados não é interpretada como ausência de aplicação. Não cria ações de coleta ou aplicação nessas telas.

A 1.9.57 acrescenta `Revalidar tudo na próxima coleta (mais demorado)` como checkbox opcional no bloco de RDs, desligado por padrão, para unidade ou lote. Popup e `SuapRdSyncCard` mostram quantidades reaproveitadas/relidas e relações reaproveitadas, explicam concluídas permanentes e pendentes atualizadas. O cartão usa `Aplicar conferência das RDs`. Não associa esses controles ao fluxo de atividades.

O popup Suape 1.9.56 separa atividades e RDs em seções nomeadas. As RDs têm grupos por unidade e todas as unidades, com descrição, progresso, coleta/retomada e pausa/aplicação condicionadas ao estado. O log de atividades fica no bloco do plano e o progresso de RDs nos respectivos grupos; as ações não desabilitam controles do outro fluxo. Os botões de aplicação identificam explicitamente o dado e o escopo.

`SuapRdSyncCard` (Importação de dados) acompanha a coleta da extensão e oferece atualização, prévia, aplicação e reversão por unidade; `SuapRdPreview` pagina a conferência das RDs; `SuapRdMovements` usa `SectionPanel` no detalhe do empenho para os valores assinados, referências e pendências. Reutilizam os tokens e componentes atuais. Comportamento: [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).

### Documentação Mensal IMR (`src/components/imr/`)

- `ImrContratoConfigDialog`: modal de configuração de contrato IMR (`max-w-6xl`) com importação de `contratos_api`/prepostos, escolha de presets de checklist e editor tabular em linhas (`Table`) com número, nome do documento, metadados SUAP (tipo, conferência, assunto), checkbox de anexação automática e ações inline de reordenar/remover.
- `ImrDocumentoPreviewSheet`: drawer de inspeção do documento enviado pelo fornecedor com visualização de PDF via Signed URL, preview tabular de planilhas XLSX/XLS/CSV/ODS (`parseSpreadsheetPreview`) e ações de parecer fiscal (OK, Pedir ajuste com motivo, N/A).
- `ImrLinkFornecedorDialog`: modal de compartilhamento do link revogável `/portal-fornecedor/imr/:token`, controle de validade/revogação e envio de convite ou pendências por e-mail (`imr-notificar-fornecedor`).
- `imrStatusUi.ts`: mapeamento canônico de badges e rótulos de status de competência, revisão fiscal e upload no SUAP usando exclusivamente tokens semânticos do Design System Céu.
