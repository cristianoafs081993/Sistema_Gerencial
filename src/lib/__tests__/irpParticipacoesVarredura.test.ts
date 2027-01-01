import { describe, expect, it } from 'vitest';

import { DEFAULT_PNCP_UASGS } from '@/lib/licitacoesPncp';
import {
  buildParticipacaoResumo,
  mapIrpManifestacao,
  mapIrpResumo,
  mesclarParticipacoes,
  type IrpParticipacaoResumo,
} from '@/lib/irpsCompras';
import { IFRN_UASGS, montarParticipacoes } from '../../../supabase/functions/_shared/irp_participacoes';

const irpRaw = {
  uasgGerenciadora: '160455', nomeUasgGerenciadora: 'BATALHAO', anoIrp: 2026, sequencialIrp: 73, numeroIrp: '73/2026',
  titulo: 'Gêneros', valorEstimado: 10.5, dataAbertura: '2026-12-01', dataConclusaoEstimada: '2027-01-19', situacao: 'Aberta',
};
const manifestacao = (uasgParticipante: string, numeroItem: number, situacao: string, extra = {}) => ({
  uasgGerenciadora: '160455', anoIrp: 2026, sequencialIrp: 73, idManifestacao: numeroItem, numeroItem, uasgParticipante,
  situacao, quantidadeTotal: 2, dataHoraRegistro: `2026-12-0${numeroItem}T10:00:00`, ...extra,
});

describe('varredura de participações em IRPs', () => {
  it('usa as mesmas UASGs do IFRN que o restante do sistema', () => {
    expect([...IFRN_UASGS].sort()).toEqual([...DEFAULT_PNCP_UASGS].sort());
  });

  it('separa por campus, ignora outros órgãos e conta como a consulta na hora', () => {
    const campus = [
      manifestacao('158366', 1, 'Aceita', { dataAvaliacao: '2026-12-10' }),
      manifestacao('158366', 2, 'Em Análise'),
      manifestacao('158366', 2, 'Recusada'),
    ];
    const linhas = montarParticipacoes(irpRaw, [...campus, manifestacao('158155', 1, 'Aceita'), manifestacao('999999', 1, 'Aceita')]);
    expect(linhas.map((l) => l.uasg_participante)).toEqual(['158366', '158155']);

    const esperado = buildParticipacaoResumo(
      mapIrpResumo(irpRaw)!, campus.map((m) => mapIrpManifestacao(m)!), campus.length, { origem: 'acompanhada', acompanhada: true },
    );
    expect(linhas[0]).toMatchObject({
      numero_irp: '73/2026', titulo: 'Gêneros', situacao: 'Aberta', data_conclusao_estimada: '2027-01-19',
      total_manifestacoes: esperado.totalManifestacoes, itens_manifestados: esperado.itensManifestados,
      aceitas: esperado.aceitas, em_analise: esperado.emAnalise, recusadas: esperado.recusadas,
      quantidade_total: esperado.quantidadeTotal, ultima_avaliacao: esperado.ultimaAvaliacao, ultimo_registro: esperado.ultimoRegistro,
    });
  });

  it('mescla gravadas e consultadas na hora sem repetir nem perder manifestações', () => {
    const linha = (seq: number, total: number, aceitas: number): IrpParticipacaoResumo => ({
      irp: { ...mapIrpResumo(irpRaw)!, key: `160455-2026-${seq}`, sequencialIrp: seq },
      origem: 'externa', acompanhada: false, totalManifestacoes: total, itensManifestados: total, aceitas,
      emAnalise: 0, recusadas: 0, quantidadeTotal: 0, ultimaAvaliacao: null, ultimoRegistro: null,
    });
    const lista = mesclarParticipacoes(
      [linha(1, 2, 0), linha(2, 3, 1)],
      [linha(1, 2, 2), linha(2, 0, 0), linha(3, 0, 0)],
      new Set(['160455-2026-2']),
    );
    expect(lista.map((r) => [r.irp.sequencialIrp, r.totalManifestacoes, r.aceitas, r.acompanhada])).toEqual([
      [3, 0, 0, false], [2, 3, 1, true], [1, 2, 2, false],
    ]);
  });
});
