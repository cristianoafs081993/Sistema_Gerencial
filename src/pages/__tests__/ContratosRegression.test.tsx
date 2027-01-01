import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useData } from '@/contexts/DataContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import Contratos from '@/pages/Contratos';
import { contratosApiService } from '@/services/contratosApi';
import { useUserFavorites } from '@/services/userFavorites';
import type { Empenho } from '@/types';

// Os dados abaixo são do exercício de 2026 e a tela fixa o ano atual ao ser importada:
// congela só a data, antes dos imports, para os testes não vencerem na virada do ano.
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15T12:00:00') });
});

vi.mock('@/contexts/DataContext', () => ({
  useData: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isSuperAdmin: false }),
}));

vi.mock('@/services/userFavorites', () => ({
  useUserFavorites: vi.fn(),
}));

vi.mock('@/components/HeaderParts', () => ({
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));


vi.mock('@/services/contratosApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/contratosApi')>();
  return {
    ...actual,
    contratosApiService: {
      getContratosApi: vi.fn(),
      getEmpenhosApi: vi.fn(),
      getHistoricosApi: vi.fn(),
      getLastSyncRun: vi.fn(),
      getContratoApiDetails: vi.fn(),
      getFaturasApi: vi.fn(),
    },
  };
});

const mockedUseData = vi.mocked(useData);
const mockedContratosApiService = vi.mocked(contratosApiService);
const mockedUseUserFavorites = vi.mocked(useUserFavorites);

const renderContratos = () =>
  render(
    <TooltipProvider>
      <Contratos />
    </TooltipProvider>,
  );

const makeEmpenho = (overrides: Partial<Empenho>): Empenho => ({
  id: 'empenho-local-rap',
  numero: '2023NE000777',
  descricao: 'Empenho RAP',
  valor: 1000,
  dimensao: 'Administracao',
  componenteFuncional: 'Contratos',
  origemRecurso: 'Tesouro',
  naturezaDespesa: '339039',
  planoInterno: 'PI',
  valorLiquidado: 0,
  valorPago: 0,
  tipo: 'rap',
  rapInscrito: 100,
  rapALiquidar: 100,
  rapPago: 60,
  saldoRapOficial: 40,
  dataEmpenho: new Date('2023-01-10'),
  status: 'pendente',
  createdAt: new Date('2023-01-10'),
  updatedAt: new Date('2023-01-10'),
  ...overrides,
});

