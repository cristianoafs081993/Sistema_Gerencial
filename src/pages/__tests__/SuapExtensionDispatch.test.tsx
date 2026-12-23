import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { SUAP_EXTENSION_DISPATCH_READY_MESSAGE, SUAP_EXTENSION_ORIGIN } from '@/lib/suapExtensionDispatch';
import SuapExtensionDispatch from '@/pages/SuapExtensionDispatch';
import { suapProcessosService } from '@/services/suapProcessos';
import type { SuapProcesso } from '@/types';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' }, userCampus: { codigo: '158365', nome: 'Mossoró' } }) }));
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
  beforeEach(() => vi.clearAllMocks());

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
});