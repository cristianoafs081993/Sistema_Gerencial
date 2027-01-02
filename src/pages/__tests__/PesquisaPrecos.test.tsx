import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PesquisaPrecos from '@/pages/PesquisaPrecos';
import { findCatalogSuggestions } from '@/lib/priceCatalogClient';
import { parsePriceResearchFile } from '@/lib/priceResearch';
import type { SimilarVerdict } from '@/lib/similarPrices';
import { priceResearchService } from '@/services/priceResearch';
import { priceResearchEmailService } from '@/services/priceResearchEmail';
import { toast } from 'sonner';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        in: vi.fn(() => Promise.resolve({ data: [], error: null })),
      })),
    })),
    functions: {
      invoke: vi.fn(() => Promise.resolve({ data: null, error: null })),
    },
  },
}));

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HeaderSubtitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    userOrg: { id: 'ifrn-cn', slug: 'ifrn-cn', name: 'Campus Currais Novos' },
    session: { user: { id: 'user-1' } },
  }),
}));

vi.mock('@/lib/priceResearch', async () => {
  const actual = await vi.importActual<typeof import('@/lib/priceResearch')>('@/lib/priceResearch');
  return {
    ...actual,
    parsePriceResearchFile: vi.fn(),
    createPriceResearchTemplate: vi.fn(),
    exportPriceResearchWorkbook: vi.fn(),
  };
});

vi.mock('@/services/priceResearch', () => ({
  priceResearchService: {
    search: vi.fn(),
    reviewSimilar: vi.fn(),
    suggestCatalogCodes: vi.fn(),
    listRecent: vi.fn(),
    getById: vi.fn(),
    save: vi.fn(),
  },
}));

vi.mock('@/services/priceResearchEmail', () => ({
  MODALITY_LABELS: {
    direct: 'Cotacao Segmentada (Direta)',
    express: 'Cotacao Urgente (Expressa)',
    batch: 'Cotacao em Lote',
    custom: 'Mensagem Customizada (Personalizada)',
    manual: 'Envio Avulso (Por E-mail)',
  },
  MODALITY_DESCRIPTIONS: {
    direct: 'Envia a cada fornecedor apenas os itens especificos que ele comercializa.',
    express: 'Disparo rapido com prazo curto de resposta.',
    batch: 'Dispara a lista completa para todos os fornecedores.',
    custom: 'Permite alterar o texto e o assunto individualmente.',
    manual: 'Permite cotar digitando qualquer e-mail na hora.',
  },
  priceResearchEmailService: {
    listSuppliers: vi.fn(),
    listDispatches: vi.fn(),
    searchGlobalSuppliers: vi.fn(),
    saveSupplier: vi.fn(),
    linkSupplierToResearch: vi.fn(),
    deleteSupplier: vi.fn(),
    sendQuotation: vi.fn(),
  },
}));

vi.mock('@/lib/priceCatalogClient', () => ({
  findCatalogSuggestions: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

const mockedParser = vi.mocked(parsePriceResearchFile);
const mockedService = vi.mocked(priceResearchService);
const mockedEmailService = vi.mocked(priceResearchEmailService);
const mockedCatalogMatcher = vi.mocked(findCatalogSuggestions);

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const importedItem = {
  localId: 'item-1',
  itemNumber: '1',
  description: 'Café torrado e moído, pacote de 500 g',
  catalogType: 'material' as const,
  catalogCode: '606523',
  quantity: 100,
  unit: 'PCT',
  targetCapacity: 500,
  targetMeasureUnit: 'G',
  referenceUnitCost: null,
  candidates: [],
  searchStatus: 'idle' as const,
};

const candidate = {
  id: 'comprasgov:1',
  sourceType: 'compras_gov_precos' as const,
  sourceLabel: 'Compras.gov.br - Pesquisa de Preços',
  sourceUrl: 'https://dadosabertos.compras.gov.br/precos',
  pncpSearchUrl: 'https://pncp.gov.br/app/editais?q=1',
  purchaseId: '15836606000012026',
  purchaseItemId: '1',
  purchaseDate: '2026-05-01',
  resultDate: '2026-05-02',
  supplierDocument: '00000000000100',
  supplierName: 'Fornecedor',
  agencyCode: '158366',
  agencyName: 'IFRN',
  state: 'RN',
  municipality: 'Currais Novos',
  description: 'Café torrado e moído',
  detailedDescription: null,
  brand: 'Marca',
  quantity: 100,
  originalUnitPrice: 20,
  comparableUnitPrice: 20,
  originalUnitLabel: 'PCT 500 G',
  unitCompatible: true,
  aiScore: 92,
  aiReason: 'Descrição e unidade compatíveis.',
  selected: true,
  exclusionReason: '',
  rawData: {},
};

function renderPage(state?: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const renderResult = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: '/pesquisa-precos', state }]}>
        <PesquisaPrecos />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const startBtn = screen.queryByRole('button', { name: /Iniciar Nova Pesquisa/i });
  if (startBtn) {
    fireEvent.click(startBtn);
  }
  return renderResult;
}

