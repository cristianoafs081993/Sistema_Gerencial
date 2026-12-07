# DEPLOY

## Build e publicacao

Scripts principais:

- `npm run build`
- `npm run check`

Configuracao observada:

- [package.json](../../package.json)
- [vercel.json](../../vercel.json)
- [vite.config.ts](../../vite.config.ts)

## Plataforma

O projeto esta configurado para deploy em Vercel.

Parametros atuais:

- framework: `vite`
- install: `npm install --legacy-peer-deps`
- build: `npm run build`
- output: `dist`

## Rewrites relevantes

Definidos em [vercel.json](../../vercel.json):

- `/api-transparencia/:path*` -> `https://api.portaldatransparencia.gov.br/:path*`
- `/api-contratos/:path*` -> `https://contratos.comprasnet.gov.br/:path*`
- fallback SPA -> `/index.html`

## Fallback estatico para rotas SPA

O build tambem gera entradas estaticas por rota em `dist/<rota>/index.html` e um `dist/404.html` baseado no shell da SPA.

Objetivo:

- evitar 404 em acesso direto ou refresh de rotas como `/consultor`, `/editor-documentos` e similares
- reduzir dependencia exclusiva do rewrite do host

Implementacao:

- script: [generate-spa-fallbacks.mjs](../../scripts/generate-spa-fallbacks.mjs)
- acionado por `npm run build`

## Cache dos arquivos e versao nova apos deploy

- `/assets/*` e servido com `Cache-Control: public, max-age=31536000, immutable` (header em [vercel.json](../../vercel.json)). Os nomes tem hash do conteudo, entao cada deploy gera nomes novos e o cache nunca serve versao velha. O `index.html` continua com o padrao do Vercel (`max-age=0, must-revalidate`).
- Um deploy apaga os arquivos da versao anterior; para um arquivo ausente em `/assets/` o host responde o `404.html` (shell da SPA). Aba aberta antes do deploy que tente abrir outra tela falha ao importar o arquivo. O frontend trata isso recarregando a pagina uma vez ([chunkReload.ts](../../src/lib/chunkReload.ts)); ver Camada 1 em [DATA_FLOW.md](../frontend/DATA_FLOW.md).

## Diferenca entre dev e producao

### Em dev

Os proxies estao no [vite.config.ts](../../vite.config.ts).

### Em producao

Os rewrites equivalentes estao no [vercel.json](../../vercel.json).

## Checklist minimo de deploy

1. Validar ambiente:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
2. Rodar:
   - `npm run check`
3. Confirmar se as migrations do Supabase esperadas ja estao aplicadas
4. Confirmar se as Edge Functions chamadas pelo frontend estao publicadas
5. Confirmar rewrites das APIs externas em producao

## Riscos conhecidos

- se a function `consultor` nao estiver publicada, o modulo Consultor falha
- se a function `verificar-conformidade` nao estiver publicada, o editor perde a analise de conformidade
- se views como `vw_rastreabilidade_pf` nao existirem no banco real, algumas paginas carregam vazias ou quebram
