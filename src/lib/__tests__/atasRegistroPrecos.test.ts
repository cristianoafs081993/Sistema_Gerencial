// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  buildAtaKey,
  buildPncpAtaLink,
  buildVigenciaWindows,
  isAtaVigente,
  descricaoContemTermos,
  extractAdesaoItemFromUnidades,
  extractOrgaoCnpjFromPncp,
  filtrarCaronaFederal,
  mapAtaCaronaItem,
  mapAtaRegistroPreco,
  mapAtaRegistroPrecoAdesao,
  mapAtaRegistroPrecoItem,
  mapAtaRegistroPrecoUnidade,
  normalizeEsferaCodigo,
  ordenarPorSaldoMaisAntigo,
  pickRotationUasgs,
  unidadePertenceAoFornecedor,
} from '@/lib/atasRegistroPrecos';

describe('atasRegistroPrecos helpers', () => {
  it('normaliza ata, item, participante e adesao do Compras.gov.br', () => {
    const ata = mapAtaRegistroPreco({
      numeroAtaRegistroPreco: '0001/2026',
      numeroCompra: '90001',
      anoCompra: 2026,
      codigoUnidadeGerenciadora: '158366',
      nomeUnidadeGerenciadora: 'CAMPUS CURRAIS NOVOS',
      objeto: 'Aquisicao de materiais',
      dataVigenciaInicial: '2026-01-10',
      dataVigenciaFinal: '2027-01-10',
    });

    expect(ata).toEqual(expect.objectContaining({
      ata_key: '158366-0001/2026',
      numero_ata: '0001/2026',
      unidade_gerenciadora_codigo: '158366',
      data_vigencia_inicial: '2026-01-10T00:00:00.000Z',
    }));

    const item = mapAtaRegistroPrecoItem({
      numeroItem: '1',
      codigoItem: '123',
      descricaoItem: 'Material de consumo',
      niFornecedor: '00000000000100',
      nomeRazaoSocialFornecedor: 'Fornecedor Teste',
      quantidadeHomologadaItem: '4',
      valorTotal: '1.234,56',
    }, ata);

    expect(item).toEqual(expect.objectContaining({
      ata_key: ata.ata_key,
      numero_item: '1',
      codigo_item: '123',
      fornecedor_nome: 'Fornecedor Teste',
      quantidade_homologada: 4,
      valor_total: 1234.56,
    }));

    expect(mapAtaRegistroPrecoUnidade({
      codigoUnidade: '158155',
      nomeUnidade: 'REITORIA',
      saldoQuantidade: '10',
    }, item)).toEqual(expect.objectContaining({
      unidade_codigo: '158155',
      saldo_quantidade: 10,
    }));

    expect(mapAtaRegistroPrecoAdesao({
      codigoUnidade: '158375',
      quantidadeAderida: '2',
      valorAderido: '300,50',
      dataAdesao: '2026-03-01',
    }, item)).toEqual(expect.objectContaining({
      unidade_codigo: '158375',
      quantidade_aderida: 2,
      valor_aderido: 300.5,
    }));
  });

  it('preserva valores decimais nativos sem multiplicar por 10x/100x', () => {
    const ata = mapAtaRegistroPreco({
      numeroAtaRegistroPreco: '00002/2026',
      codigoUnidadeGerenciadora: '158366',
      valorTotal: 31354.2,
    });

    expect(ata.raw_data.valorTotal).toBe(31354.2);

    const item1 = mapAtaRegistroPrecoItem({
      numeroItem: '00001',
      valorUnitario: 124.8,
      valorTotal: 4992,
      quantidadeHomologadaItem: 40,
    }, ata);

    expect(item1.valor_unitario).toBe(124.8);
    expect(item1.valor_total).toBe(4992);
    expect(item1.quantidade_homologada).toBe(40);

    const item2 = mapAtaRegistroPrecoItem({
      numeroItem: '00002',
      valorUnitario: 439.37,
      valorTotal: 26362.2,
      quantidadeHomologadaItem: 60,
    }, ata);

    expect(item2.valor_unitario).toBe(439.37);
    expect(item2.valor_total).toBe(26362.2);
    expect(item2.quantidade_homologada).toBe(60);
  });

  it('monta chave de ata por unidade gerenciadora e numero', () => {
    expect(buildAtaKey('158366', '0001/2026')).toBe('158366-0001/2026');
  });

  it('rejeita item quando o numero da ata retornado pela API diverge da ata alvo', () => {
    const ata = mapAtaRegistroPreco({
      numeroAtaRegistroPreco: '00006/2025',
      codigoUnidadeGerenciadora: '158366',
    });

    expect(() => {
      mapAtaRegistroPrecoItem({
        numeroItem: '00001',
        numeroAtaRegistroPreco: '00004/2025',
      }, ata);
    }).toThrow(/divergente/);
  });
});

