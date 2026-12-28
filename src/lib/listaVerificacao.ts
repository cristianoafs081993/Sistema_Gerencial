/**
 * Listas de verificação da AGU (Lei 14.133): lê os itens do próprio modelo .docx, organiza os documentos do
 * processo em lotes para a IA, confere cada citação devolvida e preenche o modelo.
 *
 * A AGU pede a localização do documento ("doc./fl.") ou "N/A" com justificativa. Por isso a IA só localiza:
 * "N/A" sai das regras escritas no modelo e o que não foi achado nunca vira "N/A" sozinho.
 */
import * as CFB from 'cfb';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export type ModeloListaId = 'compras-servicos' | 'servicos-mao-de-obra';

export type ContextoLista = {
  registroPrecos: boolean | null;
  objeto: 'compra' | 'servico' | 'misto' | null;
  continuo: boolean | null;
};

export const MODELOS_LISTA: Array<{ id: ModeloListaId; titulo: string; texto: string; url: string; fixo: Partial<ContextoLista> }> = [
  {
    id: 'compras-servicos',
    titulo: 'Compras e serviços',
    texto: 'Sem mão de obra dedicada, exceto engenharia e TIC',
    url: '/modelos/lista-verificacao-compras-servicos-agu.docx',
    fixo: {},
  },
  {
    id: 'servicos-mao-de-obra',
    titulo: 'Serviços continuados com mão de obra',
    texto: 'Limpeza, vigilância, apoio e outros com dedicação exclusiva',
    url: '/modelos/lista-verificacao-servicos-mao-de-obra-agu.docx',
    fixo: { objeto: 'servico', continuo: true },
  },
];

export type ItemLista = { id: string; secao: string; texto: string };

export type DocumentoLido = {
  /** Referência curta usada na conversa com a IA (D1, D2...). */
  ref: string;
  suapId: string;
  titulo: string;
  tipo: string;
  url: string;
  /** Documento eletrônico do SUAP não tem página: vem inteiro em `paginas[0]`. */
  paginado: boolean;
  paginas: string[];
};

export type CitacaoIa = { doc?: unknown; pagina?: unknown; trecho?: unknown };
export type ItemIa = CitacaoIa & { id?: unknown; situacao?: unknown; motivo?: unknown };
export type FatoIa = CitacaoIa & { valor?: unknown };
export type RespostaIa = {
  contexto?: { registroPrecos?: FatoIa; objeto?: FatoIa; continuo?: FatoIa };
  itens?: ItemIa[];
};

export type Evidencia = { doc: DocumentoLido; pagina: number | null; trecho: string };
export type SituacaoItem = 'localizado' | 'conferir' | 'nao_localizado' | 'nao_se_aplica';
export type AvaliacaoItem = { situacao: SituacaoItem; resposta: string; evidencias: Evidencia[]; motivo: string };
export type FatoContexto = { evidencia: Evidencia | null; origem: 'pncp' | 'documentos' | 'modelo' | 'usuario' | null };
export type ContextoIdentificado = ContextoLista & { origens: Record<keyof ContextoLista, FatoContexto> };

// ---------------------------------------------------------------- modelo .docx

function filhos(node: Element, nome: string) {
  return Array.from(node.childNodes).filter((n): n is Element => n.nodeType === 1 && (n as Element).localName === nome);
}

function textoDe(node: Element) {
  return Array.from(node.getElementsByTagNameNS(W_NS, 't')).map((t) => t.textContent ?? '').join('');
}

function entradaDocumento(cfb: CFB.CFB$Container) {
  const caminho = cfb.FullPaths.find((p) => p.replace(/^Root Entry\//, '').toLowerCase() === 'word/document.xml');
  const entrada = caminho ? CFB.find(cfb, caminho) : null;
  if (!entrada?.content) throw new Error('O modelo da lista de verificação não possui word/document.xml.');
  return entrada;
}

function lerDocumentoXml(entrada: CFB.CFB$Entry) {
  const bytes = entrada.content instanceof Uint8Array ? entrada.content : Uint8Array.from(entrada.content as number[]);
  return new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes), 'application/xml');
}

