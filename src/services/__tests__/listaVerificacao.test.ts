import { lerDocumentosDoProcesso, localizarItensComIa } from '@/services/listaVerificacao';
import { supabase } from '@/lib/supabase';

vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
const lerPaginasPdf = vi.hoisted(() => vi.fn());
vi.mock('@/services/pdfPaginasService', () => ({ lerPaginasPdf }));

const ORIGEM = 'https://suap.ifrn.edu.br';
const invoke = vi.mocked(supabase.functions.invoke);
const responder = (tipo: string, payload: Record<string, unknown>, origin = ORIGEM) => window.dispatchEvent(new MessageEvent('message', {
  origin, source: window, data: { source: 'siages-suap-extension', type: `siages:suap-checklist-${tipo}-result`, version: 1, payload: { suapId: '321', ...payload } },
}));

describe('listaVerificacao service', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); invoke.mockReset(); });

  it('lê um documento por vez, pula lista anterior e avisa o que não foi lido', async () => {
    const relacao = [
      { id: '1', title: 'DFD 7/2026', type: 'DFD', kind: 'text' },
      { id: '2', title: 'Lista de Verificação 1/2026', type: 'Lista', kind: 'text' },
      { id: '3', title: 'Edital', type: 'Anexo', kind: 'pdf' },
      { id: '4', title: 'Restrito', type: 'Ofício', kind: 'text' },
    ];
    lerPaginasPdf.mockResolvedValue({ paginas: ['pagina um', ''], semLeitura: [2], ocr: 0 });
    const pedidos: string[] = [];
    vi.spyOn(window.parent, 'postMessage').mockImplementation(((msg: { type: string; payload: { documentId?: string } }) => {
      const id = msg.payload.documentId;
      if (id) pedidos.push(id);
      queueMicrotask(() => {
        if (!id) { responder('list', { documents: [], total: 0 }, 'https://outro.site'); responder('list', { documents: relacao, total: 4 }); return; }
        const item = relacao.find((d) => d.id === id)!;
        responder('document', { document: { ...item, ...(id === '3' ? { bytes: new ArrayBuffer(4) } : id === '4' ? { error: 'O SUAP respondeu 403.' } : { text: 'Demanda' }) } });
      });
    }) as never);

    const { documentos, avisos } = await lerDocumentosDoProcesso('321', vi.fn());
    expect(pedidos).toEqual(['1', '3', '4']);
    expect(documentos.map((d) => [d.ref, d.suapId, d.paginado, d.paginas.length])).toEqual([['D1', '1', false, 1], ['D2', '3', true, 2]]);
    expect(avisos).toEqual([expect.stringContaining('Edital: 1 página(s) escaneada(s) sem leitura (2)'), expect.stringContaining('Restrito: não foi lido (O SUAP respondeu 403.)')]);
  });

  it('pede para atualizar a extensão quando ela não responde', async () => {
    vi.useFakeTimers();
    vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
    const leitura = expect(lerDocumentosDoProcesso('321', vi.fn())).rejects.toThrow('1.9.170');
    await vi.advanceTimersByTimeAsync(10_000);
    await leitura;
  });

  it('espera no limite por minuto e desiste na cota diária', async () => {
    vi.useFakeTimers();
    const erro = (code: string) => ({ data: null, error: { context: new Response(JSON.stringify({ code, error: code }), { status: 429 }) } });
    const docs = [{ ref: 'D1', suapId: '1', titulo: 'DFD', tipo: '', url: '', paginado: false, paginas: ['Demanda'] }];
    invoke.mockResolvedValueOnce(erro('LIMITE_POR_MINUTO') as never).mockResolvedValueOnce({ data: { itens: [] }, error: null } as never);
    const ok = localizarItensComIa([], docs, vi.fn());
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(ok).resolves.toEqual([{ itens: [] }]);

    invoke.mockReset().mockResolvedValue(erro('COTA_DIARIA') as never);
    await expect(localizarItensComIa([], docs, vi.fn())).rejects.toThrow('COTA_DIARIA');
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
