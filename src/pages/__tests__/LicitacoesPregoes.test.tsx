import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LicitacoesPregoes from '@/pages/LicitacoesPregoes';
import { useAuth } from '@/contexts/AuthContext';
import { licitacoesPncpService, mapLicitacaoPncpRow } from '@/services/licitacoesPncp';
import { baixarArquivo, gerarMinutasAtaDoPregao } from '@/services/minutasAtaRegistroPrecos';
import { gerarMinutaContratoHtml, listarModelosMinutaContrato } from '@/services/minutasContrato';

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HeaderSubtitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));

vi.mock('@/services/licitacoesPncp', async () => {
  const actual = await vi.importActual<typeof import('@/services/licitacoesPncp')>('@/services/licitacoesPncp');
  return {
    ...actual,
    licitacoesPncpService: {
      listPregoes: vi.fn(),
      getPregao: vi.fn(),
      listAgenda: vi.fn(),
      getIndicadores: vi.fn(),
      getSyncStatus: vi.fn(),
      getDetalhe: vi.fn(),
      getExecucao: vi.fn(),
    },
  };
});

vi.mock('@/services/minutasAtaRegistroPrecos', async () => {
  const actual = await vi.importActual<typeof import('@/services/minutasAtaRegistroPrecos')>('@/services/minutasAtaRegistroPrecos');
  return { ...actual, gerarMinutasAtaDoPregao: vi.fn(), baixarArquivo: vi.fn() };
});

vi.mock('@/services/minutasContrato', async () => {
  const actual = await vi.importActual<typeof import('@/services/minutasContrato')>('@/services/minutasContrato');
  return { ...actual, listarModelosMinutaContrato: vi.fn(), gerarMinutaContratoHtml: vi.fn() };
});

vi.mock('@/services/campiCadastro', () => ({
  cadastroDoCampus: vi.fn(async () => ({
    codigoUasg: '158366', nome: 'Campus Currais Novos', cnpj: '10877412001130', nomeReceita: null,
    logradouro: 'RUA MANOEL LOPES FILHO', numero: '773', complemento: null, bairro: 'VALFREDO GALVAO',
    municipio: 'CURRAIS NOVOS', uf: 'RN', cep: '59380000', telefone: null, email: null, situacaoCadastral: 'ATIVA', atualizadoReceitaEm: null,
  })),
  atualizarCampiPelaReceita: vi.fn(),
}));

vi.mock('@/components/Editor/RichTextEditor', () => ({
  default: ({ content, toolbarRight }: { content: string; toolbarRight?: ReactNode }) => (
    <div>
      {toolbarRight}
      <div data-testid="editor-minuta" dangerouslySetInnerHTML={{ __html: content }} />
    </div>
  ),
}));

const mockedService = vi.mocked(licitacoesPncpService);
const mockedAuth = vi.mocked(useAuth);

const daquiA = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString();

const pregaoHomologado = mapLicitacaoPncpRow({
  id: 'lic-1',
  numero_controle_pncp: '10877412000168-1-000077/2026',
  cnpj_orgao: '10877412000168',
  ano_compra: 2026,
  sequencial_compra: 77,
  numero_compra: '90003',
  processo: '23035000123202611',
  objeto_compra: 'Aquisição de botijões de gás',
  modalidade_id: 6,
  situacao_compra_id: 1,
  situacao_compra_nome: 'Divulgada no PNCP',
  uasg_codigo: '158366',
  uasg_nome: 'CAMPUS CURRAIS NOVOS',
  valor_total_estimado: 31357,
  valor_total_homologado: 30000,
  srp: true,
  data_publicacao_pncp: '2026-05-19T07:03:27.000Z',
  data_encerramento_proposta: '2026-05-28T09:00:00.000Z',
  updated_at: '2026-05-29T00:00:00.000Z',
});