/** Linhas "item | localização" das tabelas do modelo; a primeira de cada tabela é o título da seção. */
function linhasDoModelo(doc: Document) {
  const linhas: Array<ItemLista & { celula: Element }> = [];
  Array.from(doc.getElementsByTagNameNS(W_NS, 'tbl')).forEach((tabela, t) => {
    let secao = '';
    filhos(tabela, 'tr').forEach((tr, l) => {
      const celulas = filhos(tr, 'tc');
      if (celulas.length !== 2) return;
      const texto = filhos(celulas[0], 'p').map(textoDe).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
      if (!texto) return;
      if (!secao) { secao = texto; return; }
      linhas.push({ id: `t${t + 1}l${l + 1}`, secao, texto, celula: celulas[1] });
    });
  });
  return linhas;
}

export function lerItensDoModelo(modelo: Uint8Array): ItemLista[] {
  const doc = lerDocumentoXml(entradaDocumento(CFB.read(modelo, { type: 'array' })));
  return linhasDoModelo(doc).map(({ id, secao, texto }) => ({ id, secao, texto }));
}

/** Escreve as respostas na segunda coluna do modelo. O texto da AGU não é alterado. */
export function preencherListaDocx(modelo: Uint8Array, orgao: string, respostas: Record<string, string>): Uint8Array {
  const cfb = CFB.read(modelo, { type: 'array' });
  const entrada = entradaDocumento(cfb);
  const doc = lerDocumentoXml(entrada);
  const criar = (nome: string, attrs: Record<string, string> = {}) => {
    const el = doc.createElementNS(W_NS, `w:${nome}`);
    Object.entries(attrs).forEach(([k, v]) => el.setAttributeNS(W_NS, `w:${k}`, v));
    return el;
  };

  for (const linha of linhasDoModelo(doc)) {
    const resposta = respostas[linha.id]?.trim();
    const paragrafo = filhos(linha.celula, 'p')[0];
    if (!resposta || !paragrafo) continue;
    filhos(paragrafo, 'r').forEach((r) => paragrafo.removeChild(r));
    const run = criar('r');
    const rPr = criar('rPr');
    if (resposta.startsWith('[')) rPr.appendChild(criar('highlight', { val: 'yellow' }));
    rPr.insertBefore(criar('sz', { val: '20' }), rPr.firstChild);
    run.appendChild(rPr);
    resposta.split('\n').forEach((parte, i) => {
      if (i) run.appendChild(criar('br'));
      const t = criar('t');
      t.setAttribute('xml:space', 'preserve');
      t.textContent = parte;
      run.appendChild(t);
    });
    paragrafo.appendChild(run);
  }

  const cabecalho = Array.from(doc.getElementsByTagNameNS(W_NS, 'p')).find((p) => /ÓRGÃO OU ENTIDADE PÚBLICA/.test(textoDe(p)));
  if (cabecalho && orgao) {
    const textos = Array.from(cabecalho.getElementsByTagNameNS(W_NS, 't'));
    textos.forEach((t, i) => { t.textContent = i ? '' : orgao; });
  }

  entrada.content = new TextEncoder().encode(new XMLSerializer().serializeToString(doc)) as unknown as CFB.CFB$Blob;
  return Uint8Array.from(CFB.write(cfb, { type: 'array', fileType: 'zip', compression: true }) as ArrayLike<number>);
}

// ---------------------------------------------------------------- lotes de texto

/** Uma lista de verificação anterior cita todos os documentos e enganaria a busca. */
export function ehListaDeVerificacao(titulo: string) {
  return /lista de verificac|check ?-?list/.test(normalizar(titulo, true));
}

const DOC_PRIORIDADE_ALTA = /\b(dfd|etp|tr|pb|srp)\b|formalizacao da demanda|estudo tecnico|termo de referencia|projeto basico|mapa de (?:gerenciamento de )?riscos|edital|minuta|contrato|ata de registro|portaria|equipe de planejamento|parecer|juridic|autorizacao|aprovacao|disponibilidade orcamentaria|declaracao orcamentaria|previsao orcamentaria|dotacao|pesquisa de precos|mapa comparativo|planilha de custos|orcamento estimado|justificativa|despacho/;
const DOC_PRIORIDADE_BAIXA = /certidao|sicaf|cndt|fgts|cadin|catalogo|folder|prospecto|ficha tecnica|comprovante|nota fiscal|boleto|recibo|contrato social|procuracao|identidade|cnh/;

/**
 * Prioridade para distribuir o orçamento de OCR entre PDFs escaneados:
 * 0 = peças centrais da licitação; 1 = demais documentos; 2 = anexos secundários/certidões.
 */
