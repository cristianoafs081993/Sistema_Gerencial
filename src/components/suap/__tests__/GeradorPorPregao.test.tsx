import { readFileSync } from 'node:fs';
import path from 'node:path';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { GeradorPorPregao, type TipoDocumentoPregao } from '@/components/suap/GeradorPorPregao';
import { gerarMinutaAtaDocx } from '@/lib/ataRegistroPrecosMinuta';
import { parseSuapClonePayloadFromFragment } from '@/lib/suapCloneAutomation';
import { licitacoesPncpService, mapLicitacaoPncpRow } from '@/services/licitacoesPncp';
import { baixarArquivo, montarMinutasAta } from '@/services/minutasAtaRegistroPrecos';

vi.mock('@/services/minutasAtaRegistroPrecos', async () => ({
  ...(await vi.importActual<typeof import('@/services/minutasAtaRegistroPrecos')>('@/services/minutasAtaRegistroPrecos')),
  montarMinutasAta: vi.fn(),
  baixarArquivo: vi.fn(),
}));
vi.mock('@/components/licitacoes/MinutaContratoButton', () => ({
  MinutaContratoButton: ({ abertoInicial }: { abertoInicial?: boolean }) => <div data-testid="contrato" data-aberto={String(abertoInicial)} />,
}));
vi.mock('@/components/Editor/RichTextEditor', () => ({
  default: ({ content, onChange, toolbarRight, permiteTabelas }: { content: string; onChange: (html: string) => void; toolbarRight?: React.ReactNode; permiteTabelas?: boolean }) => (
    <div>
      {toolbarRight}
      <button type="button" onClick={() => onChange('<p>texto editado</p>')}>editar</button>
      <div data-testid="editor" data-tabelas={String(permiteTabelas)} >{content.replace(/<[^>]+>/g, ' ')}</div>
    </div>
  ),
}));

const pregao = (extra: Record<string, unknown> = {}) => mapLicitacaoPncpRow({
  id: '1', numero_controle_pncp: '10877412000168-1-000339/2026', ano_compra: 2026, sequencial_compra: 339, numero_compra: '29',
  processo: '23035.003373.2025-05', objeto_compra: 'Materiais esportivos', modalidade_nome: 'Pregão - Eletrônico', uasg_codigo: '158366',
  srp: true, valor_total_homologado: 9078, updated_at: '2026-12-01', ...extra,
});
const item = {
  numeroItem: 1, descricao: 'Banco regulável', materialOuServico: 'Material', unidadeMedida: 'Unidade', quantidade: 6, valorUnitarioEstimado: null,
  valorTotalEstimado: null, valorTotalHomologado: 9078, situacaoItem: null, criterioJulgamento: null, tipoBeneficio: null, temResultado: true,
  resultados: [{ fornecedorNi: '45264257000270', fornecedorNome: 'ATEC', porteFornecedor: 'ME', quantidadeHomologada: 6, valorUnitarioHomologado: 1513, valorTotalHomologado: 9078, percentualDesconto: null, dataResultado: null }],
};
const modelo = new Uint8Array(readFileSync(path.resolve(__dirname, '../../../../public/modelos/modelo-ata-registro-precos-agu-nov25.docx')));

function abrir(tipo: TipoDocumentoPregao, processo = '') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <GeradorPorPregao tipo={tipo} processo={processo} uasgInicial="158366" onVoltar={vi.fn()} onFechar={vi.fn()} />
    </QueryClientProvider>,
  );
}
const digitar = (rotulo: string, value: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value } });

