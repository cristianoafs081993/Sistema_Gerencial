import type { ReactNode } from 'react';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AtasRegistroPrecos from '@/pages/AtasRegistroPrecos';
import { useAuth } from '@/contexts/AuthContext';
import {
  atasRegistroPrecosService,
  type AtaItemSaldoRow,
  type AtaRegistroPrecoRow,
} from '@/services/atasRegistroPrecos';

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HeaderSubtitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));

vi.mock('@/services/atasRegistroPrecos', () => ({
  atasRegistroPrecosService: {
    list: vi.fn(),
    listItensSaldo: vi.fn(),
    listSaldoResumoDasAtas: vi.fn(),
    listItensCorrespondentesDasAtas: vi.fn(),
    listItensSaldoDaAta: vi.fn(),
    listEmpenhosDaAta: vi.fn(),
    getIndicadores: vi.fn(),
    getSyncStatus: vi.fn(),
    buscarCarona: vi.fn(),
  },
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const mockedService = vi.mocked(atasRegistroPrecosService);
const mockedAuth = vi.mocked(useAuth);

const daquiA = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString();

const ataCampus: AtaRegistroPrecoRow = {
  id: 'ata-id-1',
  ataKey: '158366-00002/2026',
  numeroAta: '00002/2026',
  numeroCompra: '90003',
  anoCompra: 2026,
  modalidadeCodigo: '6',
  modalidadeNome: 'Pregão - Eletrônico',
  unidadeGerenciadoraCodigo: '158366',
  unidadeGerenciadoraNome: 'INST.FED. DO RN/CAMPUS CURRAIS NOVOS',
  objeto: 'A presente Ata tem por objeto o registro de preços para a eventual aquisição de recarga de Gás Liquefeito de Petróleo (GLP)',
  dataAssinatura: '2026-06-03T00:00:00.000Z',
  dataVigenciaInicial: '2026-06-03T00:00:00.000Z',
  dataVigenciaFinal: daquiA(20),
  rawData: {},
  updatedAt: '2026-06-03T00:00:00.000Z',
  totalItens: 2,
  unidadesParticipantes: [],
  totalUnidadesParticipantes: 0,
  unidadesAderentes: [],
  totalAdesoes: 0,
  itemCorrespondente: null,
};

const itemCampus: AtaItemSaldoRow = {
  linhaKey: 'linha-1',
  itemKey: 'item-1',
  ataKey: '158366-00002/2026',
  numeroAta: '00002/2026',
  numeroCompra: '90003',
  anoCompra: 2026,
  unidadeGerenciadoraCodigo: '158366',
  unidadeGerenciadoraNome: 'INST.FED. DO RN/CAMPUS CURRAIS NOVOS',
  objeto: ataCampus.objeto,
  dataVigenciaInicial: '2026-06-03T00:00:00.000Z',
  dataVigenciaFinal: ataCampus.dataVigenciaFinal,
  diasParaVencer: 20,
  vigente: true,
  linkAtaPncp: 'https://pncp.gov.br/app/atas/10877412000168/2026/77/1',
  linkCompraPncp: null,
  numeroItem: '00001',
  codigoItem: '461517',
  tipoItem: 'Material',
  descricaoItem: 'BOTIJÃO PARA GÁS 13 KG',
  fornecedorNome: 'ZONA OESTE COMERCIO LTDA',
  fornecedorNi: '55806684000105',
  valorUnitario: 124.8,
  quantidadeHomologada: 40,
  maximoAdesao: 80,
  unidadeCodigo: '158366',
  unidadeNome: 'CURRAIS NOVOS',
  tipoUnidade: 'GERENCIADORA',
  quantidadeRegistrada: 40,
  saldoEmpenho: 25,
  saldoAdesoes: 60,
  aceitaAdesao: true,
  percentualSaldo: 0.625,
  valorSaldo: 3120,
};

function renderPage(initialEntry = '/atas-registro-precos') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={queryClient}>
        <AtasRegistroPrecos />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('AtasRegistroPrecos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedAuth.mockReturnValue({ userCampus: { codigo: '158366', nome: 'Currais Novos' } } as ReturnType<typeof useAuth>);
    mockedService.list.mockResolvedValue({ rows: [ataCampus], count: 1 });
    mockedService.listSaldoResumoDasAtas.mockResolvedValue({
      '158366-00002/2026': {
        itensRegistrados: 2,
        itensComSaldo: 1,
        valorSaldo: 3120,
        valorEmpenhado: 1872,
        temSaldoSincronizado: true,
      },
    });
    mockedService.listItensCorrespondentesDasAtas.mockResolvedValue({
      '158366-00002/2026': [itemCampus],
    });
    mockedService.listItensSaldoDaAta.mockResolvedValue([itemCampus]);
    mockedService.listEmpenhosDaAta.mockResolvedValue([]);
    mockedService.getSyncStatus.mockResolvedValue({
      ultimaExecucao: null,
      ultimoSucesso: {
        id: 'run-1',
        startedAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
        finishedAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
        status: 'success',
        unidadeCodigos: ['158366'],
        dataInicial: '2025-12-02',
        dataFinal: '2026-12-01',
        totalFetched: 10,
        totalUpserted: 10,
        errorMessage: null,
        details: {},
      },
    });
  });

  it('abre direto na lista unica de atas sem titulo no filtro, sem abas e com resumo de saldo do campus', async () => {
    renderPage();

    expect(await screen.findByText('Aquisição de recarga de Gás Liquefeito de Petróleo (GLP)')).toBeInTheDocument();
    expect(mockedService.list).toHaveBeenCalledWith(expect.objectContaining({
      uasgCodigo: '158366',
      vinculo: 'qualquer-vinculo',
      vigencia: 'vigentes',
    }));
    expect(screen.queryByText('Encontrar item')).not.toBeInTheDocument();
    expect(screen.queryByText('Filtros')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Itens' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Atas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Carona \(outros órgãos\)/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Exportar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/ata\(s\) no filtro atual/)).not.toBeInTheDocument();
    expect(await screen.findByText('1/2 com saldo')).toBeInTheDocument();
    expect(screen.getByText(/R\$ 3\.120,00 a empenhar/)).toBeInTheDocument();
    expect(screen.getByText('Vence em 20 dias')).toBeInTheDocument();
    expect(await screen.findByText(/Dados atualizados há 2 horas/)).toBeInTheDocument();
  });

  it('revela os itens correspondentes abaixo da ata ao digitar na busca, com preco e saldo do campus', async () => {
    renderPage();
    await screen.findByText('00002/2026');

    fireEvent.change(screen.getByLabelText('Buscar item ou ata'), { target: { value: 'botijão' } });

    await waitFor(() => expect(mockedService.listItensCorrespondentesDasAtas).toHaveBeenCalledWith({
      ataKeys: ['158366-00002/2026'],
      search: 'botijão',
      unidadeCodigo: '158366',
    }));
    const itemBotao = await screen.findByRole('button', { name: /Item 00001/i });
    expect(itemBotao).toHaveTextContent('BOTIJÃO PARA GÁS 13 KG');
    expect(within(itemBotao).getByText('BOTIJÃO').tagName).toBe('MARK');
    expect(screen.getByText('1 item encontrado nesta ata')).toBeInTheDocument();
    expect(screen.getByText('38% usado')).toBeInTheDocument();
    expect(screen.getByText(/R\$ 1\.872,00 empenhado · R\$ 3\.120,00 a empenhar/)).toBeInTheDocument();
  });

  it('explica no item encontrado quando o campus nao registrou quantidade', async () => {
    mockedService.listItensCorrespondentesDasAtas.mockResolvedValue({
      '158366-00002/2026': [{ ...itemCampus, quantidadeRegistrada: 0, saldoEmpenho: 0, percentualSaldo: 0, valorSaldo: 0 }],
    });
    renderPage();
    await screen.findByText('00002/2026');

    fireEvent.change(screen.getByLabelText('Buscar item ou ata'), { target: { value: 'botijão' } });

    expect(await screen.findByText('Sem quantidade para o campus')).toBeInTheDocument();
    expect(screen.getByText(/gerencia a ata, mas não registrou quantidade/)).toBeInTheDocument();
    expect(screen.queryByText(/0 de 0/)).not.toBeInTheDocument();
  });

  it('abre o detalhe da ata com saldo por unidade e empenhos ligados', async () => {
    mockedService.listEmpenhosDaAta.mockResolvedValue([
      {
        numeroItem: '00001', empenho: '2026NE000110', ugEmitente: '158366', origem: 'exato', contrato: '00222/2026', dataEmissao: '2026-09-01',
        quantidade: 10, valorItem: 1248, valorEmpenho: 1248, valorLiquidado: 600, valorPago: 500, naBaseSiafi: true,
      },
      {
        numeroItem: null, empenho: '2026NE000200', ugEmitente: '158366', origem: 'provavel', contrato: null, dataEmissao: null,
        quantidade: null, valorItem: null, valorEmpenho: 900, valorLiquidado: 0, valorPago: 0, naBaseSiafi: true,
      },
    ]);
    renderPage();
    fireEvent.click(await screen.findByText('00002/2026'));

    expect(await screen.findByText('Ata 00002/2026')).toBeInTheDocument();
    expect(mockedService.listItensSaldoDaAta).toHaveBeenCalledWith('158366-00002/2026');
    expect(await screen.findByText('(seu campus)')).toBeInTheDocument();

    const secao = await screen.findByRole('region', { name: 'Empenhos desta ata' });
    expect(await within(secao).findByText('2026NE000110')).toBeInTheDocument();
    expect(within(secao).getByText('R$ 1.248,00')).toBeInTheDocument();
    expect(within(secao).getAllByText('provável')).toHaveLength(1);
    expect(within(secao).getByText(/Contrato 00222\/2026/)).toBeInTheDocument();
  });

  it('abre a busca de carona em painel proprio desacoplado do campus', async () => {
    mockedService.buscarCarona.mockResolvedValue({
      codigos: ['461517'],
      errors: [],
      itens: [{
        chave: '120628|00853/2025|00001|46395687005414',
        numeroAta: '00853/2025',
        unidadeGerenciadoraCodigo: '120628',
        unidadeGerenciadoraNome: 'GRUPAMENTO DE APOIO DE BELEM',
        numeroItem: '00001',
        codigoItem: '461517',
        descricaoItem: 'BOTIJAO PARA GAS 13 KG',
        fornecedorNome: 'BAHIANA DISTRIBUIDORA DE GAS LTDA',
        fornecedorNi: '46395687005414',
        valorUnitario: 13.47,
        quantidadeHomologada: 84100,
        maximoAdesao: 168200,
        dataVigenciaFinal: '2099-12-12',
        vigente: true,
        linkAtaPncp: null,
      }],
    });
    renderPage();
    await screen.findByText('00002/2026');

    fireEvent.change(screen.getByLabelText('Buscar item ou ata'), { target: { value: 'botijão' } });
    const botaoCarona = await screen.findByRole('button', { name: /Buscar "botijão" em outros órgãos \(carona\)/ });
    fireEvent.click(botaoCarona);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Buscar item em outros órgãos')).toHaveValue('botijão');
    await waitFor(() => expect(mockedService.buscarCarona).toHaveBeenCalledWith('botijão'));
    expect(await within(dialog).findByText('GRUPAMENTO DE APOIO DE BELEM')).toBeInTheDocument();
  });

  it('oferece atalhos para procurar em todo o IFRN e em carona quando a busca nao encontra no campus', async () => {
    mockedService.list.mockResolvedValueOnce({ rows: [ataCampus], count: 1 }).mockResolvedValue({ rows: [], count: 0 });
    mockedService.buscarCarona.mockResolvedValue({ codigos: [], errors: [], itens: [] });
    renderPage();
    await screen.findByText('00002/2026');

    fireEvent.change(screen.getByLabelText('Buscar item ou ata'), { target: { value: 'projetor' } });

    const botaoIfrn = await screen.findByRole('button', { name: /Procurar em todo o IFRN/ });
    expect(screen.getByRole('button', { name: /Buscar carona em outros órgãos/ })).toBeInTheDocument();
    fireEvent.click(botaoIfrn);

    await waitFor(() => expect(mockedService.list).toHaveBeenLastCalledWith(expect.objectContaining({
      uasgCodigo: undefined,
      vinculo: undefined,
      search: 'projetor',
    })));
  });

  it('abre direto a ata vinda da tela de pregoes', async () => {
    renderPage('/atas-registro-precos?ata=158366-00002%2F2026');

    expect(await screen.findByText('Ata 00002/2026')).toBeInTheDocument();
    expect(mockedService.listItensSaldoDaAta).toHaveBeenCalledWith('158366-00002/2026');
  });
});
