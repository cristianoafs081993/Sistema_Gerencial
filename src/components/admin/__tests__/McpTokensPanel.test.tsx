import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  listMcpTokens: vi.fn(),
  createMcpToken: vi.fn(),
  revokeMcpToken: vi.fn(),
}));

vi.mock('@/services/mcpTokens', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/mcpTokens')>();
  return { ...actual, ...service };
});

import { McpTokensPanel } from '../McpTokensPanel';

const TOKEN = `siages_mcp_${'b'.repeat(64)}`;
const activeRow = {
  id: 't1',
  name: 'Claude',
  tokenPrefix: TOKEN.slice(0, 19),
  createdAt: '2026-11-28T12:00:00Z',
  expiresAt: '2099-01-01T00:00:00Z',
  lastUsedAt: null,
  revokedAt: null,
};

describe('McpTokensPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mostra o token e o comando do Claude Code uma única vez, logo após criar', async () => {
    service.listMcpTokens.mockResolvedValueOnce([]).mockResolvedValue([activeRow]);
    service.createMcpToken.mockResolvedValue({ id: 't1', token: TOKEN, tokenPrefix: activeRow.tokenPrefix, expiresAt: activeRow.expiresAt });

    render(<McpTokensPanel />);
    await screen.findByText('Nenhum token criado.');
    fireEvent.click(screen.getByRole('button', { name: /Gerar token/ }));

    const box = await screen.findByTestId('mcp-created-token');
    expect(service.createMcpToken).toHaveBeenCalledWith('Claude', 90);
    expect(box).toHaveTextContent(TOKEN);
    expect(box).toHaveTextContent('claude mcp add --transport http siages https://example.supabase.co/functions/v1/mcp');
    // A tabela mostra só o prefixo.
    expect(await screen.findByText(`${activeRow.tokenPrefix}…`)).toBeInTheDocument();
  });

  it('revoga o token e esconde o texto criado', async () => {
    service.listMcpTokens.mockResolvedValueOnce([]).mockResolvedValueOnce([activeRow]).mockResolvedValue([{ ...activeRow, revokedAt: '2026-11-28T13:00:00Z' }]);
    service.createMcpToken.mockResolvedValue({ id: 't1', token: TOKEN, tokenPrefix: activeRow.tokenPrefix, expiresAt: activeRow.expiresAt });
    service.revokeMcpToken.mockResolvedValue(undefined);

    render(<McpTokensPanel />);
    await screen.findByText('Nenhum token criado.');
    fireEvent.click(screen.getByRole('button', { name: /Gerar token/ }));
    await screen.findByTestId('mcp-created-token');

    fireEvent.click(await screen.findByRole('button', { name: /Revogar/ }));
    await waitFor(() => expect(service.revokeMcpToken).toHaveBeenCalledWith('t1'));
    await waitFor(() => expect(screen.queryByTestId('mcp-created-token')).not.toBeInTheDocument());
    expect(await screen.findByText('revogado')).toBeInTheDocument();
  });
});
