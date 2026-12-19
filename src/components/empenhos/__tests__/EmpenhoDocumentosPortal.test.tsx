import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach } from 'vitest';

const getDocumentosPortalPorEmpenho = vi.hoisted(() => vi.fn());
vi.mock('@/services/transparencia', () => ({
  transparenciaService: { getDocumentosPortalPorEmpenho },
}));

import { EmpenhoDocumentosPortal } from '../EmpenhoDocumentosPortal';

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <EmpenhoDocumentosPortal numero="2026NE000058" ug="158366" enabled />
    </QueryClientProvider>,
  );
}

describe('EmpenhoDocumentosPortal', () => {
  beforeEach(() => getDocumentosPortalPorEmpenho.mockReset());

  it('lista NS e OB com observação, NP/RP ligada e totais', async () => {
    getDocumentosPortalPorEmpenho.mockResolvedValue({
      sincronizadoEm: '2026-12-18T12:00:00Z',
      documentos: [
        {
          documento: '2026NS001905', docTipo: 'NS', dataEmissao: '2026-12-15', favorecidoNome: 'LAUANE ANIELI FERNANDES DA SILVA',
          valor: 400, valorDocumento: null, observacao: 'APROPRIACAO DE DESPESA, PROCESSO 23035.003536.2026-22',
          processo: '23035.003536.2026-22', documentoHabilId: '2026RP000264', vinculoMetodo: 'processo_favorecido',
        },
        {
          documento: '2026OB000601', docTipo: 'OB', dataEmissao: '2026-09-08', favorecidoNome: 'PEDRO OTAVIO DE ARAUJO FERNANDES',
          valor: 400, valorDocumento: 400, observacao: 'PAGAMENTO DA BOLSA', processo: '23035.002436.2026-89',
          documentoHabilId: null, vinculoMetodo: null,
        },
      ],
    });

    renderPanel();

    expect(await screen.findByText('2026NS001905')).toBeInTheDocument();
    expect(getDocumentosPortalPorEmpenho).toHaveBeenCalledWith('2026NE000058', '158366');
    expect(screen.getByText('2026RP000264')).toBeInTheDocument();
    expect(screen.getByText(/PROCESSO 23035.003536.2026-22/)).toBeInTheDocument();
    expect(screen.getByText('Não identificada')).toBeInTheDocument();
    expect(screen.getByTestId('portal-docs-resumo')).toHaveTextContent(/Liquidado \(NS\):\s*R\$\s*400,00/);
    expect(screen.getByText(/1 documento\(s\) sem NP\/RP identificada/)).toBeInTheDocument();
  });

  it('avisa quando o empenho ainda não foi consultado no Portal', async () => {
    getDocumentosPortalPorEmpenho.mockResolvedValue({ sincronizadoEm: null, documentos: [] });
    renderPanel();
    expect(await screen.findByText(/ainda não foi consultado no Portal da Transparência/)).toBeInTheDocument();
  });
});