describe('saldo oficial da API de ARP (3_consultarUnidadesItem)', () => {
  const item = { item_key: '158366-00002/2026-00001-461517-55806684000105', ata_key: '158366-00002/2026' };
  // Formato real devolvido pelo Compras.gov em 2026-12.
  const unidadeReal = {
    numeroAta: '00002/2026',
    unidadeGerenciadora: '158366',
    numeroItem: '00001',
    fornecedor: '55806684000105 - ZONA OESTE COMERCIO LTDA',
    quantidadeRegistrada: 40,
    saldoAdesoes: 60,
    saldoRemanejamentoEmpenho: 25,
    qtdLimiteAdesao: 80,
    aceitaAdesao: true,
    codigoUnidade: '158366',
    nomeUnidade: 'INST.FED. DO RN/CAMPUS CURRAIS NOVOS',
    tipoUnidade: 'GERENCIADORA',
  };

  it('le quantidadeRegistrada e saldoRemanejamentoEmpenho e deriva a quantidade utilizada', () => {
    expect(mapAtaRegistroPrecoUnidade(unidadeReal, item)).toEqual(expect.objectContaining({
      unidade_codigo: '158366',
      quantidade_autorizada: 40,
      saldo_quantidade: 25,
      quantidade_utilizada: 15,
    }));
  });

  it('descarta linha de unidade de outro fornecedor do mesmo item (cadastro de reserva)', () => {
    expect(unidadePertenceAoFornecedor(unidadeReal, '55.806.684/0001-05')).toBe(true);
    expect(unidadePertenceAoFornecedor(unidadeReal, '11111111000111')).toBe(false);
    expect(unidadePertenceAoFornecedor({ ...unidadeReal, fornecedor: '' }, '11111111000111')).toBe(true);
  });
});

