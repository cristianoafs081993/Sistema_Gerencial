import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DashboardCampiHeatmapView, getHeatmapFaixa } from '../DashboardCampiHeatmap';

const campus = (campusUasg: string, nome: string, percentualEmpenhado: number | null, percentualLiquidado: number | null) => ({
  campusUasg, nome, planejado: 100, empenhado: 80, liquidado: 40, percentualEmpenhado, percentualLiquidado,
});

describe('DashboardCampiHeatmap', () => {
  it('ordena os campi pelo percentual empenhado e mostra as duas colunas', () => {
    render(
      <DashboardCampiHeatmapView
        campi={[
          campus('158366', 'Currais Novos', 60, 70),
          campus('158155', 'PROAD (Reitoria)', 92.84, 63.3),
          campus('158896', 'Touros', null, null),
        ]}
      />,
    );

    const rows = within(screen.getByTestId('dashboard-campi-heatmap')).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual([
      'PROAD (Reitoria)',
      'Currais Novos',
      'Touros',
    ]);
    expect(within(rows[0]).getByText('92,8%')).toBeInTheDocument();
    expect(within(rows[0]).getByText('63,3%')).toBeInTheDocument();
    expect(within(rows[2]).getAllByText('—')).toHaveLength(2);
    expect(screen.getByLabelText(/Currais Novos: empenhado/)).toHaveTextContent('60,0%');
  });

  it('usa a mesma régua de faixas para empenho e liquidação, com acima de 100% na faixa mais escura', () => {
    expect(getHeatmapFaixa(10).label).toBe('< 25%');
    expect(getHeatmapFaixa(70).label).toBe('70–85%');
    expect(getHeatmapFaixa(106.7).label).toBe('≥ 95%');
  });

  it('avisa quando a leitura falha', () => {
    render(<DashboardCampiHeatmapView campi={[]} isError />);
    expect(screen.getByText('Não foi possível carregar a execução dos campi.')).toBeInTheDocument();
  });
});
