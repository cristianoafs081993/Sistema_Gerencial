# TOKENS — Design system institucional IFRN (Gov.br DS + Verde IFRN)

## Fontes de verdade

- `src/styles/web-themes.css` (padrão oficial do SIAGES Web: `data-web-theme="govbr-verde"`)
- `src/lib/webUiTheme.ts` e `src/components/WebUiThemeSwitcher.tsx` (`WebUiThemeSync`, garantindo o isolamento das rotas da extensão)
- `src/index.css` (base compartilhada e tokens mantidos para as rotas embarcadas da extensão)
- `tailwind.config.ts`
- `index.html` (carregamento de `Rawline`/`Raleway`, `IBM Plex Mono` e ativação síncrona de `data-web-theme="govbr-verde"` antes do primeiro paint fora da extensão)

O SIAGES Web usa um **tema único oficial baseado no Padrão Digital de Governo (Gov.br DS) em alta densidade, tematizado com o verde institucional do IFRN (`#015F33`)**. Não há seletor de temas nem modo escuro ativo na aplicação web. **A extensão do navegador e suas rotas embarcadas (`/suap-extensao/*` e `/comprasnet-extensao/*`) permanecem explicitamente fora deste tema.**

## Tipografia (SIAGES Web)

- **Interface**: `Rawline, Raleway, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif` com `font-variant-numeric: lining-nums tabular-nums`.
- **Dados e códigos (monospace)**: `IBM Plex Mono, Monaco, Consolas, monospace` com `font-variant-numeric: tabular-nums`.
- **Títulos**: `h1`–`h3` peso `700`, tracking `-0.01em`.
- **Rótulos e eyebrows**: 10–11px, `700`, caixa alta, tracking `0.14em–0.2em`, cor `muted-foreground`.

## Paleta oficial (Gov.br DS + Verde IFRN)

Base neutra oficial do Gov.br DS (cinzas puros, alto contraste) combinada ao verde institucional dos Institutos Federais apenas nas ações, estados ativos e assinatura da marca:

| Token | Valor | Uso |
| --- | --- | --- |
| `--background` | `#F8F8F8` | fundo neutro claro DSGOV (`gray-2`) |
| `--foreground` | `#333333` | texto principal neutro DSGOV (`gray-80`, contraste AAA) |
| `--card` / `--popover` | `#FFFFFF` | superfícies (`br-card`) |
| `--border` | `#CCCCCC` | divisores e contornos neutros (`gray-20`) |
| `--input` | `#888888` | bordas de campos de formulário (`br-input`) |
| `--ring` | `#C2850C` | foco acessível tracejado padrão Gov.br (`gold-vivid-40`) |
| `--muted` | `#EDEDED` | superfícies de apoio, cabeçalhos de tabela (`gray-5`) |
| `--muted-foreground` | `#555555` | texto secundário (`gray-60`) |
| `--primary` | `#015F33` | botões pílula, abas ativas, links e seleção (hover `#004424`, contraste AAA com branco) |
| `--accent` / `--secondary` | `#E2F3E9` / `#E9F5EE` | hover suave e fundo de item ativo (`#015F33` no texto) |
| `--brand-sky` | `#2F9E41` | verde IF (filete de marca e indicadores) |
| `--brand-red` | `#CD191E` | vermelho IF, **só** no símbolo e no filete de marca |
| `--brand-navy` | `#004424` | superfícies escuras institucionais |
| `--success` | `#168821` | sucesso DSGOV (`green-cool-vivid-50`) |
| `--warning` | `#B87D00` | atenção (contraste AA sobre branco) |
| `--info` | `#155BCB` | informativo DSGOV (`blue-warm-vivid-60`) |
| `--destructive` | `#E52207` | erro/perigo DSGOV (`red-vivid-50`) |

`#2F9E41` não é usado como fundo de texto branco (3,4:1); nesses casos use `primary`. Os nomes `brand-sky`/`brand-cyan` foram mantidos por compatibilidade, mas hoje apontam para o verde IF e o azul SIAGES.

A escala `brand-50` … `brand-900` (azul) continua disponível para as telas de Mapeamento de Processos. Cores fixas em hexadecimal espalhadas por componentes (ex.: `#1E88E5` em alguns gráficos) ainda não foram migradas.

Classes Tailwind de marca: `bg-brand-sky`, `text-brand-sky`, `bg-brand-cyan`, `bg-brand-red`, `bg-brand-navy`. Aliases legados (`ifrn-green`, `sebrae-blue`, `sebrae-navy`, `sebrae-gold`) continuam existindo.

## Marca institucional

