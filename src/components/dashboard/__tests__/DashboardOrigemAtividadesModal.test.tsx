import { fireEvent, render as renderBase, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
const render = (ui: ReactElement) => renderBase(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardOrigemAtividadesModal } from '../DashboardOrigemAtividadesModal';
import type { Atividade, Empenho } from '@/types';

vi.mock('@/components/modals/AtividadeDialog', () => ({
  AtividadeDialog: ({ open, atividade }: { open: boolean; atividade: Atividade | null }) =>
    open && atividade ? <div data-testid="atividade-dialog">{atividade.atividade}</div> : null,
}));

vi.mock('@/components/modals/EmpenhoDialog', () => ({
  EmpenhoDialog: ({ open, empenho, readOnly }: { open: boolean; empenho: Empenho | null; readOnly?: boolean }) =>
    open && empenho ? (
      <div data-testid="empenho-dialog" data-readonly={String(!!readOnly)}>
        {empenho.numero}
      </div>
    ) : null,
}));

const mockAtividades: Atividade[] = [
  {
    id: 'atv-1',
    atividade: 'Atividade 01',
    descricao: 'Serviço de limpeza predial',
    valorTotal: 100000,
    origemRecurso: '231796',
    dimensao: 'Administração',
    componenteFuncional: 'Serviços Terceirizados',
    saldoDisponivel: 55000,
    planoInterno: 'L20RLP0100N',
    naturezaDespesa: '339037',
    tipoAtividade: 'campus',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
  {
    id: 'atv-2',
    atividade: 'Atividade 02',
    descricao: 'Material de escritório e consumo',
    valorTotal: 30000,
    origemRecurso: '231796',
    dimensao: 'Administração',
    componenteFuncional: 'Material de Consumo',
    saldoDisponivel: 0,
    planoInterno: 'L20RLP0200N',
    naturezaDespesa: '339030',
    tipoAtividade: 'campus',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
  {
    id: 'atv-3',
    atividade: 'Atividade 03',
    descricao: 'Aquisição de equipamentos de TI',
    valorTotal: 50000,
    origemRecurso: '261941',
    dimensao: 'TI',
    componenteFuncional: 'Infraestrutura',
    planoInterno: 'L20RLP0300N',
    naturezaDespesa: '449052',
    tipoAtividade: 'campus',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
];

const mockEmpenhos: Empenho[] = [
  {
    id: 'emp-1',
    numero: '2024NE000101',
    descricao: 'Limpeza mensal',
    valor: 40000,
    atividadeId: 'atv-1',
    origemRecurso: '231796',
    dimensao: 'Administração',
    componenteFuncional: 'Serviços Terceirizados',
    naturezaDespesa: '339037',
    tipo: 'exercicio',
    status: 'pendente',
    dataEmpenho: new Date('2024-02-01'),
    createdAt: new Date('2024-02-01'),
    updatedAt: new Date('2024-02-01'),
  },
  {
    id: 'emp-2',
    numero: '2024NE000102',
    descricao: 'Material de expediente',
    valor: 30000,
    atividadeId: 'atv-2',
    origemRecurso: '231796',
    dimensao: 'Administração',
    componenteFuncional: 'Material de Consumo',
    naturezaDespesa: '339030',
    tipo: 'exercicio',
    status: 'pago',
    dataEmpenho: new Date('2024-02-15'),
    createdAt: new Date('2024-02-15'),
    updatedAt: new Date('2024-02-15'),
  },
];

describe('DashboardOrigemAtividadesModal', () => {
  const onOpenChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza o modal com cabeçalho, origem e métricas corretas', () => {
    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={mockEmpenhos}
      />,
    );

    expect(screen.getByRole('heading', { name: /Atividades com Saldo da Origem/i })).toBeInTheDocument();
    expect(screen.getByText(/PTRES 231796/i)).toBeInTheDocument();

    // Cards de resumo
    expect(screen.getByText('A empenhar (SIAFI)')).toBeInTheDocument();
    expect(screen.getByText('Livre no SUAP')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Filtrar atividades' })).toHaveTextContent(/Com saldo\s*1/);
    // Na linha, o consumido acompanha o saldo oficial do SUAP: 100.000 - 55.000 = 45.000.
    expect(screen.getByText('Consumido (SUAP)')).toBeInTheDocument();
    expect(screen.getAllByText(/R\$\s*55\.000,00/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/R\$\s*100\.000,00/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/R\$\s*45\.000,00/i).length).toBeGreaterThanOrEqual(1);
  });

  it('mantem o resumo com os totais da origem e o rodape com os das linhas exibidas', () => {
    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={mockEmpenhos}
      />,
    );

    // O resumo traz a origem inteira, com os mesmos numeros da tabela "Detalhamento por origem":
    // planejado 130.000, empenhado SIAFI 70.000, a empenhar 60.000 e livre no SUAP 55.000.
    const resumo = screen.getByTestId('origem-resumo');
    expect(resumo).toHaveTextContent(/R\$\s*130\.000,00/);
    expect(resumo).toHaveTextContent(/R\$\s*70\.000,00/);
    expect(screen.getByTestId('origem-a-empenhar')).toHaveTextContent(/R\$\s*60\.000,00/);
    expect(screen.getByTestId('origem-livre-suap')).toHaveTextContent(/R\$\s*55\.000,00/);

    // Com o filtro padrao, o rodape mostra so a atividade com saldo.
    const rodape = screen.getByText('Atividades exibidas:').parentElement!.parentElement!;
    expect(rodape).toHaveTextContent(/Atividades exibidas:\s*1/);
    expect(rodape).toHaveTextContent(/R\$\s*100\.000,00/);

    fireEvent.click(screen.getByRole('button', { name: /^Todas/ }));

    expect(rodape).toHaveTextContent(/Atividades exibidas:\s*2/);
    expect(rodape).toHaveTextContent(/R\$\s*130\.000,00/);
    expect(screen.getByTestId('origem-livre-suap')).toHaveTextContent(/R\$\s*55\.000,00/);
  });

  it('exibe exclusivamente as atividades com saldo > 0 por padrão', () => {
    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={mockEmpenhos}
      />,
    );

    // Atividade 01 (saldo 60.000 > 0) deve estar visível
    expect(screen.getByText('Atividade 01')).toBeInTheDocument();
    expect(screen.getByText('Serviço de limpeza predial')).toBeInTheDocument();

    // Atividade 02 (saldo = 0) NÃO deve estar visível por padrão
    expect(screen.queryByText('Atividade 02')).not.toBeInTheDocument();

    // Atividade 03 (de outra origem 261941) NÃO deve estar visível
    expect(screen.queryByText('Atividade 03')).not.toBeInTheDocument();
  });

  it('permite alternar para exibir todas as atividades da origem ao desmarcar o filtro', () => {
    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={mockEmpenhos}
      />,
    );

    const toggleButton = screen.getByRole('button', { name: /^Todas/ });
    fireEvent.click(toggleButton);

    // Agora ambas as atividades da origem 231796 devem estar visíveis
    expect(screen.getByText('Atividade 01')).toBeInTheDocument();
    expect(screen.getByText('Atividade 02')).toBeInTheDocument();
    expect(screen.getByText('Material de escritório e consumo')).toBeInTheDocument();
  });

  it('filtra atividades pelo campo de busca', () => {
    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={mockEmpenhos}
      />,
    );

    const searchInput = screen.getByPlaceholderText(/Buscar atividade, descrição, PI/i);
    fireEvent.change(searchInput, { target: { value: 'L20RLP0100N' } });

    expect(screen.getByText('Atividade 01')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'Inexistente' } });
    expect(screen.queryByText('Atividade 01')).not.toBeInTheDocument();
    expect(screen.getByText(/Nenhuma atividade com saldo remanescente nesta origem/i)).toBeInTheDocument();
  });

  it('abre os detalhes da atividade ao clicar no botão de ação', () => {
    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={mockEmpenhos}
      />,
    );

    const detailButtons = screen.getAllByRole('button', { name: /Ver detalhes/i });
    fireEvent.click(detailButtons[0]);

    expect(screen.getByTestId('atividade-dialog')).toHaveTextContent('Atividade 01');
  });

  it('lista os empenhos vinculados e abre o detalhe do empenho ao clicar', () => {
    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={mockEmpenhos}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '(1 empenho)' }));

    const lista = screen.getByRole('list', { name: 'Empenhos identificados' });
    expect(lista).toHaveTextContent('2024NE000101');
    // A soma identificada (40.000) difere do consumo indicado pelo SUAP (45.000) e isso fica explicito.
    expect(screen.getByText(/Somam R\$\s*40\.000,00; o SUAP indica R\$\s*45\.000,00/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /2024NE000101/ }));

    const dialog = screen.getByTestId('empenho-dialog');
    expect(dialog).toHaveTextContent('2024NE000101');
    expect(dialog).toHaveAttribute('data-readonly', 'true');
  });

  it('mostra o empenhado total da origem e lista os empenhos sem atividade identificada', () => {
    const empenhoSemAtividade: Empenho = {
      ...mockEmpenhos[0],
      id: 'emp-orfao',
      numero: '2024NE000999',
      descricao: 'Despesa sem correspondencia',
      valor: 12000,
      atividadeId: undefined,
      dimensao: 'Outra',
      componenteFuncional: 'Outro',
      naturezaDespesa: '449052',
    };

    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={[...mockEmpenhos, empenhoSemAtividade]}
      />,
    );

    const resumo = screen.getByTestId('origem-empenhos-resumo');
    expect(resumo).toHaveTextContent(/Empenhado na origem \(SIAFI\):\s*R\$\s*82\.000,00 em 3 empenhos/);

    fireEvent.click(within(resumo).getByRole('button', { name: /sem atividade identificada/ }));
    const lista = screen.getByRole('list', { name: 'Empenhos sem atividade identificada' });
    expect(lista).toHaveTextContent('2024NE000999');
    expect(lista).not.toHaveTextContent('2024NE000101');
  });

  it('mantém empenhos SIAFI sem RD ou vínculo manual como não associados mesmo com processo, descrição e siglas', () => {
    const atividadesSiafi: Atividade[] = [
      {
        id: 'atv-pafe-siafi',
        atividade: 'Programa de Apoio à Formação Estudantil (PAFE)',
        descricao: 'Programa de Apoio à Formação Estudantil (PAFE)',
        valorTotal: 110000,
        origemRecurso: '231802',
        planoInterno: 'L2994P23AEN - DIAE-Ações de assistência estudantil - Aux. bolsas e outras despesas',
        naturezaDespesa: '339018',
        dimensao: 'AE',
        componenteFuncional: 'Atividades Estudantis',
        tipoAtividade: 'campus',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'atv-transporte-siafi',
        atividade: 'Programa de Auxílio Transporte',
        descricao: 'Programa de Auxílio Transporte',
        valorTotal: 94377.12,
        origemRecurso: '231802',
        planoInterno: 'L2994P23AEN - DIAE-Ações de assistência estudantil - Aux. bolsas e outras despesas',
        naturezaDespesa: '339018',
        dimensao: 'AE',
        componenteFuncional: 'Atividades Estudantis',
        tipoAtividade: 'campus',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const empenhosSiafi: Empenho[] = [
      {
        id: 'emp-pafe-1',
        numero: '2026NE000012',
        descricao: 'RECURSO PARA PAGAMENTO DE BOLSA PAFE, CONFORME PROCESSO 23035.000591.2026-61',
        valor: 53100,
        origemRecurso: '231802',
        planoInterno: 'L2994P23AEN',
        naturezaDespesa: '339018',
        tipo: 'exercicio',
        status: 'pendente',
        dataEmpenho: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'emp-transporte-1',
        numero: '2026NE000013',
        descricao: 'RECURSO PARA PAGAMENTO DE AUXILIO TRANSPORTE, CONFORME PROCESSO 23035.000593.2026-50',
        valor: 83258,
        origemRecurso: '231802',
        planoInterno: 'L2994P23AEN',
        naturezaDespesa: '339018',
        tipo: 'exercicio',
        status: 'pendente',
        dataEmpenho: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231802"
        atividades={atividadesSiafi}
        empenhos={empenhosSiafi}
      />,
    );

    // Sem evidência RD, processo/descrição/siglas não determinam valores por atividade.
    expect(screen.queryByText(/R\$\s*56\.900,00/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/R\$\s*11\.119,12/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/R\$\s*136\.358,00/i).length).toBeGreaterThanOrEqual(1);
    // O código do PI deve ser exibido de forma limpa
    expect(screen.getAllByText(/PI L2994P23AEN/i).length).toBeGreaterThanOrEqual(1);
  });
  it('mostra as requisicoes em andamento (a empenhar menos livre no SUAP) em um card proprio', () => {
    render(
      <DashboardOrigemAtividadesModal
        open={true}
        onOpenChange={onOpenChange}
        origem="231796"
        atividades={mockAtividades}
        empenhos={mockEmpenhos}
      />,
    );

    // A empenhar 60.000 (130.000 - 70.000 no SIAFI); livre no SUAP 55.000: 5.000 em requisicao.
    expect(screen.getByTestId('origem-empenhos-resumo')).toHaveTextContent(/SIAFI\):\s*R\$\s*70\.000,00/);
    expect(screen.getByTestId('origem-em-requisicao')).toHaveTextContent(/Requisições em andamento\s*R\$\s*5\.000,00/);
  });
});
