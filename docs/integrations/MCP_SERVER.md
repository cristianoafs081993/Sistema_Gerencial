# Servidor MCP do SIAGES (fase 1)

Permite que um assistente de IA compatível com MCP (Claude, ChatGPT, Claude Code e outros) consulte o SIAGES em nome de um usuário real, **somente leitura**, com as mesmas permissões que ele tem no site.

## Arquitetura

- Edge Function `mcp` (`supabase/functions/mcp`), transporte *streamable HTTP* sem estado: cada `POST` traz uma mensagem JSON-RPC e recebe um único JSON. `GET` e `DELETE` respondem 405 (sem stream SSE iniciado pelo servidor nem sessão MCP).
- Núcleo do protocolo puro em `supabase/functions/_shared/mcp_protocol.ts` e regras das tools em `_shared/mcp_siages.ts`, ambos testados pelo Vitest.
- Métodos atendidos: `initialize`, `ping`, `tools/list`, `tools/call`. Notificações recebem 202. Lotes JSON-RPC são recusados.
- Versões de protocolo aceitas: `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`.

## Autenticação e permissões

Duas formas, ambas no cabeçalho `Authorization: Bearer`:

- **Login OAuth (conector do app)**: qualquer usuário do SIAGES adiciona o servidor como conector e entra com o próprio login. Detalhes em [Login OAuth](#login-oauth).
- **Token pessoal** `siages_mcp_...`: para clientes configurados à mão (passos abaixo).

### Token pessoal

1. O superadministrador gera um token pessoal em **Controle de usuários > Acesso por IA (servidor MCP)** (RPC `create_mcp_token`). O token (`siages_mcp_` + 64 hex) é mostrado uma única vez; o banco guarda só o SHA-256.
2. O cliente envia `Authorization: Bearer siages_mcp_...` em toda requisição.
3. A função valida o hash em `mcp_access_tokens` (não revogado, dentro da validade), confere se a conta existe e não está bloqueada e abre uma sessão Supabase do **próprio dono** (magic link gerado no servidor e trocado na hora, como em `extension-session-handoff`). A sessão fica em `mcp_session_cache` (só service role) e é renovada quando faltam 5 minutos para expirar.
4. As tools leem com esse JWT: a RLS do site vale igual. Orçamento e empenhos mostram só o campus ativo do usuário (`current_user_campus_uasg()`). Licitações e atas seguem a leitura liberada para autenticados.
5. Toda chamada de tool é registrada em `mcp_audit_log` (argumentos resumidos, sucesso, erro, duração). Erros internos não são repassados ao cliente.
6. Revogar o token (`revoke_mcp_token`) apaga também a sessão em cache.

Só o superadministrador cria tokens pessoais. Os demais usuários usam o login OAuth.

### Login OAuth

O servidor de autorização é o próprio Supabase Auth (OAuth 2.1 com PKCE S256, registro dinâmico de cliente, tokens com refresh). A Edge Function faz só o papel de servidor de recurso:

1. Sem token, ou com token inválido, a função responde `401` com `WWW-Authenticate: Bearer resource_metadata="<url>/functions/v1/mcp/.well-known/oauth-protected-resource"`.
2. Esse endereço (`GET`) devolve os metadados de recurso protegido (RFC 9728): `resource` igual à URL do servidor e `authorization_servers: ["https://<projeto>.supabase.co/auth/v1"]`. O Supabase publica a descoberta do servidor de autorização em `https://<projeto>.supabase.co/.well-known/oauth-authorization-server/auth/v1`.
3. O cliente (Claude, ChatGPT) se registra sozinho, abre `/auth/v1/oauth/authorize` e o Supabase manda o usuário para a tela de consentimento do SIAGES, `/oauth/consentimento?authorization_id=...` (`src/pages/OAuthConsentimento.tsx`). Sem sessão, a tela leva ao login e volta. O usuário vê o aplicativo, o host de retorno (com aviso quando é `localhost`) e permite ou recusa.
4. O access token emitido é um JWT do Supabase com `client_id`. A função confere emissor, audiência, papel, validade e `client_id` (`_shared/mcp_oauth.ts`), valida assinatura e sessão com `auth.getUser` e lê com o próprio token: a RLS vale igual ao site. Sessão comum do site (sem `client_id`) é recusada.
5. A auditoria registra a chamada com `token_id` nulo (o usuário fica em `user_id`).
6. `/oauth/consentimento` sem `authorization_id` lista os aplicativos autorizados e permite revogar (`auth.oauth.revokeGrant`), o que derruba os refresh tokens daquele cliente.

Vale para todos os usuários com login no SIAGES (decisão de 17/12/2026). Para restringir ao superadministrador, defina o segredo `MCP_OAUTH_SOMENTE_SUPERADMIN=true` na função (resposta 403 para os demais).

Configuração no painel do Supabase (Authentication > OAuth Server), necessária antes do primeiro uso:

- ativar o servidor OAuth 2.1;
- caminho de autorização: `/oauth/consentimento` (sobre a Site URL do SIAGES);
- ativar o registro dinâmico de clientes (o Claude e o ChatGPT se registram sozinhos);
- as chaves de assinatura do projeto já são assimétricas (ES256), exigência para emitir ID token quando o cliente pede `openid`.

## Tools

| Tool | O que faz |
|---|---|
| `whoami` | Email, matrícula, vínculo e campus do SUAP, campus ativo, campi permitidos e grupos. |
| `listar_campi` | UASGs do IFRN (`licitacoes_pncp_uasgs`). |
| `listar_licitacoes` | Licitações de `licitacoes_pncp` por UASG (padrão: campus ativo), ano, situação, objeto, item (`licitacoes_pncp_itens`), SRP, período; paginado, com link do PNCP. |
| `detalhar_licitacao` | Licitação completa, itens (`licitacoes_pncp_itens`) com resultados (`licitacoes_pncp_resultados`), atas e contratos (`licitacao_pncp_desdobramentos`) e notas de empenho vinculadas (`licitacao_pncp_execucao`). |
| `buscar_atas` | Atas de `atas_registro_precos_resumo` por texto, UASG e papel (gerenciadora/participante), vigentes e vencendo em N dias. |
| `detalhar_ata` | Itens da ata com fornecedor e valores, saldo oficial da UASG por item (`atas_registro_precos_itens_saldo`) e notas de empenho ligadas (`ata_registro_precos_empenhos`). |
| `resumo_orcamento` | Planejado (`atividades`), empenhado, liquidado e pago do exercício e restos a pagar do campus ativo, com agrupamento opcional. Resumo simplificado: o Dashboard separa despesas de pessoal e aplica outros filtros. |
| `movimentacoes` | O que aconteceu num período (padrão: de ontem até hoje, horário de Brasília, máximo de 31 dias): empenhos do campus ativo importados ou com operação do histórico do SIAFI no período, notas de crédito (`descentralizacoes`) do campus emitidas ou importadas e documentos hábeis emitidos ou importados. Cada item traz `motivos` ("emitido", "importado" ou "operação no período"). `documentos_habeis` não tem campus: vêm os da organização do usuário. `data_empenho` não é usada porque não é confiável. |

## Como conectar

URL: `https://<projeto>.supabase.co/functions/v1/mcp`

Claude (web, desktop, celular): Configurações > Conectores > Adicionar conector personalizado, colar a URL e clicar em Conectar. Abre o login do SIAGES e a tela de consentimento.

ChatGPT: em Configurações > Aplicativos e conectores (modo desenvolvedor), criar um conector com a URL e autenticação OAuth.

Claude Code com login: `claude mcp add --transport http siages https://<projeto>.supabase.co/functions/v1/mcp` e depois `/mcp` para entrar.

Claude Code com token pessoal:

```
claude mcp add --transport http siages https://<projeto>.supabase.co/functions/v1/mcp --header "Authorization: Bearer siages_mcp_..."
```

Claude Desktop (via `mcp-remote`), em `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "siages": {
      "command": "npx",
      "args": ["mcp-remote", "https://<projeto>.supabase.co/functions/v1/mcp", "--header", "Authorization: Bearer ${SIAGES_MCP_TOKEN}"],
      "env": { "SIAGES_MCP_TOKEN": "siages_mcp_..." }
    }
  }
}
```


## Próximas fases

- Portar as tools do SDK `src/sdk/mcp/tools.ts` (conciliação de PTRES, ficha de empenho, contratos) para Deno.
- Tools de escrita com confirmação e `dry_run`.