- `IfrnSignature` (`src/components/brand/IfrnSignature.tsx`): logo oficial do IFRN, arquivo `public/brand/ifrn-logo.png` (fundo transparente, recortado), dimensionado pela prop `height`.
- Filete de marca: faixa de 3–4px verde `#2F9E41` com 12% final em vermelho `#CD191E`, no topo do login e da marca da sidebar.
- Status nas Atas: vigência em dia em azul (`brand-50`/`brand-700`), até 90 dias âmbar, até 30 dias vermelho; barra de saldo azul (`brand-500`), âmbar abaixo de 20% e vermelha quando esgota. Status não usa o verde institucional de ação.
- Cabeçalho (`br-header`): 64px, fundo branco sólido com sombra sutil; exibe à esquerda a trilha de contexto da tela atual (`Módulo › Tela › Detalhe`, `data-testid="header-context-trail"`, com links clicáveis em verde `text-primary`) e à direita as ações/metadados contextuais da tela (`#header-actions`, à esquerda da busca), seguidos pelo bloco fixo global de busca rápida (`Ctrl K`), central de notificações e menu do usuário (que concentra o seletor de campus). Sem botões de Atualizar (os dados recarregam sozinhos).
- Item ativo do menu lateral: fundo cinza neutro `--sidebar-accent` (#F0F2F5), texto escuro e marcador cinza, sem verde.
- Dentro do sistema a assinatura do IFRN fica num rodapé suave ao fim de cada página (`app-institutional-footer`: faixa branca (`bg-card`, como o cabeçalho) de largura total com borda superior, `height={40}`, com "SIAGES · Versão 3.0"); a sidebar não traz mais a assinatura. Páginas de tela cheia não exibem o rodapé.
- Barras de dados do dashboard (cards do funil) mantêm a gradação azul: Planejado e Descentralizado `brand-600` (#1976D2), Empenhado `brand-500` (#1E88E5), Liquidado `chart-cyan` (#00B7DC), Pago `brand-green`.

## Forma e elevação

- `--radius`: `0.625rem` (10px). Botões e inputs usam `rounded-lg`; cards e painéis `rounded-xl` (12px); badges permanecem em pílula.
- Sombras azuladas e leves: `--shadow-xs` a `--shadow-xl` e `--shadow-primary`. As utilidades Tailwind `shadow-xs`, `shadow-sm`, `shadow-md`, `shadow-lg`, `shadow-xl`, `shadow-soft`, `shadow-card`, `shadow-lifted`, `shadow-float` e `shadow-primary` apontam para essas variáveis.
- Cards não se deslocam no hover; apenas reforçam a sombra/borda.
- Gradientes: `--gradient-primary` (azul-céu), `--gradient-accent` (céu → ciano), `--gradient-warning` (âmbar), `--gradient-card`.

## Diretrizes para gráficos (Recharts)

- **Linhas de grade**: `stroke="hsl(var(--border))"`.
- **Eixos**: `tick={{ fill: 'currentColor', fontSize: 12 }}` com `className="text-muted-foreground"`.
- **Séries**: preferir, nesta ordem, azul-céu `#1E88E5`, ciano `#00B7DC`, azul profundo `#1565C0`, âmbar `#F2A93B`, verde `#2E9E6A`, cinza-azulado `#7C8DA6`.
- **Velocímetros (`GaugeChart`)**: mantêm a escala semântica vermelho → âmbar → verde.
- **Tooltips**: `bg-card border border-border text-foreground shadow-lg`.

## Componentes e padrões

- **Botões**: cantos de 8px (`rounded-lg`), peso `700`, altura 36px. `default`/`suap`/`brand` em `primary`; `outline` branco com borda.
- **Badges**: pílula com borda de 1px, fundo translúcido (10%) e texto na cor semântica.
- **Tabelas**: cabeçalhos em `bg-muted`, hover de linha em `accent`, números tabulares.
- **Sidebar**: fundo branco, itens em `sidebar-foreground`, item ativo em `sidebar-accent` com ponto azul à direita; títulos de grupo capitalizados em `14px` (`font-semibold`) e itens/subitens em `13px` (`font-medium` / `font-normal`).
- **Header**: 64px, fundo branco sólido, busca `rounded-lg` sobre `background`.
- **Login**: fundo neutro claro (`#F8F8F8`), filete IF no topo e cartão central (`br-card`, `max-w-[460px]`) trazendo no topo interno a assinatura do IFRN seguida da marca SIAGES (separadas por divisor vertical e linha horizontal acima do formulário), com e-mail/senha, divisor "ou", "Entrar com SUAP" em pílula e o link discreto para o Portal do Fornecedor logo abaixo do cartão.
- **Marca**: logotipo do SIAGES + selo "Beta" em `accent` no topo da sidebar, com a versão ("Versão 3.0") logo abaixo do nome; assinatura do IFRN no rodapé da sidebar (símbolo IF no modo recolhido).
- **Assistente Gerencial IA**: sem botão flutuante; abre pelo item "Assistente Gerencial IA" do menu do usuário (avatar no cabeçalho).

- Cards (SectionPanel, DataTablePanel, ChartPanel) usam so o titulo. Evite `description` com texto explicativo ou instrucao ("Clique em uma linha..."); use apenas para contagens dinamicas ou definicoes necessarias para ler o numero.
- Botões no SIAGES Web seguem o formato pílula (`rounded-full`) do `br-button` (primário `#015F33`, contorno verde sobre branco, ghost com hover `#E9F5EE`); cards, inputs, textareas, selects e badges usam raio `4px` (`br-card` / `br-input` / `br-tag`), e abas/segmented controls usam sublinhado verde de `3px` (`br-tab`).
- A sidebar (`br-menu`) destaca o item ativo com barra lateral esquerda verde de `4px` e fundo `#E9F5EE`; o rodapé institucional usa filete superior verde de `3px`.
