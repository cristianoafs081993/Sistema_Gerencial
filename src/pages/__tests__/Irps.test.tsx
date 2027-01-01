import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Irps from '@/pages/Irps';
import { useAuth } from '@/contexts/AuthContext';
import { irpsComprasService } from '@/services/irpsCompras';
import type {
  IrpDetalhe,
  IrpItem,
  IrpLocalEntregaItem,
  IrpLocalEntregaManifestacao,
  IrpManifestacao,
  IrpParticipacaoResumo,
  IrpResumo,
} from '@/lib/irpsCompras';

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HeaderSubtitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));

vi.mock('@/services/irpsCompras', () => ({
  irpsComprasService: {
    list: vi.fn(),
    getDetalhe: vi.fn(),
    listItens: vi.fn(),
    listLocaisEntregaItem: vi.fn(),
    listManifestacoes: vi.fn(),
    listLocaisEntregaManifestacao: vi.fn(),
    listParticipacoes: vi.fn(),
    listParticipacoesGravadas: vi.fn(),
    listPregoes: vi.fn(),
    getPregao: vi.fn(),
    listStatusEventos: vi.fn(),
  },
}));

const mockedAuth = vi.mocked(useAuth);
const mockedService = vi.mocked(irpsComprasService);

const irpMock: IrpResumo = {
  key: '158366-2026-27',
  uasgGerenciadora: '158366',
  nomeUasgGerenciadora: 'INST.FED.DO R.G.DO NORTE/CAMPUS CURRAIS NOVOS',
  anoIrp: 2026,
  sequencialIrp: 27,
  numeroIrp: '27/2026',
  quantidadeArtefatosDigitais: 0,
  artefatosDigitais: [],
  contratacao: '158366-27/2026',
  tipoContratacao: 'Pregão',
  titulo: 'Serviço de apoio a eventos institucionais do IFRN',
  valorEstimado: 9916889.09,
  dataAbertura: '2026-09-29',
  dataConclusaoEstimada: '2026-10-09',
  dataFimValidadeAta: null,
  situacao: 'Finalizada',
};

const detalheMock: IrpDetalhe = {
  key: '158366-2026-27',
  uasgGerenciadora: '158366',
  nomeUasgGerenciadora: 'INST.FED.DO R.G.DO NORTE/CAMPUS CURRAIS NOVOS',
  anoIrp: 2026,
  sequencialIrp: 27,
  numeroIrp: '27/2026',
  contratacao: '158366-27/2026',
  tipoContratacao: 'Pregão',
  titulo: 'Serviço de apoio a eventos institucionais do IFRN',
  categoria: 'Serviços',
  tipoObjeto: 'Serviços comuns',
  descricaoObjeto: 'Serviços comuns',
  criterioJulgamento: 'Menor Preço/Maior Desconto',
  modoDisputa: 'Aberto',
  formaRealizacao: 'Eletrônico',
  regimeExecucao: null,
  fundamentoLegal: 'Lei 14.133/2021, Art. 28, I',
  numeroProcesso: '23035.002628.2026-95',
  numeroControleInternoUasg: null,
  possuiProcessoEletronico: true,
  linkProcessoEletronicoJustificativa: null,
  compraSrp: true,
  permitirAdesao: true,
  adesaoAta: 2,
  tratamentoEspecificoSrp: 'Sem tratamento específico',
  orcamentoSigiloso: false,
  participacaoPreferencialMeEpp: true,
  contratacaoInternacional: false,
  moedaCompra: 'Real',
  valorEstimado: 9916889.09,
  valorContrapartida: null,
  valorCotacao: null,
  dataCotacao: null,
  numeroContrato: null,
  outrasOrigens: null,
  tiposRecurso: ['Federal'],
  prazoEtapaLances: null,
  informacoesComplementares: null,
  justificativaNaoPlanejada: null,
  justificativaRealizacaoPresencial: null,
  quantidadeArtefatosDigitais: 0,
  artefatosDigitais: [],
  dataHoraRegistro: '2026-09-29T10:00:00',
  dataAbertura: '2026-09-29',
  dataEstimadaConclusaoProcessoManifestacao: '2026-10-09',
  dataEstimadaInicioProcessoContratacao: null,
  dataEstimadaConclusaoProcessoContratacao: null,
  dataHoraInicioRecebimentoPropostas: null,
  dataHoraFimRecebimentoPropostas: null,
  dataHoraFinalizacao: '2026-10-15T12:32:40',
  dataFimValidadeAta: null,
  situacao: 'Finalizada',
};