describe('PesquisaPrecos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedService.listRecent.mockResolvedValue([]);
    mockedService.search.mockResolvedValue([
      { localId: 'item-1', candidates: [candidate] },
    ]);
    mockedService.save.mockResolvedValue('research-1');
    mockedEmailService.listSuppliers.mockResolvedValue([]);
    mockedEmailService.listDispatches.mockResolvedValue([
      {
        id: 'dispatch-sent',
        researchId: 'research-1',
        supplierId: 'supplier-1',
        modality: 'batch',
        recipientEmail: 'fornecedor@example.com',
        recipientName: 'Fornecedor',
        subject: 'Solicitacao de cotacao',
        status: 'sent',
        errorMessage: null,
        sentAt: '2026-07-10T10:00:00Z',
        createdAt: '2026-07-10T10:00:00Z',
      },
      {
        id: 'dispatch-failed',
        researchId: 'research-1',
        supplierId: 'supplier-2',
        modality: 'batch',
        recipientEmail: 'falha@example.com',
        recipientName: 'Fornecedor com falha',
        subject: 'Solicitacao de cotacao',
        status: 'failed',
        errorMessage: 'Erro de envio',
        sentAt: null,
        createdAt: '2026-07-10T10:01:00Z',
      },
    ]);
    mockedEmailService.searchGlobalSuppliers.mockResolvedValue([]);
    mockedEmailService.sendQuotation.mockResolvedValue({ results: [], summary: { sent: 0, failed: 0 } });
    mockedParser.mockResolvedValue([importedItem]);
    mockedCatalogMatcher.mockReset();
    mockedCatalogMatcher.mockResolvedValue([]);
    mockedService.suggestCatalogCodes.mockResolvedValue(new Map());
  });

  it('abre a pesquisa preenchida com os itens vindos do PCA e busca ao vivo', async () => {
    renderPage({
      pcaPriceResearch: {
        kind: 'pca-price-research',
        objectDescription: 'Insumos para unidade industrial',
        institutionUnit: 'Campus Currais Novos',
        sourceFile: 'PCA 2027 (UASG 158366) - contratação 158366-2/2027',
        items: [{ ...importedItem, localId: 'pca-1', catalogCode: '461092', description: 'SAL, TIPO: REFINADO' }],
      },
    });

    expect((await screen.findAllByText('SAL, TIPO: REFINADO'))[0]).toBeInTheDocument();
    await waitFor(() => {
      expect(mockedService.search).toHaveBeenCalledWith(
        [expect.objectContaining({ catalogCode: '461092' })],
        expect.any(Object),
        expect.objectContaining({ sourceMode: 'live' }),
      );
    });
    expect(mockedService.search).toHaveBeenCalledTimes(1);
  });

  it('em serviço, os preços encontrados já entram como cotações, e refaz a busca com a descrição informada', async () => {
    const purchase = (id: string, supplierName: string) => ({
      catalogCode: id, description: supplierName, score: 1, differences: [],
      candidates: [{ ...candidate, id, purchaseItemId: id, supplierName, selected: false }],
    });
    mockedService.search.mockResolvedValue([{
      localId: 'pca-1',
      candidates: [],
      similar: { kind: 'service', target: 'ARBITRAGEM', materials: [purchase('1', 'Mesmo serviço'), purchase('2', 'Serviço incerto')] },
      packaging: { unit: 'UN', capacity: 1, measureUnit: 'UN', options: [{ unit: 'UN', capacity: 1, measureUnit: 'UN', count: 9 }] },
    }]);
    const review = createDeferred<Map<string, SimilarVerdict[]>>();
    mockedService.reviewSimilar.mockReturnValue(review.promise);
    const verdicts = new Map<string, SimilarVerdict[]>([['pca-1', [
      { catalogCode: '1', verdict: 'equivalent', reason: 'Por jogo' },
      { catalogCode: '2', verdict: 'similar', reason: 'Não diz a modalidade' },
    ]]]);
    renderPage({
      pcaPriceResearch: {
        kind: 'pca-price-research', objectDescription: 'Eventos', institutionUnit: 'Campus Currais Novos', sourceFile: 'PCA 2027',
        items: [{ ...importedItem, localId: 'pca-1', catalogType: 'service', catalogCode: '15067', description: 'ARBITRAGEM', unit: '', targetCapacity: null, targetMeasureUnit: null }],
      },
    });

    expect(await screen.findByText('Gemini conferindo os preços de 1 item')).toBeInTheDocument();
    expect(screen.getByTestId('item-search-stage')).toHaveTextContent('Gemini conferindo');
    await act(async () => { review.resolve(verdicts); await review.promise; });
    fireEvent.click(await screen.findByRole('button', { name: '2 cotações' }));
    expect(screen.queryByText(/a conferir/i)).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Usar preço 1' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Usar preço 2' })).toBeChecked();
    expect(mockedService.reviewSimilar).toHaveBeenCalledWith([expect.objectContaining({ kind: 'service' })]);

    fireEvent.change(screen.getByLabelText('O que será contratado'), { target: { value: 'Arbitragem de futsal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar de novo' }));
    await waitFor(() => {
      expect(mockedService.search).toHaveBeenLastCalledWith(
        [expect.objectContaining({ description: 'Arbitragem de futsal', catalogCode: '15067', unit: 'UN' })],
        expect.any(Object),
        expect.objectContaining({ sourceMode: 'live' }),
      );
    });
    mockedService.reviewSimilar.mockReset();
    mockedService.reviewSimilar.mockResolvedValue(new Map());
  }, 15000);

  it('importa a planilha e pesquisa até 15 referências oficiais', async () => {
    const { container } = renderPage();
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(fileInput, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    expect((await screen.findAllByText('Café torrado e moído, pacote de 500 g'))[0]).toBeInTheDocument();
    await waitFor(() => {
      expect(mockedService.search).toHaveBeenCalledWith([
        expect.objectContaining({ catalogCode: '606523', catalogType: 'material' }),
      ], expect.any(Object), expect.objectContaining({ sourceMode: 'local' }));
    });
    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));
    expect(await screen.findByText('Fornecedor')).toBeInTheDocument();
    expect(screen.queryByText(/unidade e quantidade compat/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/descri..o e unidade compat/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Item 1 de 1')).not.toBeInTheDocument();
    expect(screen.getByTitle(importedItem.description)).toHaveTextContent(importedItem.description);
    expect(screen.queryByRole('button', { name: /Voltar para a Lista de Itens/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Item anterior/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ximo item/i })).not.toBeInTheDocument();
    expect(screen.getAllByText('R$ 20,00').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Métodos de cálculo/i)).toBeInTheDocument();
    expect(screen.getByText(/Dispersão da amostra/i)).toBeInTheDocument();
    expect(screen.getByText(/Coeficiente de variação/i)).toBeInTheDocument();
    expect(screen.getByText(/Média ponderada/i)).toBeInTheDocument();
    expect(screen.getByText(/Média saneada/i)).toBeInTheDocument();
    expect(screen.getByText(/Excluídos/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /Itens/i }));
    expect(await screen.findByRole('button', { name: /Ver Cotações/i })).toBeInTheDocument();
  }, 15000);
  it('mostra só os parecidos aprovados pelo Gemini, já marcados, e recolhe preços em outra unidade', async () => {
    const other = (id: string, supplierName: string, extra = {}) => ({ ...candidate, id, purchaseItemId: id, supplierName, ...extra });
    mockedService.search.mockResolvedValueOnce([{
      localId: 'item-1',
      candidates: [
        { ...candidate, matchType: 'exact' as const },
        other('2', 'Outra unidade', { unitCompatible: false, selected: false, exclusionReason: 'Unidade não convertida.' }),
      ],
      similar: {
        target: 'CAFÉ, APRESENTAÇÃO: MOÍDO',
        materials: [
          { catalogCode: '111', description: 'CAFÉ A', score: 0.9, differences: [], candidates: [other('3', 'Parecido aprovado')] },
          { catalogCode: '222', description: 'CAFÉ B', score: 0.9, differences: [], candidates: [other('4', 'Parecido recusado')] },
        ],
      },
    }]);
    mockedService.reviewSimilar.mockResolvedValueOnce(new Map([['item-1', [
      { catalogCode: '111', verdict: 'equivalent', reason: 'Só muda a embalagem externa' },
      { catalogCode: '222', verdict: 'different', reason: 'Café em grão' },
    ]]]));
    const { container } = renderPage();
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));

    expect(await screen.findByText('Parecido aprovado')).toBeInTheDocument();
    expect(screen.getByText('Só muda a embalagem externa')).toBeInTheDocument();
    expect(screen.queryByText('Parecido recusado')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Usar preço 3' })).toBeChecked();
    expect(mockedService.reviewSimilar).toHaveBeenCalledTimes(1);

    expect(screen.queryByText('Outra unidade')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Mostrar 1 preço em outra unidade/i }));
    expect(screen.getByText('Outra unidade')).toBeInTheDocument();
  }, 15000);

  it('aplica filtros da cesta oficial à seleção com justificativa obrigatória', async () => {
    const secondCandidate = {
      ...candidate,
      id: 'comprasgov:2',
      purchaseItemId: '2',
      supplierName: 'Outro fornecedor',
      supplierDocument: '11111111000199',
      agencyCode: '158155',
      state: 'DF',
    };
    mockedService.search.mockResolvedValueOnce([{ localId: 'item-1', candidates: [candidate, secondCandidate] }]);
    const { container } = renderPage();

    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));
    expect(await screen.findByText('Fornecedor')).toBeInTheDocument();
    expect(screen.getByText('Outro fornecedor')).toBeInTheDocument();
    expect(screen.queryByLabelText(/CNPJ\/CPF/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Filtros/i }));

    fireEvent.change(screen.getByLabelText(/CNPJ\/CPF/i), { target: { value: '00000000000100' } });

    expect(await screen.findByText(/filtro mostra 1 de 2/i)).toBeInTheDocument();
    expect(screen.getByText('Fornecedor')).toBeInTheDocument();
    expect(screen.queryByText('Outro fornecedor')).not.toBeInTheDocument();

    expect(screen.getByText(/1 referência\(s\) selecionada\(s\) fora do filtro/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Aplicar filtros/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Serão desmarcadas/i);
    fireEvent.click(screen.getByRole('button', { name: /Desmarcar fora do filtro/i }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/justificativa/i));

    const bulkReason = 'Fornecedor fora do filtro de CNPJ definido para a amostra comparável.';
    fireEvent.change(screen.getByLabelText(/Justificativa obrigatória/i), { target: { value: bulkReason } });
    fireEvent.click(screen.getByRole('button', { name: /Desmarcar fora do filtro/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/selecionada\(s\) fora do filtro/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Limpar/i }));
    expect(await screen.findByText(/2 preços do item/i)).toBeInTheDocument();
    expect(screen.getByText('Outro fornecedor')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Usar preço 2/i })).not.toBeChecked();
    expect(screen.getByDisplayValue('Fornecedor fora do filtro de CNPJ definido para a amostra comparável.')).toBeInTheDocument();
  });

  it('envia filtros ativos ao tentar novamente a busca oficial', async () => {
    mockedService.search
      .mockRejectedValueOnce(new Error('Serviço oficial indisponível.'))
      .mockResolvedValueOnce([{ localId: 'item-1', candidates: [candidate] }]);
    const { container } = renderPage();

    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Filtros/i }));
    fireEvent.change(await screen.findByLabelText(/Órgão \(UASG\)/i), { target: { value: '158366' } });
    fireEvent.click(await screen.findByRole('button', { name: /Tentar novamente/i }));

    await waitFor(() => {
      expect(mockedService.search).toHaveBeenLastCalledWith([
        expect.objectContaining({ catalogCode: '606523' }),
      ], expect.objectContaining({ uasg: '158366' }), expect.objectContaining({ sourceMode: 'local' }));
    });
  });

  it('mostra skeleton contextual enquanto busca cotações e não antecipa o estado vazio', async () => {
    const search = createDeferred<Array<{ localId: string; candidates: typeof candidate[] }>>();
    mockedService.search.mockReturnValueOnce(search.promise);
    const { container } = renderPage();

    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));

    expect(await screen.findByText('Buscando cotações oficiais...')).toBeInTheDocument();
    expect(screen.getAllByTestId('curation-metric-skeleton')).toHaveLength(3);
    expect(screen.queryByText('Nenhuma cotação do PNCP localizada para este item.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar XLSX/i })).toBeDisabled();

    await act(async () => {
      search.resolve([{ localId: 'item-1', candidates: [candidate] }]);
      await search.promise;
    });

    expect(await screen.findByText('Fornecedor')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Buscando cotações oficiais...')).not.toBeInTheDocument());
  });

  it('mostra o andamento e a situação do item durante a busca, e devolve os controles no fim', async () => {
    const search = createDeferred<Array<{ localId: string; candidates: typeof candidate[] }>>();
    mockedService.search.mockReturnValueOnce(search.promise);
    const { container } = renderPage();

    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    expect(await screen.findByText('Buscando preços: 0 de 1 item')).toBeInTheDocument();
    expect(screen.getByTestId('item-search-stage')).toHaveTextContent('Buscando');
    expect(screen.queryByRole('button', { name: 'Buscar preços' })).not.toBeInTheDocument();
    expect(screen.queryByText('0 cotações')).not.toBeInTheDocument();
    expect(screen.getByTestId('item-price-skeleton')).toBeInTheDocument();

    await act(async () => {
      search.resolve([{ localId: 'item-1', candidates: [candidate] }]);
      await search.promise;
    });

    // Skeletons devem sumir e mostrar as cotações/preços reais
    await waitFor(() => {
      expect(screen.queryByTestId('item-search-stage')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/Buscando preços/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buscar preços' })).toBeInTheDocument();
    expect(screen.getByText('1 cotação')).toBeInTheDocument();
    expect(screen.getByText('R$ 20,00')).toBeInTheDocument();
  });

  it('mostra o estado vazio somente depois que a busca termina sem cotações', async () => {
    mockedService.search.mockResolvedValueOnce([{ localId: 'item-1', candidates: [] }]);
    const { container } = renderPage();

    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    await waitFor(() => expect(mockedService.search).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));

    expect(await screen.findByText('Nenhuma cotação do PNCP localizada para este item.')).toBeInTheDocument();
    expect(screen.queryByText('Buscando cotações oficiais...')).not.toBeInTheDocument();
  });

  it('mostra erro inline e permite tentar novamente após falha da busca oficial', async () => {
    mockedService.search.mockRejectedValueOnce(new Error('Serviço oficial indisponível.'));
    const { container } = renderPage();

    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Serviço oficial indisponível.'));
    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar as cotações oficiais.');
    expect(screen.getByText('Serviço oficial indisponível.')).toBeInTheDocument();

    mockedService.search.mockResolvedValueOnce([{ localId: 'item-1', candidates: [candidate] }]);
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/i }));

    expect(await screen.findByText('Fornecedor')).toBeInTheDocument();
    expect(mockedService.search).toHaveBeenCalledTimes(2);
  });

  it('permite selecionar arquivo PDF pesquisável', () => {
    const { container } = renderPage();
    expect(container.querySelector('input[type="file"]')).toHaveAttribute('accept', expect.stringContaining('.pdf'));
  });

  it('ao avançar da identificação para itens, abre a lista de itens em vez das cotações do item selecionado', async () => {
    const { container } = renderPage();

    fireEvent.change(screen.getByLabelText('Observações'), {
      target: { value: 'Entrega em até 30 dias, com frete incluso.' },
    });

    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    await screen.findAllByText('Café torrado e moído, pacote de 500 g');
    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));
    expect(await screen.findByText('Fornecedor')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /1\. Identificação/i }));
    fireEvent.click(screen.getByRole('button', { name: /Avançar/i }));

    expect(await screen.findByRole('button', { name: /Ver Cotações/i })).toBeInTheDocument();
    expect(screen.queryByText('Fornecedor')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Avançar/i }));
    expect(await screen.findByText('Alertas e conformidade')).toBeInTheDocument();
    expect(screen.getByText(/não integra o relatório exportado/i)).toBeInTheDocument();
    const reportPreview = screen.getByTitle('Prévia completa do relatório de pesquisa de preços');
    const reportHtml = reportPreview.getAttribute('srcdoc') ?? '';
    expect(reportHtml).toContain('Relatorio gerencial consolidado');
    expect(reportHtml).toContain('Curva ABC');
    expect(reportHtml).toContain('Mapa comparativo');
    expect(reportHtml).toContain('Entrega em até 30 dias, com frete incluso.');
    expect(reportHtml).not.toContain('Alertas e conformidade');
    expect(screen.queryByText('Consolidação das Cotações por Item')).not.toBeInTheDocument();
    expect(screen.queryByText('Resumo Consolidado')).not.toBeInTheDocument();
    expect(screen.queryByText('Observações Finais')).not.toBeInTheDocument();
    expect(screen.queryByText('Irregularidades e conformidade')).not.toBeInTheDocument();
    expect(screen.queryByText(/An.lise OK/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/nenhum alerta objetivo/i)).not.toBeInTheDocument();
  });

  it('abre o historico de e-mails em modal acionado pelo rodape da solicitacao de cotacao', async () => {
    const { container } = renderPage();

    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    await screen.findByRole('button', { name: /Ver Cota..es/i });
    expect(screen.queryByText(/Hist.rico de Disparos de E-mail/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Salvar Rascunho/i }));
    await waitFor(() => expect(mockedService.save).toHaveBeenCalled());

    fireEvent.click(await screen.findByRole('button', { name: /Solicitar Cota..o/i }));
    expect(mockedEmailService.listDispatches).not.toHaveBeenCalled();
    expect(screen.queryByText('1 enviado(s)')).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: /Hist.rico de e-mails/i }));

    expect(await screen.findByText('1 enviado(s)')).toBeInTheDocument();
    expect(screen.getByText('1 falha(s)')).toBeInTheDocument();
    expect(mockedEmailService.listDispatches).toHaveBeenCalledWith('research-1');
  });

  it('sugere e permite confirmar CATMAT quando o arquivo nao informa codigo', async () => {
    mockedParser.mockResolvedValue([{ ...importedItem, catalogCode: '' }]);
    mockedCatalogMatcher.mockResolvedValue([
      {
        code: '606523',
        catalogType: 'material',
        description: 'CAFÉ TORRADO E MOÍDO, PACOTE 500 G',
        context: 'ALIMENTOS > CAFÉ',
        score: 96,
        reason: '5 de 5 termos relevantes coincidem. Especificações numéricas coincidem.',
      },
    ]);

    const { container } = renderPage();
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Configurar Item/i }));

    await waitFor(() => {
      expect(mockedCatalogMatcher).toHaveBeenCalledWith(
        'Café torrado e moído, pacote de 500 g',
        'material',
      );
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Usar este código' }));

    expect(screen.getByDisplayValue('606523')).toBeInTheDocument();
  });

  it('sugere CATMAT na classe do PCA depois que o produto é descrito, com os do Gemini no topo', async () => {
    const suggestion = (code: string, description: string) => ({
      code, description, catalogType: 'material' as const, context: 'X > GARRAFAS E JARROS > GARRAFA', score: 60, reason: '',
    });
    mockedCatalogMatcher.mockResolvedValue([suggestion('100001', 'GARRAFA VIDRO'), suggestion('100002', 'GARRAFA TÉRMICA 1 L')]);
    mockedService.suggestCatalogCodes.mockResolvedValue(new Map([['pca-1', [{ catalogCode: '100002', reason: 'térmica de 1 litro' }]]]));
    renderPage({
      pcaPriceResearch: {
        kind: 'pca-price-research', objectDescription: 'x', institutionUnit: 'Campus', sourceFile: 'PCA 2027',
        items: [{ ...importedItem, localId: 'pca-1', catalogCode: '', catalogClass: 'GARRAFAS E JARROS', description: 'GARRAFAS E JARROS', quantity: 0 }],
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Informar o produto, o CATMAT, a quantidade' }));
    // Sem código, a janela fecha pelo "x" e pelo "Confirmar".
    for (const name of ['Fechar', 'Confirmar']) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(screen.queryByText('Configuração do Item 1')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Informar o produto, o CATMAT, a quantidade' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Sugerir código' }));
    expect(await screen.findByText(/só informa a classe/)).toBeInTheDocument();
    expect(mockedCatalogMatcher).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Descrição Técnico-Comercial do Item'), { target: { value: 'Garrafa térmica 1 litro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sugerir código' }));
    expect(await screen.findByText('térmica de 1 litro')).toBeInTheDocument();
    expect(mockedCatalogMatcher).toHaveBeenCalledWith('Garrafa térmica 1 litro', 'material', 50, 'GARRAFAS E JARROS');

    fireEvent.click(screen.getAllByRole('button', { name: 'Usar este código' })[0]);
    expect(screen.getByDisplayValue('100002')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar como outro item' }));
    await waitFor(() => expect(mockedService.search).toHaveBeenCalledWith(
      [expect.objectContaining({ catalogCode: '100001', quantity: 0 })], expect.any(Object), expect.any(Object),
    ));
  });

  it('permite excluir um preço e exige justificativa visível', async () => {
    const { container } = renderPage();
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });
    await screen.findAllByText('Café torrado e moído, pacote de 500 g');
    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));
    await screen.findByText('Fornecedor');

    // Clica no checkbox para desconsiderar o preço
    const usePriceCheckbox = screen.getByRole('checkbox', { name: /Usar preço 1/i });
    expect(usePriceCheckbox).toBeChecked();
    fireEvent.click(usePriceCheckbox);
    // O modal deve aparecer exigindo justificativa
    expect(await screen.findByText(/Justificar desconsideração/i)).toBeInTheDocument();
    const textarea = await screen.findByLabelText(/Justificativa obrigatória/i);
    fireEvent.change(textarea, { target: { value: 'Justificativa válida com mais de 10 caracteres' } });
    
    // Confirma a exclusão no modal
    fireEvent.click(screen.getByText('Desconsiderar cotação'));

    // Agora, o preço foi desconsiderado e a justificativa inline deve estar visível
    expect(screen.getByLabelText(/Justificativa para desconsiderar 1/i)).toBeInTheDocument();
  });

  it('monta o link correto do PNCP preferindo o ano da data real do candidato em vez de 2030 do purchaseId', async () => {
    const candidateWithMismatchedYear = {
      ...candidate,
      purchaseId: '93153605000522030', // Ano fatiado seria 2030
      purchaseDate: '2026-05-01', // Ano da data real é 2026
      agencyCode: '931536',
      pncpSearchUrl: 'https://pncp.gov.br/app/editais?q=931536%2052%2F2030', // Fallback inicial
    };

    mockedService.search.mockResolvedValue([
      { localId: 'item-1', candidates: [candidateWithMismatchedYear] },
    ]);

    const { supabase } = await import('@/lib/supabase');
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn(() => ({
        in: vi.fn(() => Promise.resolve({
          data: [
            {
              numero_controle_pncp: '51792919000104-1-000052/2026',
              uasg_codigo: '931536',
              numero_compra: '00052',
              ano_compra: 2026,
            },
          ],
          error: null,
        })),
      })),
    } as any);

    const { container } = renderPage();
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });

    await screen.findAllByText('Café torrado e moído, pacote de 500 g');
    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));
    await screen.findByText('Fornecedor');

    // Verifica que o link do PNCP montado no front-end aponta para o ano correto (2026) e tem o CNPJ resolvido
    const pncpLink = screen.getByRole('link', { name: /pncp/i });
    expect(pncpLink).toHaveAttribute(
      'href',
      'https://pncp.gov.br/app/editais/51792919000104/2026/52',
    );
  });

  it('permite configurar atualização monetária global pelo card de métodos de cálculo', async () => {
    const { container } = renderPage();
    fireEvent.change(screen.getByLabelText(/Data da Pesquisa/i), {
      target: { value: '2026-06-09' },
    });
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['xlsx'], 'custos.xlsx')] },
    });
    await screen.findAllByText('Café torrado e moído, pacote de 500 g');
    fireEvent.click(await screen.findByRole('button', { name: /Ver Cotações/i }));
    await screen.findByText('Fornecedor');

    // Verifica que existe o checkbox de reajuste global
    const globalAdjustCheckbox = screen.getByRole('checkbox', { name: /Ativar atualização monetária global/i });
    expect(globalAdjustCheckbox).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Frete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Evidência/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/O reajuste de inflação/i)).not.toBeInTheDocument();

    const sampleSummary = screen.getByText('Amostra');
    const adjustmentTitle = screen.getByText('Ativar atualização monetária global (IN 65/2021)');
    expect(sampleSummary.compareDocumentPosition(adjustmentTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Ativa o reajuste global (abre o modal)
    fireEvent.click(globalAdjustCheckbox);

    // Salva com o valor padrão (IPCA)
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));

    expect(screen.getByRole('columnheader', { name: /Índice de atualização monetária/i })).toBeInTheDocument();
    expect(screen.getByText(/1,\d{4}/)).toBeInTheDocument();
    expect(toast.info).toHaveBeenCalledWith(
      expect.stringContaining(`mês atual (${new Date().toISOString().slice(0, 7)})`),
      { duration: 4000 },
    );
    expect(toast.info).not.toHaveBeenCalledWith(
      expect.stringContaining('2026-06'),
      expect.anything(),
    );

    // Clica no link/botão Configurar para editar a atualização
    const configBtn = screen.getByRole('button', { name: /\(Configurar\)/i });
    expect(configBtn).toBeInTheDocument();
    fireEvent.click(configBtn);

    // O select de índice de reajuste deve aparecer no modal
    const indexSelect = screen.getByLabelText(/Índice ou Método/i);
    expect(indexSelect).toBeInTheDocument();
    expect(indexSelect).toHaveValue('IPCA');

    // Altera para manual
    fireEvent.change(indexSelect, { target: { value: 'manual' } });

    // O input de taxa de reajuste manual deve aparecer
    const manualRateInput = screen.getByPlaceholderText(/Ex: 5.5/i);
    expect(manualRateInput).toBeInTheDocument();
    fireEvent.change(manualRateInput, { target: { value: '10' } });

    // Salva a alteração para fechar o modal
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }));
  });

  it('permite adicionar itens manualmente na etapa 2, e os reordena sequencialmente ao remover', async () => {
    const { container } = renderPage();

    // Avança para a Etapa 2
    fireEvent.click(screen.getByRole('button', { name: /Avançar/i }));

    // Passo 2: Verifica o botão de adição manual
    const addManualBtn = await screen.findByRole('button', { name: /Adicionar item manualmente/i });
    expect(addManualBtn).toBeInTheDocument();

    // Clica para iniciar manualmente
    fireEvent.click(addManualBtn);

    // O modal de configuração de item deve abrir
    expect(screen.getByText(/Configuração do Item 1/i)).toBeInTheDocument();

    // Altera a descrição do primeiro item
    const descriptionTextarea = screen.getByLabelText(/Descrição Técnico-Comercial do Item/i);
    fireEvent.change(descriptionTextarea, { target: { value: 'Item Manual Teste 1' } });

    // Preenche o código CATMAT/CATSER
    const codeInput = screen.getByPlaceholderText(/Ex: 606523/i);
    fireEvent.change(codeInput, { target: { value: '123456' } });

    // Confirma e volta
    fireEvent.click(screen.getByRole('button', { name: /Confirmar/i }));

    // Aguarda o modal fechar para evitar múltiplos elementos com o mesmo texto
    await waitFor(() => {
      expect(screen.queryByText(/Configuração do Item 1/i)).not.toBeInTheDocument();
    });

    // O item deve estar visível na tabela do Passo 2
    expect(screen.getByText('Item Manual Teste 1')).toBeInTheDocument();

    // Adiciona um segundo item manualmente no Passo 2
    const addAnotherManualBtn = screen.getByRole('button', { name: /Adicionar item manualmente/i });
    fireEvent.click(addAnotherManualBtn);

    // Deve abrir a configuração do Item 2
    expect(screen.getByText(/Configuração do Item 2/i)).toBeInTheDocument();

    // Altera a descrição do segundo item
    const descriptionTextarea2 = screen.getByLabelText(/Descrição Técnico-Comercial do Item/i);
    fireEvent.change(descriptionTextarea2, { target: { value: 'Item Manual Teste 2' } });

    // Preenche o código CATMAT/CATSER
    const codeInput2 = screen.getByPlaceholderText(/Ex: 606523/i);
    fireEvent.change(codeInput2, { target: { value: '654321' } });

    // Confirma e volta
    fireEvent.click(screen.getByRole('button', { name: /Confirmar/i }));

    // Aguarda o modal fechar
    await waitFor(() => {
      expect(screen.queryByText(/Configuração do Item 2/i)).not.toBeInTheDocument();
    });

    // Ambos devem estar visíveis
    expect(screen.getByText('Item Manual Teste 1')).toBeInTheDocument();
    expect(screen.getByText('Item Manual Teste 2')).toBeInTheDocument();

    // Remove o primeiro item
    const removeButtons = screen.getAllByRole('button', { name: /Remover Item/i });
    expect(removeButtons).toHaveLength(2);
    fireEvent.click(removeButtons[0]);

    // O Item Manual Teste 1 deve ter sumido
    expect(screen.queryByText('Item Manual Teste 1')).not.toBeInTheDocument();
    // O Item Manual Teste 2 deve continuar, e seu número sequencial deve ter atualizado para 1
    expect(screen.getByText('Item Manual Teste 2')).toBeInTheDocument();
    const row = screen.getByText('Item Manual Teste 2').closest('tr');
    expect(row?.querySelector('td')).toHaveTextContent('1'); // O número do item agora é 1
  });
});
