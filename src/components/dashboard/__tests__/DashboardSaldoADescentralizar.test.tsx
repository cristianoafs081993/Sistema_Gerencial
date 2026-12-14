import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DashboardSaldoADescentralizarView } from '../DashboardSaldoADescentralizar';
import { formatDataAuditoria } from '../DashboardSaldoADescentralizarAuditoriaSheet';
import type { AuditoriaCelulaSaldo, SaldoADescentralizarCampus } from '@/services/saldoADescentralizar';

const v = (custeio: number, capital: number) => ({ total: custeio + capital, custeio, capital });

const campi: SaldoADescentralizarCampus[] = [
  {
    campusUasg: '158366',
    nome: 'Currais Novos',
    semDescentralizacao: false,
    celulas: [
      { ptres: '231796', planejado: v(800_000, 200_000), descentralizado: v(300_000, 200_000) },
      { ptres: '261941', planejado: v(50_000, 0), descentralizado: v(50_000, 0) },
    ],
  },
  {
    campusUasg: '158371',
    nome: 'Apodi',
    semDescentralizacao: true,
    celulas: [{ ptres: '231796', planejado: v(1_500_000, 0), descentralizado: v(0, 0) }],
  },
];

describe('DashboardSaldoADescentralizar', () => {
  it('mostra o que falta por campus e PTRES, do maior saldo para o menor', () => {
    render(<DashboardSaldoADescentralizarView campi={campi} />);
    const section = screen.getByTestId('dashboard-saldo-a-descentralizar');
    const rows = within(section).getAllByRole('row').slice(1, -1);
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual(['Apodi*', 'Currais Novos']);
    expect(within(rows[1]).getByLabelText(/Currais Novos · PTRES 231796: falta descentralizar R\$\s?500\.000,00/)).toHaveTextContent('500 mil');
    expect(within(rows[1]).getByLabelText(/PTRES 261941: falta/)).toHaveTextContent('✓');
    expect(within(rows[0]).getByLabelText(/Apodi · PTRES 261941: sem planejamento/)).toBeInTheDocument();
    expect(screen.getByText(/Falta R\$\s?2\.000\.000,00/)).toBeInTheDocument();
    expect(screen.getByText(/sem descentralizações importadas/)).toBeInTheDocument();
  });

  it('usa só três cores: verde recebeu tudo, amarelo falta receber, vermelho recebeu a mais', () => {
    const comExcesso: SaldoADescentralizarCampus[] = [
      ...campi,
      {
        campusUasg: '158372',
        nome: 'Macau',
        semDescentralizacao: false,
        celulas: [
          { ptres: '231796', planejado: v(100_000, 0), descentralizado: v(130_000, 0) },
          { ptres: '261941', planejado: v(40_000, 0), descentralizado: v(40_000, 0) },
        ],
      },
    ];
    render(<DashboardSaldoADescentralizarView campi={comExcesso} />);
    const section = screen.getByTestId('dashboard-saldo-a-descentralizar');
    const rows = within(section).getAllByRole('row').slice(1, -1);
    const macau = rows.find((row) => within(row).getByRole('rowheader').textContent === 'Macau')!;

    const excesso = within(macau).getByLabelText(/Macau · PTRES 231796: recebeu R\$\s?30\.000,00 a mais/);
    expect(excesso).toHaveTextContent('+30 mil');
    expect(excesso.className).toContain('bg-red-100');

    const completo = within(macau).getByLabelText(/Macau · PTRES 261941: falta descentralizar R\$\s?0,00/);
    expect(completo).toHaveTextContent('✓');
    expect(completo.className).toContain('bg-emerald-100');

    const falta = within(screen.getByTestId('dashboard-saldo-a-descentralizar')).getByLabelText(/Currais Novos · PTRES 231796: falta/);
    expect(falta.className).toContain('bg-amber-100');

    // O excesso tem precedência na célula de total do campus, mesmo sem nada faltando.
    expect(within(macau).getByLabelText(/^Macau: recebeu/).className).toContain('bg-red-100');

    // Nenhuma célula usa as cores intermediárias da escala antiga.
    expect(section.innerHTML).not.toMatch(/bg-(lime|orange)-/);
    expect(within(section).getByText(/Recebeu tudo/)).toBeInTheDocument();
    expect(within(section).getByText(/Falta receber/)).toBeInTheDocument();
    expect(within(section).getByText(/Recebeu a mais/)).toBeInTheDocument();
  });

  it('mostra como recebido a mais o PTRES descentralizado sem planejamento', () => {
    render(<DashboardSaldoADescentralizarView campi={[
      {
        campusUasg: '158372',
        nome: 'Macau',
        semDescentralizacao: false,
        celulas: [
          { ptres: '231796', planejado: v(100_000, 0), descentralizado: v(100_000, 0) },
          { ptres: '261945', planejado: v(0, 0), descentralizado: v(55_000, 0) },
        ],
      },
    ]} />);
    const cell = screen.getByLabelText(/Macau · PTRES 261945: recebeu R\$\s?55\.000,00 a mais/);
    expect(cell).toHaveTextContent('+55 mil');
    expect(cell.className).toContain('bg-red-100');
  });

  it('detalha o PTRES por plano interno ao clicar no código e recolhe ao clicar de novo', () => {
    const comPi: SaldoADescentralizarCampus[] = [
      {
        campusUasg: '158372',
        nome: 'Macau',
        semDescentralizacao: false,
        celulas: [
          {
            ptres: '231802',
            planejado: v(100_000, 0),
            descentralizado: v(70_000, 0),
            pis: [
              { planoInterno: 'L2994P23AEN', planejado: v(60_000, 0), descentralizado: v(60_000, 0) },
              { planoInterno: 'L2994P19ENN', planejado: v(40_000, 0), descentralizado: v(10_000, 0) },
            ],
          },
          // Um PI só: o PI é o próprio PTRES, não há o que detalhar.
          {
            ptres: '231796',
            planejado: v(5_000, 0),
            descentralizado: v(0, 0),
            pis: [{ planoInterno: 'L20RLP01ADN', planejado: v(5_000, 0), descentralizado: v(0, 0) }],
          },
        ],
      },
    ];
    render(<DashboardSaldoADescentralizarView campi={comPi} />);
    const section = screen.getByTestId('dashboard-saldo-a-descentralizar');

    expect(screen.queryByRole('button', { name: /PTRES 231796: (detalhar|recolher)/ })).not.toBeInTheDocument();
    expect(within(section).queryByText('L2994P23AEN')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'PTRES 231802: detalhar por plano interno' }));
    expect(screen.getByRole('button', { name: 'PTRES 231802: recolher por plano interno' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(section).getByText('L2994P23AEN')).toBeInTheDocument();
    expect(within(section).getByText('L2994P19ENN')).toBeInTheDocument();

    const completo = within(section).getByLabelText(/Macau · PTRES 231802 · PI L2994P23AEN: falta descentralizar R\$\s?0,00/);
    expect(completo).toHaveTextContent('✓');
    expect(completo.className).toContain('bg-emerald-100');
    const falta = within(section).getByLabelText(/Macau · PTRES 231802 · PI L2994P19ENN: falta descentralizar R\$\s?30\.000,00/);
    expect(falta).toHaveTextContent('30 mil');
    expect(falta.className).toContain('bg-amber-100');
    // A linha de total continua somando o PTRES inteiro.
    expect(within(section).getByLabelText(/^Macau: falta descentralizar R\$\s?35\.000,00/)).toBeInTheDocument();
    expect(within(section).getByText(/rateado pelo peso das notas/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'PTRES 231802: recolher por plano interno' }));
    expect(within(section).queryByText('L2994P23AEN')).not.toBeInTheDocument();
    expect(within(section).getByLabelText(/Macau · PTRES 231802: falta descentralizar R\$\s?30\.000,00/)).toBeInTheDocument();
  });

  it('filtra capital e custeio', () => {
    render(<DashboardSaldoADescentralizarView campi={campi} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Capital' }));
    expect(screen.getByText(/Falta R\$\s?0,00 \(capital\)/)).toBeInTheDocument();
    expect(screen.queryByRole('rowheader', { name: 'Apodi' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Custeio' }));
    expect(screen.getByText(/Falta R\$\s?2\.000\.000,00 \(custeio\)/)).toBeInTheDocument();
  });

  it('abre o drawer de auditoria ao clicar direto na célula com memória de cálculo, atividades e notas', async () => {
    const auditoriaMock: AuditoriaCelulaSaldo = {
      planejadoTotal: 1_000_000,
      saldoDisponivelSuap: 12_345.67,
      atividadesCount: 1,
      ultimaAtualizacaoSuap: '2026-12-14T14:15:00Z',
      fonteDescentralizado: 'conta',
      valorContaSaldo: 500_000,
      atualizacaoContaSaldo: '2026-12-11T10:52:00Z',
      somaNotas: 480_000,
      notasCount: 2,
      primeiraNotaData: '2026-05-06',
      ultimaNotaData: '2026-12-01',
      atividades: [
        {
          id: 'atv-1',
          atividade: 'Manutenção predial do campus',
          ptres: '231796',
          planoInterno: 'L20RLP01ADN',
          grupo: 'custeio',
          valorTotal: 1_000_000,
          saldoDisponivel: 12_345.67,
          updatedAt: '2026-12-14T14:15:00Z',
        },
      ],
      notas: [
        {
          id: 'nc-1',
          dataEmissao: '2026-12-01',
          ptres: '231796',
          planoInterno: 'L20RLP60ADN',
          naturezaDespesa: '449000',
          grupo: 'capital',
          notaCredito: '2026NC000999',
          operacaoTipo: 'RECOLHIMENTO',
          descricao: 'AJUSTE',
          valor: -710.82,
        },
        {
          id: 'nc-2',
          dataEmissao: '2026-05-06',
          ptres: '231796',
          planoInterno: 'L20RLP01ADN',
          naturezaDespesa: '339039',
          grupo: 'custeio',
          notaCredito: '2026NC000100',
          operacaoTipo: 'DESCENTRALIZACAO',
          descricao: 'Descentralização inicial',
          valor: 480_710.82,
        },
      ],
      contas: [{ ptres: '231796', valor: 500_000, updatedAt: '2026-12-11T10:52:00Z' }],
    };
    const loadAuditoria = vi.fn().mockResolvedValue(auditoriaMock);

    render(<DashboardSaldoADescentralizarView campi={campi} loadAuditoria={loadAuditoria} />);

    fireEvent.click(screen.getByLabelText(/Currais Novos · PTRES 231796: falta descentralizar/));

    const drawer = await screen.findByTestId('saldo-a-descentralizar-auditoria-sheet');
    expect(loadAuditoria).toHaveBeenCalledWith({
      campusUasg: '158366',
      ptres: '231796',
      planoInterno: undefined,
      grupo: 'total',
    });
    expect(within(drawer).queryByText(/Auditar célula/i)).not.toBeInTheDocument();
    expect(within(drawer).getByText('Currais Novos · PTRES 231796')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(drawer).getByText(/Saldo disponível no SUAP: R\$\s?12\.345,67/)).toBeInTheDocument();
    });
    expect(within(drawer).getByText(/Fonte: Saldo da conta contábil/)).toBeInTheDocument();
    expect(within(drawer).getByText(/Soma das NCs: R\$\s?480\.000,00/)).toBeInTheDocument();
    expect(within(drawer).getByText(/Período das NCs: 06\/05\/2026 a 01\/12\/2026 \(2 notas\)/)).toBeInTheDocument();
    expect(within(drawer).getByText('Manutenção predial do campus')).toBeInTheDocument();

    const abaNotas = within(drawer).getByRole('tab', { name: 'Notas de crédito (2)' });
    fireEvent.mouseDown(abaNotas);
    fireEvent.click(abaNotas);

    expect(await within(drawer).findByText('AJUSTE')).toBeInTheDocument();
    expect(within(drawer).getByText(/-R\$\s?710,82/)).toBeInTheDocument();
    expect(within(drawer).getByText('Saldo da conta contábil')).toBeInTheDocument();
  });

  it('mostra erro e permite tentar novamente no drawer quando a consulta falha', async () => {
    const loadAuditoria = vi.fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({
        planejadoTotal: 50_000,
        saldoDisponivelSuap: 0,
        atividadesCount: 0,
        ultimaAtualizacaoSuap: null,
        fonteDescentralizado: 'nenhuma',
        valorContaSaldo: null,
        atualizacaoContaSaldo: null,
        somaNotas: 0,
        notasCount: 0,
        primeiraNotaData: null,
        ultimaNotaData: null,
        atividades: [],
        notas: [],
        contas: [],
      } satisfies AuditoriaCelulaSaldo);

    render(<DashboardSaldoADescentralizarView campi={campi} loadAuditoria={loadAuditoria} />);
    fireEvent.click(screen.getByLabelText(/Currais Novos · PTRES 261941: falta/));

    const drawer = await screen.findByTestId('saldo-a-descentralizar-auditoria-sheet');
    expect(await within(drawer).findByRole('alert')).toHaveTextContent(/Não foi possível carregar/);

    fireEvent.click(within(drawer).getByRole('button', { name: /Tentar novamente/ }));
    await waitFor(() => {
      expect(loadAuditoria).toHaveBeenCalledTimes(2);
      expect(within(drawer).getByText(/Sem descentralizações importadas nesta UG/)).toBeInTheDocument();
    });
  });

  it('formata data YYYY-MM-DD sem deslocar um dia pelo fuso horário', () => {
    expect(formatDataAuditoria('2026-05-06')).toBe('06/05/2026');
    expect(formatDataAuditoria(null)).toBeNull();
  });
});
