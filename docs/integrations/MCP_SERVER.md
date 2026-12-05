# Servidor MCP do SIAGES (fase 1)

Permite que um assistente de IA compatível com MCP (Claude Code, Claude Desktop e outros) consulte o SIAGES em nome de um usuário real, **somente leitura**, com as mesmas permissões que ele tem no site.

## Arquitetura

- Edge Function `mcp` (`supabase/functions/mcp`), transporte *streamable HTTP* sem estado: cada `POST` traz uma mensagem JSON-RPC e recebe um único JSON. `GET` e `DELETE` respondem 405 (sem stream SSE iniciado pelo servidor nem sessão MCP).
- Núcleo do protocolo puro em `supabase/functions/_shared/mcp_protocol.ts` e regras das tools em `_shared/mcp_siages.ts`, ambos testados pelo Vitest.
- Métodos atendidos: `initialize`, `ping`, `tools/list`, `tools/call`. Notificações recebem 202. Lotes JSON-RPC são recusados.
- Versões de protocolo aceitas: `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`.

## Autenticação e permissões

1. O superadministrador gera um token pessoal em **Controle de usuários > Acesso por IA (servidor MCP)** (RPC `create_mcp_token`). O token (`siages_mcp_` + 64 hex) é mostrado uma única vez; o banco guarda só o SHA-256.
2. O cliente envia `Authorization: Bearer siages_mcp_...` em toda requisição.
3. A função valida o hash em `mcp_access_tokens` (não revogado, dentro da validade), confere se a conta existe e não está bloqueada e abre uma sessão Supabase do **próprio dono** (magic link gerado no servidor e trocado na hora, como em `extension-session-handoff`). A sessão fica em `mcp_session_cache` (só service role) e é renovada quando faltam 5 minutos para expirar.
4. As tools leem com esse JWT: a RLS do site vale igual. Orçamento e empenhos mostram só o campus ativo do usuário (`current_user_campus_uasg()`). Licitações e atas seguem a leitura liberada para autenticados.
5. Toda chamada de tool é registrada em `mcp_audit_log` (argumentos resumidos, sucesso, erro, duração). Erros internos não são repassados ao cliente.
6. Revogar o token (`revoke_mcp_token`) apaga também a sessão em cache.

Na fase 1 só o superadministrador cria tokens. Liberar para outros usuários exige decidir o critério (grupo ou `user_access_grants`) e ajustar `create_mcp_token`.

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

## Como conectar

URL: `https://<projeto>.supabase.co/functions/v1/mcp`

Claude Code:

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

Conectores personalizados do claude.ai exigem OAuth; isso fica para a próxima fase (login SUAP como provedor de identidade).

## Próximas fases

- OAuth 2.1 com login SUAP, para usar como conector no claude.ai e liberar outros gestores.
- Portar as tools do SDK `src/sdk/mcp/tools.ts` (conciliação de PTRES, ficha de empenho, contratos) para Deno.
- Tools de escrita com confirmação e `dry_run`.