export function prioridadeDocumentoOcr(titulo: string, tipo = ''): 0 | 1 | 2 {
  const texto = normalizar(`${tipo} ${titulo}`, true);
  if (DOC_PRIORIDADE_ALTA.test(texto)) return 0;
  if (DOC_PRIORIDADE_BAIXA.test(texto)) return 2;
  return 1;
}

export type CandidatoOcrDocumento = {
  id: string;
  titulo: string;
  tipo?: string;
  paginasEscaneadas: number[];
};

const LIMITE_INICIAL_POR_PRIORIDADE: Record<0 | 1 | 2, number> = { 0: 6, 1: 4, 2: 2 };

/**
 * Seleciona quais páginas escaneadas de um documento entram na primeira passada:
 * primeiras N-1 páginas + última página (onde costumam ficar assinaturas e aprovações).
 */
function amostraInicialPaginas(paginas: number[], limite: number): number[] {
  if (paginas.length <= limite) return [...paginas];
  if (limite <= 1) return paginas.slice(0, 1);
  return [...paginas.slice(0, limite - 1), paginas[paginas.length - 1]];
}

/**
 * Distribui o orçamento global de páginas OCR entre os PDFs escaneados do processo em duas passadas:
 * 1) cobertura justa por prioridade (peças centrais primeiro, amostrando início + fim de PDFs longos);
 * 2) preenchimento das páginas restantes se ainda sobrar orçamento global.
 */
export function selecionarPaginasParaOcr(
  documentos: CandidatoOcrDocumento[],
  orcamentoGlobal: number,
): Record<string, { selecionadas: number[]; puladas: number[] }> {
  const ordenados = documentos
    .map((doc, ordem) => ({ doc, ordem, prioridade: prioridadeDocumentoOcr(doc.titulo, doc.tipo ?? '') }))
    .sort((a, b) => a.prioridade - b.prioridade || a.ordem - b.ordem);

  const escolhidas = new Map<string, Set<number>>(documentos.map((d) => [d.id, new Set<number>()]));
  let restante = Math.max(0, Math.floor(orcamentoGlobal));

  // Passada 1: garante cobertura dos documentos prioritários (primeiras páginas + assinatura final).
  for (const { doc, prioridade } of ordenados) {
    if (restante <= 0) break;
    const alvo = amostraInicialPaginas(doc.paginasEscaneadas, Math.min(LIMITE_INICIAL_POR_PRIORIDADE[prioridade], restante));
    const set = escolhidas.get(doc.id)!;
    for (const pagina of alvo) {
      if (restante <= 0) break;
      if (!set.has(pagina)) {
        set.add(pagina);
        restante -= 1;
      }
    }
  }

  // Passada 2: se sobrou orçamento, completa o miolo na mesma ordem de prioridade.
  for (const { doc } of ordenados) {
    if (restante <= 0) break;
    const set = escolhidas.get(doc.id)!;
    for (const pagina of doc.paginasEscaneadas) {
      if (restante <= 0) break;
      if (!set.has(pagina)) {
        set.add(pagina);
        restante -= 1;
      }
    }
  }

  return Object.fromEntries(documentos.map((doc) => {
    const set = escolhidas.get(doc.id)!;
    const selecionadas = doc.paginasEscaneadas.filter((p) => set.has(p));
    const puladas = doc.paginasEscaneadas.filter((p) => !set.has(p));
    return [doc.id, { selecionadas, puladas }];
  }));
}

/**
 * Remove antes da chamada à IA os itens que já são garantidamente "N/A" pelo modelo escolhido
 * ou pelo PNCP, economizando prompt, saída e latência sem perder o preenchimento automático.
 */
export function filtrarItensParaIa(itens: ItemLista[], contextoInicial: ContextoLista): ItemLista[] {
  const filtrados = itens.filter((item) => !motivoNaoSeAplica(item, contextoInicial));
  return filtrados.length ? filtrados : itens;
}

/**
 * Texto dos documentos em partes de até `limite` caracteres, com a referência e a página de cada trecho.
 * Documento grande continua na parte seguinte, com o cabeçalho repetido.
 */
