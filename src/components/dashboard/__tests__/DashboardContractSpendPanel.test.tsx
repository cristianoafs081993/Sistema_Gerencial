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
    expect(items).toHaveLength(7);
    expect(items[0]).toHaveTextContent('EMPRESA NUMERO1');
    expect(items[0]).toHaveTextContent('00001/2025');
    expect(within(items[5]).getByRole('link')).toHaveAttribute('href', '/contratos');
    expect(items[5]).toHaveTextContent('Outros2 contratos');
    expect(items[6]).toHaveTextContent(/Faturas emitidas em/);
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

  it('troca para favoritos ajustando o link de Ver todos e nao exibe Pendentes', () => {
    renderView(new Set(['c6']));

    expect(screen.queryByRole('button', { name: 'Pendentes' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Favoritos' }));
    const legend = screen.getByRole('list', { name: 'Legenda do gráfico' });
    expect(within(legend).getAllByRole('listitem')[0]).toHaveTextContent('EMPRESA NUMERO6');
    expect(screen.getByRole('link', { name: 'Ver todos os contratos' })).toHaveAttribute('href', '/contratos?visao=favorites');
  });

  it('agrupa Detalhar faturas, Favoritar contratos e Ver todos como icones no topo do card', () => {
    render(
      <MemoryRouter>
        <ContractSpendView
          contratos={contratos}
          faturas={faturas}
          favoriteIds={new Set(['c1'])}
          period={period}
          today={today}
          onToggleFavorite={() => {}}
        />
      </MemoryRouter>,
    );

    const grupo = screen.getByTestId('contract-spend-actions');
    const detalhar = within(grupo).getByRole('button', { name: 'Detalhar faturas' });
    const favoritar = within(grupo).getByRole('button', { name: 'Favoritar contratos (1 favoritos)' });
    const verTodos = within(grupo).getByRole('link', { name: 'Ver todos os contratos' });
    expect(detalhar).not.toHaveTextContent('Detalhar');
    expect(favoritar).toHaveTextContent('1');
    expect(verTodos).toHaveAttribute('href', '/contratos');

    const total = screen.getByTestId('contract-spend-total');
    expect(total).toHaveTextContent(/Faturas emitidas em \d{4}/);
    expect(total.parentElement?.lastElementChild).toBe(total);
  });

  it('orienta o usuario quando nao ha favoritos', () => {
    renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Favoritos' }));
    expect(screen.getByText(/Marque a estrela na tela de Contratos/)).toBeInTheDocument();
  });

  it('permite favoritar e desfavoritar pela estrela da legenda sem destacar a linha', () => {
    const onToggleFavorite = vi.fn();
    render(
      <MemoryRouter>
        <ContractSpendView
          contratos={contratos}
          faturas={faturas}
          favoriteIds={new Set(['c2'])}
          period={period}
          today={today}
          onToggleFavorite={onToggleFavorite}
        />
      </MemoryRouter>,
    );

    const favoritarButton = screen.getByRole('button', { name: 'Favoritar contrato 00001/2025' });
    const desfavoritarButton = screen.getByRole('button', { name: 'Remover contrato 00002/2025 dos favoritos' });
    expect(favoritarButton).toHaveAttribute('aria-pressed', 'false');
    expect(desfavoritarButton).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(favoritarButton);
    expect(onToggleFavorite).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', numero: '00001/2025' }));

    const highlightButton = screen.getByRole('button', { name: /EMPRESA NUMERO1/ });
    expect(highlightButton).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Favoritos' }));
    const legendStarInFavoritos = screen.getByRole('button', { name: 'Remover contrato 00002/2025 dos favoritos' });
    fireEvent.click(legendStarInFavoritos);
    expect(onToggleFavorite).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'c2', numero: '00002/2025' }));
  });

  it('abre modal para buscar, filtrar e favoritar qualquer contrato inclusive de Outros', () => {
    const onToggleFavorite = vi.fn();
    const contratosComObjetoLongo = contratos.map((contrato, index) =>
      index === 0
        ? {
            ...contrato,
            objeto:
              'O OBJETO DO PRESENTE INSTRUMENTO E A CONTRATACAO DE SERVICOS CONTINUOS DE MANUTENCAO PREDIAL PARA ATENDER AS NECESSIDADES DO CAMPUS',
          }
        : contrato,
    ) as unknown as ContratoApiRow[];

    render(
      <MemoryRouter>
        <ContractSpendView
          contratos={contratosComObjetoLongo}
          faturas={faturas}
          favoriteIds={new Set(['c1'])}
          period={period}
          today={today}
          onToggleFavorite={onToggleFavorite}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Favoritar contratos/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveClass('flex', 'flex-col', 'overflow-hidden');
    expect(within(dialog).queryByRole('button', { name: 'Fechar' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('Favoritar contratos')).toBeInTheDocument();
    expect(within(dialog).getByText('00007/2025')).toBeInTheDocument();

    const searchInput = within(dialog).getByPlaceholderText('Buscar por fornecedor, número ou objeto...');
    fireEvent.change(searchInput, { target: { value: 'NUMERO7' } });
    expect(within(dialog).getByText('00007/2025')).toBeInTheDocument();
    expect(within(dialog).queryByText('00001/2025')).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Favoritar contrato 00007/2025' }));
    expect(onToggleFavorite).toHaveBeenCalledWith(expect.objectContaining({ id: 'c7', numero: '00007/2025' }));

    fireEvent.change(searchInput, { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Favoritos/ }));
    expect(within(dialog).getByText('00001/2025')).toBeInTheDocument();
    expect(within(dialog).queryByText('00007/2025')).not.toBeInTheDocument();
  });

  it('detalha as faturas do mes e mostra nome da fatura, filtro por destaque/outros e busca', () => {
    const contratosComObjetoLongo = contratos.map((contrato, index) =>
      index === 0
        ? {
            ...contrato,
            objeto:
              'O OBJETO DO PRESENTE INSTRUMENTO E A CONTRATACAO DE SERVICOS CONTINUOS DE MANUTENCAO PREDIAL, COPA E COZINHA PARA ATENDER AS NECESSIDADES DO CAMPUS',
          }
        : contrato,
    ) as unknown as ContratoApiRow[];

    const detailedFaturas = [
      ...contratos.slice(1, 6).map((contrato, index) => ({
        id: `base-${index + 2}`,
        contrato_api_id: contrato.id,
        numero_instrumento_cobranca: `300${index + 2}`,
        situacao: 'Pago',
        valor_liquido: (6 - index) * 1000,
        data_emissao: '2026-02-10',
      })),
      {
        id: 'f1',
        contrato_api_id: 'c1',
        numero_instrumento_cobranca: '48161',
        mes_referencia: '04',
        ano_referencia: '2026',
        situacao: 'Pago',
        valor_liquido: 7000,
        valor_bruto: 7500,
        data_emissao: '2026-04-10',
        data_pagamento: '2026-04-20',
        processo: '23057.001122/2026-10',
        informacao_complementar: 'Parcela mensal limpeza',
        raw_data: {
          tipolistafatura: 'Nota Fiscal',
          dados_empenho: [{ numero_empenho: '2026NE000050' }],
        },
      },
      {
        id: 'f2',
        contrato_api_id: 'c7',
        numero_instrumento_cobranca: '9910',
        situacao: 'Pendente',
        valor_liquido: 500,
        data_emissao: '2026-02-10',
        processo: '23057.009999/2026-01',
      },
    ] as unknown as ContratoApiFaturaRow[];

    render(
      <MemoryRouter>
        <ContractSpendView
          contratos={contratosComObjetoLongo}
          faturas={detailedFaturas}
          favoriteIds={new Set()}
          period={period}
          today={new Date('2026-04-25T12:00:00')}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Detalhar faturas/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveClass('flex', 'flex-col', 'overflow-hidden');
    expect(within(dialog).queryByRole('button', { name: 'Fechar' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('Faturas — Abril de 2026')).toBeInTheDocument();
    expect(within(dialog).getByText('Nota Fiscal 48161')).toBeInTheDocument();
    expect(within(dialog).getByText(/Proc\. 23057\.001122\/2026-10/)).toBeInTheDocument();
    expect(within(dialog).getByText(/NE 2026NE000050/)).toBeInTheDocument();
    expect(within(dialog).getByText('Parcela mensal limpeza')).toBeInTheDocument();
    expect(within(dialog).getByText(/Bruto/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /^Todos/ }));
    expect(within(dialog).getByText('Nota Fiscal 48161')).toBeInTheDocument();
    expect(within(dialog).getByText('Fatura 9910')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /^Outros/ }));
    expect(within(dialog).getByText('Fatura 9910')).toBeInTheDocument();
    expect(within(dialog).queryByText('Nota Fiscal 48161')).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /^Todas/ }));
    fireEvent.change(
      within(dialog).getByPlaceholderText('Buscar por fatura, fornecedor, contrato, processo ou observação...'),
      { target: { value: '48161' } },
    );
    expect(within(dialog).getByText('Nota Fiscal 48161')).toBeInTheDocument();
    expect(within(dialog).queryByText('Fatura 9910')).not.toBeInTheDocument();
  });
});
