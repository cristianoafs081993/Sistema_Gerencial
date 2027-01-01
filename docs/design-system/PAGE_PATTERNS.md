# PAGE_PATTERNS

Este documento resume as diretrizes de composição e padrões visuais de páginas do SIAGES.

## Shell global

O shell principal em [Layout.tsx](../../src/components/Layout.tsx) usa a estrutura de sidebar e header:

1. **Sidebar Responsiva (Expandida e Rail Mode)**: Fundo branco (`bg-sidebar`), borda divisória sutil, suporte a recolhimento compacto para modo ícones (`w-18`) com tooltips acessíveis e persistência em `localStorage`;
2. **Identidade da Marca**: Logotipo institucional do SIAGES no topo com selo "Beta" em `accent` e legenda em caixa alta espaçada (design system Céu, sem mascote);
3. **Busca e Command Palette Global (`Cmd+K` / `Ctrl+K`)**: Botão/campo compacto de pesquisa rápida em pílula no header com atalho visual `Ctrl K` (lupa no celular) que abre a Command Palette para navegação instantânea por telas, módulos e ações rápidas;
4. **Header (`br-header`)**: Barra superior branca e sólida de 64px com sombra sutil, trilha de contexto da tela atual (`Módulo › Tela › Detalhe`) à esquerda e ações/metadados da tela seguidos pelo bloco fixo de busca rápida (`Ctrl K`), notificações e avatar à direita. O aviso de atualização dos dados usa `HeaderSyncStatus`, que some abaixo de `md` e corta o texto longo nas telas médias;
5. **Grupos de Módulos (Sidebar)**: Títulos capitalizados em `14px` (`text-sm font-semibold`, sem caixa alta), com ícone de `16px` em cor de destaque quando a tela atual está na seção e chevrons dinâmicos que rotacionam suavemente; itens de tela recuados em `13px` (`font-medium`) e subitens de terceiro nível em `13px` (`font-normal`). Funcionam como acordeão: só a seção da tela atual abre por padrão, e o agrupamento do menu fica em `src/lib/sidebarNavigation.ts` (independente dos grupos de permissão de `appScreens`). O drawer não tem busca nem atalhos próprios (a busca fica no header); no celular o drawer fecha ao tocar num item, ao trocar de rota ou com Esc;
6. **Item Ativo**: Links de navegação ativa recebem fundo `sidebar-accent`, texto `sidebar-accent-foreground` em negrito e um ponto azul à direita;
7. **Submenus Expansivos**: Subitens com pontos discretos indicando a rota ativa com recuo visual;
8. **Responsividade**: Drawer lateral acionado via botão hambúrguer para dispositivos móveis;
9. **Scrollbars**: Rolagem fina com trilha invisível e cantos arredondados na navegação interna;
10. **Carregamento de Rotas**: Rotas lazy usam `RouteLoadingFallback`: páginas públicas e a validação de sessão exibem o `AppSplash` (ícone com anel girando) e páginas internas mantêm sidebar/header visíveis com o `PageLoadingSkeleton` na área de conteúdo. Carregamentos dentro de painéis usam `LoadingState`; dentro de tabelas, `TableSkeletonRows`. Evite spinners avulsos com cores fixas.
11. **Cabeçalho de página padrão**: toda tela interna começa com `PageHeader` (eyebrow com o módulo, título, descrição curta, ações à direita e barra secundária opcional). Se a página não declarar o próprio `PageHeader`, o `Layout` exibe o cabeçalho automático (`AutoPageHeader`) com módulo e nome da tela registrados em `src/lib/appScreens.ts`. **Exceção — módulo Orçamentário** (Dashboard, Planejamento, Descentralizações, Crédito disponível, Empenhos): sem eyebrow, título nem descrição visíveis; o topo da página fica só com o seletor de visão e as ações/filtros na mesma linha (`PageHeader compact`), e o `h1` permanece `sr-only` para acessibilidade. As telas **Limpeza e Manutenção** (`/manutencao`, que já abre nas abas Dashboard / Visão Geral / Ocorrências), **Refeitório › Dashboard** (`/refeitorio/insumos`, cujo painel tem título próprio), **Licitações › Pregões** (`/licitacoes-pregoes`), **Licitações › Atas** (`/atas-registro-precos`) e **Financeiro › Liquidações** (`/liquidacoes-pagamentos`, que abre direto nos filtros e na lista de documentos hábeis, sem os cartões de resumo superiores) também omitem o cabeçalho automático visível (`COMPACT_HEADER_SCREENS` em `PageHeader.tsx`). Não crie `h1` avulsos em páginas internas.
12. **Troca de visão**: alternâncias entre visões de uma mesma tela (ex.: Execução × Restos a Pagar, Orçamento × RAP × Contratos) usam `SegmentedControl` ou `Tabs` na barra secundária do `PageHeader`, nunca abas "folder" nem listas de abas duplicadas para desktop e mobile.


