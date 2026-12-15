import {
  BOLSA_COORDENACAO_LABEL,
  arredondarCentavos,
  competenciaLabel,
  formatarMoeda,
  type BolsaProjeto,
} from '@/lib/bolsas';

// Despachos do módulo Bolsas. Os textos ficam todos aqui (modelos ainda em validação):
// 1. do orientador para a coordenação do tipo de bolsa, ao enviar a documentação do mês;
// 2. do orientador para a Direção de Administração, pedindo o pagamento. Este sai em lote:
//    a coordenação gera, de uma vez, um despacho por projeto do lote, cada um com vários alunos.

export const BOLSA_DESPACHO_DIRECAO = 'Direção de Administração';

export type BolsistaNoDespacho = { nome: string; matricula: string; valor: number };

export type DespachoBolsaEntrada = {
  projeto: Pick<BolsaProjeto, 'titulo' | 'tipo' | 'edital' | 'processo_suap' | 'empenho' | 'orientador_nome'>;
  ano: number;
  mes: number;
  bolsistas: BolsistaNoDespacho[];
  campus: string;
};

export type DespachoGerado = { titulo: string; html: string; texto: string };

const escapar = (valor: string) =>
  valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const negrito = (valor: string, vazio: string) => `<b>${escapar(valor.trim() || `[${vazio}]`)}</b>`;

function tabelaBolsistas(bolsistas: BolsistaNoDespacho[]) {
  const ordenados = bolsistas.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const total = arredondarCentavos(ordenados.reduce((soma, item) => soma + Number(item.valor), 0));
  const linhas = ordenados
    .map(
      (item, indice) =>
        `<tr><td>${indice + 1}</td><td>${escapar(item.nome)}</td><td>${escapar(item.matricula || '-')}</td><td style="text-align:right">${formatarMoeda(item.valor)}</td></tr>`,
    )
    .join('');
  const html =
    '<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%">' +
    '<thead><tr><th>Nº</th><th>Bolsista</th><th>Matrícula</th><th>Valor</th></tr></thead>' +
    `<tbody>${linhas}</tbody>` +
    `<tfoot><tr><td colspan="3"><b>Total</b></td><td style="text-align:right"><b>${formatarMoeda(total)}</b></td></tr></tfoot>` +
    '</table>';
  const texto = [
    ...ordenados.map((item, indice) => `${indice + 1}. ${item.nome} (${item.matricula || '-'}): ${formatarMoeda(item.valor)}`),
    `Total: ${formatarMoeda(total)}`,
  ].join('\n');
  return { html, texto, total };
}

function montar(partes: { destinatario: string; assunto: string; corpoHtml: string; corpoTexto: string; tabela: ReturnType<typeof tabelaBolsistas>; assinatura: string }) {
  const html = [
    `<p>${partes.destinatario}</p>`,
    `<p><b>Assunto:</b> ${escapar(partes.assunto)}</p>`,
    `<p style="text-align:justify">${partes.corpoHtml}</p>`,
    partes.tabela.html,
    '<p>Atenciosamente,</p>',
    `<p>${negrito(partes.assinatura, 'orientador')}<br>Orientador(a) do projeto</p>`,
  ].join('\n');
  const texto = [
    partes.destinatario.replace(/<[^>]+>/g, ''),
    '',
    `Assunto: ${partes.assunto}`,
    '',
    partes.corpoTexto,
    '',
    partes.tabela.texto,
    '',
    'Atenciosamente,',
    partes.assinatura.trim() || '[orientador]',
    'Orientador(a) do projeto',
  ].join('\n');
  return { html, texto };
}

const campusHtml = (campus: string) => `<i>Campus</i> ${escapar(campus.trim() || '[campus]')}`;

/** Despacho 1: orientador → coordenação do tipo de bolsa, com a documentação do mês. */
export function gerarDespachoOrientadorCoordenacao(entrada: DespachoBolsaEntrada): DespachoGerado {
  const { projeto } = entrada;
  const mes = competenciaLabel(entrada.ano, entrada.mes, 'longo');
  const coordenacao = BOLSA_COORDENACAO_LABEL[projeto.tipo];
  const processo = projeto.processo_suap.trim();
  const tabela = tabelaBolsistas(entrada.bolsistas);
  const corpoHtml =
    `Encaminho a documentação referente a ${negrito(mes, 'mês')} do projeto "${negrito(projeto.titulo, 'projeto')}", ` +
    `aprovado no Edital nº ${negrito(projeto.edital, 'edital')}${processo ? ` (Processo nº ${negrito(processo, 'processo')})` : ''}, ` +
    'e atesto a execução das atividades pelos bolsistas relacionados abaixo, para avaliação e posterior pagamento das bolsas.';
  const corpoTexto =
    `Encaminho a documentação referente a ${mes} do projeto "${projeto.titulo.trim()}", ` +
    `aprovado no Edital nº ${projeto.edital.trim() || '[edital]'}${processo ? ` (Processo nº ${processo})` : ''}, ` +
    'e atesto a execução das atividades pelos bolsistas relacionados abaixo, para avaliação e posterior pagamento das bolsas.';
  const { html, texto } = montar({
    destinatario: `À ${escapar(coordenacao)} do ${campusHtml(entrada.campus)}`,
    assunto: `Documentação das bolsas de ${mes}`,
    corpoHtml,
    corpoTexto,
    tabela,
    assinatura: projeto.orientador_nome,
  });
  return { titulo: `Despacho à ${coordenacao}: ${projeto.titulo.trim()} (${competenciaLabel(entrada.ano, entrada.mes)})`, html, texto };
}

