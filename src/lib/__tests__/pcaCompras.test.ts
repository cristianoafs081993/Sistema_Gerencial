// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  agruparPcaPorContratacao,
  buildCampiResumoRede,
  buildOportunidadesConjuntas,
  buildPncpPcaUrl,
  cruzarPcaComBaseSiages,
  deduplicatePcaItens,
  mapPgcDetalheItem,
  mapPncpPcaItem,
  mapPncpUnidadePca,
  mergePncpWithPgcItens,
  normalizeContratacaoKey,
  normalizeLicitacaoNumeroAno,
  parseGrupoContratacaoArtefato,
} from '@/lib/pcaCompras';
import { extractPregaoItemCodes } from '@/services/pcaCompras';

describe('pcaCompras (PNCP + PGC)', () => {
  it('monta URL oficial do PCA no PNCP e normaliza chaves deterministicas', () => {
    expect(buildPncpPcaUrl('10.877.412/0001-68', 2026, 4)).toBe(
      'https://pncp.gov.br/app/pca/10877412000168/2026/4',
    );
    expect(parseGrupoContratacaoArtefato('158366-29/2026', 2026)).toEqual({
      numeroArtefato: 29,
      anoArtefato: 2026,
      descricaoArtefato: '29/2026',
    });
    expect(parseGrupoContratacaoArtefato('7/2026', 2026)).toEqual({
      numeroArtefato: 7,
      anoArtefato: 2026,
      descricaoArtefato: '7/2026',
    });
    expect(parseGrupoContratacaoArtefato(null, 2026)).toBeNull();

    expect(normalizeContratacaoKey('158366-00029/2026')).toBe('158366-29/2026');
    expect(normalizeLicitacaoNumeroAno('00029/2026')).toBe('29/2026');
    expect(normalizeLicitacaoNumeroAno('00029', 2026)).toBe('29/2026');
    expect(normalizeLicitacaoNumeroAno('90002/2024')).toBe('90002/2024');
    expect(normalizeLicitacaoNumeroAno('00029', null)).toBeNull();
  });

  it('extrai catalogoCodigoItem no formato real do PNCP', () => {
    expect(
      extractPregaoItemCodes({
        itens: [
          { numeroItem: 1, catalogoCodigoItem: '639127' },
          { numeroItem: 2, catalogoCodigoItem: '639128' },
          { numeroItem: 3, catalogoCodigoItem: null },
        ],
      }),
    ).toEqual(['639127', '639128']);
  });

  it('mapeia unidade e item do PNCP preservando categoria completa, orcamento do exercicio e fallback de descricao', () => {
    const unidade = mapPncpUnidadePca({
      cnpj: '10877412000168',
      codigoUnidade: '158366',
      nomeUnidade: 'INST.FED.DO R.G.DO NORTE/CAMPUS CURRAIS NOVOS',
      anoPca: 2026,
      sequencialPca: 4,
      numeroControlePNCP: '10877412000168-0-000004/2026',
      quantidade: 296,
      valorTotal: 6801502.48,
      dataPublicacaoPncp: '2025-04-01T16:32:48',
      dataAtualizacao: '2026-10-20T14:33:37',
    });
    expect(unidade).not.toBeNull();
    expect(unidade?.urlPncp).toBe('https://pncp.gov.br/app/pca/10877412000168/2026/4');

    const itemSemDescricao = mapPncpPcaItem(
      {
        anoPca: 2026,
        cnpj: '10877412000168',
        codigoUnidade: '158366',
        numeroItem: 561,
        categoriaItemPcaNome: 'Soluções de TIC',
        classificacaoCatalogoId: 2,
        classificacaoSuperiorCodigo: '7830',
        classificacaoSuperiorNome: 'EQUIPAMENTO PARA GINÁSTICA E RECREAÇÃO',
        codigoItem: null,
        descricao: null,
        pdmCodigo: null,
        pdmDescricao: null,
        grupoContratacaoCodigo: '158366-29/2026',
        grupoContratacaoNome: 'CONTRATAÇÃO MATERIAL GINÁSTICO',
        unidadeRequisitante: 'DIAD/CN',
        unidadeFornecimento: '-',
        quantidade: 0,
        valorUnitario: 0,
        valorTotal: 1514.74,
        valorOrcamentoExercicio: 1200.5,
        dataDesejada: '2026-12-30',
        sequencialPca: 4,
      },
      unidade,
    );

    expect(itemSemDescricao).not.toBeNull();
    expect(itemSemDescricao?.fonte).toBe('pncp');
    expect(itemSemDescricao?.categoriaItemPca).toBe('Soluções de TIC');
    expect(itemSemDescricao?.tipoItem).toBe('S');
    expect(itemSemDescricao?.descricaoItemCatalogo).toBe('EQUIPAMENTO PARA GINÁSTICA E RECREAÇÃO');
    expect(itemSemDescricao?.siglaUnidadeFornecimento).toBeNull();
    expect(itemSemDescricao?.unidadeRequisitante).toBe('DIAD/CN');
    expect(itemSemDescricao?.valorOrcamentoExercicio).toBe(1200.5);
    expect(itemSemDescricao?.dataDesejada).toBe('2026-12-30');
    expect(itemSemDescricao?.urlPncp).toBe('https://pncp.gov.br/app/pca/10877412000168/2026/4');
  });

  it('mescla itens do PNCP com PGC sem duplicar, enriquecendo cronograma/DFD e preservando itens exclusivos de cada fonte', () => {
    const unidade = mapPncpUnidadePca({
      cnpj: '10877412000168',
      codigoUnidade: '158366',
      anoPca: 2026,
      sequencialPca: 4,
      numeroControlePNCP: '10877412000168-0-000004/2026',
    });

    const pncp561 = mapPncpPcaItem(
      {
        anoPca: 2026,
        cnpj: '10877412000168',
        codigoUnidade: '158366',
        numeroItem: 561,
        categoriaItemPcaNome: 'Material',
        classificacaoCatalogoId: 1,
        classificacaoSuperiorCodigo: '7830',
        classificacaoSuperiorNome: 'EQUIPAMENTO PARA GINÁSTICA',
        grupoContratacaoCodigo: '158366-29/2026',
        grupoContratacaoNome: 'CONTRATAÇÃO MATERIAL GINÁSTICO',
        quantidade: 0,
        valorUnitario: 0,
        valorTotal: 1514.74,
        valorOrcamentoExercicio: 1514.74,
        dataDesejada: '2026-12-30',
        sequencialPca: 4,
      },
      unidade,
    )!;

    const pncpExclusivo = mapPncpPcaItem(
      {
        anoPca: 2026,
        cnpj: '10877412000168',
        codigoUnidade: '158366',
        numeroItem: 274,
        categoriaItemPcaNome: 'Material',
        classificacaoCatalogoId: 1,
        classificacaoSuperiorCodigo: '8915',
        classificacaoSuperiorNome: 'FRUTAS, VERDURAS E LEGUMES',
        grupoContratacaoCodigo: '158366-23/2026',
        grupoContratacaoNome: 'Aquisição de gêneros alimentícios para merenda escolar',
        valorTotal: 20618.6,
        dataDesejada: '2026-06-10',
        sequencialPca: 4,
      },
      unidade,
    )!;

    const pgc561Antigo = mapPgcDetalheItem({
      codigoUasg: '158366',
      orgao: '10877412000168',
      numeroArtefato: 29,
      anoArtefato: 2026,
      anoPcaProjetoCompra: 2026,
      numeroItemPncp: 561,
      tipoItem: 'M',
      quantidadeItem: 1,
      valorUnitarioItem: 1514.74,
      valorTotalItem: 1514.74,
      descricaoObjetoDfd: 'Objeto antigo',
      dataHoraAtualizacaoItem: '2026-09-01T10:00:00',
    })!;

    const pgc561Novo = mapPgcDetalheItem({
      codigoUasg: '158366',
      orgao: '10877412000168',
      numeroArtefato: 29,
      anoArtefato: 2026,
      anoPcaProjetoCompra: 2026,
      numeroItemPncp: 561,
      tipoItem: 'M',
      itemSustentavel: true,
      nivelPrioridadeDfd: 2,
      codigoAreaDfd: '7410',
      quantidadeItem: 1,
      valorUnitarioItem: 1514.74,
      valorTotalItem: 1514.74,
      descricaoObjetoDfd: 'Equipamentos esportivos e ginásticos para o campus',
      tituloProjetoCompra: 'PE Esporte 2026',
      descricaoProjetoCompra: 'Projeto completo do PGC',
      dataInicioProcessoCompra: '2026-10-01',
      dataFimProcessoCompra: '2026-11-30',
      duracaoProcessoCompra: 60,
      statusContratacaoExecucao: 1,
      dataHoraAtualizacaoItem: '2026-10-08T10:59:32',
    })!;

    const pgcExclusivo = mapPgcDetalheItem({
      codigoUasg: '158366',
      orgao: '10877412000168',
      numeroArtefato: 99,
      anoArtefato: 2026,
      anoPcaProjetoCompra: 2026,
      numeroItemPncp: 999,
      tipoItem: 'S',
      valorTotalItem: 5000,
      descricaoObjetoDfd: 'Serviço só no PGC',
    })!;

    expect(deduplicatePcaItens([pgc561Antigo, pgc561Novo])).toHaveLength(1);

    const merged = mergePncpWithPgcItens([pncp561, pncpExclusivo], [pgc561Antigo, pgc561Novo, pgcExclusivo]);
    expect(merged.itens).toHaveLength(3);
    expect(merged.origens).toEqual({
      pncpItensCount: 2,
      pgcDeduplicadoCount: 2,
      itensEnriquecidosCount: 1,
      itensSomentePncpCount: 1,
      itensSomentePgcCount: 1,
    });

    const enriched = merged.itens.find((i) => i.numeroItemPncp === 561)!;
    expect(enriched.fonte).toBe('pncp+pgc');
    expect(enriched.quantidadeItem).toBe(1);
    expect(enriched.valorOrcamentoExercicio).toBe(1514.74);
    expect(enriched.dataDesejada).toBe('2026-12-30');
    expect(enriched.dataInicioProcessoCompra).toBe('2026-10-01');
    expect(enriched.tituloProjetoCompra).toBe('PE Esporte 2026');
    expect(enriched.descricaoProjetoCompra).toBe('Projeto completo do PGC');
    expect(enriched.nivelPrioridadeDfd).toBe(2);
    expect(enriched.itemSustentavel).toBe(true);
    expect(enriched.urlPncp).toBe('https://pncp.gov.br/app/pca/10877412000168/2026/4');

    const contratacoes = agruparPcaPorContratacao(merged.itens);
    expect(contratacoes).toHaveLength(3);
    const grupo29 = contratacoes.find((c) => c.grupoContratacaoCodigo === '158366-29/2026')!;
    expect(grupo29.fontes).toBe('pncp+pgc');
    expect(grupo29.valorOrcamentoExercicio).toBe(1514.74);
    expect(grupo29.nivelPrioridadeDfd).toBe(2);

    const resumoRede = buildCampiResumoRede(contratacoes);
    expect(resumoRede).toHaveLength(1);
    expect(resumoRede[0].urlPncp).toBe('https://pncp.gov.br/app/pca/10877412000168/2026/4');
  });

  it('cruza estritamente por chaves deterministicas e rejeita falsos positivos por texto ou ano diferente', () => {
    const pcaEsporte = mapPncpPcaItem({
      anoPca: 2026,
      cnpj: '10877412000168',
      codigoUnidade: '158366',
      numeroItem: 566,
      categoriaItemPcaNome: 'Material',
      classificacaoCatalogoId: 1,
      codigoItem: '639127',
      grupoContratacaoCodigo: '158366-29/2026',
      grupoContratacaoNome: 'Aquisição de materiais esportivos e manutenção predial',
      valorTotal: 36860,
      dataDesejada: '2026-12-30',
    })!;

    const pcaGlp = mapPncpPcaItem({
      anoPca: 2026,
      cnpj: '10877412000168',
      codigoUnidade: '158366',
      numeroItem: 310,
      categoriaItemPcaNome: 'Material',
      classificacaoCatalogoId: 1,
      codigoItem: '461515',
      grupoContratacaoCodigo: '158366-14/2026',
      grupoContratacaoNome: 'Aquisição de Material de Consumo Almoxarifado',
      valorTotal: 5000,
      dataDesejada: '2026-08-10',
    })!;

    const pcaAlmoxPendente = mapPncpPcaItem({
      anoPca: 2026,
      cnpj: '10877412000168',
      codigoUnidade: '158366',
      numeroItem: 311,
      categoriaItemPcaNome: 'Material',
      classificacaoCatalogoId: 1,
      codigoItem: '999999',
      grupoContratacaoCodigo: '158366-14/2026',
      grupoContratacaoNome: 'Aquisição de Material de Consumo Almoxarifado',
      valorTotal: 200000,
      dataDesejada: '2026-08-10',
    })!;

    const pcaSemMatch = mapPncpPcaItem({
      anoPca: 2026,
      cnpj: '10877412000168',
      codigoUnidade: '158366',
      numeroItem: 100,
      categoriaItemPcaNome: 'Serviço',
      classificacaoCatalogoId: 2,
      codigoItem: null,
      grupoContratacaoCodigo: '158366-1/2026',
      grupoContratacaoNome: 'Contratação de serviços continuados de manutenção predial e limpeza',
      valorTotal: 55000,
      dataDesejada: '2026-05-01',
    })!;

    const contratacoes = agruparPcaPorContratacao([pcaEsporte, pcaGlp, pcaAlmoxPendente, pcaSemMatch]);

    const cruzadas = cruzarPcaComBaseSiages({
      contratacoes,
      irps: [
        {
          key: '158366-2026-29',
          numeroIrp: '29/2026',
          contratacao: '158366-29/2026',
          situacao: 'Finalizada',
          titulo: 'Materiais esportivos',
        },
        {
          // Mesmo texto do objeto, mas sem chave oficial de contratacao igual -> NAO deve casar
          key: '158366-2026-99',
          numeroIrp: '99/2026',
          contratacao: '158366-99/2026',
          situacao: 'Aberta',
          titulo: 'Serviços continuados de manutenção predial e limpeza',
        },
      ],
      pregoes: [
        {
          numeroControlePncp: 'pncp-pe-29',
          numeroCompra: '29',
          anoCompra: 2026,
          modalidade: 'Pregão - Eletrônico',
          objeto: 'Materiais esportivos',
          valorEstimado: 40000,
          valorHomologado: 35000,
          srp: true,
          codigosItens: ['639127'],
        },
        {
          // Mesmo numero (1/2026) e mesmo texto que pcaSemMatch, mas sem CATMAT/CATSER -> NAO deve casar
          numeroControlePncp: 'pncp-pe-1',
          numeroCompra: '1',
          anoCompra: 2026,
          objeto: 'Contratação de serviços continuados de manutenção predial e limpeza',
          valorEstimado: 200000,
          valorHomologado: 190000,
          srp: false,
          codigosItens: [],
        },
        {
          // PNCP omitiu codigo de item, mas a Ata 00002/2026 gerada por ele tem CATMAT 461515 -> back-link deterministico
          numeroControlePncp: 'pncp-pe-90003',
          numeroCompra: '90003',
          anoCompra: 2026,
          objeto: 'Recarga de GLP',
          valorEstimado: 5000,
          valorHomologado: 4800,
          srp: true,
          codigosItens: [],
        },
      ],
      atas: [
        {
          ataKey: '158366-00005/2026',
          numeroAta: '00005/2026',
          numeroCompra: '00029',
          anoCompra: 2026,
          objeto: 'Esportes',
          vigenciaFinal: '2027-12-08',
          codigosItens: ['639127'],
        },
        {
          ataKey: '158366-00002/2026',
          numeroAta: '00002/2026',
          numeroCompra: '90003',
          anoCompra: 2026,
          objeto: 'GLP',
          vigenciaFinal: '2027-06-03',
          codigosItens: ['461515'],
        },
      ],
      contratos: [
        {
          // Contrato exato do PE 29/2026 -> DEVE casar com pcaEsporte
          id: 'ct-exato',
          numero: '00050/2026',
          fornecedorNome: 'Fornecedor Esporte Ltda',
          objeto: 'Esportes',
          valorGlobal: 35000,
          vigenciaFim: '2027-12-08',
          licitacaoNumero: '00029/2026',
          modalidade: 'Pregão',
        },
        {
          // Mesmo numero e ano (29/2026) mas modalidade Dispensa != Pregao -> NAO deve casar
          id: 'ct-dispensa-colisao',
          numero: '00051/2026',
          fornecedorNome: 'Outro Fornecedor Dispensa',
          objeto: 'Dispensa 29/2026',
          valorGlobal: 8000,
          vigenciaFim: '2027-12-08',
          licitacaoNumero: '00029/2026',
          modalidade: 'Dispensa',
        },
        {
          // Mesmo numero (29) mas ano 2024 -> NAO deve casar com PE 29/2026
          id: 'ct-ano-errado',
          numero: '00028/2024',
          fornecedorNome: 'Outro Fornecedor',
          objeto: 'Aquisição de materiais esportivos e manutenção predial',
          valorGlobal: 10000,
          vigenciaFim: '2027-01-01',
          licitacaoNumero: '00029/2024',
        },
        {
          // Contrato antigo que so bate por texto com pcaSemMatch -> NAO deve casar
          id: 'ct-texto',
          numero: '00028/2023',
          fornecedorNome: 'Empresa Manutenção',
          objeto: 'Contratação de serviços continuados de manutenção predial e limpeza',
          valorGlobal: 100000,
          vigenciaFim: '2027-01-01',
          licitacaoNumero: '00004/2023',
        },
      ],
      today: new Date('2026-07-01T12:00:00Z'),
    });

    const esporte = cruzadas.find((c) => c.grupoContratacaoCodigo === '158366-29/2026')!;
    expect(esporte.estagio).toBe('contrato');
    expect(esporte.vinculoOficial).toBe(true);
    expect(esporte.valorItensAtendidos).toBe(36860);
    expect(esporte.irps).toHaveLength(1);
    expect(esporte.pregoes).toHaveLength(1);
    expect(esporte.atas).toHaveLength(1);
    expect(esporte.contratos.map((c) => c.id)).toEqual(['ct-exato']);

    // Grupo 14/2026 tem 2 itens (5k + 200k), mas so 1 item (GLP 461515) casou na Ata -> atendimento-parcial!
    const almox = cruzadas.find((c) => c.grupoContratacaoCodigo === '158366-14/2026')!;
    expect(almox.estagio).toBe('atendimento-parcial');
    expect(almox.vinculoOficial).toBe(false);
    expect(almox.itensCount).toBe(2);
    expect(almox.itensAtendidosCount).toBe(1);
    expect(almox.valorItensAtendidos).toBe(5000);
    expect(almox.atas.map((a) => a.numeroAta)).toEqual(['00002/2026']);
    expect(almox.pregoes.map((p) => p.numeroCompra)).toEqual(['90003']);

    const semMatch = cruzadas.find((c) => c.grupoContratacaoCodigo === '158366-1/2026')!;
    expect(semMatch.estagio).toBe('atrasado');
    expect(semMatch.itensAtendidosCount).toBe(0);
    expect(semMatch.valorItensAtendidos).toBe(0);
    expect(semMatch.irps).toHaveLength(0);
    expect(semMatch.pregoes).toHaveLength(0);
    expect(semMatch.atas).toHaveLength(0);
    expect(semMatch.contratos).toHaveLength(0);
  });

  it('identifica oportunidades conjuntas usando classificacaoSuperior quando item PNCP nao tem PDM', () => {
    const itemA = mapPncpPcaItem({
      anoPca: 2026,
      cnpj: '10877412000168',
      codigoUnidade: '158366',
      numeroItem: 1,
      classificacaoCatalogoId: 1,
      classificacaoSuperiorCodigo: '8915',
      classificacaoSuperiorNome: 'FRUTAS, VERDURAS E LEGUMES',
      grupoContratacaoCodigo: '158366-1/2026',
      valorTotal: 10000,
    })!;
    const itemB = mapPncpPcaItem({
      anoPca: 2026,
      cnpj: '10877412000168',
      codigoUnidade: '158371',
      numeroItem: 2,
      classificacaoCatalogoId: 1,
      classificacaoSuperiorCodigo: '8915',
      classificacaoSuperiorNome: 'FRUTAS, VERDURAS E LEGUMES',
      grupoContratacaoCodigo: '158371-3/2026',
      valorTotal: 15000,
    })!;

    const ops = buildOportunidadesConjuntas([itemA, itemB]);
    expect(ops).toHaveLength(1);
    expect(ops[0].codigoGrupoOuPdm).toBe('CL-8915');
    expect(ops[0].totalCampi).toBe(2);
    expect(ops[0].valorTotalCombinado).toBe(25000);
  });
});