## Textos e encoding

- Todos os textos e documentações devem estar em conformidade UTF-8.
- Após alterar copies de UI ou documentações do design system, execute:
  ```powershell
  npm test -- src/__tests__/encoding.test.ts
  ```

## Padrão 1: tabela operacional

Estrutura:
1. `PageHeader` (título, descrição e `SegmentedControl` quando houver visões; ações globais podem continuar em `HeaderActions`)
2. `FilterPanel` (busca e filtros principais visíveis; filtros avançados em "Mais filtros")
3. `DataTablePanel` (Tabela com overflow horizontal)
4. `TablePagination` (Paginação no rodapé)

As tabelas devem usar cabeçalho suave, linhas com divisores claros, efeito de hover suave (`row-hover`) e tipografia tabular `IBM Plex Mono` para dados.

### No celular (mobile first)

Abaixo de 768px a tabela não é encolhida: cada linha vira um `MobileDataCard` (via `DataTablePanel mobile` ou `ResponsiveDataView`). Regras:

1. O card mostra primeiro o que identifica e o que importa: data e situação no topo, identificador como título, valor principal em destaque à direita. Colunas secundárias vão para `fields` ou ficam no detalhe.
2. A ordenação que existia no cabeçalho da tabela passa para `MobileSortControl`, acima da lista.
3. Filtros: busca em largura total; selects e "Mais filtros"/"Opções" em duas colunas.
4. Indicadores (`StatCard`) em 2 colunas no celular; o `StatCard` já reduz espaçamento e fonte abaixo de 640px.
5. A paginação vai no `footer` do `DataTablePanel`, para aparecer nas duas versões.

## Padrão: Contratos

`/contratos` segue o padrão de tabela operacional sem indicadores: `PageHeader compact`, busca em `FilterPanel`, visões (`Vigentes`, `A vencer em 90 dias`, `Com faturas pendentes`, `Vencidos (120d)`, `Favoritos`) em `SegmentedControl` com a contagem de cada uma, e `DataTablePanel`. O status de sincronização no cabeçalho e no resumo do detalhe identifica explicitamente o Comprasnet (`Sincronização Comprasnet: ...`), enquanto falhas na consulta complementar de documentos e NF-e no PNCP não aparecem para o usuário: ficam só na Central de Observabilidade (`/importacao-dados`, base **Documentos e NF-e de Contratos (PNCP)**). Cada contrato mostra a vigência em `Badge` (`success` > 90 dias, `warning` até 90 dias, `danger` vencido ou encerrado). Fatura pendente aparece só no badge (**N fatura(s) pendente(s)**), sem barra lateral nem fundo colorido na linha ou no card; o carregamento usa `PageLoadingSkeleton`. As regras de cada visão ficam em um único predicado (`matchesView`), usado no filtro e nas contagens.

## Padrão 2: consulta com KPIs e tabela

Estrutura:
1. `HeaderActions`
2. Grid responsiva de `StatCard` (KPIs)
3. `FilterPanel`
4. Tabela operacional com paginação

