import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

import ContratacoesDiretas from '@/pages/ContratacoesDiretas';
import { contratacoes14133Service } from '@/services/contratacoes14133';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    userCampus: { codigo: '158366', nome: 'Currais Novos' },
    userOrg: { id: 'org-1', slug: 'ifrn-cn' },
  }),
}));

vi.mock('@/services/contratacoes14133', () => ({
  contratacoes14133Service: {
    listar: vi.fn(),
    getFracionamento: vi.fn(),
    getItensCompra: vi.fn(),
    getDossieFornecedor: vi.fn(),
  },
}));

const mockedService = vi.mocked(contratacoes14133Service);

function renderPage(initialEntry = '/contratacoes-diretas') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ContratacoesDiretas />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ContratacoesDiretas page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lista dispensas e inexigibilidades, abre o drawer com itens e navega para o dossie do fornecedor', async () => {
    mockedService.listar.mockResolvedValue({
      ano: 2026,
      dataInicial: '2026-01-01',
      dataFinal: '2026-12-31',
      modalidades: [8, 9],
      totalRegistros: 1,
      contratacoes: [
        {
          key: '10877412000168-1-000010/2026',
          idCompra: '15836606000102026',
          numeroControlePncp: '10877412000168-1-000010/2026',
          anoCompra: 2026,
          sequencialCompra: 10,
          numeroCompra: '10',
          processo: '23057.000123/2026-11',
          objetoCompra: 'Aquisição emergencial de peças para subestação',
          modalidadeId: 8,
          modalidadeNome: 'Dispensa de Licitação',
          modoDisputaNome: 'Dispensa Com Disputa',
          situacaoCompraNome: 'Divulgada no PNCP',
          amparoLegalCodigo: 19,
          amparoLegalNome: 'Lei 14.133/2021, Art. 75, II',
          amparoLegalDescricao: 'Outros serviços e compras',
          enquadramentoArt75: 'inciso-ii',
          orgaoCnpj: '10877412000168',
          orgaoRazaoSocial: 'IFRN',
          uasgCodigo: '158366',
          uasgNome: 'Currais Novos',
          ufSigla: 'RN',
          municipioNome: 'Currais Novos',
          valorTotalEstimado: 18500,
          valorTotalHomologado: 15200,
          srp: false,
          contratacaoExcluida: false,
          dataPublicacaoPncp: '2026-04-10T10:00:00Z',
          dataAberturaProposta: null,
          dataEncerramentoProposta: null,
          dataAtualizacaoPncp: null,
          linkSistemaOrigem: null,
        },
      ],
    });

    mockedService.getItensCompra.mockResolvedValue({
      itens: [
        {
          key: 'item-1',
          idCompra: '15836606000102026',
          idCompraItem: 'item-1',
          numeroControlePncp: '10877412000168-1-000010/2026',
          numeroItem: 1,
          codItemCatalogo: '445566',
          descricaoResumida: 'Chave seccionadora 15kV',
          materialOuServico: 'M',
          materialOuServicoNome: 'Material',
          codigoGrupo: '59',
          nomeGrupo: 'Componentes Elétricos',
          codigoClasse: '5925',
          nomeClasse: 'Disjuntores',
          codigoPdm: '8821',
          nomePdm: 'CHAVE SECCIONADORA',
          codigoNcm: null,
          unidadeMedida: 'UN',
          quantidade: 2,
          valorUnitarioEstimado: 9250,
          valorTotalEstimado: 18500,
          valorUnitarioResultado: 7600,
          valorTotalResultado: 15200,
          situacaoItemNome: 'Homologado',
          temResultado: true,
          tipoBeneficioNome: 'Exclusivo ME/EPP',
          uasgCodigo: '158366',
          orgaoCnpj: '10877412000168',
          dataInclusaoPncp: '2026-04-10',
        },
      ],
      resultados: [
        {
          key: 'res-1',
          idCompra: '15836606000102026',
          idCompraItem: 'item-1',
          numeroControlePncp: '10877412000168-1-000010/2026',
          numeroItem: 1,
          descricaoItem: 'Chave seccionadora 15kV',
          codItemCatalogo: '445566',
          niFornecedor: '12345678000199',
          nomeFornecedor: 'ELETRICA SERIDO LTDA',
          porteFornecedorNome: 'EPP',
          situacaoResultadoNome: 'Informado',
          quantidadeHomologada: 2,
          valorUnitarioHomologado: 7600,
          valorTotalHomologado: 15200,
          aplicacaoBeneficioMeepp: true,
          aplicacaoMargemPreferencia: false,
          aplicacaoCriterioDesempate: false,
          dataResultado: '2026-04-18',
          uasgCodigo: '158366',
          uasgNome: 'Currais Novos',
          orgaoCnpj: '10877412000168',
          orgaoRazaoSocial: 'IFRN',
          ufSigla: 'RN',
        },
      ],
    });

    mockedService.getDossieFornecedor.mockResolvedValue({
      ano: 2026,
      escopo: 'ifrn',
      dossie: {
        niFornecedor: '12345678000199',
        nomeFornecedor: 'ELETRICA SERIDO LTDA',
        porteFornecedorNome: 'EPP',
        totalHomologado: 15200,
        itensVencidosCount: 1,
        comprasDistintasCount: 1,
        orgaosDistintosCount: 1,
        itensComBeneficioMeepp: 1,
        porOrgao: [
          {
            orgaoCnpj: '10877412000168',
            orgaoNome: 'IFRN',
            uasgs: ['158366'],
            itensCount: 1,
            valorTotal: 15200,
          },
        ],
        resultados: [],
      },
      contratosSiages: [
        {
          id: 'ct-1',
          numero: '00005/2026',
          objeto: 'Manutenção de subestação elétrica',
          valorGlobal: 45000,
          vigenciaFim: '2027-04-01',
          situacaoDerivada: true,
          unidadeCodigo: '158366',
          unidadeNomeResumido: 'CURRAIS NOVOS',
        },
      ],
      atasItensSiages: [],
    });

    renderPage();

    const rowText = await screen.findByText(/Aquisição emergencial de peças para subestação/);
    fireEvent.click(rowText);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Lei 14.133\/2021, Art. 75, II/)).toBeInTheDocument();

    const itensTab = within(dialog).getByRole('tab', { name: /Itens & Resultados/i });
    fireEvent.mouseDown(itensTab, { button: 0 });
    fireEvent.click(itensTab);

    expect(await within(dialog).findByText('Chave seccionadora 15kV')).toBeInTheDocument();
    expect(within(dialog).getByText('ELETRICA SERIDO LTDA')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Ver dossiê do fornecedor/i }));

    expect(await screen.findByText('Contrato 00005/2026')).toBeInTheDocument();
    expect(screen.getByText('ELETRICA SERIDO LTDA')).toBeInTheDocument();
  });

  it('nao exibe a aba de Fracionamento Art. 75 devido a ausencia de PDM/Classe nas APIs publicas', async () => {
    mockedService.listar.mockResolvedValue({
      ano: 2026,
      dataInicial: '2026-01-01',
      dataFinal: '2026-12-31',
      modalidades: [8, 9],
      totalRegistros: 0,
      contratacoes: [],
    });

    renderPage('/contratacoes-diretas?aba=fracionamento');

    expect(await screen.findByText(/Nenhuma contratação encontrada/i)).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Fracionamento/i })).not.toBeInTheDocument();
  });
});