describe('janelas, rodizio e carona', () => {
  it('quebra 2 anos em janelas de ate 365 dias sem sobreposicao', () => {
    expect(buildVigenciaWindows(new Date('2026-12-01T12:00:00Z'), 2)).toEqual([
      { dataInicial: '2025-12-02', dataFinal: '2026-12-01' },
      { dataInicial: '2024-12-02', dataFinal: '2025-12-01' },
    ]);
  });

  it('considera vigente ata sem data final ou com fim hoje', () => {
    expect(isAtaVigente(null, '2026-12-01')).toBe(true);
    expect(isAtaVigente('2026-12-01T00:00:00.000Z', '2026-12-01')).toBe(true);
    expect(isAtaVigente('2026-11-30', '2026-12-01')).toBe(false);
  });

  it('prioriza no rodizio UASGs nunca sincronizadas e depois as mais antigas', () => {
    const runs = [
      { started_at: '2026-12-01T01:00:00Z', unidade_codigos: ['A'] },
      { started_at: '2026-11-30T01:00:00Z', unidade_codigos: ['B'] },
      { started_at: '2026-11-29T01:00:00Z', unidade_codigos: ['A'] },
    ];
    expect(pickRotationUasgs(['A', 'B', 'C'], runs, 2)).toEqual(['C', 'B']);
  });

  it('mapeia item de ata de outro orgao para a busca de carona', () => {
    const item = mapAtaCaronaItem({
      numeroAtaRegistroPreco: '00853/2025',
      codigoUnidadeGerenciadora: '120628',
      nomeUnidadeGerenciadora: 'GRUPAMENTO DE APOIO DE BELEM',
      numeroItem: '00001',
      codigoItem: 461517,
      descricaoItem: 'BOTIJAO PARA GAS 13 KG',
      niFornecedor: '46395687005414',
      nomeRazaoSocialFornecedor: 'BAHIANA DISTRIBUIDORA DE GAS LTDA',
      valorUnitario: 13.47,
      maximoAdesao: 168200,
      dataVigenciaFinal: '2026-12-12',
      itemExcluido: false,
      numeroControlePncpAta: '00394429000100-1-003576/2025-000001',
    }, '2026-12-01');

    expect(item).toEqual(expect.objectContaining({
      chave: '120628|00853/2025|00001|46395687005414',
      orgaoGerenciadorCnpj: '00394429000100',
      codigoItem: '461517',
      valorUnitario: 13.47,
      maximoAdesao: 168200,
      vigente: true,
      linkAtaPncp: 'https://pncp.gov.br/app/atas/00394429000100/2025/3576/1',
    }));
    expect(mapAtaCaronaItem({ numeroAtaRegistroPreco: '1/2025', codigoUnidadeGerenciadora: '1', numeroItem: '1', itemExcluido: true })).toBeNull();
  });

  it('extrai CNPJ do controle PNCP, normaliza esfera oficial e restringe carona a orgaos federais (Lei 14.133, art. 86, § 8o)', () => {
    expect(extractOrgaoCnpjFromPncp('29131075000193-1-000066/2025-000001')).toBe('29131075000193');
    expect(extractOrgaoCnpjFromPncp('00394452000103-1-006569/2025')).toBe('00394452000103');
    expect(extractOrgaoCnpjFromPncp('invalido')).toBeNull();

    expect(normalizeEsferaCodigo('F')).toBe('F');
    expect(normalizeEsferaCodigo('Federal')).toBe('F');
    expect(normalizeEsferaCodigo('M')).toBe('M');
    expect(normalizeEsferaCodigo('Estadual')).toBe('E');
    expect(normalizeEsferaCodigo('D')).toBe('D');
    expect(normalizeEsferaCodigo('')).toBeNull();

    const base = {
      numeroAta: '00001/2026',
      numeroItem: '00001',
      codigoItem: '461517',
      descricaoItem: 'BOTIJAO',
      fornecedorNome: 'FORNECEDOR',
      fornecedorNi: '11111111000111',
      valorUnitario: 100,
      quantidadeHomologada: 10,
      maximoAdesao: 20,
      dataVigenciaFinal: '2099-12-31',
      vigente: true,
      linkAtaPncp: null,
    };
    const federal = { ...base, chave: 'fed', unidadeGerenciadoraCodigo: '160170', unidadeGerenciadoraNome: 'EXERCITO', orgaoGerenciadorCnpj: '00394452000103' };
    const municipal = { ...base, chave: 'mun', unidadeGerenciadoraCodigo: '985853', unidadeGerenciadoraNome: 'PREFEITURA', orgaoGerenciadorCnpj: '29131075000193' };
    const estadual = { ...base, chave: 'est', unidadeGerenciadoraCodigo: '925000', unidadeGerenciadoraNome: 'ESTADO', orgaoGerenciadorCnpj: '11222333000144' };
    const desconhecida = { ...base, chave: 'unk', unidadeGerenciadoraCodigo: '999999', unidadeGerenciadoraNome: 'SEM ESFERA', orgaoGerenciadorCnpj: null };

    const esferas: Record<string, 'F' | 'E' | 'M' | 'D' | null> = {
      fed: 'F',
      mun: 'M',
      est: 'E',
      unk: null,
    };

    const resultado = filtrarCaronaFederal([municipal, federal, estadual, desconhecida], (it) => esferas[it.chave] ?? null);
    expect(resultado).toHaveLength(1);
    expect(resultado[0]).toEqual(expect.objectContaining({ chave: 'fed', esfera: 'F' }));
  });

  it('le primeiro os itens nunca lidos e depois os de saldo mais antigo', () => {
    const itens = ['a', 'b', 'c', 'd'].map((item_key) => ({ item_key }));
    const lidoEm = new Map([['a', '2026-12-23T16:00:00+00:00'], ['b', '2026-12-02T04:31:31.5+00:00'], ['d', '2026-12-17T06:00:00Z']]);
    expect(ordenarPorSaldoMaisAntigo(itens, lidoEm).map((item) => item.item_key)).toEqual(['c', 'b', 'd', 'a']);
  });

  it('filtra a carona pelas palavras da busca, com acento e palavra quebrada pela API', () => {
    expect(descricaoContemTermos('CADEIRAS PLÁSTICAS, cor branca', ['cadeira', 'plastica'])).toBe(true);
    expect(descricaoContemTermos('desmontagem de cade iras empilháveis', ['cadeira'])).toBe(true);
    expect(descricaoContemTermos('Locação de capa para mesas', ['cadeira'])).toBe(false);
    expect(descricaoContemTermos('Papel para 4 usos', ['a4'])).toBe(false);
    expect(descricaoContemTermos(null, [])).toBe(true);
  });

  it('monta link do PNCP a partir do numero de controle da ata', () => {
    expect(buildPncpAtaLink('10877412000168-1-000310/2024-000005')).toBe('https://pncp.gov.br/app/atas/10877412000168/2024/310/5');
    expect(buildPncpAtaLink('invalido')).toBeNull();
  });

  it('extrai aceitaAdesao, qtdLimiteAdesao e saldoAdesoes do retorno de unidades do item', () => {
    expect(extractAdesaoItemFromUnidades([
      {
        fornecedor: '99999999000199 - RESERVA LTDA',
        aceitaAdesao: false,
        qtdLimiteAdesao: 0,
        saldoAdesoes: 0,
      },
      {
        fornecedor: '55806684000105 - VENCEDOR LTDA',
        aceitaAdesao: true,
        qtdLimiteAdesao: 2100,
        saldoAdesoes: 2020,
        dataHoraAtualizacao: '2026-12-18T20:22:55',
      },
    ], '55806684000105')).toEqual({
      aceitaAdesao: true,
      qtdLimiteAdesao: 2100,
      saldoAdesoes: 2020,
      dataHoraAtualizacao: '2026-12-18T20:22:55',
    });

    expect(extractAdesaoItemFromUnidades([{ aceitaAdesao: 'false', qtdLimiteAdesao: '0', saldoAdesoes: '0' }])).toEqual({
      aceitaAdesao: false,
      qtdLimiteAdesao: 0,
      saldoAdesoes: 0,
      dataHoraAtualizacao: null,
    });

    expect(extractAdesaoItemFromUnidades([])).toEqual({
      aceitaAdesao: null,
      qtdLimiteAdesao: null,
      saldoAdesoes: null,
      dataHoraAtualizacao: null,
    });
  });
});
