import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PesquisaPrecos from '@/pages/PesquisaPrecos';
import { findCatalogSuggestions } from '@/lib/priceCatalogClient';
import { priceResearchService } from '@/services/priceResearch';
import { atasRegistroPrecosService } from '@/services/atasRegistroPrecos';
import { marketSearchService } from '@/services/marketSearch';
import type { PriceResearchCandidate } from '@/lib/priceResearch';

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
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn(() => Promise.resolve({ error: null })),
        getPublicUrl: vi.fn(() => ({ data: { publicUrl: 'https://storage.example/evidence.png' } })),
      })),
    },
  },
}));

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HeaderSubtitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'comprador@ifrn.edu.br', user_metadata: { full_name: 'Maria Compradora' } },
    userOrg: { id: 'ifrn-cn', slug: 'ifrn-cn', name: 'Campus Currais Novos' },
    userCampus: { codigo: '158366', nome: 'Currais Novos', aliases: [] },
    session: { user: { id: 'user-1' } },
  }),
}));

vi.mock('@/services/priceResearch', () => ({
  priceResearchService: {
    search: vi.fn(),
    reviewSimilar: vi.fn(),
    suggestCatalogCodes: vi.fn(),
    getLocalBaseStatus: vi.fn(),
    listRecent: vi.fn(),
    getById: vi.fn(),
    save: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('@/services/atasRegistroPrecos', () => ({
  atasRegistroPrecosService: {
    findVigentesParaPesquisa: vi.fn(),
  },
}));

vi.mock('@/services/marketSearch', () => ({
  marketSearchService: {
    detectExtension: vi.fn(),
    subscribeCapturedQuotes: vi.fn(() => () => {}),
    search: vi.fn(),
    capture: vi.fn(),
    uploadEvidenceDataUrl: vi.fn(),
    uploadEvidenceFile: vi.fn(),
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
    warning: vi.fn(),
  },
}));

const mockedPriceService = vi.mocked(priceResearchService);
const mockedAtasService = vi.mocked(atasRegistroPrecosService);
const mockedMarketService = vi.mocked(marketSearchService);
const mockedCatalog = vi.mocked(findCatalogSuggestions);

function buildCandidate(id: string, price: number, description: string): PriceResearchCandidate {
  return {
    id,
    sourceType: 'compras_gov_precos',
    sourceLabel: 'Base Local (RN)',
    sourceUrl: 'https://pncp.gov.br',
    purchaseId: '10877412000168-1-000010/2026',
    purchaseItemId: id,
    purchaseDate: '2026-12-10',
    resultDate: '2026-12-15',
    supplierDocument: '00111222000133',
    supplierName: `Fornecedor ${id}`,
    agencyCode: '158366',
    agencyName: 'IFRN - Currais Novos',
    state: 'RN',
    municipality: 'Currais Novos',
    description,
    detailedDescription: null,
    brand: 'Marca X',
    quantity: 20,
    originalUnitPrice: price,
    comparableUnitPrice: price,
    originalUnitLabel: 'UN',
    unitCompatible: true,
    aiScore: 90,
    aiReason: 'Busca local',
    selected: true,
    exclusionReason: '',
    rawData: {},
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function renderPage(state?: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: '/pesquisa-precos', state }]}>
        <PesquisaPrecos />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PesquisaPrecos (Nova Bancada Search-First + Fluxo PCA)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPriceService.getLocalBaseStatus.mockResolvedValue({
      totalItens: 576,
      dataMin: '2026-11-30',
      dataMax: '2026-12-30',
      ufs: ['RN'],
      lastSyncAt: '2026-12-31T04:20:00Z',
      lastSyncScope: 'rn',
      lastSyncStatus: 'success',
    });
    mockedPriceService.listRecent.mockResolvedValue([]);
    mockedPriceService.reviewSimilar.mockResolvedValue(new Map());
    mockedPriceService.suggestCatalogCodes.mockResolvedValue(new Map());
    mockedMarketService.detectExtension.mockResolvedValue({
      available: true,
      version: '1.9.185',
      capabilities: ['search', 'capture', 'page-capture'],
    });
    mockedMarketService.subscribeCapturedQuotes.mockReturnValue(() => {});
    mockedCatalog.mockResolvedValue([
      {
        catalogType: 'material',
        code: '456789',
        description: 'Cadeira giratória escritório',
        context: 'Mobiliário',
        score: 92,
        reason: 'Correspondência textual',
      },
    ]);
    mockedAtasService.findVigentesParaPesquisa.mockResolvedValue([]);
  });

  it('abre direto na busca textual sem exigir etapa 1 nem CATMAT e permite seleção positiva na cesta', async () => {
    mockedPriceService.search.mockResolvedValue([
      {
        localId: 'any',
        candidates: [
          buildCandidate('c-1', 480, 'Cadeira giratória ergonômica tela mesh'),
          buildCandidate('c-2', 520, 'Cadeira giratória presidente espaldar alto'),
        ],
      },
    ]);
    mockedAtasService.findVigentesParaPesquisa.mockResolvedValue([
      {
        ataKey: '158366-0005/2026',
        numeroAta: '0005/2026',
        numeroCompra: '90005',
        anoCompra: 2026,
        unidadeGerenciadoraCodigo: '158366',
        unidadeGerenciadoraNome: 'IFRN Currais Novos',
        dataVigenciaInicial: '2026-11-10',
        dataVigenciaFinal: '2027-11-10',
        objeto: 'Mobiliário',
        numeroItem: '1',
        codigoItem: '456789',
        descricaoItem: 'Cadeira giratória em Ata vigente IFRN',
        fornecedorNome: 'Móveis RN',
        fornecedorNi: '11111111000111',
        quantidadeHomologada: 40,
        valorUnitario: 495,
      },
    ]);

    renderPage();

    const searchInput = screen.getByLabelText(/Pesquisar item por descrição ou código CATMAT\/CATSER/i);
    fireEvent.change(searchInput, { target: { value: 'cadeira giratória' } });
    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    expect(await screen.findByText('Cadeira giratória ergonômica tela mesh')).toBeInTheDocument();
    expect(screen.getByText(/Encontramos 1 item\(ns\) em Atas vigentes no IFRN/i)).toBeInTheDocument();
    expect(screen.getByText('456789')).toBeInTheDocument();
    expect(screen.getByText('Sua cesta está vazia')).toBeInTheDocument();

    const addButtons = screen.getAllByRole('button', { name: /Usar preço/i });
    fireEvent.click(addButtons[1]);
    fireEvent.click(addButtons[2]);

    await waitFor(() => {
      expect(screen.getByText('2 preços')).toBeInTheDocument();
    });

    expect(mockedPriceService.search).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          description: 'cadeira giratória',
          catalogCode: '',
        }),
      ]),
      {},
      { sourceMode: 'local', useAi: false },
    );
  });

  it('abre o drawer de Relatório sob demanda já pré-preenchido com Campus e Servidor', async () => {
    renderPage();

    fireEvent.click(screen.getAllByRole('button', { name: /Gerar Relatório/i })[0]);

    expect(await screen.findByText('Formalizar e Emitir Relatório')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Maria Compradora')).toBeInTheDocument();
    expect(screen.getByText(/Instituição e equipe \(Campus Currais Novos\)/i)).toBeInTheDocument();
  });

  it('abre preenchida com itens do PCA, mostra andamento no topo e preenche cotações aprovadas pelo Gemini', async () => {
    const deferredSearch = createDeferred<Awaited<ReturnType<typeof priceResearchService.search>>>();
    mockedPriceService.search.mockReturnValueOnce(deferredSearch.promise);
    mockedPriceService.reviewSimilar.mockResolvedValueOnce(
      new Map([
        ['pca-1', [{ catalogCode: '461518', verdict: 'equivalent', reason: 'Mesmo café 500g' }]],
      ]),
    );

    renderPage({
      pcaPriceResearch: {
        kind: 'pca-price-research',
        objectDescription: 'Aquisição de café torrado',
        institutionUnit: 'Campus Currais Novos',
        sourceFile: 'PCA 2026 (UASG 158366) - contratação 158366-1/2026',
        items: [
          {
            localId: 'pca-1',
            itemNumber: '1',
            description: 'Café torrado e moído 500g',
            catalogType: 'material',
            catalogCode: '461517',
            quantity: 100,
            unit: 'PCT',
            targetCapacity: 500,
            targetMeasureUnit: 'G',
            referenceUnitCost: 18,
            candidates: [],
            searchStatus: 'idle',
            catalogMatchStatus: 'idle',
            catalogSuggestions: [],
          },
        ],
      },
    });

    // Enquanto busca, mostra SearchProgressCard no topo
    expect(await screen.findByText(/Buscando preços: 0 de 1 item/i)).toBeInTheDocument();
    expect(screen.getByText(/PCA 2026 \(UASG 158366\)/i)).toBeInTheDocument();

    deferredSearch.resolve([
      {
        localId: 'pca-1',
        candidates: [buildCandidate('ex-1', 17.5, 'Café torrado 500g exato')],
        similar: {
          target: 'Café torrado e moído 500g',
          materials: [
            {
              catalogCode: '461518',
              description: 'Café torrado 500g parecido',
              score: 0.9,
              differences: [],
              candidates: [buildCandidate('sim-1', 18.2, 'Café torrado 500g similar')],
            },
          ],
        },
        packaging: {
          unit: 'PCT',
          capacity: 500,
          measureUnit: 'G',
          options: [
            { unit: 'PCT', capacity: 500, measureUnit: 'G', count: 8 },
            { unit: 'PCT', capacity: 250, measureUnit: 'G', count: 3 },
          ],
        },
      },
    ]);

    await waitFor(() => {
      expect(screen.getAllByText('Café torrado 500g exato').length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText('Café torrado 500g similar').length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.getByText(/Unidade comparada:/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('2 preços')).toBeInTheDocument();
    });
    expect(mockedPriceService.search).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ localId: 'pca-1', catalogCode: '461517' })]),
      {},
      { sourceMode: 'live' },
    );
    expect(mockedPriceService.reviewSimilar).toHaveBeenCalledTimes(1);
  });

  it('em item do PCA sem CATMAT, pede descrição na classe e sugere códigos priorizando o Gemini', async () => {
    mockedCatalog.mockResolvedValueOnce([
      {
        catalogType: 'material',
        code: '111111',
        description: 'Papel sulfite A3',
        context: 'Papelaria',
        score: 70,
        reason: 'Texto',
      },
      {
        catalogType: 'material',
        code: '222222',
        description: 'Papel sulfite A4 75g',
        context: 'Papelaria',
        score: 65,
        reason: 'Texto',
      },
    ]);
    mockedPriceService.suggestCatalogCodes.mockResolvedValueOnce(
      new Map([['pca-sem-codigo', [{ catalogCode: '222222', reason: 'Exato A4 75g' }]]]),
    );

    renderPage({
      pcaPriceResearch: {
        kind: 'pca-price-research',
        objectDescription: 'Material de expediente',
        institutionUnit: 'Campus Currais Novos',
        sourceFile: 'PCA 2026 (UASG 158366)',
        items: [
          {
            localId: 'pca-sem-codigo',
            itemNumber: '1',
            description: 'Papelaria',
            catalogType: 'material',
            catalogCode: '',
            catalogClass: 'Papelaria',
            quantity: 0,
            unit: '',
            targetCapacity: null,
            targetMeasureUnit: null,
            referenceUnitCost: null,
            candidates: [],
            searchStatus: 'idle',
            catalogMatchStatus: 'idle',
            catalogSuggestions: [],
          },
        ],
      },
    });

    expect(await screen.findByText(/O PCA só informa a classe "Papelaria"/i)).toBeInTheDocument();

    const searchInput = screen.getByLabelText(/Pesquisar item por descrição ou código CATMAT\/CATSER/i);
    fireEvent.change(searchInput, { target: { value: 'Papel sulfite A4 75g' } });
    fireEvent.click(screen.getByRole('button', { name: /Sugerir códigos/i }));

    await waitFor(() => {
      expect(mockedCatalog).toHaveBeenCalledWith('Papel sulfite A4 75g', 'material', 50, 'Papelaria');
    });
    expect(await screen.findByText('222222')).toBeInTheDocument();
    expect(screen.getByText('111111')).toBeInTheDocument();
  });

  it('exibe aviso normativo da IN 5/2017 em serviço de mão de obra exclusiva vindo do PCA', async () => {
    mockedPriceService.search.mockResolvedValueOnce([
      {
        localId: 'pca-srv',
        candidates: [],
      },
    ]);

    renderPage({
      pcaPriceResearch: {
        kind: 'pca-price-research',
        objectDescription: 'Serviços continuados',
        institutionUnit: 'Campus Currais Novos',
        sourceFile: 'PCA 2026 (UASG 158366)',
        items: [
          {
            localId: 'pca-srv',
            itemNumber: '1',
            description: 'Serviço de limpeza e conservação predial',
            catalogType: 'service',
            catalogCode: '24023',
            quantity: 12,
            unit: 'POSTO',
            targetCapacity: null,
            targetMeasureUnit: null,
            referenceUnitCost: 5000,
            candidates: [],
            searchStatus: 'idle',
            catalogMatchStatus: 'idle',
            catalogSuggestions: [],
          },
        ],
      },
    });

    expect(await screen.findByText(/planilha de custos da IN 5\/2017/i)).toBeInTheDocument();
  });
});