/** Despacho 2: orientador → Direção de Administração, pedindo o pagamento das bolsas do mês. */
export function gerarDespachoOrientadorDirecao(entrada: DespachoBolsaEntrada): DespachoGerado {
  const { projeto } = entrada;
  const mes = competenciaLabel(entrada.ano, entrada.mes, 'longo');
  const coordenacao = BOLSA_COORDENACAO_LABEL[projeto.tipo];
  const tabela = tabelaBolsistas(entrada.bolsistas);
  const valor = formatarMoeda(tabela.total);
  const corpoHtml =
    `Considerando a documentação aprovada pela ${escapar(coordenacao)}, solicito o pagamento das bolsas de ${negrito(mes, 'mês')} ` +
    `do projeto "${negrito(projeto.titulo, 'projeto')}", aprovado no Edital nº ${negrito(projeto.edital, 'edital')}, ` +
    `aos bolsistas relacionados abaixo, no valor total de ${negrito(valor, 'valor')}, referente ao empenho ${negrito(projeto.empenho, 'empenho')}.`;
  const corpoTexto =
    `Considerando a documentação aprovada pela ${coordenacao}, solicito o pagamento das bolsas de ${mes} ` +
    `do projeto "${projeto.titulo.trim()}", aprovado no Edital nº ${projeto.edital.trim() || '[edital]'}, ` +
    `aos bolsistas relacionados abaixo, no valor total de ${valor}, referente ao empenho ${projeto.empenho.trim() || '[empenho]'}.`;
  const { html, texto } = montar({
    destinatario: `À ${escapar(BOLSA_DESPACHO_DIRECAO)} do ${campusHtml(entrada.campus)}`,
    assunto: `Pagamento das bolsas de ${mes}`,
    corpoHtml,
    corpoTexto,
    tabela,
    assinatura: projeto.orientador_nome,
  });
  return { titulo: `Despacho à ${BOLSA_DESPACHO_DIRECAO}: ${projeto.titulo.trim()} (${competenciaLabel(entrada.ano, entrada.mes)})`, html, texto };
}

/** Gera em lote: um despacho à Direção por projeto, na ordem do título. */
export function gerarDespachosDoLote(entradas: DespachoBolsaEntrada[]): DespachoGerado[] {
  return entradas
    .filter((entrada) => entrada.bolsistas.length > 0)
    .slice()
    .sort((a, b) => a.projeto.titulo.localeCompare(b.projeto.titulo, 'pt-BR'))
    .map(gerarDespachoOrientadorDirecao);
}

export type ParcelaParaDespacho = {
  valor: number;
  bolsista: { nome: string; matricula: string } | null;
  projeto: (DespachoBolsaEntrada['projeto'] & { id: string }) | null;
};

/** Agrupa as bolsas de um lote por projeto: um despacho à Direção para cada projeto. */
export function entradasDeDespachoDoLote(
  lote: { ano: number; mes: number },
  parcelas: ParcelaParaDespacho[],
  campus: string,
): DespachoBolsaEntrada[] {
  const porProjeto = new Map<string, DespachoBolsaEntrada>();
  for (const parcela of parcelas) {
    if (!parcela.projeto) continue;
    const entrada = porProjeto.get(parcela.projeto.id) ?? { projeto: parcela.projeto, ano: lote.ano, mes: lote.mes, bolsistas: [], campus };
    entrada.bolsistas.push({ nome: parcela.bolsista?.nome ?? '', matricula: parcela.bolsista?.matricula ?? '', valor: Number(parcela.valor) });
    porProjeto.set(parcela.projeto.id, entrada);
  }
  return Array.from(porProjeto.values()).sort((a, b) => a.projeto.titulo.localeCompare(b.projeto.titulo, 'pt-BR'));
}