describe('GeradorPorPregao', () => {
  let porNumero: ReturnType<typeof vi.spyOn>;
  let detalhe: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    porNumero = vi.spyOn(licitacoesPncpService, 'buscarPregoesPorNumero').mockResolvedValue([pregao()]);
    vi.spyOn(licitacoesPncpService, 'buscarPregoesDoProcesso').mockResolvedValue([]);
    detalhe = vi.spyOn(licitacoesPncpService, 'getDetalhe').mockResolvedValue({ itens: [item], atas: [], contratos: [] });
  });

  it('mostra o numero com 5 digitos enquanto a pessoa digita e aceita colar numero e ano', async () => {
    abrir('ata');
    expect(screen.getByRole('button', { name: 'Buscar' })).toBeDisabled();
    digitar('Número', '29/2026');
    expect(screen.getByLabelText('Número')).toHaveValue('29');
    expect(screen.getByLabelText('Ano')).toHaveValue('2026');
    expect(screen.getByText('00029/2026')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(porNumero).toHaveBeenCalledWith({ uasg: '158366', numero: '29', ano: '2026' }));
    expect(await screen.findByText('Materiais esportivos')).toBeInTheDocument();
    expect(detalhe).not.toHaveBeenCalled();
  });

  it('gera a ata, baixa o arquivo da AGU sem edicao e cria no SUAP com o texto editado', async () => {
    vi.mocked(montarMinutasAta).mockImplementation(async (p, fornecedores) => fornecedores.map((fornecedor) => {
      const dados = { numeroAta: '00003/2026', fornecedor, pregao: { numeroControlePncp: p.numeroControlePncp, numeroCompra: '29', anoCompra: 2026, processo: p.processo, objeto: p.objetoCompra, uasgCodigo: '158366', campusNome: 'Campus Currais Novos', cidade: 'Currais Novos/RN' } };
      return { nome: 'Minuta_ARP.docx', bytes: gerarMinutaAtaDocx(modelo, dados), dados };
    }));
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    abrir('ata');
    digitar('Número', '29');
    digitar('Ano', '2026');
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Usar o pregão 00029/2026' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar ata' }));

    const dialogo = await screen.findByRole('dialog', { name: /Ata de registro de preços 00003\/2026/ });
    expect(within(dialogo).getByTestId('editor')).toHaveTextContent('1.1. A presente Ata tem por objeto');
    expect(within(dialogo).getByTestId('editor')).toHaveAttribute('data-tabelas', 'true');

    const { bytes } = (await vi.mocked(montarMinutasAta).mock.results[0].value)[0];
    fireEvent.click(within(dialogo).getByRole('button', { name: /Baixar \.docx/ }));
    const baixado = vi.mocked(baixarArquivo).mock.calls[0];
    expect(baixado[1]).toBe('Minuta_ARP.docx');
    expect(baixado[0].size).toBe(bytes.length);

    fireEvent.click(within(dialogo).getByRole('button', { name: 'editar' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: /Baixar \.docx/ }));
    expect(vi.mocked(baixarArquivo).mock.calls[1][0].size).not.toBe(bytes.length);

    expect(within(dialogo).getByRole('button', { name: /Criar no SUAP/ })).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText('Documento modelo no SUAP (ID)'), { target: { value: '1026154' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: /Criar no SUAP/ }));
    const url = new URL(String(open.mock.calls[0][0]));
    expect(url.pathname).toBe('/documento_eletronico/clonar_documento/1026154/');
    const payload = parseSuapClonePayloadFromFragment(url.hash);
    expect(payload?.subject).toBe('Ata de Registro de Preços 00003/2026 - Pregão 00029/2026 - ATEC');
    expect(payload?.contentHtml).toContain('texto editado');
    expect(localStorage.getItem('siages-minuta-ata-suap-modelo')).toBe('1026154');
  });

  it('sugere o pregao do proprio processo e abre a minuta de contrato', async () => {
    vi.mocked(licitacoesPncpService.buscarPregoesDoProcesso).mockResolvedValue([pregao({ srp: false })]);
    abrir('contrato', '23035.003373.2025-05');
    expect(await screen.findByRole('heading', { name: 'Pregão deste processo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Usar o pregão 00029/2026' }));
    expect(await screen.findByTestId('contrato')).toHaveAttribute('data-aberto', 'true');
  });

  it('explica quando o pregao nao existe, nao e SRP ou nao tem vencedor', async () => {
    vi.mocked(licitacoesPncpService.buscarPregoesPorNumero).mockResolvedValueOnce([]).mockResolvedValue([pregao({ srp: false })]);
    abrir('ata');
    digitar('Número', '77');
    digitar('Ano', '2026');
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O pregão 00077/2026 de Currais Novos não está no SIAGES');
    digitar('Número', '29');
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Usar o pregão 00029/2026' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('não é de registro de preços');
  });
});