## Padrão 3: importação de arquivo

Estrutura:
1. `HeaderActions` com botões primários/secundários dinâmicos;
2. Informações e progresso de carregamento;
3. Exibição de cards ou tabelas com estados de erro/sucesso explícitos.

## Padrão: Mapeamento de Processos (tela cheia)

`/mapeamentos` ocupa a área inteira do `Layout` (sem `PageHeader`). A barra própria (`ProcessMappingNavbar`) organiza os controles em três blocos balanceados: à esquerda, o seletor de processo e o alternador de visão (Fluxograma / Matriz / Guia); ao centro, as ferramentas de viewport e grade do canvas quando no modo fluxograma; e à direita, a busca rápida e o botão de exportação. Elementos soltos ou redundantes (como atalhos de restauração global e links repetidos de retorno) foram removidos para manter foco operacional. O título principal fica `sr-only`, pois o módulo e a tela já aparecem no cabeçalho global e na navegação. A criação de etapas ocorre de forma contextual no próprio fluxograma: ao clicar no botão `+` ao lado de qualquer etapa existente (`ProcessMappingNodeCard`), um menu contextual permite escolher o tipo de nó a inserir (Tarefa, Decisão ou Fim) com ligação e posicionamento automáticos, ou iniciar conexão manual com outra etapa. Cores usam a escala `brand-*` (azul-céu) e `slate-*` neutros; âmbar e vermelho são reservados a decisões e fins de processo. O canvas do fluxograma (`ProcessMappingCanvas`) possui contenção estrita de rolagem e arrasto com limites superiores e esquerdos fixados em zero (`maxY = 0`, `maxX = 0`), garantindo que o topo da primeira raia permaneça alinhado diretamente ao cabeçalho ao rolar ou arrastar para cima, sem criar espaço em branco vazio.

## Padrão 4: dashboard analítico

Estrutura:
1. `PageHeader` com descrição da visão ativa, filtros (`DashboardFiltersSheet`) nas ações e `Tabs` das visões na barra secundária; os painéis "Detalhamento por origem" e "RAP por origem de recurso" não têm título visível nem descrição (o cabeçalho das colunas, ou a faixa de legenda no celular, já identifica a tabela); o nome fica só no `aria-label` da região; no celular o botão Filtros fica na mesma linha das abas (abas com `px-3` abaixo de `sm` e, abaixo de 400px, botão só com ícone e contador, com o rótulo em `sr-only`);
2. Uma única linha com 4 cards em forma de funil (`<ol aria-label="Funil de execução">`): Planejado → Descentralizado → Empenhado → Liquidado/Pago, mesmas etapas do app mobile. Cada card abre os registros da etapa correspondente (`/planejamento/campus`, `/descentralizacoes`, `/empenhos`, `/liquidacoes-pagamentos`) quando o usuário tem acesso à rota. Toda barra usa o Planejado como régua; Planejado, Descentralizado e Empenhado exibem a legenda com a razão entre etapas ("93,0% do planejado · 100,0% do descentralizado"), enquanto **Liquidado / Pago** omite os textos percentuais abaixo das barras para manter a altura compacta. Cada número aparece uma só vez na tela; não há mais um gráfico de funil separado;
3. Velocímetros (`GaugeChart`) de Empenhado/Descentralizado e Liquidado/Descentralizado;
4. `DashboardContractSpendPanel` ("Gasto mensal por contrato", largura total): uma linha por contrato com os 5 em destaque e o restante em "Outros" (só na legenda, com link para `/contratos`), seletor `SegmentedControl` 5 maiores (só contratos recorrentes) / Favoritos, botão **Favoritar contratos** (modal com busca e filtro para favoritar/desfavoritar qualquer contrato do campus, inclusive os que estão em Outros), estrela clicável por item na legenda em lista embaixo (nome curto + número) e toque na linha da legenda para destacar uma série. O tooltip exibe o nome/quantidade das faturas daquele contrato no mês, e clicar no mês ou no botão **Detalhar faturas** (no celular, os dois botões ficam lado a lado em duas colunas com rótulos curtos "Faturas" e "Favoritar"; o nome completo fica no `aria-label`) abre o modal `DashboardContractSpendDetailDialog` com todas as faturas agrupadas por contrato. Cores categóricas em ordem fixa (`#257de0`, `#f47230`, `#00b894`, `#f2a600`, `#ee7fac`); a cor segue o contrato ao trocar de critério. Substituiu o antigo gráfico "Evolução da execução";
5. Tabela "Detalhamento por origem" (os antigos gráficos "Descentralizações" por dimensão e "Top naturezas" foram removidos para limpar a tela), seguida — quando houver empenhos fora do plano — da seção **Fora do plano** e logo abaixo da tabela "RAP por origem de recurso" (`DashboardRapOrigemPanel`, o mesmo painel da aba RAP). Ambas as tabelas por origem seguem o mesmo padrão visual, vêm ordenadas do maior para o menor saldo e exibem linha de **Total** ao final (`TableFooter` no desktop/tablet). No celular (`ResponsiveDataView`, abaixo de 768px) as duas tabelas viram listas compactas (`DashboardOrigemMobileList`) com a linha **Total** ao final: uma linha por origem com percentual, barra fina, valores curtos ("R$ 2,3 mi de R$ 3,4 mi") e saldo; o toque abre o mesmo modal de detalhes.

