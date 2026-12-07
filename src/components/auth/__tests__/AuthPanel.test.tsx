import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { AuthPanel } from '@/components/auth/AuthPanel';
import { useAuth } from '@/contexts/AuthContext';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

const mockedUseAuth = vi.mocked(useAuth);

describe('AuthPanel', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({
      signInWithPassword: vi.fn(),
    } as never);
  });

  afterEach(() => {
    mockedUseAuth.mockReset();
  });

  it('alterna a visibilidade da senha no login', () => {
    render(
      <MemoryRouter>
        <AuthPanel title="Entrar" />
      </MemoryRouter>,
    );

    const passwordInput = screen.getByLabelText('Senha');

    expect(passwordInput).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('mostra o login por e-mail antes do botão do SUAP, separados por um divisor', () => {
    render(
      <MemoryRouter>
        <AuthPanel />
      </MemoryRouter>,
    );

    const email = screen.getByLabelText('E-mail');
    const separator = screen.getByRole('separator', { name: 'ou' });
    const suap = screen.getByRole('button', { name: 'Entrar com SUAP' });

    expect(email.compareDocumentPosition(separator) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(separator.compareDocumentPosition(suap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
