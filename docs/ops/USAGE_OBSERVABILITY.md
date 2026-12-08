# Observabilidade de uso

Mede quem usa o SIAGES e a extensão, por quanto tempo, em quais telas e campi, quais funções e atalhos são usados e onde há erros. Serve ao acompanhamento da expansão para outros campi e ao relatório final do projeto. Tela: **Administração > Uso do Sistema** (`/uso-sistema`, só superadmin), com exportação XLSX.

A coleta começou com a migration `20261130120000_usage_observability.sql`. Antes dela só existem os logins de `audit_log`.

## O que é coletado

| Dado | Onde nasce | Onde fica |
| --- | --- | --- |
| Sessão de uso (início, último sinal, fim, tempo ativo, dispositivo/navegador) | `src/components/UsageTelemetry.tsx` + `src/lib/usageTelemetry.ts` | `usage_sessions` |
| Visitas e tempo ativo por tela e dia | idem, tela por `getScreenForPath` (`src/lib/appScreens.ts`) | `usage_screen_daily` |
| Chamadas de Edge Functions e RPCs (usos, falhas, duração) | `src/lib/supabaseFetchObserver.ts`, ligado ao `fetch` do cliente em `src/lib/supabase.ts` | `usage_feature_daily` (`kind` `edge_function`/`rpc`) |
| Exportações (downloads por `<a download>`, inclui `XLSX.writeFile`) | `src/services/usageTelemetry.ts` | `usage_feature_daily` (`export`, nome = extensão do arquivo, contexto = tela) |
| Carregamento inicial da página | Navigation Timing | `usage_feature_daily` (`page_load`) |
| Erros de tela, promessas rejeitadas e falhas 5xx/rede | `window.onerror`, `unhandledrejection`, observador de fetch | `usage_error_events` |
| Paleta Ctrl+K aberta, comando/atalho escolhido, atalho de texto, tecla de atalho do Chrome | extensão 1.9.107: `command-palette.js`, `text-expander.js`, `background.js`, `usage-telemetry.js` | `usage_feature_daily` (`source='extension'`, contexto = sistema: suap, siafi, comprasnet, siages, google, outro) |
| Login e logout | `src/contexts/AuthContext.tsx` + `src/services/auditLog.ts` | `audit_log` (já existia), agora com IP |

Regras de medição:

- **Sessão**: um id compartilhado entre abas (`localStorage`, chave `siages.usage.session`). Recarregar ou abrir outra aba não cria sessão nova. Depois de 30 min sem atividade, a próxima interação abre outra. Logout encerra (`end_reason='logout'`); fechar a aba marca `closed` (reaberta se outra aba continuar); a manutenção diária fecha as abandonadas como `inactivity`.
- **Tempo ativo**: conta só com a aba visível e interação (clique, tecla, rolagem, movimento) nos últimos 5 min. O servidor limita o tempo ativo da sessão ao tempo de relógio, então várias abas não somam em dobro.
- **Envio**: um lote por minuto (`record_usage_batch`) e outro com `keepalive` ao esconder/fechar a aba. Aba parada não envia nada.
- **Login**: auditado uma vez por login, pelo `session_id` do JWT do Supabase (chave `siages.audit.loginSession`). Antes, cada recarga ou aba nova virava um "login".
- **Logout**: auditado em `signOut()` **antes** de `supabase.auth.signOut()`. Antes ele rodava depois de a sessão ser apagada e nunca era gravado.
- **Extensão**: a fila fica em `chrome.storage.local` (`siages-usage-queue`) e vai ao SIAGES a cada 5 min ou 50 itens, com a sessão da extensão. Sem login, espera até 7 dias.

## O que não é coletado

Conteúdo de telas, texto digitado, texto expandido dos atalhos, números de processo, NE ou contrato. Da paleta vai só o tipo e o id do comando (ex.: `action-siafi-ddf055`, `proc-upload-atalho-nf`, `screen:empenhos`); resultados como empenho, contrato ou documento vão só como o tipo. Dos atalhos de texto vai o gatilho (ex.: `/cn`). Das tabelas (`/rest/v1/<tabela>`) só falhas 5xx/rede.

## Banco e segurança

