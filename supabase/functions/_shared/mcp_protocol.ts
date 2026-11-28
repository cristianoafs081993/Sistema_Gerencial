// Núcleo do protocolo MCP (JSON-RPC 2.0 sobre HTTP streamable, modo sem estado).
// Sem dependências do Deno para poder ser testado pelo Vitest.
//
// O servidor responde cada POST com um único JSON (permitido pela especificação do transporte
// streamable HTTP); não abre stream SSE nem guarda sessão. Notificações recebem 202 sem corpo.

export const MCP_SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const MCP_LATEST_PROTOCOL_VERSION = MCP_SUPPORTED_PROTOCOL_VERSIONS[0];

export const MCP_SERVER_INFO = { name: 'siages', title: 'SIAGES', version: '0.1.0' };

export const MCP_INSTRUCTIONS = [
  'Servidor do SIAGES (gestão do IFRN), somente leitura.',
  'Os dados respeitam as permissões do usuário dono do token: grupos e campus ativo (UASG).',
  'Comece por `whoami` para saber o campus ativo. Valores monetários estão em reais (BRL).',
  'Licitações e atas vêm do PNCP e dos Dados Abertos Compras.gov.br, sincronizados pelo SIAGES; informe a data de atualização quando relevante.',
].join(' ');

export type JsonSchema = Record<string, unknown>;

export type McpToolAnnotations = {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

export type McpToolDefinition<Ctx> = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations?: McpToolAnnotations;
  handler: (args: Record<string, unknown>, ctx: Ctx) => Promise<unknown>;
};

export type JsonRpcId = string | number | null;

export type JsonRpcRequest = {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
};

export type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: JsonRpcId; result: unknown }
  | { jsonrpc: '2.0'; id: JsonRpcId; error: { code: number; message: string; data?: unknown } };

export const JSON_RPC_ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

/** Erro de uso da tool (argumento inválido, sem permissão): vira `isError: true`, não erro de protocolo. */
export class McpToolError extends Error {}

export type McpCallEvent = {
  method: string;
  tool: string | null;
  arguments: Record<string, unknown>;
  ok: boolean;
  error: string | null;
  durationMs: number;
};

export type McpDispatchOptions<Ctx> = {
  tools: McpToolDefinition<Ctx>[];
  ctx: Ctx;
  onToolCall?: (event: McpCallEvent) => void | Promise<void>;
  now?: () => number;
};

export function negotiateProtocolVersion(requested: unknown): string {
  return typeof requested === 'string' && (MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
    ? requested
    : MCP_LATEST_PROTOCOL_VERSION;
}

export function isJsonRpcRequest(value: unknown): value is JsonRpcRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.jsonrpc === '2.0' && typeof candidate.method === 'string';
}

export function isNotification(message: JsonRpcRequest) {
  return !('id' in message) || message.id === undefined;
}

function ok(id: JsonRpcId, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function fail(id: JsonRpcId, code: number, message: string, data?: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: data === undefined ? { code, message } : { code, message, data } };
}

export function toolResult(payload: unknown, isError = false) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
  const result: Record<string, unknown> = { content: [{ type: 'text', text }], isError };
  if (!isError && payload && typeof payload === 'object' && !Array.isArray(payload)) {
    result.structuredContent = payload;
  }
  return result;
}

/** Remove argumentos longos ou sensíveis antes de gravar na auditoria. */
export function summarizeArguments(args: Record<string, unknown>): Record<string, unknown> {
  const summary: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args).slice(0, 20)) {
    if (typeof value === 'string') summary[key] = value.length > 200 ? `${value.slice(0, 200)}…` : value;
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) summary[key] = value;
    else summary[key] = '[omitido]';
  }
  return summary;
}

/**
 * Trata uma mensagem JSON-RPC. Retorna `null` para notificações (o transporte responde 202).
 */