const itemMock: IrpItem = {
  key: '158366-2026-27-item-1',
  uasgGerenciadora: '158366',
  anoIrp: 2026,
  sequencialIrp: 27,
  numeroItem: 1,
  numeroGrupo: 1,
  apelidoGrupo: 'Grupo 1 - Tendas',
  apelidoItem: 'Tenda piramidal 4x4m',
  classeGrupo: null,
  codigoItem: '13099',
  tipoItem: 'Serviço',
  nomeItem: 'Locação de stands',
  descricaoItem: 'Tenda piramidal 4x4m com montagem',
  unidadeFornecimento: 'UNIDADE',
  codigoNbs: null,
  codigoNcm: null,
  criterioJulgamento: 'Menor preço',
  criterioJulgamentoGrupo: null,
  tipoVariacao: null,
  intervaloMinimoLances: null,
  quantidadeMinimaAquisicao: null,
  quantidadeTotal: 298,
  valorEstimadoUnitario: 1282.55,
  valorEstimadoTotal: 382199.9,
  valorTotalGrupo: 952937.1,
  orcamentoSigiloso: false,
  possuiBeneficioCadastrado: true,
  utilizaBeneficioMeEpp: true,
  tipoBeneficio: 'Apenas Desempate Ficto',
  tipoBeneficioGrupo: null,
  utilizarMargemPreferencia: false,
  margemPreferenciaGrupo: false,
  margemPreferenciaNormal: null,
  margemPreferenciaAdicional: null,
  exigenciaConteudoNacional: false,
  percentualMinimoSubcontratacao: null,
  percentualMaximoSubcontratacao: null,
  numeroItemOrigemDesdobramento: null,
  numeroItemParticipacaoAberta: null,
  numeroItemParticipacaoExclusiva: null,
};

const localMock: IrpLocalEntregaItem = {
  key: 'loc-1',
  uasgGerenciadora: '158366',
  anoIrp: 2026,
  sequencialIrp: 27,
  numeroItem: 1,
  uasgEntrega: '152756',
  nomeUasgEntrega: 'IFRN PARNAMIRIM',
  uf: 'RN',
  municipio: 'Parnamirim',
  logradouro: 'Rua Antônia de Lima Paiva',
  numero: null,
  complemento: null,
  bairro: 'Nova Esperança',
  cep: '59143455',
  quantidade: 1,
  participacaoAberta: null,
  participacaoExclusiva: null,
};

const manifestacaoMock: IrpManifestacao = {
  key: '168265-1',
  uasgGerenciadora: '158366',
  anoIrp: 2026,
  sequencialIrp: 27,
  idManifestacao: 168265,
  numeroItem: 1,
  uasgParticipante: '152756',
  nomeUasgParticipante: 'IFRN PARNAMIRIM',
  situacao: 'Aceita',
  quantidadeTotal: 1,
  participacaoAberta: null,
  participacaoExclusiva: null,
  dataHoraRegistro: '2026-10-07T08:33:05',
  dataAvaliacao: '2026-10-14',
  justificativaAvaliacao: 'Documentação Ok.',
  geradaAoDesdobrarItem: false,
  pca: '152756/000025/2027',
};

const localManifestacaoMock: IrpLocalEntregaManifestacao = {
  key: 'lm-1',
  idManifestacao: 168265,
  numeroUasgEntrega: '152756',
  nomeUasgEntrega: 'IFRN PARNAMIRIM',
  uf: 'RN',
  municipio: 'Parnamirim',
  logradouro: 'Rua Antônia de Lima Paiva',
  numero: null,
  complemento: null,
  bairro: 'Nova Esperança',
  cep: '59143455',
  quantidade: 1,
  valorTotal: 1282.55,
};