Séries seguem a ordem azul-céu `#1E88E5`, ciano `#00B7DC`, azul profundo `#1565C0`, âmbar `#F2A93B` e verde `#2E9E6A`. Evite gradientes em texto, brilhos decorativos e cartões que repetem o mesmo valor.

## Padrão 5: autenticação

A tela desktop de autenticação usa composição dividida:

1. painel institucional à esquerda com imagem temática em baixa opacidade;
2. camada verde escura translúcida sobre a imagem para preservar o contraste;
3. marca, mensagem de produto e informações institucionais acima das camadas decorativas;
4. formulário de acesso em superfície branca à direita;
5. em telas menores, o painel ilustrado é ocultado e o formulário ocupa toda a largura.

## Padrão 6: fluxo assistido auditável

Usado em processos com IA e decisão humana, como pesquisa de preços:

1. `HeaderActions` concentra modelo, importação, salvamento e saída;
2. uma faixa inicial explica etapas, fonte e limite da automação;
3. metadados obrigatórios aparecem antes da execução;
4. itens são revisados individualmente antes da chamada externa;
5. um painel compacto de métodos de cálculo destaca o método estimado, deixa indicadores auxiliares em menor hierarquia visual e mantém configurações secundárias, como atualização monetária, no rodapé discreto do painel;
6. `DataTablePanel` mantém fonte, valor original, valor comparável, aderência e justificativa visíveis;
7. a ação final valida pendências e salva o snapshot antes de gerar o relatório.

Durante consultas externas, a página deve preservar sua hierarquia e dimensões com skeletons contextuais. Estado vazio só aparece depois de uma resposta bem-sucedida sem registros; falhas mostram mensagem inline e uma ação de nova tentativa. Controles que dependem do resultado permanecem desabilitados enquanto a consulta estiver pendente.

Na etapa final, a prévia deve reutilizar o mesmo documento HTML da exportação em um `iframe` isolado e somente leitura, evitando resumos paralelos que possam divergir do arquivo. Alertas de conformidade permanecem em painel externo claramente identificado e nunca integram as exportações.

## Antipadrões a evitar

- Reintroduzir folhas de estilo separadas para sobrescritas de tokens visuais concorrentes.
- Criar cards, tabelas ou formulários customizados ad hoc sem reutilizar os componentes oficiais de `src/components/design-system`.
- Quebrar a curva de transição suave (`spring`) ou a paleta de contraste acessível do Dark Mode.

## Padrao 7: painel embarcado em sistema externo

