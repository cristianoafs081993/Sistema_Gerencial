import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { HeaderSyncStatus } from '@/components/HeaderSyncStatus';

describe('HeaderSyncStatus', () => {
  it('some no celular e corta o texto longo nas telas maiores, com o texto completo no title', () => {
    const texto = 'Atualizado em 01/01/2027 03:00 · reserva Dados Abertos (empenhos e faturas parados)';
    render(<HeaderSyncStatus title={texto}>{texto}</HeaderSyncStatus>);
    const aviso = screen.getByText(texto);
    expect(aviso).toHaveClass('hidden', 'md:block', 'truncate');
    expect(aviso).toHaveAttribute('title', texto);
  });
});
