import { describe, expect, it, vi } from 'vitest';

import {
  MCP_LATEST_PROTOCOL_VERSION,
  McpToolError,
  dispatchMcpMessage,
  isCachedSessionFresh,
  isMcpTokenUsable,
  negotiateProtocolVersion,
  readMcpBearerToken,
  readOptionalDate,
  readOptionalInteger,
  readUasg,
  summarizeArguments,
  toIlikePattern,
  type McpToolDefinition,
} from '../../../supabase/functions/_shared/mcp_protocol';

type Ctx = { userId: string };

const echoTool: McpToolDefinition<Ctx> = {
  name: 'eco',
  title: 'Eco',
  description: 'Devolve os argumentos',
  inputSchema: { type: 'object', properties: {} },
  handler: async (args, ctx) => ({ args, userId: ctx.userId }),
};

const failingTool: McpToolDefinition<Ctx> = {
  name: 'falha',
  title: 'Falha',
  description: 'Sempre falha',
  inputSchema: { type: 'object', properties: {} },
  handler: async () => {
    throw new McpToolError('Informe o argumento "uasg".');
  },
};

const crashingTool: McpToolDefinition<Ctx> = {
  name: 'quebra',
  title: 'Quebra',
  description: 'Erro inesperado',
  inputSchema: { type: 'object', properties: {} },
  handler: async () => {
    throw new Error('connection refused to db-internal:5432');
  },
};

const options = { tools: [echoTool, failingTool, crashingTool], ctx: { userId: 'u1' } };
const VALID_TOKEN = `siages_mcp_${'a1'.repeat(32)}`;

