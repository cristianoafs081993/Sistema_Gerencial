import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TablePagination } from '@/components/design-system/TablePagination';

describe('TablePagination', () => {
  it('oculta controles de navegacao quando existe apenas 1 pagina e omite seletor se nao ha mais itens que o menor limite', () => {
    const onPageChange = vi.fn();
    const onPageSizeChange = vi.fn();

    render(
      <TablePagination
        page={1}
        totalPages={1}
        totalItems={15}
        pageSize={25}
        pageSizeOptions={[25, 50, 100]}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />,
    );

    expect(screen.getAllByText('15 registros').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Próxima página' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Página anterior' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Registros por página' })).not.toBeInTheDocument();
  });

  it('mantem o seletor quando ha 1 pagina mas o total ultrapassa a menor opcao disponivel', () => {
    render(
      <TablePagination
        page={1}
        totalPages={1}
        totalItems={15}
        pageSize={25}
        pageSizeOptions={[10, 25, 50]}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('combobox', { name: 'Registros por página' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Próxima página' })).not.toBeInTheDocument();
  });

  it('exibe navegacao acessivel para mobile e desktop com multiplas paginas e chama onPageChange corretamente', () => {
    const onPageChange = vi.fn();

    render(
      <TablePagination
        page={2}
        totalPages={5}
        totalItems={112}
        pageSize={25}
        pageSizeOptions={[25, 50, 100]}
        onPageChange={onPageChange}
        onPageSizeChange={vi.fn()}
      />,
    );

    expect(screen.getByText('2 / 5')).toBeInTheDocument();
    expect(screen.getByText('26–50 de 112')).toBeInTheDocument();
    expect(screen.getByText('Mostrando 26–50 de 112')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página 2' })).toHaveAttribute('aria-current', 'page');

    const nextButtons = screen.getAllByRole('button', { name: 'Próxima página' });
    expect(nextButtons).toHaveLength(2);
    fireEvent.click(nextButtons[0]);
    expect(onPageChange).toHaveBeenCalledWith(3);

    const prevButtons = screen.getAllByRole('button', { name: 'Página anterior' });
    fireEvent.click(prevButtons[0]);
    expect(onPageChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole('button', { name: 'Última página' }));
    expect(onPageChange).toHaveBeenCalledWith(5);

    fireEvent.click(screen.getByRole('button', { name: 'Primeira página' }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it('preserva summary customizado quando fornecido pela tela', () => {
    render(
      <TablePagination
        page={1}
        totalPages={1}
        summary="Mostrando 3 contratos filtrados"
        onPageChange={vi.fn()}
      />,
    );

    expect(screen.getByText('Mostrando 3 contratos filtrados')).toBeInTheDocument();
  });
});
