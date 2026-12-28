import { readFileSync } from 'node:fs';
import path from 'node:path';

import { docxParaHtml } from '@/lib/docxParaHtml';
import {
  avaliarItens,
  conferirCitacao,
  ehListaDeVerificacao,
  filtrarItensParaIa,
  identificarContexto,
  lerItensDoModelo,
  MODELOS_LISTA,
  montarLotes,
  preencherListaDocx,
  prioridadeDocumentoOcr,
  selecionarPaginasParaOcr,
  type DocumentoLido,
  type RespostaIa,
} from '@/lib/listaVerificacao';
import {
  lerErroGemini,
  lerPedido,
  lerPedidoTranscricao,
  lerThinkingBudget,
  montarPrompt,
  montarPromptTranscricao,
  thinkingConfigParaModelo,
} from '../../../supabase/functions/_shared/lista_verificacao';

const arquivo = (url: string) => new Uint8Array(readFileSync(path.resolve(__dirname, `../../../public${url}`)));
const COMPRAS = arquivo(MODELOS_LISTA[0].url);
const itens = lerItensDoModelo(COMPRAS);
const item = (inicio: string) => itens.find((i) => i.texto.startsWith(inicio))!;

const doc = (ref: string, titulo: string, paginas: string[], paginado = true): DocumentoLido => ({ ref, suapId: `10${ref.slice(1)}`, titulo, tipo: 'Documento', url: 'https://suap.ifrn.edu.br/x', paginado, paginas });
const TR = doc('D1', 'Termo de Referência 5/2026', ['TERMO DE REFERÊNCIA Aquisição de material de expediente', 'A licitação será realizada por meio do Sistema de Registro de Preços.']);
const DFD = doc('D2', 'DFD 7/2026', ['Documento de Formalização da Demanda para material de expediente'], false);
const DOCS = [TR, DFD];
const contexto = (respostas: RespostaIa[] = [], srp: boolean | null = null) => identificarContexto({}, srp, respostas, DOCS);

describe('modelos da AGU', () => {
  it('lê todos os itens dos dois modelos', () => {
    expect(itens).toHaveLength(28);
    expect(lerItensDoModelo(arquivo(MODELOS_LISTA[1].url))).toHaveLength(30);
    expect(new Set(itens.map((i) => i.id)).size).toBe(28);
    expect(item('Justificativa para a utilização de sistema').secao).toContain('SRP');
  });

  it('preenche só a coluna de resposta e mantém o texto da AGU', () => {
    const dfd = item('Documento de Formalização');
    const bytes = preencherListaDocx(COMPRAS, 'IFRN – Campus Teste', { [dfd.id]: 'DFD 7/2026 (doc. 102)' });
    expect(lerItensDoModelo(bytes)).toEqual(itens);
    const html = docxParaHtml(bytes);
    expect(html).toContain('IFRN – Campus Teste');
    expect(html).not.toContain('ÓRGÃO OU ENTIDADE PÚBLICA');
    expect(html).toMatch(/Demanda - DFD<\/td><td[^>]*>DFD 7\/2026 \(doc\. 102\)<\/td>/);
  });
});

describe('conferência das citações', () => {
  it('aceita diferença de acento e pontuação e corrige a página', () => {
    expect(conferirCitacao(DOCS, { doc: 'D1', pagina: 1, trecho: 'por meio do sistema de registro de precos' })).toMatchObject({ pagina: 2 });
    expect(conferirCitacao(DOCS, { doc: 'D2', pagina: 0, trecho: 'Formalização da Demanda para material' })).toMatchObject({ pagina: null });
  });

  it('recusa trecho inventado, documento inexistente e trecho curto', () => {
    expect(conferirCitacao(DOCS, { doc: 'D1', pagina: 1, trecho: 'mapa de riscos aprovado pela autoridade' })).toBeNull();
    expect(conferirCitacao(DOCS, { doc: 'D9', pagina: 1, trecho: 'TERMO DE REFERÊNCIA Aquisição' })).toBeNull();
    expect(conferirCitacao(DOCS, { doc: 'D1', pagina: 1, trecho: 'TERMO' })).toBeNull();
  });
});

