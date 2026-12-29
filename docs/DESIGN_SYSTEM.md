# Design System - SIAGES Web

Este documento define o padrão visual oficial do **SIAGES Web**: estrutura, tipografia e ergonomia do **Padrão Digital de Governo (Gov.br DS / DSGOV) em alta densidade**, tematizado com o **verde institucional do IFRN (`#015F33`)**.

Esta documentação foi atualizada porque a mudança altera comportamento visual real em área crítica de design system.

## Escopo e isolamento da extensão

- O padrão **Gov.br DS + Verde IFRN** (`data-web-theme="govbr-verde"`, definido em `src/styles/web-themes.css`) aplica-se exclusivamente às rotas do **SIAGES Web**.
- A extensão do navegador (`SUAP-Atividades-Scraper-*`) e as rotas web embarcadas nos iframes da extensão (`/suap-extensao/*` e `/comprasnet-extensao/*`) **não** recebem este tema; o isolamento é garantido antes do primeiro paint em `index.html` e nas navegações SPA por `WebUiThemeSync` (`src/lib/webUiTheme.ts`).

## Princípios

- Base neutra DSGOV: fundo `#F8F8F8`, cards `#FFFFFF`, texto principal `#333333`, texto secundário `#555555`, divisores `#CCCCCC` e borda de inputs `#888888`.
- Verde institucional IFRN `#015F33` (hover `#004424`, superfície ativa `#E9F5EE`) reservado a ações principais, links, abas ativas, item selecionado do menu e detalhes de marca.
- Foco de teclado acessível padrão Gov.br (`outline: 3px dashed #C2850C`).
- Alta densidade operacional para tabelas, dashboards e fluxos administrativos.
- O shell global usa sidebar fixa/colapsável em desktop (`br-menu`) e drawer lateral em mobile, com header branco de 64px (`br-header`) e rodapé institucional com assinatura do IFRN.

## Fundação

Fontes:

- Interface (SIAGES Web): `Rawline, Raleway, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif` (com `lining-nums tabular-nums`).
- Dados e códigos: `IBM Plex Mono`.

Referência detalhada de tokens: [TOKENS.md](design-system/TOKENS.md).

## Componentes

- `Button`: formato pílula (`rounded-full`, estilo `br-button`); primário em `#015F33`, `outline` branco com borda e texto `#015F33`, `ghost` com hover `#E9F5EE`.
- `Card` / `SectionPanel` / `FilterPanel` / `DataTablePanel`: branco, borda `#DCDCDC`, raio `4px` e sombra sutil `br-card`.
- `Input` / `Textarea` / `Select` / `Checkbox`: raio `4px`, borda `#888888`, fundo branco e foco tracejado `#C2850C`.
- `Tabs` / `SegmentedControl`: estilo `br-tab`, fundo transparente e linha inferior verde de `3px` no item ativo.
- `Table`: cabeçalho `#F0F0F0`, rótulos sem uppercase excessivo, divisores `#DCDCDC` e hover `#E9F5EE`.
- `Badge`: raio `4px` (`br-tag`), cores semânticas DSGOV (`#168821`, `#B87D00`, `#E52207`, `#155BCB`).
- `Dialog` / `AlertDialog` / `Sheet` / `Popover` / `DropdownMenu`: moldura `4px` (`br-modal`), borda `#CCCCCC`, sombra DSGOV e overlay suave (`rgba(0,0,0,0.52)`), mantendo botões de ação/cancelamento em pílula.
- `Alert`: estilo `br-message`, raio `4px`, barra lateral esquerda semântica de `4px` (`info`, `success`, `warning`, `destructive`) e texto em alto contraste `#333333`.

## Regras

- Não substituir a sidebar por top nav sem validar cobertura de todos os itens de menu.
- Não criar componentes visuais ad hoc quando houver componente em `src/components/design-system`.
- Não aplicar `data-web-theme="govbr-verde"` nas rotas `/suap-extensao/*` ou `/comprasnet-extensao/*`.
- Se uma mudança alterar comportamento visual real, atualizar este documento e os arquivos em `docs/design-system`.

## Protótipo Cloudscape-inspired isolado

A rota `/dashboard-cloudscape-preview` permanece como protótipo navegável separado do dashboard oficial (`/`).