const participacaoMock: IrpParticipacaoResumo = {
  irp: {
    ...irpMock,
    key: '158155-2026-12',
    uasgGerenciadora: '158155',
    nomeUasgGerenciadora: 'REITORIA IFRN',
    sequencialIrp: 12,
    numeroIrp: '12/2026',
    contratacao: '158155-12/2026',
    titulo: 'Material de expediente para campi do IFRN',
    situacao: 'Aberta',
  },
  origem: 'ifrn',
  totalManifestacoes: 3,
  itensManifestados: 2,
  aceitas: 2,
  emAnalise: 1,
  recusadas: 0,
  quantidadeTotal: 50,
  ultimaAvaliacao: '2026-10-10',
  ultimoRegistro: '2026-10-08T10:00:00',
};

function renderPage(initialEntry = '/irps') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={queryClient}>
        <Irps />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('Irps page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedAuth.mockReturnValue({
      userCampus: { codigo: '158366', nome: 'Currais Novos' },
      userOrg: { id: 'org-1', slug: 'ifrn-cn', name: 'IFRN CN' },
      canAccessScreen: () => true,
    } as unknown as ReturnType<typeof useAuth>);
    mockedService.list.mockResolvedValue({ resultado: [irpMock], totalRegistros: 1, totalPaginas: 1, paginasRestantes: 0 });
    mockedService.getDetalhe.mockResolvedValue(detalheMock);
    mockedService.listItens.mockResolvedValue({ resultado: [itemMock], totalRegistros: 1, totalPaginas: 1, paginasRestantes: 0 });
    mockedService.listLocaisEntregaItem.mockResolvedValue({ resultado: [localMock], totalRegistros: 1, totalPaginas: 1, paginasRestantes: 0 });
    mockedService.listManifestacoes.mockResolvedValue({ resultado: [manifestacaoMock], totalRegistros: 1, totalPaginas: 1, paginasRestantes: 0 });
    mockedService.listLocaisEntregaManifestacao.mockResolvedValue({ resultado: [localManifestacaoMock], totalRegistros: 1, totalPaginas: 1, paginasRestantes: 0 });
    mockedService.listParticipacoes.mockResolvedValue({ resultado: [participacaoMock], totalVerificadas: 14 });
    mockedService.listParticipacoesGravadas.mockResolvedValue([]);
    mockedService.listPregoes.mockResolvedValue([]);
  });

  it('carrega as IRPs do IFRN por padrao e alterna para Abertas (Brasil)', async () => {
    renderPage();

    expect(await screen.findByText('Serviço de apoio a eventos institucionais do IFRN')).toBeInTheDocument();
    expect(mockedService.list).toHaveBeenCalledWith(expect.objectContaining({ escopoIfrn: true }));

    fireEvent.click(screen.getByRole('button', { name: 'Abertas (Brasil)' }));
    await waitFor(() => expect(mockedService.list).toHaveBeenLastCalledWith(expect.objectContaining({
      escopoIfrn: false,
      situacao: 'Aberta',
      somenteNoPrazo: true,
    })));
    expect(screen.getByLabelText('Estado (UF)')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Incluir prazo encerrado'));
    await waitFor(() => expect(mockedService.list).toHaveBeenLastCalledWith(expect.objectContaining({
      situacao: 'Aberta',
      somenteNoPrazo: false,
    })));
  });

  it('abre o drawer automaticamente via deep link ?irp= vindo das notificacoes', async () => {
    renderPage('/irps?irp=158366-2026-27');
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('IRP 27/2026')).toBeInTheDocument();
  });

  it('abre o drawer completo com Resumo, Itens, Locais e Manifestacoes (com expansao de locais)', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('27/2026'));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('IRP 27/2026')).toBeInTheDocument();
    expect(await within(dialog).findByText('23035.002628.2026-95')).toBeInTheDocument();
    expect(within(dialog).getByText('Sim (fator 2x)')).toBeInTheDocument();

    const itensTab = within(dialog).getByRole('tab', { name: /Itens/i });
    fireEvent.mouseDown(itensTab, { button: 0 });
    fireEvent.click(itensTab);
    expect(await within(dialog).findByText('Tenda piramidal 4x4m')).toBeInTheDocument();
    expect(within(dialog).getByText(/Grupo 1 · Grupo 1 - Tendas/)).toBeInTheDocument();

    // Atalho do item para Manifestacoes ja filtrado
    fireEvent.click(within(dialog).getByRole('button', { name: /Manifestações/i }));
    await waitFor(() => expect(mockedService.listManifestacoes).toHaveBeenCalledWith(expect.objectContaining({
      numeroItem: 1,
    })));
    expect(await within(dialog).findByText(/Documentação Ok\./)).toBeInTheDocument();

    // Expansao de locais de entrega da manifestacao (endpoint 6)
    const btnLocais = within(dialog).getByRole('button', { name: 'Locais' });
    fireEvent.click(btnLocais);
    await waitFor(() => expect(mockedService.listLocaisEntregaManifestacao).toHaveBeenCalledWith({
      idManifestacao: 168265,
      pagina: 1,
      tamanhoPagina: 100,
    }));
    expect(await within(dialog).findByText(/Locais de entrega da manifestação #168265/)).toBeInTheDocument();
    expect(within(dialog).getByText(/R\$\s*1\.282,55/)).toBeInTheDocument();
  });

  it('mostra participacoes de outros orgaos gravadas pela varredura mesmo se o Compras.gov nao responder', async () => {
    mockedService.listParticipacoes.mockRejectedValue(new Error('timeout'));
    mockedService.listParticipacoesGravadas.mockResolvedValue([{
      ...participacaoMock,
      origem: 'externa',
      irp: { ...participacaoMock.irp, key: '160455-2026-73', uasgGerenciadora: '160455', nomeUasgGerenciadora: 'BATALHAO', sequencialIrp: 73, numeroIrp: '73/2026', titulo: 'Gêneros alimentícios' },
    }]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Minhas participações' }));

    expect(await screen.findByText('Gêneros alimentícios')).toBeInTheDocument();
    expect(screen.getByText('Externa')).toBeInTheDocument();
    expect(await screen.findByText(/a lista mostra a última verificação diária/, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText('Gêneros alimentícios')).toBeInTheDocument();
  });

  it('mostra a situacao do pregao da IRP finalizada e abre o drawer na aba Pregao', async () => {
    const pregao = {
      irpKey: '070008-2026-131', numero: '131/2026', ligacao: 'numero-e-processo' as const, processoIrp: '6422/2026', publicado: true, modalidade: 'Pregão - Eletrônico',
      numeroControlePncp: '05792645000128-1-000067/2026', processo: '6422/2026', objeto: 'Copa e cozinha', situacaoCompra: 'Divulgada no PNCP',
      valorEstimado: 164847.03, valorHomologado: 93781.2, dataPublicacao: new Date().toISOString(), dataAberturaPropostas: null,
      dataEncerramentoPropostas: null, totalItens: 34, itensHomologados: 26, itensDesertos: 0, itensFracassados: 8, itensCancelados: 0, verificadoEm: null,
    };
    mockedService.listParticipacoes.mockResolvedValue({ resultado: [], totalVerificadas: 0 });
    mockedService.listParticipacoesGravadas.mockResolvedValue([{
      ...participacaoMock,
      origem: 'externa',
      irp: { ...participacaoMock.irp, key: '070008-2026-131', uasgGerenciadora: '070008', sequencialIrp: 131, numeroIrp: '131/2026', situacao: 'Finalizada' },
    }]);
    mockedService.listPregoes.mockResolvedValue([pregao]);
    mockedService.getPregao.mockResolvedValue({
      pregao,
      itens: [{ numero: 5, descricao: 'Copo de vidro', situacao: 'Homologado', quantidade: 160, valorUnitarioEstimado: 5.54, valorUnitarioHomologado: 4.45, fornecedor: 'DESK CLEAR' }],
    });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Minhas participações' }));

    fireEvent.click(await screen.findByText('Pregão · Homologado: 26 de 34 itens'));
    expect(mockedService.listPregoes).toHaveBeenCalledWith(['070008'], undefined);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('DESK CLEAR')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /Abrir no PNCP/ })).toHaveAttribute('href', 'https://pncp.gov.br/app/editais/05792645000128/2026/67');
  });

  it('abre em "Em acompanhamento": mostra IRPs de qualquer ano e esconde a que ja terminou ha meses', async () => {
    const finalizada = (sequencialIrp: number, titulo: string) => ({
      ...participacaoMock,
      irp: { ...participacaoMock.irp, key: `070008-2026-${sequencialIrp}`, uasgGerenciadora: '070008', sequencialIrp, numeroIrp: `${sequencialIrp}/2026`, situacao: 'Finalizada', titulo },
    });
    mockedService.listParticipacoes.mockResolvedValue({ resultado: [], totalVerificadas: 0 });
    mockedService.listParticipacoesGravadas.mockResolvedValue([finalizada(1, 'Pregão terminado'), finalizada(2, 'Pregão pendente')]);
    mockedService.listPregoes.mockResolvedValue([{
      irpKey: '070008-2026-1', numero: '1/2026', ligacao: 'numero-e-processo', processoIrp: null, publicado: true, modalidade: 'Pregão - Eletrônico',
      numeroControlePncp: null, processo: null, objeto: null, situacaoCompra: 'Divulgada no PNCP', valorEstimado: null, valorHomologado: null,
      dataPublicacao: '2020-01-01T00:00:00', dataAberturaPropostas: null, dataEncerramentoPropostas: '2020-01-10T00:00:00',
      totalItens: 1, itensHomologados: 1, itensDesertos: 0, itensFracassados: 0, itensCancelados: 0, verificadoEm: null,
    }]);
    renderPage();
    expect(await screen.findByText('27/2026')).toBeInTheDocument();
    expect(mockedService.list).toHaveBeenCalledWith(expect.objectContaining({ anoIrp: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Minhas participações' }));

    expect(await screen.findByText('Pregão pendente')).toBeInTheDocument();
    expect(screen.queryByText('Pregão terminado')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Período das IRPs')).toHaveTextContent('Em acompanhamento');

    fireEvent.click(screen.getByRole('button', { name: 'Consulta geral' }));
    expect(screen.getByLabelText('Período das IRPs')).toHaveTextContent(String(new Date().getUTCFullYear()));
  });

  it('no pregao do IFRN, o selo da lista e o do detalhe levam a tela de Pregoes, sem a aba Pregao', async () => {
    mockedService.listPregoes.mockResolvedValue([{
      irpKey: irpMock.key, numero: '27/2026', ligacao: 'numero-e-processo', processoIrp: null, publicado: true, modalidade: 'Pregão - Eletrônico',
      numeroControlePncp: '10877412000168-1-000359/2026', processo: null, objeto: null, situacaoCompra: 'Divulgada no PNCP', valorEstimado: null, valorHomologado: null,
      dataPublicacao: new Date().toISOString(), dataAberturaPropostas: null, dataEncerramentoPropostas: null,
      totalItens: 1, itensHomologados: 1, itensDesertos: 0, itensFracassados: 0, itensCancelados: 0, verificadoEm: null,
    }]);
    renderPage();
    const href = '/licitacoes-pregoes?pncp=10877412000168-1-000359%2F2026';
    const selo = await screen.findByRole('link', { name: 'Pregão · Homologado' });
    expect(selo).toHaveAttribute('href', href);
    fireEvent.click(selo);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('27/2026'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('link', { name: 'Pregão · Homologado' })).toHaveAttribute('href', href);
    expect(within(dialog).queryByRole('tab', { name: 'Pregão' })).not.toBeInTheDocument();
  });

  it('exibe Minhas participacoes da UASG e abre o drawer ja na aba Manifestacoes', async () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Minhas participações' }));

    expect(await screen.findByText('Material de expediente para campi do IFRN')).toBeInTheDocument();
    expect(mockedService.listParticipacoes).toHaveBeenCalledWith(expect.objectContaining({ uasgParticipante: '158366' }));
    expect(screen.queryByText('Seguir')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Acompanhar/ })).not.toBeInTheDocument();
    expect(screen.getByText('2 aceita(s)')).toBeInTheDocument();
    expect(screen.getByText('1 em análise')).toBeInTheDocument();

    expect(screen.queryByLabelText('Código da IRP externa para acompanhar')).not.toBeInTheDocument();
    expect(screen.queryByText(/Busca diária/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Atualizar' })).not.toBeInTheDocument();

    // Clicar numa participacao abre o drawer direto na aba Manifestacoes pre-filtrada na UASG do campus
    fireEvent.click(screen.getByText('12/2026'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(mockedService.listManifestacoes).toHaveBeenCalledWith(expect.objectContaining({
      uasgGerenciadora: '158155',
      anoIrp: 2026,
      sequencialIrp: 12,
      uasgParticipante: '158366',
    })));
    expect(within(dialog).getByLabelText('Filtrar manifestações por UASG participante')).toHaveValue('158366');
  });
});
