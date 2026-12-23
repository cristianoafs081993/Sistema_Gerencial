// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  supabaseFromMock: vi.fn(),
  supabaseFunctionsInvokeMock: vi.fn(),
}));

const { fetchMock, supabaseFromMock, supabaseFunctionsInvokeMock } = mocks;

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: supabaseFromMock,
    functions: {
      invoke: supabaseFunctionsInvokeMock,
    },
  },
}));

vi.stubGlobal('fetch', fetchMock);

describe('transparenciaService.getItensEmpenhoPortal', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    supabaseFromMock.mockReset();
    supabaseFunctionsInvokeMock.mockReset();
    supabaseFromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: { code: 'PGRST205', message: 'Could not find the table' },
          }),
        }),
      }),
    });
  });

  it('busca os subitens do empenho usando UG, gestao e numero normalizado', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('pagina=1')) {
        return {
          ok: true,
          json: async () => [
            {
              codigoItemEmpenho: '158366264352026NE000013',
              descricao: 'Recurso para pagamento de auxilio transporte.',
              codigoSubelemento: '01',
              descricaoSubelemento: 'BOLSAS DE ESTUDO NO PAIS',
              valorAtual: '36.700,00',
              sequencial: 1,
            },
          ],
        } as Response;
      }

      return {
        ok: true,
        json: async () => [],
      } as Response;
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000013');

    expect(fetchMock).toHaveBeenCalledWith(
      '/api-transparencia/api-de-dados/despesas/itens-de-empenho?codigoDocumento=158366264352026NE000013&pagina=1',
      expect.objectContaining({
        headers: expect.objectContaining({
          'chave-api-dados': expect.any(String),
        }),
      }),
    );
    expect(result).toEqual([
      {
        codigoItemEmpenho: '158366264352026NE000013',
        sequencial: 1,
        descricao: 'Recurso para pagamento de auxilio transporte.',
        codigoSubelemento: '01',
        descricaoSubelemento: 'BOLSAS DE ESTUDO NO PAIS',
        valorAtual: 36700,
        historico: [],
      },
    ]);
  });

  it('atualiza o cache ausente e retorna os itens pela Edge Function no primeiro acesso', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    supabaseFromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    });
    supabaseFunctionsInvokeMock.mockResolvedValue({
      data: {
        results: [{
          status: 'found',
          rows: [{
            codigo_item_empenho: '158366264352026NE000014',
            sequencial: 1,
            descricao: 'Item retornado pela atualizacao do cache',
            codigo_subelemento: '30',
            descricao_subelemento: 'MATERIAL DE CONSUMO',
            valor_atual: 1200,
            historico: [],
          }],
        }],
      },
      error: null,
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000014');

    expect(result).toMatchObject([{
      codigoItemEmpenho: '158366264352026NE000014',
      descricao: 'Item retornado pela atualizacao do cache',
      valorAtual: 1200,
    }]);
    expect(supabaseFunctionsInvokeMock).toHaveBeenCalledWith(
      'refresh-portal-transparencia-itens-cache',
      expect.objectContaining({
        body: expect.objectContaining({ empenhoNumero: '2026NE000014', source: 'frontend-cache-miss', returnRows: true }),
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('revalida cache fresco marcado como sem subitens antes de exibir estado vazio', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    supabaseFromMock.mockImplementation((table: string) => {
      if (table === 'portal_transparencia_empenho_itens_cache_status') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  status: 'not_found',
                  rows_count: 0,
                  expires_at: new Date(Date.now() + 60_000).toISOString(),
                },
                error: null,
              }),
            }),
          }),
        };
      }

      return {
        select: () => ({
          eq: () => ({
            order: async () => ({ data: [], error: null }),
          }),
        }),
      };
    });
    supabaseFunctionsInvokeMock.mockResolvedValue({
      data: {
        results: [{
          status: 'found',
          rows: [{
            codigo_item_empenho: '158366264352026NE000076',
            sequencial: 1,
            descricao: 'Item recuperado após falso not_found',
            codigo_subelemento: '30',
            descricao_subelemento: 'MATERIAL DE CONSUMO',
            valor_atual: 23480.3,
            historico: [],
          }],
        }],
      },
      error: null,
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000076');

    expect(result).toMatchObject([{
      codigoItemEmpenho: '158366264352026NE000076',
      descricao: 'Item recuperado após falso not_found',
      valorAtual: 23480.3,
    }]);
    expect(supabaseFunctionsInvokeMock).toHaveBeenCalledWith(
      'refresh-portal-transparencia-itens-cache',
      expect.objectContaining({
        body: expect.objectContaining({
          empenhoNumero: '2026NE000076',
          source: 'frontend-cache-recheck',
          returnRows: true,
        }),
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('repara cache fresco marcado como encontrado, mas sem linhas', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    supabaseFromMock.mockImplementation((table: string) => {
      if (table === 'portal_transparencia_empenho_itens_cache_status') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  status: 'found',
                  rows_count: 2,
                  expires_at: new Date(Date.now() + 60_000).toISOString(),
                },
                error: null,
              }),
            }),
          }),
        };
      }

      return {
        select: () => ({
          eq: () => ({
            order: async () => ({ data: [], error: null }),
          }),
        }),
      };
    });
    supabaseFunctionsInvokeMock.mockResolvedValue({
      data: {
        results: [{
          status: 'found',
          rows: [{
            codigo_item_empenho: '158366264352026NE000015',
            sequencial: 1,
            descricao: 'Item recuperado do cache',
            codigo_subelemento: '30',
            descricao_subelemento: 'MATERIAL DE CONSUMO',
            valor_atual: 250,
            historico: [],
          }],
        }],
      },
      error: null,
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000015');

    expect(result).toMatchObject([{ codigoItemEmpenho: '158366264352026NE000015' }]);
    expect(supabaseFunctionsInvokeMock).toHaveBeenCalledWith(
      'refresh-portal-transparencia-itens-cache',
      expect.objectContaining({ body: expect.objectContaining({ source: 'frontend-cache-repair', returnRows: true }) }),
    );
  });
  it('le subitens do cache Supabase quando o cache esta fresco', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    supabaseFromMock.mockImplementation((table: string) => {
      if (table === 'portal_transparencia_empenho_itens_cache_status') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  status: 'found',
                  rows_count: 1,
                  expires_at: new Date(Date.now() + 60_000).toISOString(),
                },
                error: null,
              }),
            }),
          }),
        };
      }

      return {
        select: () => ({
          eq: () => ({
            order: async () => ({
              data: [
                {
                  codigo_item_empenho: '158366264352026NE000010',
                  sequencial: 1,
                  descricao: 'FORNECIMENTO DE ENERGIA ELETRICA',
                  codigo_subelemento: '43',
                  descricao_subelemento: 'SERVICOS DE ENERGIA ELETRICA',
                  valor_atual: 49749.21,
                  historico: [],
                },
              ],
              error: null,
            }),
          }),
        }),
      };
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000010');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(supabaseFunctionsInvokeMock).not.toHaveBeenCalled();
    expect(result).toEqual([
      {
        codigoItemEmpenho: '158366264352026NE000010',
        sequencial: 1,
        descricao: 'FORNECIMENTO DE ENERGIA ELETRICA',
        codigoSubelemento: '43',
        descricaoSubelemento: 'SERVICOS DE ENERGIA ELETRICA',
        valorAtual: 49749.21,
        historico: [],
      },
    ]);
  });

  it('uses cached rows after an error refresh', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    supabaseFromMock.mockImplementation((table: string) => {
      if (table === 'portal_transparencia_empenho_itens_cache_status') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  status: 'error',
                  rows_count: 0,
                  expires_at: new Date(Date.now() + 60_000).toISOString(),
                },
                error: null,
              }),
            }),
          }),
        };
      }

      return {
        select: () => ({
          eq: () => ({
            order: async () => ({
              data: [
                {
                  codigo_item_empenho: '158366264352026NE000009',
                  sequencial: 1,
                  descricao: 'Cached item after Portal error',
                  codigo_subelemento: '30',
                  descricao_subelemento: 'MATERIAL DE CONSUMO',
                  valor_atual: 14286.35,
                  historico: [],
                },
              ],
              error: null,
            }),
          }),
        }),
      };
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000009');

    expect(result).toMatchObject([
      {
        codigoItemEmpenho: '158366264352026NE000009',
        valorAtual: 14286.35,
      },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(supabaseFunctionsInvokeMock).toHaveBeenCalledWith(
      'refresh-portal-transparencia-itens-cache',
      expect.objectContaining({ body: expect.objectContaining({ empenhoNumero: '2026NE000009', source: 'frontend-cache-stale' }) }),
    );
  });

  it('keeps stale cached rows when the refresh fails', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    supabaseFromMock.mockImplementation((table: string) => {
      if (table === 'portal_transparencia_empenho_itens_cache_status') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  status: 'found',
                  rows_count: 1,
                  expires_at: new Date(Date.now() - 60_000).toISOString(),
                },
                error: null,
              }),
            }),
          }),
        };
      }

      return {
        select: () => ({
          eq: () => ({
            order: async () => ({
              data: [
                {
                  codigo_item_empenho: '158366264352026NE000009',
                  sequencial: 1,
                  descricao: 'Cached item after failed refresh',
                  codigo_subelemento: '30',
                  descricao_subelemento: 'MATERIAL DE CONSUMO',
                  valor_atual: 14286.35,
                  historico: [],
                },
              ],
              error: null,
            }),
          }),
        }),
      };
    });
    supabaseFunctionsInvokeMock.mockResolvedValue({
      data: { results: [{ status: 'error', rows: [] }] },
      error: null,
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000009');

    expect(result).toMatchObject([
      {
        codigoItemEmpenho: '158366264352026NE000009',
        valorAtual: 14286.35,
      },
    ]);
    expect(supabaseFunctionsInvokeMock).toHaveBeenCalledWith(
      'refresh-portal-transparencia-itens-cache',
      expect.objectContaining({
        body: expect.objectContaining({ empenhoNumero: '2026NE000009', source: 'frontend-cache-stale' }),
      }),
    );
  });

  it('prepara valor atual e historico quando solicitado', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/historico') && url.includes('pagina=1')) {
        return {
          ok: true,
          json: async () => [
            {
              data: '24/02/2026',
              operacao: 'INCLUSAO',
              quantidade: '1,00',
              valorUnitario: '14.200,00',
              valorTotal: '14.200,00',
            },
          ],
        } as Response;
      }
      if (url.includes('/historico')) {
        return {
          ok: true,
          json: async () => [],
        } as Response;
      }
      if (url.includes('pagina=1')) {
        return {
          ok: true,
          json: async () => [
            {
              codigoItemEmpenho: '158366264352026NE000013',
              descricao: 'Recurso para pagamento de auxilio transporte.',
              codigoSubelemento: '01',
              descricaoSubelemento: 'BOLSAS DE ESTUDO NO PAIS',
              valorAtual: '36.700,00',
              sequencial: 1,
            },
          ],
        } as Response;
      }

      return {
        ok: true,
        json: async () => [],
      } as Response;
    });

    const result = await transparenciaService.getItensEmpenhoPortal('158366264352026NE000013', {
      includeHistorico: true,
    });

    expect(result[0]).toMatchObject({
      valorAtual: 36700,
      historico: [
        {
          data: '24/02/2026',
          operacao: 'INCLUSAO',
          quantidade: 1,
          valorUnitario: 14200,
          valorTotal: 14200,
        },
      ],
    });
  });

  it('keeps the base item when an item history request fails', async () => {
    const { transparenciaService } = await import('@/services/transparencia');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/historico')) {
        return {
          ok: false,
          status: 504,
          json: async () => ({}),
        } as Response;
      }
      if (url.includes('pagina=1')) {
        return {
          ok: true,
          json: async () => [
            {
              codigoItemEmpenho: '158366264352026NE000013',
              descricao: 'Base item survives history failure',
              codigoSubelemento: '01',
              descricaoSubelemento: 'BOLSAS DE ESTUDO NO PAIS',
              valorAtual: '36.700,00',
              sequencial: 1,
            },
          ],
        } as Response;
      }

      return {
        ok: true,
        json: async () => [],
      } as Response;
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000013', {
      includeHistorico: true,
    });

    expect(result).toMatchObject([
      {
        descricao: 'Base item survives history failure',
        valorAtual: 36700,
        historico: [],
      },
    ]);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('preserva itens ja recebidos quando uma pagina complementar falha', async () => {
    const { transparenciaService } = await import('@/services/transparencia');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('pagina=1')) {
        return {
          ok: true,
          json: async () => [
            {
              codigoItemEmpenho: '158366264352026NE000013',
              descricao: 'Recurso para pagamento de auxilio transporte.',
              codigoSubelemento: '01',
              descricaoSubelemento: 'BOLSAS DE ESTUDO NO PAIS',
              valorAtual: '36.700,00',
              sequencial: 1,
            },
          ],
        } as Response;
      }

      return {
        ok: false,
        status: 500,
        json: async () => ({}),
      } as Response;
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000013');

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      descricao: 'Recurso para pagamento de auxilio transporte.',
      valorAtual: 36700,
    });
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('retorna os subitens corretos de Currais Novos para 2026NE000076 sem poluição de outros campi', async () => {
    const { transparenciaService } = await import('@/services/transparencia');

    supabaseFromMock.mockImplementation((table: string) => {
      if (table === 'portal_transparencia_empenho_itens_cache_status') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  status: 'found',
                  rows_count: 4,
                  expires_at: new Date(Date.now() + 60_000).toISOString(),
                },
                error: null,
              }),
            }),
          }),
        };
      }

      return {
        select: () => ({
          eq: () => ({
            order: async () => ({
              data: [
                {
                  codigo_item_empenho: '158366264352026NE000076',
                  sequencial: 1,
                  descricao: 'Item compra: 00035 - Bolo Alimenticio',
                  codigo_subelemento: '05',
                  descricao_subelemento: 'MERCADORIAS PARA DOACAO',
                  valor_atual: 3808.0,
                  historico: [],
                },
                {
                  codigo_item_empenho: '158366264352026NE000076',
                  sequencial: 2,
                  descricao: 'Item compra: 00036 - Bolo Alimenticio',
                  codigo_subelemento: '05',
                  descricao_subelemento: 'MERCADORIAS PARA DOACAO',
                  valor_atual: 4258.0,
                  historico: [],
                },
                {
                  codigo_item_empenho: '158366264352026NE000076',
                  sequencial: 3,
                  descricao: 'Item compra: 00037 - Bolo Alimenticio',
                  codigo_subelemento: '05',
                  descricao_subelemento: 'MERCADORIAS PARA DOACAO',
                  valor_atual: 10246.5,
                  historico: [],
                },
                {
                  codigo_item_empenho: '158366264352026NE000076',
                  sequencial: 4,
                  descricao: 'Item compra: 00040 - Pao',
                  codigo_subelemento: '05',
                  descricao_subelemento: 'MERCADORIAS PARA DOACAO',
                  valor_atual: 5167.8,
                  historico: [],
                },
              ],
              error: null,
            }),
          }),
        }),
      };
    });

    const result = await transparenciaService.getItensEmpenhoPortal('2026NE000076');

    expect(result).toHaveLength(4);
    expect(result[0].codigoItemEmpenho).toBe('158366264352026NE000076');
    const total = result.reduce((acc, it) => acc + it.valorAtual, 0);
    expect(total).toBeCloseTo(23480.3, 2);
  });

  it('consulta o historico da NE anulada pela UG informada, somando os itens', async () => {
    const { transparenciaService } = await import('@/services/transparencia');
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.includes('pagina=1')) return { ok: true, json: async () => [] } as unknown as Response;
      const rows = url.includes('/historico')
        ? [
            { data: '10/12/2026', operacao: 'ANULACAO', valorTotal: '245,00' },
            { data: '09/12/2026', operacao: 'INCLUSAO', valorTotal: '245,00' },
          ]
        : [{ sequencial: 1 }, { sequencial: 2 }];
      return { ok: true, json: async () => rows } as unknown as Response;
    });

    await expect(transparenciaService.getEmpenhoAnulado('2026NE000124', '158155'))
      .resolves.toEqual({ valorOriginal: 490, dataAnulacao: '10/12/2026' });
    expect(fetchMock.mock.calls.every(([url]) => String(url).includes('158155264352026NE000124'))).toBe(true);
    expect(supabaseFromMock).not.toHaveBeenCalled();
  });
});