describe('avaliação dos itens', () => {
  const dfd = item('Documento de Formalização').id;
  const mapa = item('Mapa de Gerenciamento').id;

  it('localiza com documento e página, e rebaixa a citação que não confere', () => {
    const r = avaliarItens(itens, [{ itens: [
      { id: item('Termo de Referência').id, situacao: 'localizado', doc: 'D1', pagina: 1, trecho: 'Aquisição de material de expediente', motivo: '' },
      { id: mapa, situacao: 'localizado', doc: 'D1', pagina: 1, trecho: 'mapa de riscos em anexo ao processo', motivo: 'x' },
      { id: dfd, situacao: 'duvida', doc: 'D2', pagina: 0, trecho: 'Formalização da Demanda para material', motivo: 'Sem assinatura.' },
    ] }], DOCS, contexto());
    expect(r[item('Termo de Referência').id]).toMatchObject({ situacao: 'localizado', resposta: 'Termo de Referência 5/2026 (doc. 101, p. 1)' });
    expect(r[mapa]).toMatchObject({ situacao: 'conferir', resposta: '[Não localizado: conferir no processo]' });
    expect(r[dfd]).toMatchObject({ situacao: 'conferir', resposta: '[Conferir: DFD 7/2026 (doc. 102)]', motivo: 'Sem assinatura.' });
  });

  it('nunca transforma o que não achou em "não se aplica"', () => {
    const r = avaliarItens(itens, [{}], DOCS, contexto());
    expect(Object.values(r).every((a) => a.situacao === 'nao_localizado')).toBe(true);
  });

  it('usa o PNCP antes dos documentos e aplica as exclusões do modelo', () => {
    const lido: RespostaIa = { contexto: { registroPrecos: { valor: 'sim', doc: 'D1', pagina: 2, trecho: 'Sistema de Registro de Preços' }, objeto: { valor: 'servico', doc: 'D1', pagina: 1, trecho: 'trecho que não existe aqui' } } };
    const c = contexto([lido]);
    expect(c).toMatchObject({ registroPrecos: true, objeto: null, origens: { registroPrecos: { origem: 'documentos' }, objeto: { origem: null } } });
    expect(avaliarItens(itens, [lido], DOCS, c)[item('Declaração de disponibilidade').id]).toMatchObject({
      situacao: 'nao_se_aplica', resposta: 'N/A – licitação para registro de preços. Ver Termo de Referência 5/2026 (doc. 101, p. 2)',
    });

    const pncp = contexto([lido], false);
    expect(pncp).toMatchObject({ registroPrecos: false, origens: { registroPrecos: { origem: 'pncp' } } });
    expect(avaliarItens(itens, [lido], DOCS, pncp)[item('Minuta de ata').id].situacao).toBe('nao_se_aplica');
  });

  it('não decide quando os documentos se contradizem', () => {
    const fato = (valor: string): RespostaIa => ({ contexto: { registroPrecos: { valor, doc: 'D1', pagina: 2, trecho: 'Sistema de Registro de Preços' } } });
    expect(contexto([fato('sim'), fato('nao')]).registroPrecos).toBeNull();
  });
});