describe('Contratos regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockedUseData.mockReturnValue({
      atividades: [],
      empenhos: [
        makeEmpenho({}),
        makeEmpenho({
          id: 'empenho-local-rap-zerado',
          numero: '2024NE000118',
          descricao: 'Empenho RAP sem saldo',
          valor: 7330.25,
          tipo: 'rap',
          rapInscrito: 7330.25,
          rapALiquidar: 0,
          rapPago: 7330.25,
          saldoRapOficial: 0,
          dataEmpenho: new Date('2024-01-10'),
        }),
      ],
      descentralizacoes: [],
      contratos: [
        {
          id: 'contrato-local-1',
          numero: '62/2018',
          contratada: 'Fornecedor Teste',
          cnpj: '00.000.000/0001-00',
          valor: 201994.8,
          data_inicio: new Date('2023-01-01'),
          data_termino: new Date('2023-12-31'),
          created_at: new Date('2023-01-01'),
          updated_at: new Date('2023-01-01'),
        },
        {
          id: 'contrato-local-2',
          numero: '123/2024',
          contratada: 'Fornecedor sem API',
          cnpj: '11.222.333/0001-44',
          valor: 5000,
          data_inicio: new Date('2024-01-01'),
          data_termino: new Date('2026-12-31'),
          created_at: new Date('2024-01-01'),
          updated_at: new Date('2024-01-01'),
        },
        {
          id: 'contrato-ignorado',
          numero: '00089/2016',
          contratada: 'Caern legado',
          valor: 7000,
          created_at: new Date('2024-01-01'),
          updated_at: new Date('2024-01-01'),
        },
      ],
      contratosEmpenhos: [
        {
          id: 'link-local-api-match',
          contrato_id: 'contrato-local-1',
          empenho_id: 'empenho-local-rap',
          created_at: new Date('2024-01-01'),
        },
        {
          id: 'link-local-1',
          contrato_id: 'contrato-local-2',
          empenho_id: 'empenho-local-rap',
          created_at: new Date('2024-01-01'),
        },
      ],
      creditosDisponiveis: [],
      isLoading: false,
      addAtividade: vi.fn(),
      updateAtividade: vi.fn(),
      deleteAtividade: vi.fn(),
      addEmpenho: vi.fn(),
      updateEmpenho: vi.fn(),
      deleteEmpenho: vi.fn(),
      addDescentralizacao: vi.fn(),
      updateDescentralizacao: vi.fn(),
      deleteDescentralizacao: vi.fn(),
      getResumoOrcamentario: vi.fn(),
      getTotalPlanejado: vi.fn(),
      getTotalEmpenhado: vi.fn(),
      getTotalDescentralizado: vi.fn(),
      getADescentralizar: vi.fn(),
      getSaldoTotal: vi.fn(),
      refreshData: vi.fn(),
    });

    mockedContratosApiService.getContratosApi.mockResolvedValue([
      {
        id: 'contrato-api-1',
        api_contrato_id: 22024,
        numero: '00062/2018',
        fornecedor_nome: 'Fornecedor Teste',
        unidade_codigo: '158366',
        unidade_nome: 'INST.FED. DO RN/CAMPUS CURRAIS NOVOS',
        unidade_origem_codigo: '158155',
        unidade_origem_nome: 'INST.FED.DE EDUC.,CIENC.E TEC.DO RN',
        objeto: 'Objeto',
        processo: '23000.000000/2023-00',
        vigencia_inicio: '2023-01-01',
        vigencia_fim: '2023-12-31',
        valor_global: 201994.8,
        valor_acumulado: 250000,
        situacao: true,
        situacao_derivada: true,
        vigencia_inicio_derivada: '2024-09-02',
        vigencia_fim_derivada: '2026-09-02',
        updated_at: '2026-04-14T00:00:00Z',
      },
    ]);
    mockedContratosApiService.getEmpenhosApi.mockResolvedValue([
      {
        id: 'api-empenho-1',
        contrato_api_id: 'contrato-api-1',
        api_empenho_id: 12819022,
        numero: '2024NE000319',
        unidade_gestora: '158366',
        gestao: '26435',
        data_emissao: '2024-12-19',
        credor: 'Fornecedor Teste',
        fonte_recurso: '1000000000',
        plano_interno: 'PI123',
        natureza_despesa: '339039',
        valor_empenhado: 11732.4,
        valor_a_liquidar: 9033.11,
        valor_liquidado: 1000,
        valor_pago: 2699.29,
        rp_inscrito: 9033.11,
        rp_a_pagar: 8500,
      },
      {
        id: 'api-empenho-2024-local-zerado',
        contrato_api_id: 'contrato-api-1',
        api_empenho_id: 118,
        numero: '158366264352024NE000118',
        unidade_gestora: '158366',
        gestao: '26435',
        data_emissao: '2024-02-01',
        credor: 'Fornecedor Teste',
        fonte_recurso: '1000000000',
        plano_interno: 'PI123',
        natureza_despesa: '339039',
        valor_empenhado: 0,
        valor_a_liquidar: 7330.25,
        valor_liquidado: 0,
        valor_pago: 0,
        rp_inscrito: 0,
        rp_a_pagar: 0,
      },
      {
        id: 'api-empenho-2023-rap',
        contrato_api_id: 'contrato-api-1',
        api_empenho_id: 10552178,
        numero: '2023NE000050',
        unidade_gestora: '158366',
        gestao: '26435',
        data_emissao: '2023-05-30',
        credor: 'Fornecedor Teste',
        fonte_recurso: '1000000000',
        plano_interno: 'L20RLP01MAN',
        natureza_despesa: '339039',
        valor_empenhado: 36782.64,
        valor_a_liquidar: 21360.64,
        valor_liquidado: 0,
        valor_pago: 15422,
        rp_inscrito: 21360.64,
        rp_a_pagar: null,
        raw_data: {
          rpinscrito: '21.360,64',
          rpaliquidar: '0,00',
          rpliquidado: '0,00',
          rppago: '21.360,64',
        },
      },
      {
        id: 'api-empenho-antigo-rp-a-pagar-zero',
        contrato_api_id: 'contrato-api-1',
        api_empenho_id: 118999,
        numero: '2024NE000999',
        unidade_gestora: '158366',
        gestao: '26435',
        data_emissao: '2024-02-01',
        credor: 'Fornecedor Teste',
        fonte_recurso: '1000000000',
        plano_interno: 'PI123',
        natureza_despesa: '339039',
        valor_empenhado: 999,
        valor_a_liquidar: 999,
        valor_liquidado: 0,
        valor_pago: 0,
        rp_inscrito: 0,
        rp_a_pagar: 0,
      },
      {
        id: 'api-empenho-2026',
        contrato_api_id: 'contrato-api-1',
        api_empenho_id: 14504001,
        numero: '2026NE000027',
        unidade_gestora: '158366',
        gestao: '26435',
        data_emissao: '2026-04-17',
        credor: 'Fornecedor Teste',
        fonte_recurso: '1000000000',
        plano_interno: 'L20RLP01ADN',
        natureza_despesa: '339040',
        valor_empenhado: 18000,
        valor_a_liquidar: 15729,
        valor_liquidado: 2271,
        valor_pago: 0,
        rp_inscrito: 0,
        rp_a_pagar: 0,
      },
      {
        id: 'api-empenho-fora-campus',
        contrato_api_id: 'contrato-api-1',
        api_empenho_id: 14504999,
        numero: '2026NE999999',
        unidade_gestora: '158155',
        gestao: '26435',
        data_emissao: '2026-04-17',
        credor: 'Fornecedor Teste',
        fonte_recurso: '1000000000',
        plano_interno: 'L20RLP01ADN',
        natureza_despesa: '339040',
        valor_empenhado: 999999,
        valor_a_liquidar: 999999,
        valor_liquidado: 0,
        valor_pago: 0,
        rp_inscrito: 0,
        rp_a_pagar: 0,
      },
    ]);
    mockedContratosApiService.getHistoricosApi.mockResolvedValue([
      {
        id: 'historico-lista-1',
        contrato_api_id: 'contrato-api-1',
        api_historico_id: 314882,
        numero: '00153/2024',
        tipo: 'Contrato',
        qualificacao_termo: [],
        observacao: 'Assinatura inicial',
        ug: '158366',
        codigo_unidade_origem: '158155',
        nome_unidade_origem: 'INST.FED.DE EDUC.,CIENC.E TEC.DO RN',
        data_assinatura: '2024-08-26',
        data_publicacao: '2024-08-27',
        vigencia_inicio: '2024-09-02',
        vigencia_fim: '2026-09-02',
        valor_inicial: 1528056,
        valor_global: 1528056,
        num_parcelas: 24,
        valor_parcela: 63669,
        novo_valor_global: 0,
        novo_num_parcelas: null,
        novo_valor_parcela: 0,
        data_inicio_novo_valor: null,
        retroativo: 'Nao',
        retroativo_valor: 0,
        situacao_contrato: 'Ativo',
      },
    ]);
    mockedContratosApiService.getFaturasApi.mockResolvedValue([]);
    mockedContratosApiService.getLastSyncRun.mockResolvedValue(null);
    mockedContratosApiService.getContratoApiDetails.mockResolvedValue({
      historico: [
        {
          id: 'historico-1',
          contrato_api_id: 'contrato-api-1',
          api_historico_id: 314882,
          numero: '00158/2021',
          tipo: 'Contrato',
          qualificacao_termo: [],
          observacao: 'Assinatura inicial',
          ug: '158366',
          codigo_unidade_origem: '158155',
          nome_unidade_origem: 'INST.FED.DE EDUC.,CIENC.E TEC.DO RN',
          data_assinatura: '2021-12-10',
          data_publicacao: '2021-12-11',
          vigencia_inicio: '2021-12-10',
          vigencia_fim: '2022-12-10',
          valor_inicial: 108000,
          valor_global: 108000,
          num_parcelas: 12,
          valor_parcela: 9000,
          novo_valor_global: 0,
          novo_num_parcelas: null,
          novo_valor_parcela: 0,
          data_inicio_novo_valor: null,
          retroativo: 'Nao',
          retroativo_valor: 0,
          situacao_contrato: 'Ativo',
        },
      ],
      empenhos: [],
      itens: [
        {
          id: 'item-1',
          contrato_api_id: 'contrato-api-1',
          api_item_id: 325154,
          catmatseritem_id: 'PRESTACAO DE SERVICOS DE APOIO ADMINISTRATIVO',
          descricao_complementar: null,
          quantidade: 1,
          valor_unitario: 16832.9,
          valor_total: 201994.8,
          numero_item_compra: '00008',
        },
      ],
      faturas: [
        {
          id: 'fatura-1',
          contrato_api_id: 'contrato-api-1',
          api_fatura_id: 188319,
          numero_instrumento_cobranca: '48161',
          situacao: 'Pago',
          valor_bruto: 12368.06,
          valor_liquido: 12368.06,
          data_emissao: '2023-05-08',
          data_pagamento: null,
        },
        {
          id: 'fatura-sem-item',
          contrato_api_id: 'contrato-api-1',
          api_fatura_id: 188320,
          numero_instrumento_cobranca: '48162',
          situacao: 'Em analise',
          valor_bruto: 500,
          valor_liquido: 500,
          data_emissao: '2023-06-08',
          data_pagamento: null,
        },
      ],
      faturaItens: [
        {
          id: 'fatura-item-1',
          contrato_api_id: 'contrato-api-1',
          contrato_api_fatura_id: 'fatura-1',
          contrato_api_item_id: 'item-1',
          api_item_id: 325154,
          quantidade_faturado: 1,
          valor_unitario_faturado: 12368.06,
          valor_total_faturado: 12368.06,
        },
      ],
      faturaEmpenhos: [],
    });

    mockedUseUserFavorites.mockReturnValue({
      favorites: [],
      favoriteIdsByType: {
        empenho: new Set(),
        contrato: new Set(),
      },
      isLoading: false,
      isPending: false,
      isFavorite: () => false,
      toggleFavorite: vi.fn(),
    });
  });

  it('usa a lista sincronizada da API, busca nela e mantem legado ignorado fora da tela', async () => {
    renderContratos();

    expect(await screen.findByText('62/2018')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('123/2024')).not.toBeInTheDocument();
      expect(screen.queryByText('00089/2016')).not.toBeInTheDocument();
    });
    expect(screen.getAllByRole('button', { name: /Detalhes/i })).toHaveLength(1);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Fornecedor Teste' } });
    expect(screen.getByText('Fornecedor Teste')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Fornecedor sem API' } });
    expect(screen.getByText('Nenhum contrato encontrado.')).toBeInTheDocument();
  });

  it('usa empenhado original da API e soma saldo RAP local com saldo de empenhos API', async () => {
    renderContratos();

    expect((await screen.findAllByText('R$ 1.528.056,00')).length).toBeGreaterThan(0);
    expect(screen.queryByText('R$ 250.000,00')).not.toBeInTheDocument();
    expect((await screen.findAllByText(/R\$ 67\.514,04/)).length).toBeGreaterThan(0);
    expect(screen.queryByText('4.4%')).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Saldo a liquidar/ })).toBeInTheDocument();
    // A lista mostra as NEs do contrato como atalhos, as mais recentes primeiro.
    expect(screen.getByLabelText('Empenhos do contrato 62/2018').firstElementChild).toHaveTextContent('2026NE000027');
    fireEvent.click(screen.getByRole('button', { name: /Ver detalhes do contrato/i }));
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /^Empenhos/ }), { button: 0, ctrlKey: false });
    const table = await screen.findByRole('table', { name: 'Empenhos do campus' });
    fireEvent.click(screen.getByRole('button', { name: /Mostrar \d+ empenhos? de RAP zerados?/ }));
    // Exercício primeiro, depois restos a pagar; cada grupo em ordem de NE, com linha de total no fim.
    expect(within(table).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell')[0].textContent)).toEqual([
      'Exercício', '2026NE000027',
      'Restos a pagar', '2023NE000050', '2023NE000777', '158366264352024NE000118', '2024NE000319', '2024NE000999',
      'Total',
    ]);
    expect(within(table).queryByText('2026NE999999')).not.toBeInTheDocument();
    expect(within(table).getByText('R$ 40,00')).toBeInTheDocument();
    expect(screen.getAllByText('R$ 24.269,00').length).toBeGreaterThan(0);
  });

  it('faz o saldo SIAFI local prevalecer quando a API traz o mesmo empenho com prefixo completo', async () => {
    renderContratos();
    fireEvent.click(await screen.findByRole('button', { name: /Ver detalhes do contrato/i }));
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /^Empenhos/ }), { button: 0, ctrlKey: false });
    const table = await screen.findByRole('table', { name: 'Empenhos do campus' });
    const row = within(table).getByText('158366264352024NE000118').closest('tr')!;
    expect(within(row).getAllByRole('cell').slice(-1)[0]).toHaveTextContent('R$ 0,00');
    expect(within(row).getAllByRole('cell')[1]).toHaveTextContent('R$ 7.330,25');
  });

  it('mostra RAP antigo da API com saldo e liquidado de restos em vez de saldo de exercicio', async () => {
    renderContratos();
    fireEvent.click(await screen.findByRole('button', { name: /Ver detalhes do contrato/i }));
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /^Empenhos/ }), { button: 0, ctrlKey: false });
    const table = await screen.findByRole('table', { name: 'Empenhos do campus' });
    const row = within(table).getByText('2023NE000050').closest('tr')!;
    const rows = within(table).getAllByRole('row');
    expect(rows.indexOf(row as HTMLTableRowElement)).toBeGreaterThan(rows.findIndex((r) => r.textContent === 'Restos a pagar'));
    const cells = within(row).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('R$ 21.360,64');
    expect(cells[2]).toHaveTextContent('R$ 21.360,64');
    expect(cells[4]).toHaveTextContent('R$ 0,00');
  });

  it('nao usa valor a liquidar da API como saldo quando empenho antigo tem rp a pagar zero', async () => {
    renderContratos();
    fireEvent.click(await screen.findByRole('button', { name: /Ver detalhes do contrato/i }));
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /^Empenhos/ }), { button: 0, ctrlKey: false });
    const table = await screen.findByRole('table', { name: 'Empenhos do campus' });
    fireEvent.click(screen.getByRole('button', { name: /Mostrar \d+ empenhos? de RAP zerados?/ }));
    const row = within(table).getByText('2024NE000999').closest('tr')!;
    expect(within(row).getAllByRole('cell').slice(-1)[0]).toHaveTextContent('R$ 0,00');
    expect(within(row).queryByText('R$ 999,00')).not.toBeInTheDocument();
    expect(screen.getAllByText('R$ 24.269,00').length).toBeGreaterThan(0);
  });

  it('abre página com abas de histórico, itens e faturas mantendo grupo sem item', async () => {
    renderContratos();
    fireEvent.click(await screen.findByRole('button', { name: /Ver detalhes do contrato/i }));
    await waitFor(() => expect(mockedContratosApiService.getContratoApiDetails).toHaveBeenCalledWith('contrato-api-1', '158366'));
    expect(await screen.findByRole('heading', { name: /Contrato 00062\/2018/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Itens/i })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Itens do contrato' })).getAllByText('PRESTACAO DE SERVICOS DE APOIO ADMINISTRATIVO').length).toBeGreaterThan(0);
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Termos/ }), { button: 0, ctrlKey: false });
    expect(screen.getByRole('region', { name: 'Histórico do contrato' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Histórico do contrato/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'UG' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Retroativo' })).not.toBeInTheDocument();
    expect(screen.getByText(/Assinatura - 00158\/2021/i)).toBeVisible();
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Faturas/ }), { button: 0, ctrlKey: false });
    screen.getAllByRole('button', { name: /Expandir fatura/i }).forEach((toggle) => fireEvent.click(toggle));
    expect(screen.queryByText(/Sem item vinculado/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Gestão e fiscalização' })).not.toBeInTheDocument();
    expect(screen.getByText('48162')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Documentação IMR/ })).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Documentos/ }), { button: 0, ctrlKey: false });
    expect(await screen.findByRole('region', { name: 'Documentação IMR' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Documentos e Anexos Oficiais' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Ocorrências e despesas' })).not.toBeInTheDocument();
  });

  it('mantém as faturas colapsadas por padrão e expande os detalhes ao clicar', async () => {
    renderContratos();

    fireEvent.click(await screen.findByRole('button', { name: /Ver detalhes do contrato/i }));
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /^Faturas/ }), { button: 0, ctrlKey: false });
    const toggle = screen.getAllByRole('button', { name: /Expandir fatura/i })[0];
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Emissão')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByText('Emissão').length).toBeGreaterThan(0);
  });

  it('organiza o detalhe em abas Resumo, Empenhos, Itens, Faturas, Termos e Documentos', async () => {
    renderContratos();

    fireEvent.click(await screen.findByRole('button', { name: /Ver detalhes do contrato/i }));
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent?.replace(/\d+$/, ''))).toEqual([
      'Resumo', 'Empenhos', 'Faturas', 'Termos', 'Documentos',
    ]);
    // Resumo sem cards: uma barra de execução (pago, liquidado a pagar, saldo a liquidar).
    const execucao = screen.getByRole('region', { name: 'Execução no campus' });
    expect(within(execucao).getByRole('img', { name: /Pago .*Liquidado a pagar .*Saldo a liquidar/ })).toBeInTheDocument();
    expect(screen.queryByText(/Última sincronização Comprasnet/)).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Empenhos do campus' })).not.toBeInTheDocument();
  });

  it('preserva busca e favoritos ao retornar do detalhe', async () => {
    mockedUseUserFavorites().favoriteIdsByType.contrato.add('contrato-local-1');
    renderContratos();
    await screen.findByText('Fornecedor Teste');
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar contratos' }), { target: { value: 'Fornecedor Teste' } });
    fireEvent.click(screen.getByRole('button', { name: /Favoritos/ }));
    fireEvent.click(screen.getByRole('button', { name: /Ver detalhes do contrato/i }));
    // Sem trilha "Contratos › número" no topo: a volta é a seta ao lado do título.
    const voltar = await screen.findByRole('button', { name: 'Voltar aos contratos' });
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument();
    fireEvent.click(voltar);
    expect(screen.getByRole('textbox', { name: 'Buscar contratos' })).toHaveValue('Fornecedor Teste');
    expect(screen.getByText('Apenas Favoritos')).toBeVisible();
  });

  it('distingue falha de consulta de um contrato sem itens e permite tentar novamente', async () => {
    mockedContratosApiService.getContratoApiDetails.mockRejectedValueOnce(new Error('offline'));
    renderContratos();
    fireEvent.click(await screen.findByRole('button', { name: /Ver detalhes do contrato/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /^Empenhos/ }), { button: 0, ctrlKey: false });
    expect(await screen.findByRole('table', { name: 'Empenhos do campus' })).toBeVisible();
  });

  it('busca pelo objeto do contrato e aplica os novos filtros operacionais', async () => {
    const contratos = await mockedContratosApiService.getContratosApi();
    const details = await mockedContratosApiService.getContratoApiDetails('contrato-api-1');
    mockedContratosApiService.getFaturasApi.mockResolvedValueOnce(details.faturas.map(f => ({ ...f, situacao: 'Em ateste' })));
    const date = new Date();
    date.setDate(date.getDate() + 45);
    mockedContratosApiService.getContratosApi.mockResolvedValueOnce(contratos.map(c => ({ ...c, objeto: 'Manutenção dos elevadores', vigencia_fim_derivada: date.toISOString().slice(0, 10), situacao_derivada: true })));
    renderContratos();
    await screen.findByText('Fornecedor Teste');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'elevadores' } });
    expect(screen.getByText('Fornecedor Teste')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /^A vencer em 90 dias/ }));
    expect(screen.getByText('Fornecedor Teste')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /^Com faturas pendentes/ }));
    expect(screen.getByText('Fornecedor Teste')).toBeVisible();
    expect(screen.queryByText('Invoice Aberta')).not.toBeInTheDocument();
  });

  it('mostra fatura pendente só no badge, sem barra lateral de destaque', async () => {
    const details = await mockedContratosApiService.getContratoApiDetails('contrato-api-1');
    mockedContratosApiService.getFaturasApi.mockResolvedValueOnce(details.faturas.map(f => ({ ...f, situacao: 'Em ateste' })));
    const { container } = renderContratos();
    expect((await screen.findAllByText(/fatura(s)? pendente/)).length).toBeGreaterThan(0);
    expect(container.querySelector('.border-l-warning')).toBeNull();
    expect(container.querySelector('.border-l-4')).toBeNull();
  });

  it('não avisa na lista quando o contrato vigente está sem empenho no ano', async () => {
    const [contrato] = await mockedContratosApiService.getContratosApi();
    mockedContratosApiService.getContratosApi.mockResolvedValueOnce([
      { ...contrato, id: 'contrato-sem-ne', vigencia_fim_derivada: '2027-05-31', situacao_derivada: true },
    ]);
    renderContratos();
    expect((await screen.findAllByText(/^Vence em \d+ dia/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/sem empenho em/i)).not.toBeInTheDocument();
  });

  it('não lista nem conta empenho cadastrado como contrato', async () => {
    const [contrato] = await mockedContratosApiService.getContratosApi();
    const vigente = { ...contrato, vigencia_fim_derivada: '2027-05-31', situacao_derivada: true };
    mockedContratosApiService.getContratosApi.mockResolvedValueOnce([
      { ...vigente, id: 'contrato-real', numero: '00349/2024' },
      { ...vigente, id: 'contrato-empenho', numero: '2026NE000093' },
    ]);
    renderContratos();
    expect(await screen.findByText('00349/2024')).toBeInTheDocument();
    expect(screen.queryByText('2026NE000093')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Vigentes\s*1$/ })).toBeInTheDocument();
  });

  it('não mostra a coluna de pago no ano, só o saldo a liquidar', async () => {
    renderContratos();
    expect(await screen.findByRole('columnheader', { name: /saldo a liquidar/i })).toBeInTheDocument();
    expect(screen.queryByText(/^pago em/i)).not.toBeInTheDocument();
  });

  it('permite favoritar contrato sincronizado sem registro local', async () => {
    const toggleFavorite = vi.fn();
    mockedContratosApiService.getContratosApi.mockResolvedValueOnce([
      {
        id: 'contrato-api-00188',
        api_contrato_id: 188,
        numero: '00188/2026',
        fornecedor_nome: 'Fornecedor sincronizado',
        unidade_codigo: '158366',
        unidade_nome: 'IFRN/Campus Currais Novos',
        unidade_origem_codigo: '158366',
        unidade_origem_nome: 'IFRN/Campus Currais Novos',
        objeto: 'Contrato sincronizado sem espelho local',
        processo: '23035.000188/2026-00',
        vigencia_inicio: '2026-01-01',
        vigencia_fim: '2026-12-31',
        vigencia_inicio_derivada: '2026-01-01',
        vigencia_fim_derivada: '2026-12-31',
        valor_global: 1000,
        valor_acumulado: 0,
        situacao: true,
        situacao_derivada: true,
        updated_at: '2026-07-28T00:00:00Z',
      },
    ]);
    mockedContratosApiService.getEmpenhosApi.mockResolvedValueOnce([]);
    mockedContratosApiService.getHistoricosApi.mockResolvedValueOnce([]);
    mockedContratosApiService.getFaturasApi.mockResolvedValueOnce([]);
    mockedUseUserFavorites.mockReturnValue({
      favorites: [],
      favoriteIdsByType: {
        empenho: new Set(),
        contrato: new Set(),
        contrato_api: new Set(),
      },
      isLoading: false,
      isPending: false,
      isFavorite: () => false,
      toggleFavorite,
    });

    renderContratos();

    const button = await screen.findByRole('button', { name: 'Favoritar contrato 00188/2026' });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    expect(toggleFavorite).toHaveBeenCalledWith('contrato_api', 'contrato-api-00188');
  });
});