describe('dispatchMcpMessage', () => {
  it('responde initialize com a versão pedida quando suportada', async () => {
    const response = await dispatchMcpMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {} } },
      options,
    );
    expect(response).toMatchObject({
      id: 1,
      result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'siages' } },
    });
  });

  it('cai na versão mais nova quando a pedida não é suportada', () => {
    expect(negotiateProtocolVersion('1999-01-01')).toBe(MCP_LATEST_PROTOCOL_VERSION);
    expect(negotiateProtocolVersion(undefined)).toBe(MCP_LATEST_PROTOCOL_VERSION);
  });

  it('não responde notificações', async () => {
    await expect(dispatchMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, options)).resolves.toBeNull();
  });

  it('lista tools marcadas como somente leitura', async () => {
    const response = await dispatchMcpMessage({ jsonrpc: '2.0', id: 'a', method: 'tools/list' }, options);
    const tools = (response as { result: { tools: Array<{ name: string; annotations: { readOnlyHint: boolean } }> } }).result.tools;
    expect(tools.map((tool) => tool.name)).toEqual(['eco', 'falha', 'quebra']);
    expect(tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
  });

  it('executa a tool com o contexto e audita a chamada', async () => {
    const onToolCall = vi.fn();
    const response = await dispatchMcpMessage(
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'eco', arguments: { uasg: '158366' } } },
      { ...options, onToolCall, now: () => 1000 },
    );
    expect(response).toMatchObject({
      id: 2,
      result: { isError: false, structuredContent: { args: { uasg: '158366' }, userId: 'u1' } },
    });
    expect(onToolCall).toHaveBeenCalledWith(expect.objectContaining({ tool: 'eco', ok: true, arguments: { uasg: '158366' } }));
  });

  it('devolve erro de uso da tool como isError, com a mensagem', async () => {
    const onToolCall = vi.fn();
    const response = await dispatchMcpMessage(
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'falha' } },
      { ...options, onToolCall },
    );
    expect(response).toMatchObject({ result: { isError: true, content: [{ type: 'text', text: 'Informe o argumento "uasg".' }] } });
    expect(onToolCall).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
  });

  it('não vaza detalhes de erro interno para o cliente', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await dispatchMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'quebra' } }, options);
    const text = (response as { result: { content: Array<{ text: string }> } }).result.content[0].text;
    expect(text).toBe('Erro interno ao executar a tool.');
    expect(text).not.toContain('db-internal');
  });

  it('a resposta não depende de a auditoria funcionar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await dispatchMcpMessage(
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'eco' } },
      { ...options, onToolCall: () => { throw new Error('audit down'); } },
    );
    expect(response).toMatchObject({ result: { isError: false } });
  });

  it('recusa tool desconhecida, método desconhecido e mensagem inválida', async () => {
    await expect(dispatchMcpMessage({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nada' } }, options))
      .resolves.toMatchObject({ error: { code: -32602 } });
    await expect(dispatchMcpMessage({ jsonrpc: '2.0', id: 7, method: 'resources/list' }, options))
      .resolves.toMatchObject({ error: { code: -32601 } });
    await expect(dispatchMcpMessage({ id: 8, method: 'ping' }, options))
      .resolves.toMatchObject({ error: { code: -32600 } });
  });
});

describe('autenticação MCP', () => {
  it('aceita só tokens siages_mcp_ no formato esperado', () => {
    expect(readMcpBearerToken(`Bearer ${VALID_TOKEN}`)).toBe(VALID_TOKEN);
    expect(readMcpBearerToken(`bearer ${VALID_TOKEN}`)).toBe(VALID_TOKEN);
    expect(readMcpBearerToken('Bearer eyJhbGciOiJIUzI1NiJ9.a.b')).toBeNull();
    expect(readMcpBearerToken(`Bearer siages_mcp_${'Z'.repeat(64)}`)).toBeNull();
    expect(readMcpBearerToken(null)).toBeNull();
  });

  it('recusa token revogado, expirado ou ausente', () => {
    const now = Date.parse('2026-11-28T12:00:00Z');
    const base = { id: 't', user_id: 'u', expires_at: '2026-12-01T00:00:00Z', revoked_at: null };
    expect(isMcpTokenUsable(base, now)).toBe(true);
    expect(isMcpTokenUsable({ ...base, revoked_at: '2026-11-27T00:00:00Z' }, now)).toBe(false);
    expect(isMcpTokenUsable({ ...base, expires_at: '2026-11-28T11:59:59Z' }, now)).toBe(false);
    expect(isMcpTokenUsable(null, now)).toBe(false);
  });

  it('renova a sessão em cache quando faltam 5 minutos ou menos', () => {
    const now = Date.parse('2026-11-28T12:00:00Z');
    expect(isCachedSessionFresh('2026-11-28T12:30:00Z', now)).toBe(true);
    expect(isCachedSessionFresh('2026-11-28T12:04:00Z', now)).toBe(false);
    expect(isCachedSessionFresh(null, now)).toBe(false);
  });
});

describe('argumentos das tools', () => {
  it('valida UASG, inteiros e datas', () => {
    expect(readUasg({ uasg: '158366' })).toBe('158366');
    expect(readUasg({})).toBeNull();
    expect(() => readUasg({ uasg: '1583' })).toThrow(McpToolError);
    expect(readOptionalInteger({ ano: '2026' }, 'ano', { min: 2000, max: 2100 })).toBe(2026);
    expect(() => readOptionalInteger({ ano: 1.5 }, 'ano', { min: 2000, max: 2100 })).toThrow(McpToolError);
    expect(readOptionalDate({ d: '2026-11-28' }, 'd')).toBe('2026-11-28');
    expect(() => readOptionalDate({ d: '28/11/2026' }, 'd')).toThrow(McpToolError);
  });

  it('escapa curingas e separadores do filtro or do PostgREST', () => {
    expect(toIlikePattern('100% algodão')).toBe('%100\\% algodão%');
    expect(toIlikePattern('toner (preto), laser')).toBe('%toner preto laser%');
  });

  it('resume argumentos longos ou estruturados na auditoria', () => {
    const summary = summarizeArguments({ busca: 'x'.repeat(300), filtros: { a: 1 }, ano: 2026 });
    expect(String(summary.busca)).toHaveLength(201);
    expect(summary.filtros).toBe('[omitido]');
    expect(summary.ano).toBe(2026);
  });
});
