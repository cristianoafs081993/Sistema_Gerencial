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
    listAdesaoResumoDasAtas: vi.fn(),
    listSaldoResumoDasAtas: vi.fn(),
    listItensCorrespondentesDasAtas: vi.fn(),
    listItensSaldoDaAta: vi.fn(),
    listEmpenhosDaAta: vi.fn(),
    getIndicadores: vi.fn(),
    getSyncStatus: vi.fn(),
    buscarCarona: vi.fn(),
    consultarAdesaoCarona: vi.fn(),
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
  qtdLimiteAdesao: 80,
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
    mockedService.listAdesaoResumoDasAtas.mockResolvedValue({
      '158366-00002/2026': {
        itensSincronizados: 2,
        itensAceitamAdesao: 2,
        itensNaoAceitamAdesao: 0,
        itensComSaldoAdesao: 1,
        qtdLimiteAdesaoTotal: 80,
        saldoAdesoesTotal: 60,
        temAdesaoSincronizada: true,
      },
    });
    mockedService.listItensCorrespondentesDasAtas.mockResolvedValue({
      '158366-00002/2026': [itemCampus],
    });
    mockedService.listItensSaldoDaAta.mockResolvedValue([itemCampus]);
    mockedService.consultarAdesaoCarona.mockResolvedValue({
      aceitaAdesao: true,
      qtdLimiteAdesao: 168200,
      saldoAdesoes: 120000,
      dataHoraAtualizacao: '2026-12-18T10:00:00',
    });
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

  it('abre direto na lista unica de atas com icone de aceita adesao e sem dados de empenho', async () => {
    renderPage();

    expect(await screen.findByText('Aquisição de recarga de Gás Liquefeito de Petróleo (GLP)')).toBeInTheDocument();
    expect(mockedService.list).toHaveBeenCalledWith(expect.objectContaining({
      uasgCodigo: '158366',
      vinculo: 'qualquer-vinculo',
      vigencia: 'vigentes',
    }));
    expect(mockedService.listAdesaoResumoDasAtas).toHaveBeenCalledWith(['158366-00002/2026']);
    expect(screen.queryByText('Encontrar item')).not.toBeInTheDocument();
    expect(screen.queryByText('Filtros')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Itens' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Atas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Carona \(outros órgãos\)/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Exportar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/ata\(s\) no filtro atual/)).not.toBeInTheDocument();
    expect(screen.queryByText(/a empenhar/i)).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Aceita adesão?' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Aceita adesão')).toBeInTheDocument();
    expect(screen.queryByText('Saldo 60 de 80 (limite)')).not.toBeInTheDocument();
    expect(screen.getByText('Vence em 20 dias')).toBeInTheDocument();
    expect(await screen.findByText(/Dados atualizados há 2 horas/)).toBeInTheDocument();
  });

  it('exibe icone negativo na coluna Aceita adesao? quando nenhum item aceita adesao', async () => {
    mockedService.listAdesaoResumoDasAtas.mockResolvedValue({
      '158366-00002/2026': {
        itensSincronizados: 2,
        itensAceitamAdesao: 0,
        itensNaoAceitamAdesao: 2,
        itensComSaldoAdesao: 0,
        qtdLimiteAdesaoTotal: 0,
        saldoAdesoesTotal: 0,
        temAdesaoSincronizada: true,
      },
    });
    renderPage();

    expect(await screen.findByLabelText('Não aceita adesão')).toBeInTheDocument();
  });

  it('revela os itens correspondentes abaixo da ata ao digitar na busca, com preco e dados de adesao', async () => {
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
    expect(within(itemBotao).getByText('Aceita adesão')).toBeInTheDocument();
    expect(within(itemBotao).getByText('25% usado')).toBeInTheDocument();
    expect(within(itemBotao).getByText(/Saldo/)).toHaveTextContent('Saldo 60 de 80 (limite)');
    expect(within(itemBotao).queryByText(/empenhado/i)).not.toBeInTheDocument();
  });

  it('mostra quando o item encontrado nao aceita adesao', async () => {
    mockedService.listItensCorrespondentesDasAtas.mockResolvedValue({
      '158366-00002/2026': [{ ...itemCampus, aceitaAdesao: false, qtdLimiteAdesao: 0, saldoAdesoes: 0 }],
    });
    renderPage();
    await screen.findByText('00002/2026');

    fireEvent.change(screen.getByLabelText('Buscar item ou ata'), { target: { value: 'botijão' } });

    expect(await screen.findByText('Não aceita adesão')).toBeInTheDocument();
    expect(screen.queryByText(/empenhado/i)).not.toBeInTheDocument();
  });

  it('abre o detalhe da ata com dados de adesao por item e unidades sem exibir empenhos', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('00002/2026'));

    expect(await screen.findByText('Ata 00002/2026')).toBeInTheDocument();
    expect(mockedService.listItensSaldoDaAta).toHaveBeenCalledWith('158366-00002/2026');
    expect(mockedService.listEmpenhosDaAta).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('(seu campus)')).toBeInTheDocument();
    expect(within(dialog).getByText('Aceita adesão')).toBeInTheDocument();
    expect(within(dialog).getByText(/Saldo/)).toHaveTextContent('Saldo 60 de 80 (limite)');
    expect(within(dialog).queryByRole('region', { name: 'Empenhos desta ata' })).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/a empenhar/i)).not.toBeInTheDocument();
  });

  it('abre a busca de carona em painel proprio e verifica adesao automaticamente nos primeiros itens', async () => {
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

    await waitFor(() => expect(mockedService.consultarAdesaoCarona).toHaveBeenCalledWith({
      numeroAta: '00853/2025',
      unidadeGerenciadoraCodigo: '120628',
      numeroItem: '00001',
      fornecedorNi: '46395687005414',
    }));
    expect(await within(dialog).findByText('Aceita adesão')).toBeInTheDocument();
    expect(within(dialog).getByText(/Saldo/)).toHaveTextContent('Saldo 120.000 de 168.200 (limite)');
  });

  it('pagina resultados da carona de 10 em 10, verifica automaticamente cada pagina e nao refaz consulta ao voltar', async () => {
    const itensCarona = Array.from({ length: 12 }, (_, idx) => ({
      chave: `120628|000${idx + 1}/2026|00001|46395687005414`,
      numeroAta: `000${idx + 1}/2026`,
      unidadeGerenciadoraCodigo: '120628',
      unidadeGerenciadoraNome: `ORGAO ${idx + 1}`,
      numeroItem: '00001',
      codigoItem: '461517',
      descricaoItem: `ITEM CARONA ${idx + 1}`,
      fornecedorNome: 'FORNECEDOR LTDA',
      fornecedorNi: '46395687005414',
      valorUnitario: 10 + idx,
      quantidadeHomologada: 100,
      maximoAdesao: idx === 0 ? null : 200,
      dataVigenciaFinal: '2099-12-12',
      vigente: true,
      linkAtaPncp: null,
    }));
    mockedService.buscarCarona.mockResolvedValue({
      codigos: ['461517'],
      errors: [],
      itens: itensCarona,
    });
    mockedService.consultarAdesaoCarona.mockImplementation(async (input) => {
      if (input.numeroAta === '0001/2026') {
        return { aceitaAdesao: null, qtdLimiteAdesao: null, saldoAdesoes: null, dataHoraAtualizacao: null };
      }
      return { aceitaAdesao: true, qtdLimiteAdesao: 200, saldoAdesoes: 150, dataHoraAtualizacao: null };
    });

    renderPage();
    await screen.findByText('00002/2026');

    fireEvent.change(screen.getByLabelText('Buscar item ou ata'), { target: { value: 'botijão' } });
    fireEvent.click(await screen.findByRole('button', { name: /Buscar "botijão" em outros órgãos \(carona\)/ }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Não informado no Compras.gov')).toBeInTheDocument();
    expect(within(dialog).queryByText('Aguardando sincronização')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Verificar adesão' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('ITEM CARONA 10')).toBeInTheDocument();
    expect(within(dialog).queryByText('ITEM CARONA 11')).not.toBeInTheDocument();
    await waitFor(() => expect(mockedService.consultarAdesaoCarona).toHaveBeenCalledTimes(10));

    // Avança para a página 2: mostra itens 11 e 12 e verifica automaticamente ambos
    const botoesProxima = within(dialog).getAllByRole('button', { name: 'Próxima página' });
    fireEvent.click(botoesProxima[0]);
    expect(await within(dialog).findByText('ITEM CARONA 11')).toBeInTheDocument();
    expect(within(dialog).getByText('ITEM CARONA 12')).toBeInTheDocument();
    await waitFor(() => expect(mockedService.consultarAdesaoCarona).toHaveBeenCalledTimes(12));

    // Volta para a página 1: usa cache em memória e não dispara novas chamadas
    const botoesAnterior = within(dialog).getAllByRole('button', { name: 'Página anterior' });
    fireEvent.click(botoesAnterior[0]);
    expect(await within(dialog).findByText('ITEM CARONA 1')).toBeInTheDocument();
    expect(mockedService.consultarAdesaoCarona).toHaveBeenCalledTimes(12);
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
