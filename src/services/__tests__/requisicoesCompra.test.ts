// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: supabaseMocks,
}));

import { requisicoesCompraService } from '@/services/requisicoesCompra';

describe('requisicoesCompraService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('envia empenhos multiplos e empenhoId dos itens ao RPC de salvamento', async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: 'req-1', error: null });

    await requisicoesCompraService.saveRequisicao(
      {
        title: 'Requisicao de Compra REQ-2026-0001',
        number: 'REQ-2026-0001',
        empenhoId: 'emp-1',
        empenhoNumero: '2026NE000011',
        empenhos: [
          { empenhoId: 'emp-1', empenhoNumero: '2026NE000011', sortOrder: 0 },
          { empenhoId: 'emp-2', empenhoNumero: '2026NE000012', sortOrder: 1 },
        ],
        status: 'review',
      },
      [
        {
          description: 'Item da primeira NE',
          quantity: 1,
          unit: 'UN',
          unitPrice: 10,
          empenhoId: 'emp-1',
          empenhoNumero: '2026NE000011',
          sortOrder: 0,
        },
        {
          description: 'Item da segunda NE',
          quantity: 2,
          unit: 'UN',
          unitPrice: 20,
          empenhoId: 'emp-2',
          empenhoNumero: '2026NE000012',
          sortOrder: 1,
        },
      ],
    );

    expect(supabaseMocks.rpc).toHaveBeenCalledWith('save_requisicao_compra', {
      p_id: null,
      p_requisicao: expect.objectContaining({
        empenhoId: 'emp-1',
        processNumber: null,
        contratoId: null,
        contratoNumero: null,
        empenhoNumero: '2026NE000011',
        empenhos: [
          { empenhoId: 'emp-1', empenhoNumero: '2026NE000011', sortOrder: 0 },
          { empenhoId: 'emp-2', empenhoNumero: '2026NE000012', sortOrder: 1 },
        ],
      }),
      p_items: [
        expect.objectContaining({ empenhoId: 'emp-1', empenhoNumero: '2026NE000011' }),
        expect.objectContaining({ empenhoId: 'emp-2', empenhoNumero: '2026NE000012' }),
      ],
    });
  });

  it('envia campusUasg ao RPC de salvamento quando informado', async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: 'req-campus', error: null });

    await requisicoesCompraService.saveRequisicao(
      {
        title: 'Requisicao Campus Mossoro',
        number: 'REQ-2026-0009',
        empenhoId: 'emp-9',
        empenhoNumero: '2026NE000099',
        empenhos: [{ empenhoId: 'emp-9', empenhoNumero: '2026NE000099', sortOrder: 0 }],
        status: 'enviada_fornecedor',
      },
      [
        {
          description: 'Arroz',
          quantity: 10,
          unit: 'KG',
          unitPrice: 5,
          empenhoId: 'emp-9',
          empenhoNumero: '2026NE000099',
          sortOrder: 0,
        },
      ],
      { campusUasg: '158369', status: 'enviada_fornecedor' },
    );

    expect(supabaseMocks.rpc).toHaveBeenCalledWith('save_requisicao_compra', {
      p_id: null,
      p_requisicao: expect.objectContaining({
        campusUasg: '158369',
        status: 'enviada_fornecedor',
      }),
      p_items: [expect.objectContaining({ empenhoId: 'emp-9' })],
    });
  });

  it('mapeia requisicao_compra_empenhos e filtra listagem por campus_uasg', async () => {
    const order = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'req-1',
          campus_uasg: '158367',
          title: 'Compra',
          number: 'REQ-2026-0001',
          process_number: null,
          contrato_id: null,
          contrato_numero: null,
          empenho_id: 'emp-1',
          empenho_numero: '2026NE000011',
          requisicao_compra_empenhos: [
            {
              id: 'link-2',
              requisicao_compra_id: 'req-1',
              empenho_id: 'emp-2',
              empenho_numero: '2026NE000012',
              sort_order: 1,
            },
            {
              id: 'link-1',
              requisicao_compra_id: 'req-1',
              empenho_id: 'emp-1',
              empenho_numero: '2026NE000011',
              sort_order: 0,
            },
          ],
          notes: null,
          status: 'draft',
          created_by: 'user-1',
          created_by_email: 'user@ifrn.edu.br',
          created_at: '2026-07-01T12:00:00Z',
          updated_at: '2026-07-02T12:00:00Z',
        },
      ],
      error: null,
    });
    const eq = vi.fn(() => ({ order }));
    const select = vi.fn(() => ({ eq }));
    supabaseMocks.from.mockReturnValue({ select });

    const rows = await requisicoesCompraService.listRecentRequisicoes('158367');

    expect(supabaseMocks.from).toHaveBeenCalledWith('requisicoes_compra');
    expect(eq).toHaveBeenCalledWith('campus_uasg', '158367');
    expect(rows[0].campusUasg).toBe('158367');
    expect(rows[0].empenhos).toEqual([
      { id: 'link-1', requisicaoCompraId: 'req-1', empenhoId: 'emp-1', empenhoNumero: '2026NE000011', sortOrder: 0 },
      { id: 'link-2', requisicaoCompraId: 'req-1', empenhoId: 'emp-2', empenhoNumero: '2026NE000012', sortOrder: 1 },
    ]);
  });

  describe('deleteRequisicao', () => {
    it('exclui requisição com sucesso quando id é encontrado', async () => {
      const select = vi.fn().mockResolvedValue({
        data: [{ id: 'req-1' }],
        error: null,
      });
      const eq = vi.fn(() => ({ select }));
      const deleteMock = vi.fn(() => ({ eq }));
      supabaseMocks.from.mockReturnValue({ delete: deleteMock });

      await expect(requisicoesCompraService.deleteRequisicao('req-1')).resolves.toBeUndefined();

      expect(supabaseMocks.from).toHaveBeenCalledWith('requisicoes_compra');
      expect(deleteMock).toHaveBeenCalled();
      expect(eq).toHaveBeenCalledWith('id', 'req-1');
      expect(select).toHaveBeenCalledWith('id');
    });

    it('lança erro amigável quando requisição não é retornada (sem permissão ou inexistente)', async () => {
      const select = vi.fn().mockResolvedValue({
        data: [],
        error: null,
      });
      const eq = vi.fn(() => ({ select }));
      const deleteMock = vi.fn(() => ({ eq }));
      supabaseMocks.from.mockReturnValue({ delete: deleteMock });

      await expect(requisicoesCompraService.deleteRequisicao('req-1')).rejects.toThrow(
        'A requisição não foi excluída. Ela pode não estar mais disponível ou não ter permissão para exclusão.',
      );
    });

    it('filtra exclusao por campus_uasg quando informado', async () => {
      const select = vi.fn().mockResolvedValue({ data: [{ id: 'req-1' }], error: null });
      const eqCampus = vi.fn(() => ({ select }));
      const eqId = vi.fn(() => ({ eq: eqCampus, select }));
      const deleteMock = vi.fn(() => ({ eq: eqId }));
      supabaseMocks.from.mockReturnValue({ delete: deleteMock });

      await expect(requisicoesCompraService.deleteRequisicao('req-1', '158367')).resolves.toBeUndefined();

      expect(eqId).toHaveBeenCalledWith('id', 'req-1');
      expect(eqCampus).toHaveBeenCalledWith('campus_uasg', '158367');
    });

    it('repassa erro retornado pelo Supabase', async () => {
      const dbError = new Error('RLS violation');
      const select = vi.fn().mockResolvedValue({
        data: null,
        error: dbError,
      });
      const eq = vi.fn(() => ({ select }));
      const deleteMock = vi.fn(() => ({ eq }));
      supabaseMocks.from.mockReturnValue({ delete: deleteMock });

      await expect(requisicoesCompraService.deleteRequisicao('req-1')).rejects.toThrow('RLS violation');
    });
  });
});
