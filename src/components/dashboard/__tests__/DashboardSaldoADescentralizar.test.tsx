import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DashboardSaldoADescentralizarView } from '../DashboardSaldoADescentralizar';
import type { SaldoADescentralizarCampus } from '@/services/saldoADescentralizar';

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

  it('filtra capital e custeio', () => {
    render(<DashboardSaldoADescentralizarView campi={campi} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Capital' }));
    expect(screen.getByText(/Falta R\$\s?0,00 \(capital\)/)).toBeInTheDocument();
    expect(screen.queryByRole('rowheader', { name: 'Apodi' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Custeio' }));
    expect(screen.getByText(/Falta R\$\s?2\.000\.000,00 \(custeio\)/)).toBeInTheDocument();
  });
});