export function montarLotes(documentos: DocumentoLido[], limite: number): string[] {
  const lotes: string[] = [];
  let atual = '';
  for (const doc of documentos) {
    const cabecalho = `\n### ${doc.ref} | ${doc.tipo || 'Documento'} | ${doc.titulo}\n`;
    let aberto = false;
    doc.paginas.forEach((pagina, i) => {
      const marca = doc.paginado ? `[${doc.ref} p. ${i + 1}]\n` : '';
      const espaco = Math.max(1, limite - cabecalho.length - marca.length - 1);
      for (let inicio = 0; inicio < pagina.length; inicio += espaco) {
        const trecho = `${marca}${pagina.slice(inicio, inicio + espaco)}\n`;
        const extra = aberto ? trecho.length : cabecalho.length + trecho.length;
        if (atual && atual.length + extra > limite) { lotes.push(atual); atual = ''; aberto = false; }
        if (!aberto) { atual += cabecalho; aberto = true; }
        atual += trecho;
      }
    });
  }
  if (atual) lotes.push(atual);
  return lotes;
}

// ---------------------------------------------------------------- conferência das citações

function normalizar(texto: string, comEspacos = false) {
  const base = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return comEspacos ? base.replace(/\s+/g, ' ') : base.replace(/[^a-z0-9]/g, '');
}

const TRECHO_MINIMO = 12;

/** Só vale a citação cujo trecho existe mesmo no documento; a página errada é corrigida. */
export function conferirCitacao(documentos: DocumentoLido[], citacao: CitacaoIa): Evidencia | null {
  const ref = String(citacao.doc ?? '').trim().toUpperCase();
  const doc = documentos.find((d) => d.ref === ref);
  const trecho = typeof citacao.trecho === 'string' ? citacao.trecho.replace(/\s+/g, ' ').trim() : '';
  const alvo = normalizar(trecho);
  if (!doc || alvo.length < TRECHO_MINIMO) return null;
  const indicada = Number(citacao.pagina) - 1;
  const contem = (i: number) => normalizar(doc.paginas[i] ?? '').includes(alvo);
  const indice = indicada >= 0 && indicada < doc.paginas.length && contem(indicada) ? indicada : doc.paginas.findIndex((_, i) => contem(i));
  if (indice >= 0) return { doc, pagina: doc.paginado ? indice + 1 : null, trecho };
  // O trecho pode ter sido cortado pela quebra de página.
  const inicio = doc.paginas.findIndex((p, i) => i + 1 < doc.paginas.length && normalizar(p + doc.paginas[i + 1]).includes(alvo));
  return inicio >= 0 ? { doc, pagina: doc.paginado ? inicio + 1 : null, trecho } : null;
}

export function localizacao({ doc, pagina }: Evidencia) {
  return `${doc.titulo} (doc. ${doc.suapId}${pagina ? `, p. ${pagina}` : ''})`;
}

// ---------------------------------------------------------------- contexto e regras de "N/A"

const SEM_ORIGEM: FatoContexto = { evidencia: null, origem: null };

function lerFato<T>(respostas: RespostaIa[], campo: keyof ContextoLista, documentos: DocumentoLido[], ler: (v: unknown) => T | null) {
  const achados = respostas.flatMap((r) => {
    const fato = r.contexto?.[campo];
    const valor = fato ? ler(fato.valor) : null;
    const evidencia = fato && valor !== null ? conferirCitacao(documentos, fato) : null;
    return evidencia && valor !== null ? [{ valor, evidencia }] : [];
  });
  // Documentos que se contradizem: ninguém decide pela pessoa.
  return achados.length && achados.every((a) => a.valor === achados[0].valor) ? achados[0] : null;
}

const simNao = (v: unknown) => (v === 'sim' ? true : v === 'nao' ? false : null);
const objetoIa = (v: unknown): ContextoLista['objeto'] => (v === 'compra' || v === 'servico' || v === 'misto' ? v : null);

/** Modelo escolhido > PNCP (pregão já publicado) > documentos do processo. */
export function identificarContexto(
  fixo: Partial<ContextoLista>,
  srpPncp: boolean | null,
  respostas: RespostaIa[],
  documentos: DocumentoLido[],
): ContextoIdentificado {
  const srp = srpPncp === null ? lerFato(respostas, 'registroPrecos', documentos, simNao) : null;
  const objeto = fixo.objeto === undefined ? lerFato(respostas, 'objeto', documentos, objetoIa) : null;
  const continuo = fixo.continuo === undefined ? lerFato(respostas, 'continuo', documentos, simNao) : null;
  const origem = (fato: { evidencia: Evidencia } | null): FatoContexto => (fato ? { evidencia: fato.evidencia, origem: 'documentos' } : SEM_ORIGEM);
  return {
    registroPrecos: srpPncp ?? srp?.valor ?? null,
    objeto: fixo.objeto ?? objeto?.valor ?? null,
    continuo: fixo.continuo ?? continuo?.valor ?? null,
    origens: {
      registroPrecos: srpPncp === null ? origem(srp) : { evidencia: null, origem: 'pncp' },
      objeto: fixo.objeto === undefined ? origem(objeto) : { evidencia: null, origem: 'modelo' },
      continuo: fixo.continuo === undefined ? origem(continuo) : { evidencia: null, origem: 'modelo' },
    },
  };
}

