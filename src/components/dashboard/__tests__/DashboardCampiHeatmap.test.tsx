import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DashboardCampiHeatmapView, getHeatmapFaixa } from '../DashboardCampiHeatmap';

const campus = (campusUasg: string, nome: string, percentualEmpenhado: number | null, percentualLiquidado: number | null) => ({
  campusUasg, nome, descentralizado: 100, empenhado: 80, liquidado: 40, percentualEmpenhado, percentualLiquidado,
});

describe('DashboardCampiHeatmap', () => {
  it('ordena os campi pelo percentual empenhado e mostra as duas colunas', () => {
    render(
      <DashboardCampiHeatmapView
        campi={[
          campus('158366', 'Currais Novos', 60, 70),
          campus('158371', 'Apodi', 92.84, 63.3),
          campus('158896', 'Touros', null, null),
        ]}
      />,
    );

    const rows = within(screen.getByTestId('dashboard-campi-heatmap')).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual([
      'Apodi',
      'Currais Novos',
      'Touros',
    ]);
    expect(within(rows[0]).getByText('92,8%')).toBeInTheDocument();
    expect(within(rows[0]).getByText('63,3%')).toBeInTheDocument();
    expect(within(rows[2]).getAllByText('—')).toHaveLength(2);
    expect(screen.getByText('Empenhado / Descentralizado')).toBeInTheDocument();
    expect(screen.getByText('Liquidado / Descentralizado')).toBeInTheDocument();
    expect(screen.getByText(/sem descentralizações importadas/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Currais Novos: empenhado/)).toHaveTextContent('60,0%');
  });

  it('vai do vermelho (baixa execução) ao verde (alta), passando pelo amarelo', () => {
    expect(getHeatmapFaixa(10).className).toContain('bg-red-100');
    expect(getHeatmapFaixa(60).className).toContain('bg-amber-100');
    expect(getHeatmapFaixa(100).className).toContain('bg-emerald-100');
  });

  it('avisa quando a leitura falha', () => {
    render(<DashboardCampiHeatmapView campi={[]} isError />);
    expect(screen.getByText('Não foi possível carregar a execução dos campi.')).toBeInTheDocument();
  });

  it('sem perfil PROAD, os campi não são clicáveis', () => {
    render(<DashboardCampiHeatmapView campi={[campus('158371', 'Apodi', 50, 20)]} />);
    expect(screen.queryByRole('link', { name: /Abrir o painel do campus/ })).not.toBeInTheDocument();
  });

  it('com perfil PROAD, cada campus abre o próprio painel (menos a Reitoria)', () => {
    const onOpenCampus = vi.fn();
    render(
      <MemoryRouter>
        <DashboardCampiHeatmapView
          onOpenCampus={onOpenCampus}
          campi={[campus('158371', 'Apodi', 50, 20), campus('158155', 'PROAD (Reitoria)', 40, 10)]}
        />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Abrir o painel do campus Apodi' });
    expect(link).toHaveAttribute('href', '/painel-campus/158371');
    expect(screen.queryByRole('link', { name: /PROAD/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('heatmap-row-158371'));
    expect(onOpenCampus).toHaveBeenCalledWith('158371');
    fireEvent.click(screen.getByTestId('heatmap-row-158155'));
    expect(onOpenCampus).toHaveBeenCalledTimes(1);
  });

  it('permite ordenar por Campus, Empenhado / Descentralizado e Liquidado / Descentralizado mantendo sem dados ao fim', () => {
    render(
      <DashboardCampiHeatmapView
        campi={[
          campus('158366', 'Currais Novos', 60, 70),
          campus('158371', 'Apodi', 92.84, 63.3),
          campus('158896', 'Touros', null, null),
        ]}
      />,
    );

    const rowNames = () =>
      within(screen.getByTestId('dashboard-campi-heatmap'))
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getByRole('rowheader').textContent);

    // Padrão: Empenhado / Descentralizado decrescente
    expect(rowNames()).toEqual(['Apodi', 'Currais Novos', 'Touros']);
    expect(screen.getByRole('columnheader', { name: 'Empenhado / Descentralizado' })).toHaveAttribute('aria-sort', 'descending');

    // Inverte Empenhado / Descentralizado para crescente (Touros sem dados permanece no fim)
    fireEvent.click(screen.getByRole('button', { name: 'Empenhado / Descentralizado' }));
    expect(rowNames()).toEqual(['Currais Novos', 'Apodi', 'Touros']);
    expect(screen.getByRole('columnheader', { name: 'Empenhado / Descentralizado' })).toHaveAttribute('aria-sort', 'ascending');

    // Ordena por Liquidado / Descentralizado decrescente e depois crescente
    fireEvent.click(screen.getByRole('button', { name: 'Liquidado / Descentralizado' }));
    expect(rowNames()).toEqual(['Currais Novos', 'Apodi', 'Touros']);
    expect(screen.getByRole('columnheader', { name: 'Liquidado / Descentralizado' })).toHaveAttribute('aria-sort', 'descending');

    fireEvent.click(screen.getByRole('button', { name: 'Liquidado / Descentralizado' }));
    expect(rowNames()).toEqual(['Apodi', 'Currais Novos', 'Touros']);
    expect(screen.getByRole('columnheader', { name: 'Liquidado / Descentralizado' })).toHaveAttribute('aria-sort', 'ascending');

    // Ordena por Campus A-Z e depois Z-A
    fireEvent.click(screen.getByRole('button', { name: 'Campus' }));
    expect(rowNames()).toEqual(['Apodi', 'Currais Novos', 'Touros']);
    expect(screen.getByRole('columnheader', { name: 'Campus' })).toHaveAttribute('aria-sort', 'ascending');

    fireEvent.click(screen.getByRole('button', { name: 'Campus' }));
    expect(rowNames()).toEqual(['Touros', 'Currais Novos', 'Apodi']);
    expect(screen.getByRole('columnheader', { name: 'Campus' })).toHaveAttribute('aria-sort', 'descending');
  });
});
