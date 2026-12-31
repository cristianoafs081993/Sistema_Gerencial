// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  buildParticipacaoResumo,
  detectarMudancaStatusIrp,
  diasParaConclusaoIrp,
  formatCep,
  formatDataHoraCurta,
  formatEnderecoEntrega,
  formatPrazoManifestacao,
  getIrpSituacaoTone,
  getManifestacaoTone,
  isIrpPrazoEncerrado,
  mapIrpDetalhe,
  mapIrpItem,
  mapIrpLocalEntregaItem,
  mapIrpLocalEntregaManifestacao,
  mapIrpManifestacao,
  mapIrpResumo,
  matchesIrpSearch,
  normalizeIrpUasg,
  normalizeIrpUf,
  normalizeUasgCodePadded,
  parseIrpCodigoManual,
  parseIrpKey,
  resumirManifestacoes,
  sortIrpsByAberturaDesc,
} from '@/lib/irpsCompras';

describe('irpsCompras helpers', () => {
  it('normaliza UASG de 6 digitos e mapeia resumo e detalhe de IRP', () => {
    expect(normalizeIrpUasg('158366')).toBe('158366');
    expect(normalizeIrpUasg('158.366')).toBe('158366');
    expect(normalizeIrpUasg('1583')).toBeNull();
    expect(normalizeIrpUf('rn')).toBe('RN');
    expect(normalizeIrpUf(' SP ')).toBe('SP');
    expect(normalizeIrpUf('XX')).toBeNull();
    expect(normalizeUasgCodePadded('90007')).toBe('090007');
    expect(normalizeUasgCodePadded('158366')).toBe('158366');
    expect(normalizeUasgCodePadded('')).toBeNull();

    const resumo = mapIrpResumo({
      uasgGerenciadora: '158366',
      nomeUasgGerenciadora: 'CAMPUS CURRAIS NOVOS',
      anoIrp: 2026,
      sequencialIrp: 27,
      numeroIrp: '27/2026',
      contratacao: '158366-27/2026',
      tipoContratacao: 'Pregão',
      titulo: 'Apoio a eventos institucionais',
      valorEstimado: 9916889.09,
      dataAbertura: '2026-09-29',
      dataConclusaoEstimada: '2026-10-09',
      situacao: 'Finalizada',
    });

    expect(resumo).toMatchObject({
      key: '158366-2026-27',
      numeroIrp: '27/2026',
      valorEstimado: 9916889.09,
      situacao: 'Finalizada',
    });
    expect(mapIrpResumo({ titulo: 'sem chave' })).toBeNull();

    const detalhe = mapIrpDetalhe({
      uasgGerenciadora: '158366',
      anoIrp: 2026,
      sequencialIrp: 27,
      numeroProcesso: '23035.002628.2026-95',
      permitirAdesao: true,
      adesaoAta: 2,
      orcamentoSigiloso: false,
      tiposRecurso: ['Federal'],
    });

    expect(detalhe).toMatchObject({
      numeroProcesso: '23035.002628.2026-95',
      permitirAdesao: true,
      adesaoAta: 2,
      tiposRecurso: ['Federal'],
    });
  });

  it('mapeia item, local de entrega do item, manifestacao e local da manifestacao', () => {
    const item = mapIrpItem({
      uasgGerenciadora: '158366',
      anoIrp: 2026,
      sequencialIrp: 27,
      numeroItem: 1,
      numeroGrupo: 1,
      apelidoGrupo: 'Grupo 1',
      apelidoItem: 'Tenda 4x4',
      codigoItem: '13099',
      tipoItem: 'Serviço',
      quantidadeTotal: 298,
      valorEstimadoUnitario: 1282.55,
      valorEstimadoTotal: 382199.9,
      utilizaBeneficioMeEpp: true,
    });
    expect(item).toMatchObject({
      numeroItem: 1,
      numeroGrupo: 1,
      codigoItem: '13099',
      quantidadeTotal: 298,
      utilizaBeneficioMeEpp: true,
    });

    const localItem = mapIrpLocalEntregaItem({
      uasgGerenciadora: '158366',
      anoIrp: 2026,
      sequencialIrp: 27,
      numeroItem: 1,
      uasgEntrega: '152756',
      nomeUasgEntrega: 'IFRN PARNAMIRIM',
      uf: 'RN',
      municipio: 'Parnamirim',
      logradouro: 'Rua Antônia de Lima Paiva',
      bairro: 'Nova Esperança',
      cep: '59143455',
      quantidade: 1,
    });
    expect(localItem?.cep).toBe('59143455');
    expect(formatCep(localItem?.cep)).toBe('59143-455');
    expect(formatEnderecoEntrega(localItem!)).toBe('Rua Antônia de Lima Paiva, Nova Esperança · Parnamirim/RN · CEP 59143-455');

    const manifestacao = mapIrpManifestacao({
      uasgGerenciadora: '158366',
      anoIrp: 2026,
      sequencialIrp: 27,
      idManifestacao: 168265,
      numeroItem: 1,
      uasgParticipante: '152756',
      situacao: 'Aceita',
      quantidadeTotal: 1,
      pca: '152756/000025/2027',
    });
    expect(manifestacao).toMatchObject({
      idManifestacao: 168265,
      situacao: 'Aceita',
      pca: '152756/000025/2027',
    });

    const localManif = mapIrpLocalEntregaManifestacao({
      idManifestacao: 168265,
      numeroUasgEntrega: '152756',
      municipio: 'Parnamirim',
      uf: 'RN',
      quantidade: 1,
      valorTotal: 1282.55,
    });
    expect(localManif).toMatchObject({
      idManifestacao: 168265,
      numeroUasgEntrega: '152756',
      valorTotal: 1282.55,
    });
  });

  it('classifica situacoes, calcula prazos e formata datas', () => {
    expect(getIrpSituacaoTone('Aberta')).toBe('open');
    expect(getIrpSituacaoTone('Em Divulgação NDC')).toBe('ndc');
    expect(getIrpSituacaoTone('Finalizada')).toBe('finished');
    expect(getManifestacaoTone('Aceita')).toBe('accepted');
    expect(getManifestacaoTone('Em Análise')).toBe('pending');
    expect(getManifestacaoTone('Recusada')).toBe('rejected');

    const today = new Date('2026-12-30T15:00:00Z');
    expect(diasParaConclusaoIrp('2027-01-04', today)).toBe(5);
    expect(formatPrazoManifestacao(0, 'Aberta')).toBe('Encerra hoje');
    expect(formatPrazoManifestacao(1, 'Aberta')).toBe('Encerra amanhã');
    expect(formatPrazoManifestacao(5, 'Aberta')).toBe('Encerra em 5 dias');
    expect(formatPrazoManifestacao(-2, 'Aberta')).toBe('Prazo encerrado há 2 dia(s)');
    expect(formatPrazoManifestacao(5, 'Finalizada')).toBeNull();
    expect(formatDataHoraCurta('2026-10-15T12:32:40')).toBe('15/10/2026 12:32');

    expect(isIrpPrazoEncerrado({ situacao: 'Aberta', dataConclusaoEstimada: '2026-09-25' }, today)).toBe(true);
    expect(isIrpPrazoEncerrado({ situacao: 'Aberta', dataConclusaoEstimada: '2026-12-30' }, today)).toBe(false);
    expect(isIrpPrazoEncerrado({ situacao: 'Finalizada', dataConclusaoEstimada: '2026-09-25' }, today)).toBe(false);

    expect(parseIrpKey('158366-2026-27')).toEqual({
      uasgGerenciadora: '158366',
      anoIrp: 2026,
      sequencialIrp: 27,
    });
    expect(parseIrpKey('invalido')).toBeNull();

    expect(detectarMudancaStatusIrp('Aberta', 'Finalizada')).toEqual({
      mudou: true,
      anterior: 'Aberta',
      nova: 'Finalizada',
    });
    expect(detectarMudancaStatusIrp('Aberta', 'aberta')).toEqual({
      mudou: false,
      anterior: 'Aberta',
      nova: 'aberta',
    });
    expect(detectarMudancaStatusIrp(null, 'Aberta')).toEqual({
      mudou: false,
      anterior: null,
      nova: 'Aberta',
    });
  });

  it('filtra por busca sem acentos, ordena por abertura e resume manifestacoes', () => {
    const irpA = mapIrpResumo({
      uasgGerenciadora: '158366',
      anoIrp: 2026,
      sequencialIrp: 27,
      numeroIrp: '27/2026',
      titulo: 'Apoio a eventos institucionais',
      dataAbertura: '2026-09-29',
    })!;
    const irpB = mapIrpResumo({
      uasgGerenciadora: '158366',
      anoIrp: 2026,
      sequencialIrp: 29,
      numeroIrp: '29/2026',
      titulo: 'Aquisição de material esportivo',
      dataAbertura: '2026-10-14',
    })!;

    expect(sortIrpsByAberturaDesc([irpA, irpB]).map((i) => i.numeroIrp)).toEqual(['29/2026', '27/2026']);
    expect(matchesIrpSearch(irpB, 'aquisicao esportivo')).toBe(true);
    expect(matchesIrpSearch(irpA, 'esportivo')).toBe(false);

    const resumo = resumirManifestacoes([
      mapIrpManifestacao({ uasgGerenciadora: '158366', anoIrp: 2026, sequencialIrp: 27, idManifestacao: 1, uasgParticipante: '152756', situacao: 'Aceita', quantidadeTotal: 3 })!,
      mapIrpManifestacao({ uasgGerenciadora: '158366', anoIrp: 2026, sequencialIrp: 27, idManifestacao: 2, uasgParticipante: '152756', situacao: 'Em Análise', quantidadeTotal: 2 })!,
      mapIrpManifestacao({ uasgGerenciadora: '158366', anoIrp: 2026, sequencialIrp: 27, idManifestacao: 3, uasgParticipante: '158370', situacao: 'Recusada', quantidadeTotal: 1 })!,
    ]);
    expect(resumo).toEqual({
      total: 3,
      aceitas: 1,
      emAnalise: 1,
      recusadas: 1,
      quantidadeTotal: 6,
      uasgsUnicas: 2,
    });
  });

  it('interpreta codigo manual de IRP e consolida participacao da UASG', () => {
    expect(parseIrpCodigoManual('160455-73/2026')).toEqual({
      uasgGerenciadora: '160455',
      sequencialIrp: 73,
      anoIrp: 2026,
    });
    expect(parseIrpCodigoManual('160455 00073/2026')).toEqual({
      uasgGerenciadora: '160455',
      sequencialIrp: 73,
      anoIrp: 2026,
    });
    expect(parseIrpCodigoManual('16045-73/2026')).toBeNull();
    expect(parseIrpCodigoManual('160455-0/2026')).toBeNull();
    expect(parseIrpCodigoManual('invalido')).toBeNull();

    const irp = mapIrpResumo({
      uasgGerenciadora: '158366',
      anoIrp: 2026,
      sequencialIrp: 27,
      numeroIrp: '27/2026',
      titulo: 'Apoio a eventos',
      situacao: 'Aberta',
    })!;

    const participacao = buildParticipacaoResumo(
      irp,
      [
        mapIrpManifestacao({
          uasgGerenciadora: '158366',
          anoIrp: 2026,
          sequencialIrp: 27,
          idManifestacao: 10,
          numeroItem: 1,
          uasgParticipante: '152756',
          situacao: 'Aceita',
          quantidadeTotal: 4,
          dataHoraRegistro: '2026-10-01T10:00:00',
          dataAvaliacao: '2026-10-05',
        })!,
        mapIrpManifestacao({
          uasgGerenciadora: '158366',
          anoIrp: 2026,
          sequencialIrp: 27,
          idManifestacao: 11,
          numeroItem: 2,
          uasgParticipante: '152756',
          situacao: 'Em Análise',
          quantidadeTotal: 6,
          dataHoraRegistro: '2026-10-02T09:00:00',
        })!,
      ],
      2,
      { origem: 'ifrn', acompanhada: false },
    );

    expect(participacao).toMatchObject({
      origem: 'ifrn',
      acompanhada: false,
      totalManifestacoes: 2,
      itensManifestados: 2,
      aceitas: 1,
      emAnalise: 1,
      recusadas: 0,
      quantidadeTotal: 10,
      ultimaAvaliacao: '2026-10-05',
      ultimoRegistro: '2026-10-02T09:00:00',
    });
  });
});
