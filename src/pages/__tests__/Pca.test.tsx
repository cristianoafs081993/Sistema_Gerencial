import type { ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Pca from '@/pages/Pca';
import { useAuth } from '@/contexts/AuthContext';
import { agruparPcaPorContratacao, mapPncpPcaItem } from '@/lib/pcaCompras';
import { pcaComprasService } from '@/services/pcaCompras';

vi.mock('@/components/HeaderParts', () => ({
  HeaderSubtitle: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HeaderActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/pcaCompras', () => ({
  pcaComprasService: { getCampusPcaContext: vi.fn(), getRedeIfrnPca: vi.fn(), syncYear: vi.fn() },
}));

const itens = [
  { numeroItem: 1, codigoItem: '461092', pdmDescricao: 'SAL', descricao: 'TIPO: REFINADO', quantidade: 300, unidadeFornecimento: 'KG' },
  { numeroItem: 2, codigoItem: null, descricao: 'PRODUTOS QUÍMICOS', quantidade: 0 },
].map((raw) => mapPncpPcaItem({
  cnpj: '10877412000168',
  codigoUnidade: '158366',
  anoPca: 2026,
  classificacaoCatalogoId: 1,
  grupoContratacaoCodigo: '158366-2/2026',
  grupoContratacaoNome: 'Insumos para unidade industrial',
  ...raw,
})!);

const contratacoes = agruparPcaPorContratacao(itens).map((contratacao) => ({
  ...contratacao,
  estagio: 'planejado',
  vinculoOficial: false,
  itensAtendidosCount: 0,
  itensAtendidosKeys: [],
  valorItensAtendidos: 0,
  diasParaInicio: null,
  diasParaFim: null,
  irps: [],
  pregoes: [],
  atas: [],
  contratos: [],
}));

function Destino() {
  const { state } = useLocation();
  return <pre data-testid="destino">{JSON.stringify(state)}</pre>;
}

function renderPage(canAccessScreen: (id: string) => boolean) {
  vi.mocked(useAuth).mockReturnValue({ userCampus: null, isSuperAdmin: false, canAccessScreen } as never);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/pca']}>
        <Routes>
          <Route path="/pca" element={<Pca />} />
          <Route path="/pesquisa-precos" element={<Destino />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Pca: seleção para pesquisa de preços', () => {
  beforeEach(() => {
    vi.mocked(pcaComprasService.getCampusPcaContext).mockResolvedValue({ contratacoes, warnings: [] } as never);
  });

  it('leva os materiais marcados para a pesquisa de preços', async () => {
    renderPage(() => true);
    fireEvent.click(await screen.findByText('Insumos para unidade industrial'));
    const sheet = await screen.findByRole('dialog');

    expect(within(sheet).getByRole('checkbox', { name: 'Selecionar PRODUTOS QUÍMICOS' })).toBeDisabled();
    fireEvent.click(within(sheet).getByRole('checkbox', { name: /Selecionar todos/ }));
    expect(within(sheet).getByText('1 item selecionado')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Pesquisar preços' }));

    const state = JSON.parse((await screen.findByTestId('destino')).textContent ?? '{}');
    expect(state.pcaPriceResearch.items).toHaveLength(1);
    expect(state.pcaPriceResearch.items[0]).toMatchObject({ catalogCode: '461092', quantity: 300, unit: 'KG' });
  });

  it('não mostra a seleção para quem não acessa a Pesquisa de Preços', async () => {
    renderPage((id) => id !== 'pesquisa-precos');
    fireEvent.click(await screen.findByText('Insumos para unidade industrial'));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
