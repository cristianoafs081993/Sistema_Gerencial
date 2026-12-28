import { readFileSync } from 'node:fs';
import path from 'node:path';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { ListaVerificacaoPainel } from '@/components/suap/ListaVerificacaoPainel';
import { lerItensDoModelo, MODELOS_LISTA } from '@/lib/listaVerificacao';
import { licitacoesPncpService } from '@/services/licitacoesPncp';
import { carregarModeloLista, lerDocumentosDoProcesso, localizarItensComIa } from '@/services/listaVerificacao';

vi.mock('@/services/listaVerificacao', () => ({ carregarModeloLista: vi.fn(), lerDocumentosDoProcesso: vi.fn(), localizarItensComIa: vi.fn() }));
vi.mock('@/components/licitacoes/MinutaEditorDialog', () => ({
  MinutaEditorDialog: ({ minutas }: { minutas: Array<{ html: string; assunto: string }> }) => (minutas[0] ? <div data-testid="minuta" data-assunto={minutas[0].assunto}>{minutas[0].html.replace(/<[^>]+>/g, ' ')}</div> : null),
}));

const modelo = new Uint8Array(readFileSync(path.resolve(__dirname, `../../../../public${MODELOS_LISTA[0].url}`)));
const itens = lerItensDoModelo(modelo);
const id = (inicio: string) => itens.find((i) => i.texto.startsWith(inicio))!.id;
const documentos = [{ ref: 'D1', suapId: '101', titulo: 'DFD 7/2026', tipo: 'DFD', url: 'https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/101/', paginado: false, paginas: ['Formalização da demanda de material de expediente'] }];

describe('ListaVerificacaoPainel', () => {
  beforeEach(() => {
    vi.mocked(carregarModeloLista).mockResolvedValue(modelo);
    vi.mocked(lerDocumentosDoProcesso).mockResolvedValue({ documentos, avisos: ['Edital: não foi lido (erro).'] });
    vi.mocked(localizarItensComIa).mockResolvedValue([{ itens: [{ id: id('Documento de Formalização'), situacao: 'duvida', doc: 'D1', pagina: 0, trecho: 'demanda de material de expediente', motivo: 'Sem assinatura.' }] }]);
    vi.spyOn(licitacoesPncpService, 'buscarPregoesDoProcesso').mockResolvedValue([{ srp: false }] as never);
  });

  const abrir = () => render(
    <QueryClientProvider client={new QueryClient()}>
      <ListaVerificacaoPainel suapId="321" processo="23035.000123.2026-11" campusNome="Teste" onVoltar={vi.fn()} onFechar={vi.fn()} />
    </QueryClientProvider>,
  );

  it('mostra o que conferir, usa o registro de preços do PNCP e gera o documento com as correções', async () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: /Compras e serviços/ }));

    expect(await screen.findByText('Edital: não foi lido (erro).')).toBeInTheDocument();
    expect(vi.mocked(localizarItensComIa).mock.calls[0][0]).toHaveLength(25);
    expect(screen.getByText('dado do PNCP')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Não se aplica (3)' })).toBeInTheDocument();
    expect(screen.getByText(/^25 item\(ns\) para conferir ou preencher/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Conferir (1)' }));
    const linha = screen.getByText('Sem assinatura.').closest('li')!;
    expect(within(linha).getByText('Sem assinatura.')).toBeInTheDocument();
    expect(within(linha).getByRole('link', { name: /Abrir documento/ })).toHaveAttribute('href', documentos[0].url);
    fireEvent.click(within(linha).getByRole('button', { name: /Conferi, está certo/ }));
    expect(within(linha).getByRole('textbox')).toHaveValue('DFD 7/2026 (doc. 101)');

    fireEvent.click(screen.getByRole('button', { name: 'Gerar documento' }));
    const minuta = screen.getByTestId('minuta');
    expect(minuta).toHaveTextContent('DFD 7/2026 (doc. 101)');
    expect(minuta).toHaveTextContent('N/A – a licitação não é para registro de preços');
    expect(minuta).toHaveTextContent('Campus Teste');
    expect(minuta.dataset.assunto).toContain('23035.000123.2026-11');
  });

  it('mostra o erro e permite tentar de novo', async () => {
    vi.mocked(lerDocumentosDoProcesso).mockRejectedValue(new Error('A extensão não respondeu.'));
    abrir();
    fireEvent.click(screen.getByRole('button', { name: /Compras e serviços/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('A extensão não respondeu.'));
    expect(screen.getByRole('button', { name: /Compras e serviços/ })).toBeEnabled();
  });
});