O painel da extensao usa namespace CSS exclusivo, ocupa primeiro a coluna lateral/timeline e cai para o conteudo principal quando ela nao existe. Dark e o modo inicial; light e recolhimento sao preferencias persistidas. A navegacao inicia em Resumo e preserva a disponibilidade independente das ferramentas durante sincronizacoes longas.

Para o Comprasnet, o launcher usa `br-button` junto às ações do ETP e abre um modal `br-modal` responsivo, sem alterar o layout da página. O iframe recebe tokens computados do site (`--comprasnet-*`) e aplica uma folha isolada com `br-card`, `br-input`, alertas e foco acessível. A prévia total é uma referência de leitura; somente o card da seção aberta recebe controles de aplicação e as demais orientam o avanço manual no sistema externo. Não há tema escuro próprio e a ação `Concluir ETP` nunca é automatizada.

## Padrao 8: dashboard Cloudscape-inspired (prototipo)

Para validacoes de layout sem risco para a rota oficial, usar uma rota isolada com:

1. cabecalho de contexto com titulo, subtitulo e acoes de retorno/atualizacao;
2. abas compactas para os recortes principais do painel;
3. filtros globais em drawer lateral, com contagem de filtros ativos e limpeza explicita;
4. KPIs em paineis densos, neutros e comparaveis, mantendo o verde institucional nos estados ativos;
5. `ChartPanel`/Recharts preservados quando os graficos existentes ja atendem a necessidade;
6. tabelas de apoio com dados do `DataContext`, estados vazios e leitura tabular.

A implementacao de referencia esta em `/dashboard-cloudscape-preview`; a rota `/` permanece o dashboard de producao.

## Padrao 9: modelagem e gestao de processos BPMN (/mapeamentos)

A tela de mapeamento operacional de processos adota arquitetura de estúdio interativo com suporte unificado às rotas `/mapeamentos` e `/mapeamentos/:mappingId`:

1. **Top Navbar Especializada**: seletor de processos ativos com código e categoria, controles integrados de navegação/zoom (ampliar, reduzir, ajuste automático, restaurar e alternar grade), paleta ágil de novos nós (Tarefa, Decisão e Fim de Processo), busca rápida em tempo real com realce no fluxo e alternador de três modos de visualização (Fluxograma, Matriz e Guia de Execução);
2. **Integração Edge-to-Edge no Shell**: integração direta ao shell principal (`Layout.tsx`) sem margens externas superiores ou laterais redundantes (`p-0` e `max-w-none`), preenchendo 100% da altura e largura úteis entre o header e a sidebar da aplicação, com raias operacionais alinhadas diretamente ao topo e à esquerda inicial (`x: 0, y: 0`), superfícies sólidas contínuas eliminando o aspecto flutuante e canvas infinito sem barras artificiais sobrepostas;
3. **Visão Fluxograma (Canvas)**: raias operacionais (swimlanes) horizontais com cores setoriais sólidas, borda de identificação e badges de setor fixos, conectores ortogonais em degrau com cantos arredondados suaves (`r: 8px`), roteamento inteligente para gateways (distribuindo saídas entre vértices do losango) e desvio superior para fluxos de retorno (loopback), handles interativos nos pontos de dobra das linhas para reposicionamento manual por arraste, barra flutuante de ajustes de conexão (portas de entrada/saída, estilo contínua/tracejada, escolha de origem e destino, rótulo digitado em campo na própria barra — sem `window.prompt` — e reset de traçado), grade comutável, dicas contextuais flutuantes no rodapé e nós interativos com identificador `PASSO XX`;
4. **Visão Matriz (Tabela Operacional)**: tabela densa com filtros por links de sistemas, modelos e pendências, com colunas para responsáveis, SLA, base legal e atalhos diretos;
5. **Visão Guia de Execução**: visão orientada a tarefas com progresso geral animado, lista sequencial de cartões, checklists interativos funcionais e botões de acesso direto a sistemas oficiais;
6. **Drawer de Detalhes (`NodeDetailDrawer`)**: gaveta lateral deslizante com as abas Procedimento (título, detalhamento, raia responsável, base legal, entradas/saídas e o checklist operacional da etapa), Automações (várias por etapa, em cartões recolhíveis) e Links & Sistemas (vários sistemas por etapa, com presets para SUAP, Compras.gov.br, SIAFI, PNCP, SEI e AGU). Código, status, tipo de fluxo e SLA não são editáveis nessa gaveta. Todas as abas abrem em modo de leitura; os formulários só aparecem após clicar em "Editar" no rodapé (o checklist continua marcável e aceita novos itens na leitura);
7. **Modais Auxiliares**: modais acessíveis para exportação/impressão em PDF e JSON e criação de novos processos;
8. **Integração com o SUAP**: quando acessado com parâmetro `?suapId=...`, sincroniza os nós e reflete a etapa atual do processo nos modos de visão com interface limpa e foco no fluxo operacional; no painel da extensão injetado no SUAP (`process-toolkit.css`), o cabeçalho do card exibe de forma enxuta apenas a identificação "Caminho do processo" e o link "Mapa completo ↗", sem título intermediário redundante, enquanto o rótulo "Mapeamento aplicado" e o dropdown de seleção do fluxo BPMN ficam alinhados na mesma linha horizontal (`display: flex; align-items: center; justify-content: space-between;`), com tooltips nativos em hover para títulos longos de etapas truncadas por reticências.


