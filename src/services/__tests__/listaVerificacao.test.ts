import { lerDocumentosDoProcesso, limparCacheDocumentosLista, localizarItensComIa } from '@/services/listaVerificacao';
import { supabase } from '@/lib/supabase';

vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
const pdfMocks = vi.hoisted(() => ({
  extrairTextoPdf: vi.fn(),
  renderizarPaginasPdfJpeg: vi.fn(),
  criarSessaoOcrLeve: vi.fn(),
  ocrPaginasPdfLocal: vi.fn(),
}));
vi.mock('@/services/pdfPaginasService', () => pdfMocks);

const ORIGEM = 'https://suap.ifrn.edu.br';
const invoke = vi.mocked(supabase.functions.invoke);
const responder = (tipo: string, payload: Record<string, unknown>, origin = ORIGEM) => window.dispatchEvent(new MessageEvent('message', {
  origin, source: window, data: { source: 'siages-suap-extension', type: `siages:suap-checklist-${tipo}-result`, version: 1, payload: { suapId: '321', ...payload } },
}));

function mockExtensao(
  relacao: Array<{ id: string; title: string; type: string; kind: 'text' | 'pdf' }>,
  conteudoPorId: (id: string) => Record<string, unknown>,
) {
  const pedidos: string[] = [];
  vi.spyOn(window.parent, 'postMessage').mockImplementation(((msg: { type: string; payload: { documentId?: string } }) => {
    const id = msg.payload.documentId;
    if (id) pedidos.push(id);
    queueMicrotask(() => {
      if (!id) {
        responder('list', { documents: [], total: 0 }, 'https://outro.site');
        responder('list', { documents: relacao, total: relacao.length });
        return;
      }
      const item = relacao.find((d) => d.id === id)!;
      responder('document', { document: { ...item, ...conteudoPorId(id) } });
    });
  }) as never);
  return pedidos;
}

