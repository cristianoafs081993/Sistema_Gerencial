import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import SuapCallback, { EXTENSION_CALLBACK_TIMEOUT_MS } from '@/pages/SuapCallback';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ session: null, isLoading: false }) }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { verifyOtp: vi.fn() } } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), info: vi.fn() } }));

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/suap-callback" element={<SuapCallback />} />
        <Route path="*" element={<div>outra rota</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SuapCallback', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('não troca o código de um login iniciado pela extensão', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/suap-callback?code=codigo-da-extensao&state=ext:abc123');

    expect(await screen.findByText(/Concluindo o login na extensão/)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText('outra rota')).not.toBeInTheDocument();
  });

  it('encerra o carregamento após o tempo limite e oferece fechar a aba ou ir para o SIAGES', () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn();
    const closeSpy = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('close', closeSpy);

    renderAt('/suap-callback?code=codigo-da-extensao&state=ext:abc123');
    expect(screen.getByText(/Concluindo o login na extensão/)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(EXTENSION_CALLBACK_TIMEOUT_MS);
    });

    expect(screen.getByText('A aba não fechou automaticamente')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Fechar aba' }));
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/bloqueou o fechamento automático/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ir para o SIAGES' }));
    expect(screen.getByText('outra rota')).toBeInTheDocument();
  });

  it('mostra conclusão imediata e tenta fechar a aba ao receber confirmação da extensão na mesma origem', () => {
    const closeSpy = vi.fn();
    vi.stubGlobal('close', closeSpy);

    renderAt('/suap-callback?code=codigo-da-extensao&state=ext:abc123');

    // Mensagem de outra origem deve ser ignorada.
    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        origin: 'https://origem-externa.example',
        source: window,
        data: { source: 'siages-extension-suap-callback', status: 'done', message: 'Forjado' },
      }));
    });
    expect(screen.getByText(/Concluindo o login na extensão/)).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        origin: window.location.origin,
        source: window,
        data: { source: 'siages-extension-suap-callback', status: 'done', message: 'Você entrou pelo SUAP.' },
      }));
    });

    expect(screen.getByText('Login na extensão concluído')).toBeInTheDocument();
    expect(screen.getByText('Você entrou pelo SUAP.')).toBeInTheDocument();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('exibe erro claro quando o SUAP nega o acesso ou a extensão sinaliza falha', () => {
    vi.useFakeTimers();
    renderAt('/suap-callback?error=access_denied&state=ext:abc123');

    act(() => {
      vi.advanceTimersByTime(EXTENSION_CALLBACK_TIMEOUT_MS);
    });

    expect(screen.getByText('Falha no login da extensão')).toBeInTheDocument();
    expect(screen.getByText('O acesso foi negado no SUAP.')).toBeInTheDocument();
  });
});