## Detalhe de contrato (`ContratoApiDetailsSheet`, modo página)

A listagem de Contratos continua sendo tabela. O detalhe aberto pelo contrato segue a organização do app mobile, em abas: **Resumo** (cards nesta ordem: objeto; logo abaixo, origem, garantia e gestão e fiscalização; alertas; execução no campus; e um card **Itens** enxuto, com descrição, número, quantidade, valor contratado e executado de cada item, sem o histórico do item e sem acordeão), **Empenhos** (empenhos vinculados ao campus, incluindo RAP), **Faturas** (faturas e NF-e/instrumentos de cobrança), **Termos** (histórico do contrato) e **Documentos** (só o card **Documentação IMR**, com as medições mensais do contrato e link para a conferência de cada uma; os cards de ocorrências/despesas e de anexos PNCP/Compras.gov.br não aparecem no modo página, e o botão **Documentação IMR** saiu do cabeçalho). O cronograma contratual não é exibido. Cada fatura é um bloco limpo com número, situação, referência, valor líquido, datas (emissão, vencimento, ateste, liquidação, pagamento), empenho, Doc. SIAFI (`raw_data.sfadrao_id`), processo e chave da NF-e (`chave_nfe`); glosa, juros, multa e repactuação só aparecem quando existem. O cabeçalho mostra o status Vigente / A vencer (até 90 dias) / Encerrado e não exibe o badge **Origem Reitoria**, que também não aparece na listagem de Contratos nem na paleta de comandos. No modo página nenhuma seção usa acordeão: histórico, faturas e NF-e sem fatura são cards sempre abertos (`DetailSection`). A tabela do histórico do contrato não tem as colunas UG e Retroativo, as faturas não listam os itens vinculados, e a aba Documentos não repete Gestão e fiscalização (os gestores e fiscais ativos ficam só no card do Resumo, sem o histórico de pessoas já vinculadas). O modo diálogo mantém o layout único em acordeões. No celular (< 640px), o topo do modo página tem seta sem fundo, número do contrato e o link do PNCP só como ícone na mesma linha; abaixo, o fornecedor em destaque e as datas de vigência em cinza. O selo **Vigente** não aparece nesse tamanho (A vencer e Encerrado continuam), e a moldura externa some (`flatOnMobile` em `RecordDetailsPage`) para não haver cartão dentro de cartão.

## Prévia e movimentos de RDs