/** Só as exclusões escritas no próprio modelo da AGU. */
export function motivoNaoSeAplica(item: ItemLista, contexto: ContextoLista): keyof ContextoLista | null {
  const secao = normalizar(item.secao, true);
  const texto = normalizar(item.texto, true);
  if (contexto.registroPrecos === false && secao.includes('sistema de registro de precos')) return 'registroPrecos';
  if (contexto.registroPrecos === true && texto.includes('nao se aplica a registro de precos')) return 'registroPrecos';
  if (contexto.objeto === 'servico' && secao.includes('especifica para aquisicoes')) return 'objeto';
  if (contexto.continuo === true && texto.includes('nao se aplica a contratos de servicos ou fornecimento continuos')) return 'continuo';
  return null;
}

function justificativa(campo: keyof ContextoLista, contexto: ContextoIdentificado) {
  const texto = campo === 'registroPrecos'
    ? contexto.registroPrecos ? 'licitação para registro de preços' : 'a licitação não é para registro de preços'
    : campo === 'objeto' ? 'o objeto é serviço, e não aquisição' : 'contratação de natureza contínua';
  const { evidencia } = contexto.origens[campo];
  return `N/A – ${texto}${evidencia ? `. Ver ${localizacao(evidencia)}` : ''}`;
}

const ORDEM: Record<'localizado' | 'conferir', number> = { localizado: 0, conferir: 1 };
const MAX_EVIDENCIAS = 3;

/** Resposta de cada item: citação conferida > regra do modelo > "não localizado". */
export function avaliarItens(
  itens: ItemLista[],
  respostas: RespostaIa[],
  documentos: DocumentoLido[],
  contexto: ContextoIdentificado,
): Record<string, AvaliacaoItem> {
  return Object.fromEntries(itens.map((item) => {
    const achados = respostas.flatMap((r) => r.itens ?? [])
      .filter((r) => r.id === item.id && (r.situacao === 'localizado' || r.situacao === 'duvida'))
      .map((r) => {
        const evidencia = conferirCitacao(documentos, r);
        const motivo = typeof r.motivo === 'string' ? r.motivo.trim().slice(0, 400) : '';
        return {
          situacao: evidencia && r.situacao === 'localizado' ? 'localizado' as const : 'conferir' as const,
          evidencia,
          motivo: evidencia ? motivo : 'A IA indicou um documento, mas o trecho citado não foi encontrado nele.',
        };
      })
      .sort((a, b) => ORDEM[a.situacao] - ORDEM[b.situacao] || Number(!a.evidencia) - Number(!b.evidencia));

    const situacao = achados[0]?.situacao;
    const evidencias = achados
      .filter((a) => a.situacao === situacao && a.evidencia)
      .map((a) => a.evidencia as Evidencia)
      .filter((e, i, todas) => todas.findIndex((o) => localizacao(o) === localizacao(e)) === i)
      .slice(0, MAX_EVIDENCIAS);
    const locais = evidencias.map(localizacao).join('; ');
    if (situacao === 'localizado') return [item.id, { situacao, resposta: locais, evidencias, motivo: achados[0].motivo }];

    const campo = motivoNaoSeAplica(item, contexto);
    if (campo) return [item.id, { situacao: 'nao_se_aplica', resposta: justificativa(campo, contexto), evidencias: [], motivo: 'Exclusão prevista no modelo da AGU.' }];
    if (situacao === 'conferir') {
      return [item.id, { situacao, resposta: locais ? `[Conferir: ${locais}]` : '[Não localizado: conferir no processo]', evidencias, motivo: achados[0].motivo }];
    }
    return [item.id, { situacao: 'nao_localizado', resposta: '[Não localizado: conferir no processo]', evidencias: [], motivo: '' }];
  })) as Record<string, AvaliacaoItem>;
}
