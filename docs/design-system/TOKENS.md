# TOKENS — Design system institucional IFRN

## Fontes de verdade

- `src/index.css`
- `tailwind.config.ts`
- `index.html` (carregamento das fontes)
- Referência de origem: design system do site Paretto Concursos (`Paretto-Concursos-Site/app/globals.css`) para tipografia, forma e componentes, **sem o mascote**. A paleta foi clareada para transmitir leveza e modernidade: azul-céu como ação, superfícies brancas com leve tom azulado e ciano como realce.

O sistema usa um **tema único**. Os antigos temas SUAP (Padrão, IFs, Aurora, Dunas, Gov.br, Luna, Alto Contraste e Modo Daltonismo), o atributo `data-suap-theme` e o seletor `SuapThemeSwitcher` foram removidos. Não há modo escuro ativo: classes `dark:` remanescentes em páginas são inertes.

## Tipografia

- **Interface**: `Manrope, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif` (pesos 400–800).
- **Dados e códigos (monospace)**: `IBM Plex Mono, Monaco, Consolas, monospace` com `font-variant-numeric: tabular-nums`.
- **Títulos**: `h1` 28px / `800` / tracking `-0.02em`; `h2` 24px / `800`; `h3` 16–18px / `700`.
- **Rótulos e eyebrows**: 10–11px, `700`, caixa alta, tracking `0.14em–0.2em`, cor `muted-foreground`.
- A fonte manuscrita do Paretto (Caveat) **não** é usada.

## Paleta (identidade institucional IFRN)

Derivada do Manual de Aplicação da Marca dos Institutos Federais (verde Pantone 362 C `#2F9E41`, vermelho Pantone 187 C `#CD191E`, Open Sans na marca) e do estilo do site da Expotec 2026 (verde-escuro, tinta verde, Manrope); o fundo creme do site foi testado e descartado, mantendo o branco azulado anterior.

| Token | Valor | Uso |
| --- | --- | --- |
| `--background` | `#F6F9FD` | fundo branco levemente azulado da aplicação e do login |
| `--foreground` | `#0F3729` | texto principal (verde-tinta, 12:1 sobre o fundo) |
| `--card` / `--popover` | `#FFFFFF` | superfícies |
| `--border` / `--input` | `#D9E2DD` | divisores e contornos |
| `--muted` / `--secondary` | `#EEF3F9` | superfícies de apoio, cabeçalho de tabela |
| `--muted-foreground` | `#596B63` | texto secundário (5,4:1 sobre o fundo) |
| `--primary` | `#015F33` | botões, links, abas e paginação ativas (7,8:1 com texto branco) |
| `--ring` / `--brand-sky` | `#2F9E41` | verde IF: foco, barras de progresso, indicadores, séries de gráfico e filete de marca |
| `--accent` / `--accent-foreground` | `#E6F0EA` / `#015F33` | hover e seleção suaves, item ativo da sidebar |
| `--brand-cyan` | `#1565C0` | azul do ícone SIAGES, realce secundário |
| `--brand-red` | `#CD191E` | vermelho IF, **só** no símbolo e no filete de marca |
| `--brand-navy` | `#0F3729` | superfícies escuras |
| `--success` | `#1F7A4D` | sucesso |
| `--warning` | `#9A5C00` | atenção |
| `--info` | `#0079A8` | informativo |
| `--destructive` | `#D03434` | erro/perigo |

`#2F9E41` não é usado como fundo de texto branco (3,4:1); nesses casos use `primary`. Os nomes `brand-sky`/`brand-cyan` foram mantidos por compatibilidade, mas hoje apontam para o verde IF e o azul SIAGES.

A escala `brand-50` … `brand-900` (azul) continua disponível para as telas de Mapeamento de Processos. Cores fixas em hexadecimal espalhadas por componentes (ex.: `#1E88E5` em alguns gráficos) ainda não foram migradas.

Classes Tailwind de marca: `bg-brand-sky`, `text-brand-sky`, `bg-brand-cyan`, `bg-brand-red`, `bg-brand-navy`. Aliases legados (`ifrn-green`, `sebrae-blue`, `sebrae-navy`, `sebrae-gold`) continuam existindo.

## Marca institucional

- `IfrnSignature` (`src/components/brand/IfrnSignature.tsx`): logo oficial do IFRN, arquivo `public/brand/ifrn-logo.png` (fundo transparente, recortado), dimensionado pela prop `height`.
- Filete de marca: faixa de 3–4px verde `#2F9E41` com 12% final em vermelho `#CD191E`, no topo do login e da marca da sidebar.
- Status nas Atas: vigência em dia em azul (`brand-50`/`brand-700`), até 90 dias âmbar, até 30 dias vermelho; barra de saldo azul (`brand-500`), âmbar abaixo de 20% e vermelha quando esgota. Status não usa o verde institucional de ação.
- Cabeçalho: sem nome/trilha da página (`HeaderSubtitle` não renderiza) e sem botões de Atualizar; os dados recarregam sozinhos.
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
- **Login**: fundo claro sem imagem, filete IF no topo, cartão central com e-mail e senha, divisor "ou" e "Entrar com SUAP" abaixo; rodapé com a assinatura do IFRN seguida da marca SIAGES e o nome por extenso em duas linhas.
- **Marca**: logotipo do SIAGES + selo "Beta" em `accent` no topo da sidebar, com a versão ("Versão 3.0") logo abaixo do nome; assinatura do IFRN no rodapé da sidebar (símbolo IF no modo recolhido).
- **Assistente Gerencial IA**: sem botão flutuante; abre pelo item "Assistente Gerencial IA" do menu do usuário (avatar no cabeçalho).

- Cards (SectionPanel, DataTablePanel, ChartPanel) usam so o titulo. Evite `description` com texto explicativo ou instrucao ("Clique em uma linha..."); use apenas para contagens dinamicas ou definicoes necessarias para ler o numero.