- Escrita só pela RPC `record_usage_batch(jsonb)` (usuário autenticado). Campus e órgão vêm do servidor (`current_user_campus_uasg()`, `current_user_org_id()`), nunca do cliente. Uma sessão só é atualizada pelo próprio dono.
- Tetos por lote: 50 telas (300 s cada), 200 recursos, 20 erros; no máximo 60 erros por usuário por hora. Nomes fora de `^[A-Za-z0-9_./:#@ -]{1,80}$` são ignorados.
- Leitura das tabelas e de `get_usage_report(p_from, p_to)` só para `is_superadmin_jwt()`.
- `user_id` sem FK nas tabelas de uso, para o histórico sobreviver à exclusão do usuário.
- Retenção (`maintain_usage_observability()`, cron `maintain-usage-observability-daily`, 06:25 UTC = 03:25 em Natal): erros por 90 dias; sessões por 2 anos; agregados diários sem prazo.
- O trigger `audit_log_fill_request_ip` grava em `audit_log.ip_address` o primeiro IP de `x-forwarded-for` dos cabeçalhos do PostgREST.
- Volume esperado: dezenas de linhas por usuário por dia, adequado ao plano Free (500 MB).

## LGPD

São dados de uso de servidores identificados por e-mail. Finalidade: gestão e avaliação do sistema. Vale avisar os usuários (termo de uso ou aviso no primeiro acesso) antes da expansão aos outros campi.

## Relatório final

`get_usage_report` devolve: resumo (cadastrados, ativos, adoção, novos, quem voltou em 2+ semanas, logins, sessões, horas ativas, média por sessão, visitas, usos de funções e da extensão, erros, horas economizadas por `automation_savings_events`), por campus, uso diário, ativos por semana e campus, por tela, por recurso, extensão por sistema, erros mais frequentes, por usuário (inclui dias até o primeiro uso de um recurso), dispositivos e horários. A exportação XLSX da tela traz uma aba para cada recorte.

## Testes

- `src/lib/__tests__/usageTelemetry.test.ts`, `supabaseFetchObserver.test.ts`, `suapUsageTelemetry.test.ts`
- `src/services/__tests__/auditLogLogin.test.ts`, `usageReportService.test.ts`
- `src/__tests__/usageObservabilityMigration.test.ts`
- PGlite: `SIAFI_SQL_RUNTIME=<pasta com @electric-sql/pglite> node scripts/test-usage-observability-db.mjs`

## Custo da IA

Migration `20261208023339_ai_cost_simulation.sql`. A tela Uso do sistema mostra quanto o uso de IA do período custaria em cada provedor se a chave do Gemini deixasse de ser gratuita.

- Uso medido: toda função que chama o Gemini grava em `ai_usage_events` os tokens devolvidos em cada chamada, com a função no campo `feature`. `process-pdf-worker` usa `recordAiUsage` (`_shared/ai_usage.ts`); as demais usam `logGeminiUsage`, `logEmbeddingUsage` e `userIdFromRequest` (`_shared/ai_usage_log.ts`). Embeddings não devolvem a contagem: estima-se 4 caracteres por token. O teste `src/__tests__/aiUsageCoverage.test.ts` falha se surgir chamada ao Gemini sem registro.
- Migration `20261208120000_ai_cost_simulation_by_feature.sql`: `get_ai_cost_simulation` devolve `feature` em cada linha (estimativas antigas aparecem como `extracao_pdf`), e a tela mostra o custo por função.
- Antes do registro existir, o uso é estimado por `process_extraction_runs`: PDF leve (até 10 páginas e 2 MB) = 1 chamada; pesado = blocos de 5 páginas com 1 de sobreposição; mais a conferência de notas no PDF inteiro quando a extração termina com até 1 nota. Prompt de 900 tokens (1.700 na conferência) e 500 de saída por chamada.
- Para os outros provedores, a parte de PDF é recalculada por `tokens_per_pdf_page` de `ai_model_prices` (Gemini 2.5 = 258; demais estimados).
- Preços iniciais conferidos em 7 e 8/12/2026 nas páginas oficiais (Amazon Nova, Kimi e Qwen 3.8 Flash pela lista do LiteLLM, porque a página oficial não mostrou a tabela). Depois, `sync-ai-model-prices` confere todo dia na lista do LiteLLM; Qwen 3.7 Plus e GLM-4.6V ficam manuais. Valores sem impostos nem IOF.