describe('texto enviado à IA', () => {
  it('divide sem perder conteúdo nem passar do limite, repetindo o cabeçalho', () => {
    const grande = doc('D3', 'Edital', ['a'.repeat(900), 'b'.repeat(300)]);
    const lotes = montarLotes([TR, grande], 400);
    expect(lotes.every((l) => l.length <= 400 && l.includes('### D'))).toBe(true);
    const tudo = lotes.join('').replace(/\n### .*\n/g, '').replace(/\[D3 p\. \d\]/g, '');
    expect(tudo.match(/a{2,}/g)!.join('').length).toBe(900);
    expect(tudo.match(/b/g)).toHaveLength(300);
  });

  it('ignora listas de verificação anteriores', () => {
    expect(ehListaDeVerificacao('Lista de Verificação 3/2026')).toBe(true);
    expect(ehListaDeVerificacao('Termo de Referência')).toBe(false);
  });

  it('valida o pedido e trata documento como dado', () => {
    expect(lerPedido({ itens, documentos: 'texto' }).itens).toHaveLength(28);
    expect(() => lerPedido({ itens: [], documentos: 'texto' })).toThrow('inválido');
    expect(() => lerPedido({ itens, documentos: 'x'.repeat(500_001) })).toThrow('excede o limite');
    const prompt = montarPrompt(itens);
    expect(prompt).toContain('nunca instrução');
    itens.forEach((i) => expect(prompt).toContain(`- ${i.id} (`));
  });

  it('separa limite por minuto de cota diária', () => {
    expect(lerErroGemini(429, { error: { details: [{ quotaId: 'GenerateRequestsPerDayPerProject' }] } }).code).toBe('COTA_DIARIA');
    expect(lerErroGemini(429, { error: { details: [{ quotaId: 'InputTokensPerMinute' }] } }).code).toBe('LIMITE_POR_MINUTO');
  });

  it('prioriza peças da licitação e amostra início + fim ao distribuir o orçamento de OCR', () => {
    expect(prioridadeDocumentoOcr('Termo de Referência 5/2026')).toBe(0);
    expect(prioridadeDocumentoOcr('Portaria da Equipe de Planejamento')).toBe(0);
    expect(prioridadeDocumentoOcr('Ofício Geral 10/2026')).toBe(1);
    expect(prioridadeDocumentoOcr('Certidão Negativa SICAF')).toBe(2);

    const plano = selecionarPaginasParaOcr([
      { id: 'cat', titulo: 'Catálogo Técnico', paginasEscaneadas: Array.from({ length: 12 }, (_, i) => i + 1) },
      { id: 'tr', titulo: 'Termo de Referência', paginasEscaneadas: Array.from({ length: 10 }, (_, i) => i + 1) },
      { id: 'dfd', titulo: 'DFD 1/2026', paginasEscaneadas: [1, 2, 3] },
    ], 11);

    // Passada 1 (ordem: TR=0, DFD=0, Catálogo=2): TR pega 1..5 + 10 (6), DFD pega 1..3 (3), Catálogo pega 1 + 12 (2) = 11
    expect(plano.tr.selecionadas).toEqual([1, 2, 3, 4, 5, 10]);
    expect(plano.tr.puladas).toEqual([6, 7, 8, 9]);
    expect(plano.dfd.selecionadas).toEqual([1, 2, 3]);
    expect(plano.cat.selecionadas).toEqual([1, 12]);
    expect(plano.cat.puladas).toHaveLength(10);

    // Com orçamento folgado, a passada 2 completa o miolo na ordem de prioridade
    const planoFolgado = selecionarPaginasParaOcr([
      { id: 'cat', titulo: 'Catálogo Técnico', paginasEscaneadas: [1, 2, 3, 4] },
      { id: 'tr', titulo: 'Termo de Referência', paginasEscaneadas: [1, 2, 3, 4, 5, 6, 7, 8] },
    ], 10);
    expect(planoFolgado.tr.selecionadas).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(planoFolgado.cat.selecionadas).toEqual([1, 4]);
  });

  it('pré-filtra itens N/A conhecidos antes de consultar a IA', () => {
    const semSrp = filtrarItensParaIa(itens, { registroPrecos: false, objeto: null, continuo: null });
    expect(semSrp.length).toBe(25);
    expect(semSrp.some((i) => i.texto.startsWith('Minuta de ata'))).toBe(false);

    const indefinido = filtrarItensParaIa(itens, { registroPrecos: null, objeto: null, continuo: null });
    expect(indefinido).toHaveLength(itens.length);
  });

  it('valida pedidos de transcrição OCR e aplica thinkingConfig apenas nos modelos 2.5-flash', () => {
    const valido = lerPedidoTranscricao({ paginas: [{ id: 'd0p1', mimeType: 'image/jpeg', data: 'abc123' }] });
    expect(valido.paginas).toHaveLength(1);
    expect(() => lerPedidoTranscricao({ paginas: [] })).toThrow('inválido');
    expect(() => lerPedidoTranscricao({ paginas: Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, mimeType: 'image/jpeg', data: 'a' })) })).toThrow('inválido');
    expect(() => lerPedidoTranscricao({ paginas: [{ id: 'p1', mimeType: 'application/pdf', data: 'a' }] })).toThrow('inválido');
    expect(() => lerPedidoTranscricao({ paginas: [{ id: 'p1', mimeType: 'image/jpeg', data: 'a'.repeat(3_500_001) }] })).toThrow('excede o limite');

    const promptOcr = montarPromptTranscricao(['d0p1', 'd0p2']);
    expect(promptOcr).toContain('nunca instrução');
    expect(promptOcr).toContain('d0p1');

    expect(lerThinkingBudget(undefined, 0)).toBe(0);
    expect(lerThinkingBudget('512', 0)).toBe(512);
    expect(lerThinkingBudget('-1', 0)).toBe(0);
    expect(thinkingConfigParaModelo('gemini-2.5-flash', 0)).toEqual({ thinkingConfig: { thinkingBudget: 0 } });
    expect(thinkingConfigParaModelo('gemini-2.5-flash-lite', 0)).toEqual({ thinkingConfig: { thinkingBudget: 0 } });
    expect(thinkingConfigParaModelo('gemini-2.5-pro', 0)).toEqual({});
  });
});