describe('listaVerificacao service', () => {
  afterEach(() => {
    limparCacheDocumentosLista();
    vi.restoreAllMocks();
    vi.useRealTimers();
    invoke.mockReset();
    pdfMocks.extrairTextoPdf.mockReset();
    pdfMocks.renderizarPaginasPdfJpeg.mockReset();
    pdfMocks.criarSessaoOcrLeve.mockReset();
    pdfMocks.ocrPaginasPdfLocal.mockReset();
  });

  it('lê documentos em paralelo preservando a ordem, pula lista anterior, transcreve escaneados com IA e avisa erros', async () => {
    const relacao = [
      { id: '1', title: 'DFD 7/2026', type: 'DFD', kind: 'text' as const },
      { id: '2', title: 'Lista de Verificação 1/2026', type: 'Lista', kind: 'text' as const },
      { id: '3', title: 'Edital', type: 'Anexo', kind: 'pdf' as const },
      { id: '4', title: 'Restrito', type: 'Ofício', kind: 'text' as const },
    ];
    pdfMocks.extrairTextoPdf.mockResolvedValue({ paginas: ['pagina um', '', ''], paginasSemTexto: [2, 3] });
    // página 2 com imagem, página 3 em branco (pulada automaticamente)
    pdfMocks.renderizarPaginasPdfJpeg.mockResolvedValue([
      { pagina: 2, base64: 'AAA', blank: false },
      { pagina: 3, base64: '', blank: true },
    ]);
    invoke.mockResolvedValue({ data: { paginas: [{ id: 'd1p2', texto: 'Cláusula escaneada lida pelo Gemini' }] }, error: null } as never);

    const pedidos = mockExtensao(relacao, (id) => (
      id === '3' ? { bytes: new ArrayBuffer(4) } : id === '4' ? { error: 'O SUAP respondeu 403.' } : { text: 'Demanda' }
    ));

    const { documentos, avisos } = await lerDocumentosDoProcesso('321', vi.fn());
    expect(pedidos).toEqual(['1', '3', '4']);
    expect(documentos.map((d) => [d.ref, d.suapId, d.paginado, d.paginas])).toEqual([
      ['D1', '1', false, ['Demanda']],
      ['D2', '3', true, ['pagina um', 'Cláusula escaneada lida pelo Gemini', '']],
    ]);
    expect(invoke).toHaveBeenCalledWith('gerar-lista-verificacao', {
      body: { acao: 'transcrever', paginas: [{ id: 'd1p2', mimeType: 'image/jpeg', data: 'AAA' }] },
    });
    expect(pdfMocks.criarSessaoOcrLeve).not.toHaveBeenCalled();
    expect(avisos).toEqual([expect.stringContaining('Restrito: não foi lido (O SUAP respondeu 403.)')]);
  });

  it('reaproveita o cache da sessão na segunda leitura sem baixar nem refazer OCR dos documentos já lidos', async () => {
    const relacao = [
      { id: '1', title: 'DFD 7/2026', type: 'DFD', kind: 'text' as const },
      { id: '3', title: 'Edital', type: 'Anexo', kind: 'pdf' as const },
    ];
    pdfMocks.extrairTextoPdf.mockResolvedValue({ paginas: ['Edital completo'], paginasSemTexto: [] });
    const pedidos = mockExtensao(relacao, (id) => (id === '3' ? { bytes: new ArrayBuffer(4) } : { text: 'Demanda' }));

    const primeira = await lerDocumentosDoProcesso('321', vi.fn());
    expect(pedidos).toEqual(['1', '3']);
    expect(pdfMocks.extrairTextoPdf).toHaveBeenCalledTimes(1);

    const segunda = await lerDocumentosDoProcesso('321', vi.fn());
    expect(pedidos).toEqual(['1', '3']); // nenhum novo pedido de documento
    expect(pdfMocks.extrairTextoPdf).toHaveBeenCalledTimes(1);
    expect(segunda.documentos).toEqual(primeira.documentos);
  });

  it('usa uma única sessão OCR local leve como fallback quando o Gemini Vision falha', async () => {
    const relacao = [
      { id: '10', title: 'Termo de Referência', type: 'Anexo', kind: 'pdf' as const },
      { id: '11', title: 'Portaria', type: 'Anexo', kind: 'pdf' as const },
    ];
    pdfMocks.extrairTextoPdf
      .mockResolvedValueOnce({ paginas: [''], paginasSemTexto: [1] })
      .mockResolvedValueOnce({ paginas: [''], paginasSemTexto: [1] });
    pdfMocks.renderizarPaginasPdfJpeg
      .mockResolvedValueOnce([{ pagina: 1, base64: 'IMG1', blank: false }])
      .mockResolvedValueOnce([{ pagina: 1, base64: 'IMG2', blank: false }]);
    invoke.mockResolvedValue({
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'LIMITE_POR_MINUTO', error: 'aguarde' }), { status: 429 }) },
    } as never);
    const dispose = vi.fn().mockResolvedValue(undefined);
    const sessao = { recognizePage: vi.fn(), dispose };
    pdfMocks.criarSessaoOcrLeve.mockResolvedValue({ sessao, concorrencia: 2 });
    pdfMocks.ocrPaginasPdfLocal
      .mockResolvedValueOnce({ textos: { 1: 'Texto TR local' }, falhas: [] })
      .mockResolvedValueOnce({ textos: { 1: '' }, falhas: [1] });

    mockExtensao(relacao, () => ({ bytes: new ArrayBuffer(4) }));

    const { documentos, avisos } = await lerDocumentosDoProcesso('321', vi.fn());
    expect(pdfMocks.criarSessaoOcrLeve).toHaveBeenCalledTimes(1);
    expect(pdfMocks.ocrPaginasPdfLocal).toHaveBeenCalledTimes(2);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(documentos.map((d) => [d.titulo, d.paginas])).toEqual([['Termo de Referência', ['Texto TR local']]]);
    expect(avisos).toEqual(expect.arrayContaining([
      expect.stringContaining('Portaria: 1 página(s) escaneada(s) sem leitura (1)'),
    ]));
  });

  it('interrompe imediatamente sem rodar OCR local quando falta a chave do Gemini', async () => {
    const relacao = [{ id: '10', title: 'Termo de Referência', type: 'Anexo', kind: 'pdf' as const }];
    pdfMocks.extrairTextoPdf.mockResolvedValue({ paginas: [''], paginasSemTexto: [1] });
    pdfMocks.renderizarPaginasPdfJpeg.mockResolvedValue([{ pagina: 1, base64: 'IMG1', blank: false }]);
    invoke.mockResolvedValue({
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'GEMINI_KEY_REQUIRED', error: 'Cadastre sua chave do Gemini.' }), { status: 403 }) },
    } as never);
    mockExtensao(relacao, () => ({ bytes: new ArrayBuffer(4) }));

    await expect(lerDocumentosDoProcesso('321', vi.fn())).rejects.toThrow('Cadastre sua chave do Gemini.');
    expect(pdfMocks.criarSessaoOcrLeve).not.toHaveBeenCalled();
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