Dashboard e detalhe do empenho distinguem ausência de associação após aplicação, coleta ainda incompleta e conferência pronta sem aplicação. O aviso de captura informa progresso e orienta retomar pela extensão/concluir/aplicar em Importação de dados, preservando os controles próprios de cada fluxo.

Na 1.9.57, o bloco de RDs oferece a opção excepcional de revalidar tudo antes de iniciar unidade/lote. A coleta normal reaproveita concluídas permanentemente e consulta novas/pendentes; canceladas passam por conferência periódica. Progresso distingue detalhes relidos/reaproveitados e relações reaproveitadas. A prévia continua completa e exige aplicação explícita, mesmo com snapshots copiados.

O popup da extensão 1.9.56 apresenta blocos separados `Atividades — Plano 8` e `RDs — Requisições de despesas`. Cada bloco explica os dados atualizados e oferece ações da unidade atual ou de todas as unidades. As RDs agrupam coleta/retomada, pausa e aplicação por escopo, com progresso próprio. A aplicação de atividades também identifica unidade ou lote. Os controles de um fluxo permanecem disponíveis durante a execução do outro; nenhum botão inicia os dois. A conferência no SIAGES fica como link no bloco de RDs.

Importação de RDs acompanha a captura iniciada pela extensão (unidade atual ou todas as unidades), mostrando unidade/campus, atualização do progresso persistido e prévia paginada. A lista de empenhos não exibe contagens de movimentos RD nem o total histórico de operações; esses resumos não disparam consultas RD nessa tela. No detalhe, o resumo de dotações, reforços, anulações e líquido fica alinhado ao lado do título **Histórico de Operações**; em telas estreitas, os itens quebram em linhas. A tabela de RDs acrescenta a data de cadastro original do SUAP e mantém RD, tipo de movimento, RO/natureza e atividade. A seção **Liquidações** aparece acima de **Subitens do Empenho**. Valores de dotação e reforço ficam verdes; anulação fica vermelha. A antiga tabela de histórico SIAFI do empenho não é mais exibida. Estados de carregamento, erro de consulta e ausência de RD são distintos. Veja [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).

### Documentação Mensal IMR (`/imr-documentacao`, `/imr-documentacao/:competenciaId` e `/portal-fornecedor/imr/:token`)