const pregaoAgenda = mapLicitacaoPncpRow({
  id: 'lic-2',
  numero_controle_pncp: '10877412000168-1-000120/2026',
  cnpj_orgao: '10877412000168',
  ano_compra: 2026,
  sequencial_compra: 120,
  numero_compra: '90010',
  objeto_compra: 'Serviço de manutenção predial',
  modalidade_id: 6,
  situacao_compra_id: 1,
  uasg_codigo: '158366',
  valor_total_estimado: 250000,
  srp: false,
  data_encerramento_proposta: daquiA(5),
  updated_at: '2026-12-01T00:00:00.000Z',
});

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={['/licitacoes-pregoes']}>
      <QueryClientProvider client={queryClient}>
        <LicitacoesPregoes />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('LicitacoesPregoes', () => {
  beforeEach(() => {
    vi.mocked(listarModelosMinutaContrato).mockResolvedValue([]);
    vi.clearAllMocks();
    mockedAuth.mockReturnValue({ userCampus: { codigo: '158366', nome: 'Currais Novos' } } as ReturnType<typeof useAuth>);
    mockedService.listPregoes.mockResolvedValue({ rows: [pregaoHomologado], count: 1 });
    mockedService.listAgenda.mockResolvedValue([pregaoAgenda]);
    mockedService.getIndicadores.mockResolvedValue({
      sessoesProximos15Dias: 1,
      recebendoPropostas: 2,
      emJulgamento: 3,
      homologados12Meses: 7,
      economia12Meses: 12500,
      percentualEconomia12Meses: 0.125,
    });
    mockedService.getSyncStatus.mockResolvedValue({
      ultimaExecucao: null,
      ultimoSucesso: {
        id: 'run-1',
        startedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        finishedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        status: 'success',
        cnpjOrgao: '10877412000168',
        unidadeCodigos: ['158366'],
        dataInicial: '2025-12-01',
        dataFinal: '2026-12-01',
        modalidadeId: 6,
        totalWindows: 1,
        totalFetched: 10,
        totalUpserted: 2,
        errorMessage: null,
        details: { mode: 'rotate' },
      },
    });
    mockedService.getExecucao.mockResolvedValue({
      fonte: 'Portal da Transparência (licitação → empenho)',
      sincronizadoEm: null,
      empenhado: 0,
      liquidado: 0,
      pago: 0,
      aEmpenhar: 30000,
      empenhos: [],
    });
    mockedService.getDetalhe.mockResolvedValue({
      itens: [{
        numeroItem: 1,
        descricao: 'Botijão para gás 13 kg',
        materialOuServico: 'Material',
        unidadeMedida: 'Unidade',
        quantidade: 40,
        valorUnitarioEstimado: 124.87,
        valorTotalEstimado: 4994.8,
        situacaoItem: 'Homologado',
        criterioJulgamento: 'Menor preço',
        tipoBeneficio: null,
        temResultado: true,
        resultados: [{
          fornecedorNi: '55806684000105',
          fornecedorNome: 'ZONA OESTE COMERCIO LTDA',
          porteFornecedor: 'ME',
          quantidadeHomologada: 40,
          valorUnitarioHomologado: 124.8,
          valorTotalHomologado: 4992,
          percentualDesconto: 0,
          dataResultado: '2026-05-29',
        }],
        valorTotalHomologado: 4992,
      }],
      atas: [{
        ataKey: '158366-00002/2026',
        numeroAta: '00002/2026',
        dataVigenciaInicial: '2026-06-03',
        dataVigenciaFinal: '2027-06-03',
        vigente: true,
        linkAtaPncp: 'https://pncp.gov.br/app/atas/10877412000168/2026/77/1',
        fornecedores: 1,
      }],
      contratos: [],
    });
  });

  it('mostra empenhado e a empenhar do pregao homologado com a origem do vinculo', async () => {
    mockedService.getExecucao.mockResolvedValue({
      fonte: 'Portal da Transparência (licitação → empenho)',
      sincronizadoEm: new Date(Date.now() - 60 * 60_000).toISOString(),
      empenhado: 10000,
      liquidado: 4000,
      pago: 3000,
      aEmpenhar: 20000,
      empenhos: [{
        empenho: '158366264352026NE000123',
        empenhoResumido: '2026NE000123',
        ugEmitente: '158366',
        dataEmissao: '2026-06-10',
        valor: 10000,
        observacao: null,
        favorecidoNome: 'ZONA OESTE COMERCIO LTDA',
        valorLiquidado: 4000,
        valorPago: 3000,
        naBaseLocal: true,
        origem: 'exato',
        contrato: '00222/2026',
      }],
    });
    renderPage();
    fireEvent.click(await screen.findByText('Aquisição de botijões de gás'));

    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByText('2026NE000123')).toBeInTheDocument();
    expect(mockedService.getExecucao).toHaveBeenCalledWith('10877412000168-1-000077/2026');
    expect(within(sheet).getByText('A empenhar')).toBeInTheDocument();
    expect(within(sheet).getByText('R$ 20.000,00')).toBeInTheDocument();
    expect(within(sheet).getByText(/Contrato 00222\/2026/)).toBeInTheDocument();
    expect(within(sheet).queryByText(/Origem do vínculo/)).not.toBeInTheDocument();
  });

  it('abre no campus do usuario com a lista e hora da ultima sincronizacao, sem bloco de agenda separado', async () => {
    renderPage();

    expect(await screen.findByText('Aquisição de botijões de gás')).toBeInTheDocument();
    expect(mockedService.listPregoes).toHaveBeenCalledWith(expect.objectContaining({ unidadeCodigo: '158366', fase: 'todas' }));
    expect(mockedService.listAgenda).not.toHaveBeenCalled();
    expect(screen.queryByText(/Agenda: sessões nos próximos 15 dias/)).not.toBeInTheDocument();
    expect(screen.queryByText('Serviço de manutenção predial')).not.toBeInTheDocument();
    expect(screen.getByText('Homologado')).toBeInTheDocument();
    expect(await screen.findByText(/Dados atualizados há 20 min/)).toBeInTheDocument();
  });

  it('nao mostra mais os botoes manuais de atualizar e sincronizar', async () => {
    renderPage();
    await screen.findByText('Aquisição de botijões de gás');

    expect(screen.queryByRole('button', { name: /Atualizar lista/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sincronizar/i })).not.toBeInTheDocument();
  });

  it('nao mostra os cards de indicadores no topo nem o titulo do card de filtros', async () => {
    renderPage();
    await screen.findByText('Aquisição de botijões de gás');

    expect(screen.queryByText('Encontrar pregão')).not.toBeInTheDocument();
    expect(screen.queryByText('Filtros')).not.toBeInTheDocument();
    expect(screen.queryByText('Sessões em 15 dias')).not.toBeInTheDocument();
    expect(screen.queryByText('Economia em 12 meses')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver pregões em julgamento' })).not.toBeInTheDocument();
    expect(mockedService.getIndicadores).not.toHaveBeenCalled();
  });

  it('permite ver todo o IFRN', async () => {
    renderPage();
    await screen.findByText('Aquisição de botijões de gás');

    fireEvent.click(screen.getByRole('combobox', { name: 'Campus' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Todo o IFRN' }));

    await waitFor(() => expect(mockedService.listPregoes).toHaveBeenLastCalledWith(expect.objectContaining({ unidadeCodigo: null })));
  });

  it('mostra o resultado por item e o que saiu do pregao', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('Aquisição de botijões de gás'));

    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('Pregão 90003/2026')).toBeInTheDocument();
    expect(within(sheet).queryByText(/Economia nos itens com vencedor/i)).not.toBeInTheDocument();
    expect(mockedService.getDetalhe).toHaveBeenCalledWith('10877412000168-1-000077/2026');
    expect(await within(sheet).findByText('ZONA OESTE COMERCIO LTDA')).toBeInTheDocument();
    expect(within(sheet).getByText('Ata 00002/2026')).toBeInTheDocument();
    expect(within(sheet).getByRole('link', { name: 'Ver saldo' })).toHaveAttribute('href', '/atas-registro-precos?ata=158366-00002%2F2026');
  });

  it('gera as minutas de ata do pregão SRP homologado e baixa o arquivo', async () => {
    const blob = new Blob(['docx']);
    vi.mocked(gerarMinutasAtaDoPregao).mockResolvedValue({
      nomeArquivo: 'Minuta_ARP_00003-2026_Pregao_90003-2026_ZONA.docx',
      blob,
      minutas: [{ fornecedor: 'ZONA OESTE COMERCIO LTDA', numeroAta: '00003/2026', total: 4992, itens: 1, comCadastro: true }],
    });
    renderPage();
    fireEvent.click(await screen.findByText('Aquisição de botijões de gás'));
    const sheet = await screen.findByRole('dialog');
    fireEvent.click(await within(sheet).findByRole('button', { name: /^Minutas de ata$/i }));
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalledWith(blob, 'Minuta_ARP_00003-2026_Pregao_90003-2026_ZONA.docx'));
    expect(vi.mocked(gerarMinutasAtaDoPregao).mock.calls[0][0].numeroControlePncp).toBe('10877412000168-1-000077/2026');
  });

  it('gera a minuta de contrato pelo modelo escolhido, abre o editor e baixa o .docx', async () => {
    const { MINUTA_CONTRATO_PADRAO } = await import('@/lib/minutaContrato');
    const meuModelo = { id: 'm1', nome: 'Meu contrato', texto: 'Contrato com {contratada}', suapModeloId: '1234567' };
    vi.mocked(listarModelosMinutaContrato).mockResolvedValue([meuModelo, MINUTA_CONTRATO_PADRAO]);
    vi.mocked(gerarMinutaContratoHtml).mockImplementation(async (pregao, fornecedor) => ({
      html: '<p>Contrato com ZONA OESTE COMERCIO LTDA [Número do contrato]</p>',
      dados: { pregao: { numeroControlePncp: pregao.numeroControlePncp, numeroCompra: '90003', anoCompra: 2026, processo: null, objeto: null, uasgCodigo: '158366', campusNome: 'Campus Currais Novos', cidade: 'Currais Novos/RN' }, fornecedor },
      comCadastro: true,
    }));
    renderPage();
    fireEvent.click(await screen.findByText('Aquisição de botijões de gás'));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).queryByText(/Gera o texto a partir de um modelo/)).not.toBeInTheDocument();
    expect(within(sheet).queryByLabelText('Fornecedor da minuta de contrato')).not.toBeInTheDocument();
    fireEvent.click(await within(sheet).findByRole('button', { name: /^Minuta de contrato$/i }));
    // A escolha de fornecedor e modelo vem na janela seguinte, com o CNPJ do campus (sem endereço).
    const escolha = await screen.findByRole('dialog', { name: 'Minuta de contrato' });
    expect(await within(escolha).findByText(/CNPJ 10\.877\.412\/0011-30/)).toBeInTheDocument();
    expect(within(escolha).getByRole('checkbox', { name: /ZONA OESTE COMERCIO LTDA/ })).toBeChecked();
    const botao = within(escolha).getByRole('button', { name: /^Gerar$/ });
    await waitFor(() => expect(botao).not.toBeDisabled());
    fireEvent.click(botao);
    await waitFor(() => expect(gerarMinutaContratoHtml).toHaveBeenCalled());
    const [, fornecedor, modelo] = vi.mocked(gerarMinutaContratoHtml).mock.calls[0];
    expect(fornecedor.nome).toBe('ZONA OESTE COMERCIO LTDA');
    expect(modelo).toEqual(meuModelo);
    expect(await screen.findByTestId('editor-minuta')).toHaveTextContent('Contrato com ZONA OESTE COMERCIO LTDA');
    fireEvent.click(screen.getByRole('button', { name: /Baixar .docx/i }));
    expect(baixarArquivo).toHaveBeenCalledWith(expect.any(Blob), 'Minuta_Contrato_Pregao_90003-2026_ZONA_OESTE_COMERCIO_LTDA.docx');

    // Criar no SUAP: clona o documento modelo do próprio modelo de minuta, com assunto e texto.
    expect(screen.getByLabelText('Documento modelo no SUAP (ID)')).toHaveValue('1234567');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    fireEvent.click(screen.getByRole('button', { name: /Criar no SUAP/i }));
    const url = String(open.mock.calls[0][0]);
    expect(url).toContain('/documento_eletronico/clonar_documento/1234567/#siagesClone=');
    const payload = JSON.parse(new URLSearchParams(url.split('#')[1]).get('siagesClone') ?? '{}');
    expect(payload).toMatchObject({ documentType: 'contrato', subject: 'Minuta de Contrato - Pregão 90003/2026 - ZONA OESTE COMERCIO LTDA' });
    expect(payload.contentHtml).toContain('Contrato com ZONA OESTE COMERCIO LTDA');
    open.mockRestore();
  });

  it('escolhe o modelo da AGU e as alternativas pelos seletores do tipo de contratação', async () => {
    const { modelosAguMinutaContrato } = await vi.importActual<typeof import('@/services/minutasContrato')>('@/services/minutasContrato');
    const { MINUTA_CONTRATO_PADRAO } = await import('@/lib/minutaContrato');
    vi.mocked(listarModelosMinutaContrato).mockResolvedValue([...(await modelosAguMinutaContrato()), MINUTA_CONTRATO_PADRAO]);
    vi.mocked(gerarMinutaContratoHtml).mockImplementation(async (pregao, fornecedor) => ({
      html: '<p>Contrato</p>',
      dados: { pregao: { numeroControlePncp: pregao.numeroControlePncp, numeroCompra: '90003', anoCompra: 2026, processo: null, objeto: null, uasgCodigo: '158366', campusNome: 'Campus Currais Novos', cidade: 'Currais Novos/RN' }, fornecedor },
      comCadastro: true,
    }));
    renderPage();
    fireEvent.click(await screen.findByText('Aquisição de botijões de gás'));
    const sheet = await screen.findByRole('dialog');
    fireEvent.click(await within(sheet).findByRole('button', { name: /^Minuta de contrato$/i }));
    const escolha = await screen.findByRole('dialog', { name: 'Minuta de contrato' });
    // Itens de material: começa em Aquisição, escopo, valor total.
    expect(await within(escolha).findByRole('radio', { name: 'Aquisição' })).toBeChecked();
    expect(within(escolha).getByRole('radio', { name: 'Aquisição em geral (escopo)' })).toBeChecked();
    expect(within(escolha).getByRole('radio', { name: 'Valor total' })).toBeChecked();
    fireEvent.click(within(escolha).getByRole('radio', { name: 'Com garantia' }));
    fireEvent.click(within(escolha).getByRole('radio', { name: 'Serviço' }));
    fireEvent.click(within(escolha).getByRole('radio', { name: 'Com dedicação exclusiva' }));
    expect(within(escolha).queryByRole('radio', { name: 'Contínuo' })).not.toBeInTheDocument();
    fireEvent.click(within(escolha).getByRole('radio', { name: '25 ou mais' }));
    fireEvent.click(within(escolha).getByRole('button', { name: /^Gerar$/ }));
    await waitFor(() => expect(gerarMinutaContratoHtml).toHaveBeenCalled());
    const [, , modelo, opcoes] = vi.mocked(gerarMinutaContratoHtml).mock.calls[0];
    expect(modelo.id).toBe('agu-servicos-com-mao-de-obra');
    expect(opcoes).toMatchObject({ natureza: 'continuo', preco: 'mensal', garantia: 'com', postos: '25-ou-mais', vigilancia: 'nao' });
  });

  it('gera uma minuta de contrato para cada fornecedor marcado na lista', async () => {
    const { MINUTA_CONTRATO_PADRAO } = await import('@/lib/minutaContrato');
    vi.mocked(listarModelosMinutaContrato).mockResolvedValue([MINUTA_CONTRATO_PADRAO]);
    const detalhe = await mockedService.getDetalhe('');
    const item = detalhe.itens[0];
    const resultado = (ni: string, nome: string) => ({ ...item.resultados[0], fornecedorNi: ni, fornecedorNome: nome });
    mockedService.getDetalhe.mockResolvedValue({
      ...detalhe,
      itens: [
        item,
        { ...item, numeroItem: 2, resultados: [resultado('11222333000181', 'ALFA GAS LTDA')] },
        { ...item, numeroItem: 3, resultados: [resultado('44555666000199', 'BETA DISTRIBUIDORA LTDA')] },
      ],
    });
    vi.mocked(gerarMinutaContratoHtml).mockImplementation(async (pregao, fornecedor) => ({
      html: `<p>Contrato com ${fornecedor.nome}</p>`,
      dados: { pregao: { numeroControlePncp: pregao.numeroControlePncp, numeroCompra: '90003', anoCompra: 2026, processo: null, objeto: null, uasgCodigo: '158366', campusNome: 'Campus Currais Novos', cidade: 'Currais Novos/RN' }, fornecedor },
      comCadastro: true,
    }));
    renderPage();
    fireEvent.click(await screen.findByText('Aquisição de botijões de gás'));
    const sheet = await screen.findByRole('dialog');
    fireEvent.click(await within(sheet).findByRole('button', { name: /^Minuta de contrato$/i }));
    const escolha = await screen.findByRole('dialog', { name: 'Minuta de contrato' });
    const checkboxes = within(escolha).getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(3);
    checkboxes.forEach((c) => expect(c).toBeChecked());
    fireEvent.click(within(escolha).getByRole('checkbox', { name: /ALFA GAS LTDA/ }));
    const botao = within(escolha).getByRole('button', { name: 'Gerar 2 minutas' });
    await waitFor(() => expect(botao).not.toBeDisabled());
    fireEvent.click(botao);
    await waitFor(() => expect(gerarMinutaContratoHtml).toHaveBeenCalledTimes(2));
    expect(vi.mocked(gerarMinutaContratoHtml).mock.calls.map((c) => c[1].nome).sort()).toEqual(['BETA DISTRIBUIDORA LTDA', 'ZONA OESTE COMERCIO LTDA']);
    const abas = await screen.findAllByRole('tab');
    expect(abas).toHaveLength(2);
    const editor = await screen.findByTestId('editor-minuta');
    const primeiro = editor.textContent;
    fireEvent.click(abas[1]);
    await waitFor(() => expect(screen.getByTestId('editor-minuta').textContent).not.toBe(primeiro));
    fireEvent.click(screen.getByRole('button', { name: /Baixar todas/i }));
    expect(baixarArquivo).toHaveBeenCalledTimes(2);
  });

  it('pelo link, o painel já abre carregando, sem esperar a pesquisa da lista', async () => {
    let entregar: (row: typeof pregaoHomologado) => void = () => {};
    mockedService.listPregoes.mockReturnValue(new Promise(() => {}));
    mockedService.getPregao.mockReturnValue(new Promise((resolve) => { entregar = resolve; }));
    window.history.pushState({}, '', '/licitacoes-pregoes?pncp=10877412000168-1-000077/2026');
    try {
      renderPage();
      expect(within(screen.getByRole('dialog')).getByText('Carregando o pregão...')).toBeInTheDocument();
      entregar(pregaoHomologado);
      expect(await screen.findByText('Pregão 90003/2026')).toBeInTheDocument();
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it('abre direto o pregão de origem quando vem do contrato (?pncp=)', async () => {
    mockedService.getPregao.mockResolvedValue(pregaoHomologado);
    window.history.pushState({}, '', '/licitacoes-pregoes?pncp=10877412000168-1-000077/2026');
    try {
      renderPage();
      await waitFor(() => expect(mockedService.listPregoes).toHaveBeenCalledWith(
        expect.objectContaining({ search: '10877412000168-1-000077/2026', unidadeCodigo: null }),
      ));
      await waitFor(() => expect(mockedService.getDetalhe).toHaveBeenCalled());
      expect(await screen.findByText('Pregão 90003/2026')).toBeInTheDocument();
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it('abre o pregão de outro órgão na mesma tela, sem as minutas do IFRN', async () => {
    mockedService.getPregao.mockResolvedValue(
      { ...pregaoHomologado, numeroControlePncp: '05792645000128-1-000067/2026', numeroCompra: '131', uasgCodigo: '070008', uasgNome: 'TRE-RN' },
    );
    mockedService.getExecucao.mockResolvedValue({ fonte: '', sincronizadoEm: null, empenhado: 0, liquidado: 0, pago: 0, aEmpenhar: null, empenhos: [] });
    window.history.pushState({}, '', '/licitacoes-pregoes?pncp=05792645000128-1-000067/2026');
    try {
      renderPage();
      const dialog = await screen.findByRole('dialog');
      expect(await within(dialog).findByText('Pregão 131/2026')).toBeInTheDocument();
      expect(within(dialog).getByText('TRE-RN · UASG 070008')).toBeInTheDocument();
      expect(await within(dialog).findByText('Empenhado')).toBeInTheDocument();
      expect(within(dialog).queryByText('A empenhar')).not.toBeInTheDocument();
      expect(await within(dialog).findByText(/Resultado por item/)).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: /Minuta/ })).not.toBeInTheDocument();
    } finally {
      window.history.pushState({}, '', '/');
    }
  });
});
