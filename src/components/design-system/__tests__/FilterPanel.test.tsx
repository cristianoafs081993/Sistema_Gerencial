import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FilterPanel } from '../FilterPanel';

describe('FilterPanel', () => {
  it('não mostra a palavra "Filtros" nem cabeçalho quando não recebe título', () => {
    const { container } = render(<FilterPanel>campos</FilterPanel>);

    expect(screen.getByText('campos')).toBeInTheDocument();
    expect(screen.queryByText('Filtros')).not.toBeInTheDocument();
    expect(container.querySelector('.filter-panel-header')).toBeNull();
  });

  it('mantém título específico e ações', () => {
    render(<FilterPanel title="Período" actions={<button type="button">Limpar filtros</button>}>campos</FilterPanel>);

    expect(screen.getByText('Período')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument();
  });
});
