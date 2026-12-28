import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SupabaseClient, User } from '@supabase/supabase-js';

import {
  SUAP_EXTENSION_DISPATCH_CLOSE_MESSAGE,
  SUAP_EXTENSION_DISPATCH_READY_MESSAGE,
  SUAP_EXTENSION_DISPATCH_RESIZE_TYPE,
  SUAP_EXTENSION_DISPATCH_THEME_TYPE,
  SUAP_EXTENSION_ORIGIN,
} from '@/lib/suapExtensionDispatch';
import { authenticateExtensionAccessToken, setExtensionAccessToken } from '@/lib/extensionSupabase';
import SuapExtensionDispatch from '@/pages/SuapExtensionDispatch';
import { suapProcessosService } from '@/services/suapProcessos';
import { fetchUserCampus } from '@/services/userCampus';
import type { SuapProcesso } from '@/types';

const mockAuthState: {
  user: { id: string } | null;
  userCampus: { codigo: string; nome: string };
  isLoading: boolean;
} = {
  user: { id: 'user-1' },
  userCampus: { codigo: '158365', nome: 'Mossoró' },
  isLoading: false,
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
  ExtensionAuthOverlay: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/contexts/DataContext', () => ({
  DataProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/lib/extensionSupabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/extensionSupabase')>();
  return {
    ...actual,
    authenticateExtensionAccessToken: vi.fn(),
    setExtensionAccessToken: vi.fn(),
  };
});
vi.mock('@/services/userCampus', () => ({
  fetchUserCampus: vi.fn(),
}));
vi.mock('@/services/suapProcessos', () => ({ suapProcessosService: { getBySuapId: vi.fn() } }));
vi.mock('@/components/suap/SuapDocumentGeneratorDialog', () => ({
  SuapDocumentGeneratorDialog: ({ onTrocarDocumento, processos, queue, despachoModelo }: { onTrocarDocumento?: () => void; processos: SuapProcesso[]; queue: { items: Array<{ standalone?: boolean; manualFields?: { processo: string } }> }; despachoModelo?: Record<string, string> }) => (
    <div data-testid="dispatch-dialog" data-process-id={processos[0]?.id || ''} data-standalone={String(Boolean(queue.items[0]?.standalone))} data-process-number={queue.items[0]?.manualFields?.processo || ''} data-modelo={JSON.stringify(despachoModelo || {})}>
      {onTrocarDocumento ? <button type="button" onClick={onTrocarDocumento}>Gerar outro documento</button> : null}
    </div>
  ),
}));
vi.mock('@/components/suap/GeradorPorPregao', () => ({
  GeradorPorPregao: ({ tipo, processo, uasgInicial, onVoltar }: { tipo: string; processo?: string; uasgInicial?: string; onVoltar: () => void }) => (
    <button type="button" data-testid="gerador-pregao" data-tipo={tipo} data-processo={processo} data-uasg={uasgInicial} onClick={onVoltar} />
  ),
}));

const processContext = {
  source: 'siages-suap-extension',
  type: 'siages:suap-process-context',
  version: 1,
  payload: {
    suapId: '987',
    processNumber: '23035.000987.2026-11',
    processUrl: 'https://suap.ifrn.edu.br/processo_eletronico/processo/987/',
  },
};

async function sendContext(data = processContext, origin = 'https://suap.ifrn.edu.br') {
  await act(async () => {
    window.dispatchEvent(new MessageEvent('message', { origin, source: window.parent, data }));
  });
}