- Todas as páginas internas do SIAGES usam `PageHeader` e `AutoPageHeader` sem bloco visível de eyebrow, título `h1` ou descrição antes do conteúdo: o `h1` permanece apenas em `sr-only` para acessibilidade, e o topo exibe somente `toolbar` (abas/filtros rápidos) e `actions` (botões) na mesma linha.
- `/imr-documentacao` segue o padrão de tela operacional do Design System Céu: `PageHeader` compacto com `SegmentedControl` entre **Contratos configurados** (primeira aba, aberta por padrão) e **Medições do mês** à esquerda e ações primárias (`Portal Fornecedor (SUAP)`, `Adicionar contrato` e `Abrir mês`) à direita, seguido de KPIs compactos, `FilterPanel` e `DataTablePanel` com fallback responsivo `MobileCardList` / `MobileDataCard`. Abaixo de 1024px o cabeçalho empilha: abas e mês/ano em cima e as ações numa linha própria; no celular (< 640px) as abas ocupam a largura toda e as ações usam rótulos curtos (**Portal**, **+ Contrato**, **Abrir mês**), com o nome completo em `aria-label`. Os cards recebem a lista como filhos de `MobileCardList` (`isEmpty`/`empty`), não por `items`/`renderItem`. A lista de contratos mostra só número e fornecedor (sem selo Ativo, contagem do checklist ou status da medição); só contrato inativo ganha o selo **Inativo**. **Abrir mês** abre o diálogo `ImrAbrirMesDialog`, onde o fiscal primeiro escolhe o mês/ano da competência e em seguida vê os contratos ativos sem medição naquele mês (todos marcados por padrão) para escolher quais abrir. O painel da tabela de contratos em `/imr-documentacao` não repete título nem descrição redundantes e o cabeçalho da tela não exibe seletor de mês/ano. Os itens do checklist não pedem formato nem instruções: toda linha aceita PDF ou planilha, e planilha é sempre convertida para PDF antes de ir ao SUAP. O portal do fornecedor mostra só o nome do documento. Os links para `/portal-fornecedor` (cabeçalho e diálogo do link do fornecedor) abrem em nova aba só a partir do tablet; no celular abrem na mesma janela, porque nova aba tira o usuário do app instalado. O portal não mostra atalho de volta ao SIAGES, porque o fornecedor não tem acesso às demais telas. Todos os itens são obrigatórios, então não há rótulo Obrigatório/Opcional nem caixa para marcar isso: o botão de concluir do portal fica sempre ativo e, se faltar item, um aviso lista os itens que faltam. Cada linha mostra número, nome e status numa única linha de título. Na conferência do fiscal (`/imr-documentacao/:competenciaId`), os botões **OK**, **Ajuste** e **N/A** ficam sempre na mesma linha (`flex-nowrap`), inclusive no celular, e a tabela rola na horizontal se faltar espaço. Quando um mesmo arquivo cobre mais de um item, o fornecedor marca o checkbox **Já enviei em outro item** (vincula direto quando só existe 1 outro item anexado ou abre o seletor do item quando existem 2 ou mais; desmarcar desfaz o vínculo); a linha passa a mostrar "Enviado junto com #N" (com seletor inline quando há múltiplas opções), o fiscal vê a indicação e pode dar OK, e essa linha não gera anexo próprio no SUAP (`enviado_em_documento_id`, ação `mark_sent_in_other` da Edge Function `fornecedor-imr-portal`).
- `/imr-documentacao/:competenciaId` concentra a barra de progresso da conferência, vinculação de processo SUAP + controle da fila automática em `SectionPanel`, checklist linha a linha com ações de check/rejeição inline e abertura do `ImrDocumentoPreviewSheet`, além de histórico de auditoria.
- `/portal-fornecedor/imr/:token` utiliza layout público limpo sem sidebar (mesmo padrão da rota pública de feedback), mantendo tokens Céu, identificação de CNPJ antes do checklist e cards claros por linha de documento.

## Padrão: Projetos (`/projetos` e `/projetos/:codigo`)

Visão geral sem barra de abas e sem linha de título/vigência visível (o título fica só no `PageHeader` sr-only). O módulo usa cor por eixo (`EIXO_CORES` em `components/projetos/shared.tsx`: SIAGES `#1E88E5`, AMARES `#F47230`, SGCE `#2E9E6A`) na faixa superior e no nome dos cartões, no chip e na borda esquerda das metas, nas barras de entregas e no cronograma; evite tons cinza para estados neutros (semáforo "Não iniciado" e meta "Prevista" usam `info`, "Em andamento" usa `brand`). `KpiTile` com ícone e faixa colorida, em 2 colunas no celular e 4 no desktop; cartões de eixo com semáforo em `Badge` e três `ProgressRow`: entregas na cor do eixo, gasto em âmbar (`warning`), prazo em azul (`info`); cronograma consolidado e indicadores. Não há painéis "Precisa de atenção" nem "Desembolso" na página: o `KpiTile` "Desembolso" (com `onClick`, vira botão com chevron) abre um `Dialog` com as parcelas, e tocar numa parcela abre o formulário de recebimento. No detalhe, o `PageHeader` só tem o `SegmentedControl` das abas (sem ações), com rótulo curto "Prazos" no celular para caber sem rolagem; o caminho "← ProTAD / EIXO" fica dentro do cartão-resumo. O cronograma é uma grade mensal com a coluna da meta fixa e rolagem horizontal abaixo de 760px, linha vermelha de hoje e preenchimento proporcional às entregas feitas. Formulários (entrega, gasto, parcela, indicador, unidade) abrem em `Dialog` de largura `calc(100vw-1.5rem)` com inputs `text-base` no celular.
