import { describe, expect, it } from 'vitest';

import { buildClaudeCodeCommand, mcpServerUrl, mcpTokenStatus } from '@/services/mcpTokens';

describe('mcpTokens', () => {
  it('aponta para a Edge Function mcp do projeto', () => {
    expect(mcpServerUrl()).toBe('https://example.supabase.co/functions/v1/mcp');
  });

  it('monta o comando do Claude Code com transporte HTTP e cabeçalho Bearer', () => {
    expect(buildClaudeCodeCommand('https://x.supabase.co/functions/v1/mcp', 'siages_mcp_abc')).toBe(
      'claude mcp add --transport http siages https://x.supabase.co/functions/v1/mcp --header "Authorization: Bearer siages_mcp_abc"',
    );
  });

  it('classifica ativo, expirado e revogado', () => {
    const now = Date.parse('2026-11-28T12:00:00Z');
    expect(mcpTokenStatus({ expiresAt: '2026-12-01T00:00:00Z', revokedAt: null }, now)).toBe('ativo');
    expect(mcpTokenStatus({ expiresAt: '2026-11-01T00:00:00Z', revokedAt: null }, now)).toBe('expirado');
    expect(mcpTokenStatus({ expiresAt: '2026-12-01T00:00:00Z', revokedAt: '2026-11-20T00:00:00Z' }, now)).toBe('revogado');
  });
});
