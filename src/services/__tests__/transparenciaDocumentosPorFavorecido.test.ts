// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMock = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: supabaseMock,
}));

import { transparenciaService } from '@/services/transparencia';

describe('transparenciaService.getDocumentosPorFavorecido', () => {
  beforeEach(() => {
    supabaseMock.from.mockReset();
  });

  function mockDocumentQuery(response: { data: unknown[]; error: unknown; count: number }) {
    const builder: Record<'in' | 'or' | 'ilike' | 'order' | 'range', ReturnType<typeof vi.fn>> = {
      in: vi.fn(),
      or: vi.fn(),
      ilike: vi.fn(),
      order: vi.fn(),
      range: vi.fn().mockResolvedValue(response),
    };
    builder.in.mockReturnValue(builder);
    builder.or.mockReturnValue(builder);
    builder.ilike.mockReturnValue(builder);
    builder.order.mockReturnValue(builder);

    const select = vi.fn().mockReturnValue(builder);
    supabaseMock.from.mockReturnValue({ select });
    return { builder, select };
  }

  it('normaliza CPF/CNPJ e filtra documentos NP/RP em ordem de emissão decrescente', async () => {
    const { builder, select } = mockDocumentQuery({
      data: [
        {
          id: '158366264352026NP000085',
          valor_original: '1250.50',
          valor_pago: '1250.50',
          estado: 'REALIZADO',
          processo: '23000.000085/2026-10',
          favorecido_nome: 'FORNECEDOR EXEMPLO',
          favorecido_documento: '07.805.649/0001-29',
          data_emissao: '2026-02-03',
          fonte_sof: '1000',
          empenho_numero: '2026NE000085',
        },
        {
          id: '158366264352025RP000031',
          valor_original: '500',
          valor_pago: '0',
          estado: 'PENDENTE DE REALIZAÇÃO',
          processo: '23000.000031/2025-10',
          favorecido_nome: 'FORNECEDOR EXEMPLO',
          favorecido_documento: '07805649000129',
          data_emissao: '2025-08-17',
        },
      ],
      error: null,
      count: 2,
    });

    const result = await transparenciaService.getDocumentosPorFavorecido('07.805.649/0001-29');

    expect(supabaseMock.from).toHaveBeenCalledWith('documentos_habeis');
    expect(select).toHaveBeenCalledWith(
      'id,valor_original,valor_pago,estado,processo,favorecido_nome,favorecido_documento,data_emissao,fonte_sof,empenho_numero',
      { count: 'exact' },
    );
    expect(builder.in).toHaveBeenCalledWith('favorecido_documento', ['07805649000129', '07.805.649/0001-29']);
    expect(builder.or).toHaveBeenCalledWith('id.ilike.%NP%,id.ilike.%RP%');
    expect(builder.or.mock.calls[0][0]).not.toMatch(/NS|OB/);
    expect(builder.order).toHaveBeenNthCalledWith(1, 'data_emissao', { ascending: false, nullsFirst: false });
    expect(builder.order).toHaveBeenNthCalledWith(2, 'id', { ascending: false });
    expect(builder.range).toHaveBeenCalledWith(0, 19);
    expect(result).toEqual({
      total: 2,
      data: [
        expect.objectContaining({
          id: '158366264352026NP000085',
          estado: 'REALIZADO',
          favorecido_documento: '07.805.649/0001-29',
          valor_original: 1250.5,
          valor_pago: 1250.5,
          itens: [],
          situacoes: [],
        }),
        expect.objectContaining({
          id: '158366264352025RP000031',
          estado: 'PENDENTE DE REALIZAÇÃO',
          favorecido_documento: '07805649000129',
        }),
      ],
    });
    expect(result.data.map((documento) => documento.id)).toEqual([
      '158366264352026NP000085',
      '158366264352025RP000031',
    ]);
  });

  it('usa a faixa da página solicitada para não truncar a lista de resultados', async () => {
    const { builder } = mockDocumentQuery({ data: [], error: null, count: 45 });

    const result = await transparenciaService.getDocumentosPorFavorecido('07805649000129', { page: 3, perPage: 20 });

    expect(builder.range).toHaveBeenCalledWith(40, 59);
    expect(result.total).toBe(45);
  });

  it('busca pelo número da RP/NP, inclusive quando o ID completo tem prefixo', async () => {
    const { builder } = mockDocumentQuery({
      data: [{
        id: '158366264352026NP000085',
        valor_original: '1250.50',
        valor_pago: '1250.50',
        estado: 'REALIZADO',
        favorecido_nome: 'FORNECEDOR EXEMPLO',
        favorecido_documento: '07.805.649/0001-29',
        data_emissao: '2026-02-03',
      }],
      error: null,
      count: 1,
    });

    const result = await transparenciaService.getDocumentosPorFavorecido('2026NP000085');

    expect(builder.ilike).toHaveBeenCalledWith('id', '%2026NP000085');
    expect(builder.in).not.toHaveBeenCalled();
    expect(builder.or).toHaveBeenCalledWith('id.ilike.%NP%,id.ilike.%RP%');
    expect(result.data[0].id).toBe('158366264352026NP000085');
  });

  it('busca RP e NP pelo sufixo numérico informado', async () => {
    const { builder } = mockDocumentQuery({
      data: [
        { id: '158366264352026NP000082', estado: 'REALIZADO' },
        { id: '158366264352026RP000082', estado: 'PENDENTE DE REALIZAÇÃO' },
      ],
      error: null,
      count: 2,
    });

    const result = await transparenciaService.getDocumentosPorFavorecido('82');

    expect(builder.ilike).toHaveBeenCalledWith('id', '%82');
    expect(builder.or).toHaveBeenCalledWith('id.ilike.%NP%,id.ilike.%RP%');
    expect(result.data.map(({ id }) => id)).toEqual([
      '158366264352026NP000082',
      '158366264352026RP000082',
    ]);
  });

  it('busca pelo nome do favorecido, sem acentos e com todas as palavras', async () => {
    const { builder } = mockDocumentQuery({ data: [], error: null, count: 0 });

    await transparenciaService.getDocumentosPorFavorecido('Associação  Angicos');

    expect(builder.ilike).toHaveBeenNthCalledWith(1, 'favorecido_nome', '%associacao%');
    expect(builder.ilike).toHaveBeenNthCalledWith(2, 'favorecido_nome', '%angicos%');
    expect(builder.or).toHaveBeenCalledWith('id.ilike.%NP%,id.ilike.%RP%');
    expect(builder.in).not.toHaveBeenCalled();
  });

  it('busca por parte do CPF/CNPJ digitada com máscara', async () => {
    const { builder } = mockDocumentQuery({ data: [], error: null, count: 0 });

    await transparenciaService.getDocumentosPorFavorecido('07.805.649');

    expect(builder.ilike).toHaveBeenCalledWith('favorecido_documento', '%07805649%');
    expect(builder.or).toHaveBeenCalledWith('id.ilike.%NP%,id.ilike.%RP%');
  });

  it('com 5 a 10 dígitos sem máscara busca o final da RP/NP ou um trecho do CPF/CNPJ', async () => {
    const { builder } = mockDocumentQuery({ data: [], error: null, count: 0 });

    await transparenciaService.getDocumentosPorFavorecido('805649');

    expect(builder.or).toHaveBeenCalledWith(
      'and(or(id.ilike.%NP%,id.ilike.%RP%),or(id.ilike.%805649,favorecido_documento.ilike.%805649%))',
    );
    expect(builder.ilike).not.toHaveBeenCalled();
  });

  it('não consulta o banco quando a entrada não é nome, CPF/CNPJ nem um número RP/NP', async () => {
    await expect(transparenciaService.getDocumentosPorFavorecido('12.3')).resolves.toEqual({ data: [], total: 0 });
    await expect(transparenciaService.getDocumentosPorFavorecido('ab')).resolves.toEqual({ data: [], total: 0 });
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });
});