export async function dispatchMcpMessage<Ctx>(
  message: unknown,
  options: McpDispatchOptions<Ctx>,
): Promise<JsonRpcResponse | null> {
  if (!isJsonRpcRequest(message)) {
    return fail(null, JSON_RPC_ERRORS.invalidRequest, 'Requisição JSON-RPC inválida.');
  }
  if (isNotification(message)) return null;

  const id = message.id ?? null;
  const params = (message.params && typeof message.params === 'object' ? message.params : {}) as Record<string, unknown>;

  switch (message.method) {
    case 'initialize':
      return ok(id, {
        protocolVersion: negotiateProtocolVersion(params.protocolVersion),
        capabilities: { tools: { listChanged: false } },
        serverInfo: MCP_SERVER_INFO,
        instructions: MCP_INSTRUCTIONS,
      });

    case 'ping':
      return ok(id, {});

    case 'tools/list':
      return ok(id, {
        tools: options.tools.map((tool) => ({
          name: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: { title: tool.title, readOnlyHint: true, openWorldHint: false, ...tool.annotations },
        })),
      });

    case 'tools/call': {
      const name = typeof params.name === 'string' ? params.name : '';
      const tool = options.tools.find((candidate) => candidate.name === name);
      if (!tool) return fail(id, JSON_RPC_ERRORS.invalidParams, `Tool desconhecida: ${name || '(vazia)'}`);

      const rawArgs = params.arguments;
      const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
        ? rawArgs as Record<string, unknown>
        : {};
      const now = options.now ?? Date.now;
      const startedAt = now();
      let event: McpCallEvent;
      let response: JsonRpcResponse;

      try {
        const payload = await tool.handler(args, options.ctx);
        response = ok(id, toolResult(payload));
        event = { method: 'tools/call', tool: name, arguments: summarizeArguments(args), ok: true, error: null, durationMs: now() - startedAt };
      } catch (error) {
        const known = error instanceof McpToolError;
        const messageText = known ? error.message : 'Erro interno ao executar a tool.';
        if (!known) console.error(`Erro na tool MCP ${name}:`, error);
        response = ok(id, toolResult(messageText, true));
        event = {
          method: 'tools/call',
          tool: name,
          arguments: summarizeArguments(args),
          ok: false,
          error: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500),
          durationMs: now() - startedAt,
        };
      }

      if (options.onToolCall) {
        try {
          await options.onToolCall(event);
        } catch (auditError) {
          console.error('Falha ao gravar auditoria MCP:', auditError);
        }
      }
      return response;
    }

    default:
      return fail(id, JSON_RPC_ERRORS.methodNotFound, `Método não suportado: ${message.method}`);
  }
}

// ---------------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------------

export function readOptionalString(args: Record<string, unknown>, key: string, maxLength = 200): string | null {
  const value = args[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' && typeof value !== 'number') throw new McpToolError(`O argumento "${key}" deve ser texto.`);
  const text = String(value).trim();
  if (!text) return null;
  if (text.length > maxLength) throw new McpToolError(`O argumento "${key}" passa de ${maxLength} caracteres.`);
  return text;
}

export function readRequiredString(args: Record<string, unknown>, key: string, maxLength = 200): string {
  const value = readOptionalString(args, key, maxLength);
  if (!value) throw new McpToolError(`Informe o argumento "${key}".`);
  return value;
}

export function readOptionalInteger(
  args: Record<string, unknown>,
  key: string,
  { min, max }: { min: number; max: number },
): number | null {
  const value = args[key];
  if (value === undefined || value === null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new McpToolError(`O argumento "${key}" deve ser um inteiro entre ${min} e ${max}.`);
  }
  return parsed;
}

export function readOptionalBoolean(args: Record<string, unknown>, key: string): boolean | null {
  const value = args[key];
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new McpToolError(`O argumento "${key}" deve ser verdadeiro ou falso.`);
}

export function readOptionalDate(args: Record<string, unknown>, key: string): string | null {
  const value = readOptionalString(args, key, 10);
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new McpToolError(`O argumento "${key}" deve estar no formato AAAA-MM-DD.`);
  }
  return value;
}

export function readUasg(args: Record<string, unknown>, key = 'uasg'): string | null {
  const value = readOptionalString(args, key, 6);
  if (!value) return null;
  if (!/^\d{6}$/.test(value)) throw new McpToolError(`O argumento "${key}" deve ter 6 dígitos (código UASG).`);
  return value;
}

/** Escapa curingas do ILIKE e vírgulas/parênteses que quebrariam o filtro `or` do PostgREST. */
export function toIlikePattern(term: string) {
  const cleaned = term.replace(/[%_\\]/g, (char) => `\\${char}`).replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim();
  return `%${cleaned}%`;
}

// ---------------------------------------------------------------------------
// Autenticação
// ---------------------------------------------------------------------------

export const MCP_TOKEN_PATTERN = /^siages_mcp_[0-9a-f]{64}$/;

export function readMcpBearerToken(header: string | null): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(String(header || '').trim());
  if (!match) return null;
  return MCP_TOKEN_PATTERN.test(match[1]) ? match[1] : null;
}

export type McpTokenRow = {
  id: string;
  user_id: string;
  expires_at: string;
  revoked_at: string | null;
};

export function isMcpTokenUsable(row: McpTokenRow | null, nowMs = Date.now()) {
  if (!row) return false;
  if (row.revoked_at) return false;
  return Date.parse(row.expires_at) > nowMs;
}

/** Reaproveita a sessão em cache se ainda faltar mais de 5 minutos para expirar. */
export function isCachedSessionFresh(expiresAt: string | null | undefined, nowMs = Date.now()) {
  if (!expiresAt) return false;
  return Date.parse(expiresAt) - nowMs > 5 * 60 * 1000;
}
