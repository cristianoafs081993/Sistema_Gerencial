import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { AutoPageHeader } from '../PageHeader';

function renderAt(pathname: string) {
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <AutoPageHeader />
    </MemoryRouter>,
  );
}

describe('AutoPageHeader', () => {
  it.each([
    ['/manutencao', 'Limpeza e Manutenção', 'Administração'],
    ['/refeitorio/insumos', 'Dashboard', 'Refeitório'],
    ['/licitacoes-pregoes', 'Pregões por UASG', 'Licitações'],
    ['/atas-registro-precos', 'Atas e ARP', 'Licitações'],
    ['/liquidacoes-pagamentos', 'Liquidações', 'Financeiro'],
  ])('não exibe módulo nem título visíveis em %s', (pathname, titulo, modulo) => {
    renderAt(pathname);

    expect(screen.getByRole('heading', { level: 1, name: titulo })).toHaveClass('sr-only');
    expect(screen.queryByTestId('page-header')).not.toBeInTheDocument();
    expect(screen.queryByText(modulo)).not.toBeInTheDocument();
  });

  it('não exibe cabeçalho visível nas demais telas (mantém apenas h1 sr-only)', () => {
    renderAt('/requisicao-compra');

    expect(screen.queryByTestId('page-header')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Requisição de Compra' })).toHaveClass('sr-only');
  });
});