describe('SuapExtensionDispatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.user = { id: 'user-1' };
    mockAuthState.userCampus = { codigo: '158365', nome: 'Mossoró' };
    mockAuthState.isLoading = false;
  });

  it('avisa a extensao quando esta pronto para receber o contexto', () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);

    render(<SuapExtensionDispatch />);

    expect(postMessage).toHaveBeenCalledWith(SUAP_EXTENSION_DISPATCH_READY_MESSAGE, SUAP_EXTENSION_ORIGIN);
    postMessage.mockRestore();
  });

  it('abre a fila do processo sincronizado a partir do contexto validado', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue({
      id: 'processo-1', suapId: '987', url: processContext.payload.processUrl, status: 'success',
    });
    render(<SuapExtensionDispatch />);
    await sendContext();

    await waitFor(() => expect(suapProcessosService.getBySuapId).toHaveBeenCalledWith('987'));
    expect(screen.getByTestId('dispatch-dialog')).toHaveAttribute('data-process-id', 'processo-1');
    expect(screen.getByTestId('dispatch-dialog')).toHaveAttribute('data-standalone', 'false');
  });

  it('abre despacho avulso com processo preenchido quando nao houver espelho', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue(null);
    render(<SuapExtensionDispatch />);
    await sendContext();
    fireEvent.click(await screen.findByRole('button', { name: /Despacho de liquidação/ }));

    const dialog = await screen.findByTestId('dispatch-dialog');
    expect(dialog).toHaveAttribute('data-standalone', 'true');
    expect(dialog).toHaveAttribute('data-process-number', '23035.000987.2026-11');
  });

  it('passa ao despacho o campus vinculado da conta e os textos personalizados na extensão', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue(null);
    render(<SuapExtensionDispatch />);
    await sendContext({ ...processContext, payload: { ...processContext.payload, despachoModelo: { fecho: 'Respeitosamente,' } } } as typeof processContext);
    fireEvent.click(await screen.findByRole('button', { name: /Despacho de liquidação/ }));

    const dialog = await screen.findByTestId('dispatch-dialog');
    expect(JSON.parse(dialog.getAttribute('data-modelo') || '{}')).toEqual({ campus: 'Mossoró', fecho: 'Respeitosamente,' });
  });

  it('oferece ata e contrato no processo sem leitura da IA, com o campus e o processo ja informados', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue(null);
    render(<SuapExtensionDispatch />);
    await sendContext();
    fireEvent.click(await screen.findByRole('button', { name: /Ata de registro de preços/ }));

    const gerador = screen.getByTestId('gerador-pregao');
    expect(gerador).toHaveAttribute('data-tipo', 'ata');
    expect(gerador).toHaveAttribute('data-processo', '23035.000987.2026-11');
    expect(gerador).toHaveAttribute('data-uasg', '158365');
    fireEvent.click(gerador);
    fireEvent.click(screen.getByRole('button', { name: /Minuta de contrato/ }));
    expect(screen.getByTestId('gerador-pregao')).toHaveAttribute('data-tipo', 'contrato');
  });

  it('ata e contrato seguem disponiveis quando o espelho do processo falha', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockRejectedValue(new Error('fora do ar'));
    render(<SuapExtensionDispatch />);
    await sendContext();
    expect(await screen.findByRole('button', { name: /Ata de registro de preços/ })).toBeInTheDocument();
  });

  it('processo ja extraido abre no despacho e permite trocar de documento', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue({ id: 'processo-1', suapId: '987', url: processContext.payload.processUrl, status: 'success' });
    render(<SuapExtensionDispatch />);
    await sendContext();
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar outro documento' }));
    expect(screen.getByRole('heading', { name: 'Gerar documento' })).toBeInTheDocument();
  });

  it('ignora mensagem com origem invalida', async () => {
    render(<SuapExtensionDispatch />);
    await sendContext(processContext, 'https://origem-invalida.exemplo');

    await Promise.resolve();
    expect(suapProcessosService.getBySuapId).not.toHaveBeenCalled();
    expect(screen.queryByTestId('dispatch-dialog')).not.toBeInTheDocument();
  });

  it('reaproveita a sessao da extensao quando o iframe nao tem sessao web propria', async () => {
    mockAuthState.user = null;
    const extClient = { from: vi.fn() } as unknown as SupabaseClient;
    const extUser = { id: 'ext-user-1' } as unknown as User;
    vi.mocked(authenticateExtensionAccessToken).mockResolvedValue({ client: extClient, user: extUser });
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue(null);

    const { unmount } = render(<SuapExtensionDispatch />);
    await sendContext({
      ...processContext,
      payload: {
        ...processContext.payload,
        extensionSession: { accessToken: 'ext-jwt-123', expiresAt: 1999999999, campusUasg: '158370' },
        despachoModelo: { fecho: 'Atenciosamente,' },
      },
    } as typeof processContext);

    await waitFor(() => expect(authenticateExtensionAccessToken).toHaveBeenCalledWith('ext-jwt-123'));
    expect(setExtensionAccessToken).toHaveBeenCalledWith('ext-jwt-123');
    await waitFor(() => expect(suapProcessosService.getBySuapId).toHaveBeenCalledWith('987', extClient));

    fireEvent.click(await screen.findByRole('button', { name: /Ata de registro de preços/ }));
    expect(screen.getByTestId('gerador-pregao')).toHaveAttribute('data-uasg', '158370');
    fireEvent.click(screen.getByTestId('gerador-pregao'));

    fireEvent.click(screen.getByRole('button', { name: /Despacho de liquidação/ }));
    const dialog = await screen.findByTestId('dispatch-dialog');
    expect(JSON.parse(dialog.getAttribute('data-modelo') || '{}')).toEqual({ campus: 'Caicó', fecho: 'Atenciosamente,' });

    unmount();
    expect(setExtensionAccessToken).toHaveBeenLastCalledWith(null);
  });

  it('busca o campus do usuario quando extensionSession nao informa campusUasg', async () => {
    mockAuthState.user = null;
    const extClient = { from: vi.fn() } as unknown as SupabaseClient;
    const extUser = { id: 'ext-user-2' } as unknown as User;
    vi.mocked(authenticateExtensionAccessToken).mockResolvedValue({ client: extClient, user: extUser });
    vi.mocked(fetchUserCampus).mockResolvedValue({ codigo: '158371', nome: 'Apodi' });
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue(null);

    render(<SuapExtensionDispatch />);
    await sendContext({
      ...processContext,
      payload: {
        ...processContext.payload,
        extensionSession: { accessToken: 'ext-jwt-456' },
      },
    } as typeof processContext);

    fireEvent.click(await screen.findByRole('button', { name: /Ata de registro de preços/ }));
    expect(fetchUserCampus).toHaveBeenCalledWith('ext-user-2');
    expect(screen.getByTestId('gerador-pregao')).toHaveAttribute('data-uasg', '158371');
  });

  it('orienta entrar pela extensao sem consultar dados quando nao ha sessao web nem token', async () => {
    mockAuthState.user = null;
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);

    render(<SuapExtensionDispatch />);
    await sendContext();

    expect(await screen.findByText(/Sessão do SIAGES necessária/)).toBeInTheDocument();
    expect(suapProcessosService.getBySuapId).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(postMessage).toHaveBeenCalledWith(SUAP_EXTENSION_DISPATCH_CLOSE_MESSAGE, SUAP_EXTENSION_ORIGIN);
    postMessage.mockRestore();
  });

  it('avisa quando o token da extensao expira ou falha na validacao', async () => {
    mockAuthState.user = null;
    vi.mocked(authenticateExtensionAccessToken).mockRejectedValue(new Error('invalid jwt'));

    render(<SuapExtensionDispatch />);
    await sendContext({
      ...processContext,
      payload: {
        ...processContext.payload,
        extensionSession: { accessToken: 'expired-jwt' },
      },
    } as typeof processContext);

    expect(await screen.findByText(/sessão da extensão expirou/i)).toBeInTheDocument();
    expect(setExtensionAccessToken).toHaveBeenCalledWith(null);
    expect(suapProcessosService.getBySuapId).not.toHaveBeenCalled();
  });

  it('alterna o tamanho do modal entre compacto e amplo e aplica o tema visual do SUAP', async () => {
    vi.mocked(suapProcessosService.getBySuapId).mockResolvedValue(null);
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);

    const { unmount } = render(<SuapExtensionDispatch />);
    await sendContext({
      ...processContext,
      payload: {
        ...processContext.payload,
        suapTheme: {
          mode: 'dark',
          bg: '#121212',
          surface: '#1e1e1e',
          border: '#333333',
          text: '#f4f4f5',
          muted: '#a1a1aa',
          primary: '#14b8aa',
          onPrimary: '#042f2e',
        },
      },
    } as typeof processContext);

    await screen.findByRole('button', { name: /Ata de registro de preços/ });
    expect(document.documentElement.dataset.suapDispatchTheme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(postMessage).toHaveBeenCalledWith(
      { source: 'siages', type: SUAP_EXTENSION_DISPATCH_RESIZE_TYPE, version: 1, payload: { size: 'compact' } },
      SUAP_EXTENSION_ORIGIN,
    );

    fireEvent.click(screen.getByRole('button', { name: /Ata de registro de preços/ }));
    expect(postMessage).toHaveBeenCalledWith(
      { source: 'siages', type: SUAP_EXTENSION_DISPATCH_RESIZE_TYPE, version: 1, payload: { size: 'full' } },
      SUAP_EXTENSION_ORIGIN,
    );

    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        origin: SUAP_EXTENSION_ORIGIN,
        source: window.parent,
        data: { source: 'siages-suap-extension', type: SUAP_EXTENSION_DISPATCH_THEME_TYPE, version: 1, payload: { mode: 'light' } },
      }));
    });
    expect(document.documentElement.dataset.suapDispatchTheme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');

    unmount();
    expect(document.documentElement.dataset.suapDispatchTheme).toBeUndefined();
    postMessage.mockRestore();
  });
});