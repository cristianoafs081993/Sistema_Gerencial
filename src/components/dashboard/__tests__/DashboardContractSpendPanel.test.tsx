import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { ContractSpendView } from '@/components/dashboard/DashboardContractSpendPanel';
import type { ContratoApiFaturaRow, ContratoApiRow } from '@/services/contratosApi';

vi.mock('@/contexts/DataContext', () => ({ useData: () => ({ contratos: [] }) }));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = globalThis.ResizeObserver || (ResizeObserverMock as unknown as typeof ResizeObserver);

const period = { startDate: '2026-01-01', endDate: '2026-12-31' };
const today = new Date('2026-03-20T12:00:00');

const contratos = Array.from({ length: 7 }, (_, index) => ({
  id: `c${index + 1}`,
  numero: `0000${index + 1}/2025`,
  fornecedor_nome: `EMPRESA NUMERO${index + 1} SERVICOS LTDA`,
})) as unknown as ContratoApiRow[];

const faturas = contratos.map((contrato, index) => ({
  contrato_api_id: contrato.id,
  data_emissao: '2026-02-10',
  situacao: index === 6 ? 'Pendente' : 'Pago',
  valor_liquido: (7 - index) * 1000,
})) as unknown as ContratoApiFaturaRow[];

const renderView = (favoriteIds = new Set<string>()) =>
  render(
    <MemoryRouter>
      <ContractSpendView contratos={contratos} faturas={faturas} favoriteIds={favoriteIds} period={period} today={today} />
    </MemoryRouter>,
  );

describe('ContractSpendView', () => {
  it('lista os 5 maiores com nome curto e numero, e Outros levando aos contratos', () => {
    renderView();

    const legend = screen.getByRole('list', { name: 'Legenda do gráfico' });
    const items = within(legend).getAllByRole('listitem');
    expect(items).toHaveLength(6);
    expect(items[0]).toHaveTextContent('EMPRESA NUMERO1');
    expect(items[0]).toHaveTextContent('00001/2025');
    expect(within(items[5]).getByRole('link')).toHaveAttribute('href', '/contratos');
    expect(items[5]).toHaveTextContent('Outros2 contratos');
    expect(screen.getByRole('button', { name: '5 maiores' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('destaca um contrato ao tocar na legenda e desfaz ao tocar de novo', () => {
    renderView();

    const button = screen.getByRole('button', { name: /EMPRESA NUMERO2/ });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('troca para favoritos e pendentes, ajustando o link de Ver todos', () => {
    renderView(new Set(['c6']));

    fireEvent.click(screen.getByRole('button', { name: 'Favoritos' }));
    const legend = screen.getByRole('list', { name: 'Legenda do gráfico' });
    expect(within(legend).getAllByRole('listitem')[0]).toHaveTextContent('EMPRESA NUMERO6');
    expect(screen.getByRole('link', { name: /Ver todos/ })).toHaveAttribute('href', '/contratos?visao=favorites');

    fireEvent.click(screen.getByRole('button', { name: 'Pendentes' }));
    expect(within(legend).getAllByRole('listitem')[0]).toHaveTextContent('EMPRESA NUMERO7');
    expect(screen.getByRole('link', { name: /Ver todos/ })).toHaveAttribute('href', '/contratos?visao=pending');
  });

  it('orienta o usuario quando nao ha favoritos', () => {
    renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Favoritos' }));
    expect(screen.getByText(/Marque a estrela na tela de Contratos/)).toBeInTheDocument();
  });
});
