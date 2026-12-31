// @vitest-environment node
import {
  buildDossieFornecedor,
  calcularFracionamentoArt75,
  classificarEnquadramentoArt75,
  formatCnpjCpf,
  getLimitesArt75,
  mapContratacao14133,
  mapItemContratacao14133,
  mapResultadoContratacao14133,
  mergeContratacoes14133,
  splitIsoDateWindows,
} from '@/lib/contratacoes14133';

describe('contratacoes14133 helpers e motor de fracionamento', () => {
  it('retorna os limites atualizados do Art. 75 por exercicio', () => {
    const l2025 = getLimitesArt75(2025);
    expect(l2025.incisoI).toBe(125451.15);
    expect(l2025.incisoII).toBe(62725.59);

    const l2026 = getLimitesArt75(2026);
    expect(l2026.normativo).toContain('12.807/2025');
    expect(l2026.incisoI).toBe(130984.2);
    expect(l2026.incisoII).toBe(65492.11);

    const l2027 = getLimitesArt75(2027);
    expect(l2027.incisoI).toBe(137634.36);
    expect(l2027.incisoII).toBe(68817.19);
  });

  it('classifica corretamente Art. 75 Inciso I, Inciso II, outro amparo e outras modalidades', () => {
    expect(
      classificarEnquadramentoArt75({
        modalidadeId: 8,
        amparoLegalCodigo: 18,
        amparoLegalNome: 'Lei 14.133/2021, Art. 75, I',
        amparoLegalDescricao: null,
      }),
    ).toBe('inciso-i');

    expect(
      classificarEnquadramentoArt75({
        modalidadeId: 8,
        amparoLegalCodigo: null,
        amparoLegalNome: 'Lei 14.133/2021, Art. 75, II',
        amparoLegalDescricao: 'Dispensa de licitação para outros serviços e compras',
      }),
    ).toBe('inciso-ii');

    expect(
      classificarEnquadramentoArt75({
        modalidadeId: 8,
        amparoLegalCodigo: 38,
        amparoLegalNome: 'Lei 14.133/2021, Art. 75, VIII',
        amparoLegalDescricao: 'Emergência ou calamidade pública',
      }),
    ).toBe('outro-amparo');

    expect(
      classificarEnquadramentoArt75({
        modalidadeId: 9,
        amparoLegalCodigo: 6,
        amparoLegalNome: 'Lei 14.133/2021, Art. 74, I',
        amparoLegalDescricao: 'Fornecedor exclusivo',
      }),
    ).toBe('nao-aplicavel');
  });

  it('particiona o exercicio em janelas seguras sem lacunas', () => {
    const windows = splitIsoDateWindows('2026-01-01', '2026-12-31', 180);
    expect(windows).toEqual([
      { dataInicial: '2026-01-01', dataFinal: '2026-06-29' },
      { dataInicial: '2026-06-30', dataFinal: '2026-12-26' },
      { dataInicial: '2026-12-27', dataFinal: '2026-12-31' },
    ]);
  });

  it('calcula o fracionamento Art. 75 agrupando por PDM/Classe, priorizando homologado e descartando cancelados e outros amparos', () => {
    const d1 = mapContratacao14133({
      idCompra: '15836606000012026',
      numeroControlePNCP: '10877412000168-1-000001/2026',
      codigoModalidade: 8,
      numeroCompra: '1',
      anoCompraPncp: 2026,
      amparoLegalCodigoPncp: 19,
      amparoLegalNomePncp: 'Lei 14.133/2021, Art. 75, II',
      objetoCompra: 'Aquisição de cabos e disjuntores',
      valorTotalEstimado: 40000,
      valorTotalHomologado: 38000,
    });
    const d2 = mapContratacao14133({
      idCompra: '15836606000022026',
      numeroControlePNCP: '10877412000168-1-000002/2026',
      codigoModalidade: 8,
      numeroCompra: '2',
      anoCompraPncp: 2026,
      amparoLegalCodigoPncp: 19,
      amparoLegalNomePncp: 'Lei 14.133/2021, Art. 75, II',
      objetoCompra: 'Mais disjuntores para laboratório',
      valorTotalEstimado: 25000,
    });
    const dEmergencia = mapContratacao14133({
      idCompra: '15836606000032026',
      numeroControlePNCP: '10877412000168-1-000003/2026',
      codigoModalidade: 8,
      numeroCompra: '3',
      anoCompraPncp: 2026,
      amparoLegalCodigoPncp: 38,
      amparoLegalNomePncp: 'Lei 14.133/2021, Art. 75, VIII',
      objetoCompra: 'Emergência elétrica',
      valorTotalHomologado: 90000,
    });

    const itens = [
      mapItemContratacao14133({
        idCompra: '15836606000012026',
        idCompraItem: 'item-1',
        numeroItem: 1,
        materialOuServico: 'M',
        codigoPdm: '1234',
        nomePdm: 'DISJUNTOR ELETRICO',
        descricaoResumida: 'Disjuntor 32A',
        valorTotal: 40000,
        situacaoCompraItemNome: 'Homologado',
      }),
      mapItemContratacao14133({
        idCompra: '15836606000022026',
        idCompraItem: 'item-2',
        numeroItem: 1,
        materialOuServico: 'M',
        codigoPdm: '1234',
        nomePdm: 'DISJUNTOR ELETRICO',
        descricaoResumida: 'Disjuntor 63A',
        valorTotal: 25000,
        situacaoCompraItemNome: 'Em andamento',
      }),
      mapItemContratacao14133({
        idCompra: '15836606000022026',
        idCompraItem: 'item-3',
        numeroItem: 2,
        materialOuServico: 'M',
        codigoPdm: '1234',
        nomePdm: 'DISJUNTOR ELETRICO',
        descricaoResumida: 'Item cancelado',
        valorTotal: 50000,
        situacaoCompraItemNome: 'Cancelado',
      }),
    ];

    const resultados = [
      mapResultadoContratacao14133({
        idCompra: '15836606000012026',
        idCompraItem: 'item-1',
        numeroItem: 1,
        niFornecedor: '12345678000199',
        nomeRazaoSocialFornecedor: 'ELETRICA SERIDO LTDA',
        valorTotalHomologado: 38000,
        situacaoCompraItemResultadoNome: 'Informado',
      }),
    ];

    const resumo = calcularFracionamentoArt75({
      ano: 2026,
      contratacoes: [d1, d2, dEmergencia],
      itens,
      resultados,
    });

    expect(resumo.dispensasIncisoII).toBe(2);
    expect(resumo.dispensasOutrosAmparos).toBe(1);
    expect(resumo.grupos).toHaveLength(1);
    expect(resumo.grupos[0].codigoClassificacao).toBe('1234');
    expect(resumo.grupos[0].valorHomologado).toBe(38000);
    expect(resumo.grupos[0].valorEstimadoSemResultado).toBe(25000);
    expect(resumo.grupos[0].valorTotal).toBe(63000);
    expect(resumo.grupos[0].nivelAlerta).toBe('critico'); // 63000 / 65492.11 = 96.2%
    expect(resumo.grupos[0].saldoRestante).toBeCloseTo(2492.11, 2);
    expect(resumo.gruposCriticos).toBe(1);
  });

  it('consolida o dossie do fornecedor ignorando resultados cancelados', () => {
    const dossie = buildDossieFornecedor('12.345.678/0001-99', [
      mapResultadoContratacao14133({
        idCompra: 'c1',
        numeroItem: 1,
        niFornecedor: '12345678000199',
        nomeRazaoSocialFornecedor: 'ELETRICA SERIDO LTDA',
        porteFornecedorNome: 'EPP',
        valorTotalHomologado: 15000,
        aplicacaoBeneficioMeepp: true,
        orgaoEntidadeCnpj: '10877412000168',
        orgaoEntidadeRazaoSocial: 'IFRN',
        unidadeOrgaoCodigoUnidade: '158366',
        situacaoCompraItemResultadoNome: 'Informado',
      }),
      mapResultadoContratacao14133({
        idCompra: 'c2',
        numeroItem: 2,
        niFornecedor: '12345678000199',
        nomeRazaoSocialFornecedor: 'ELETRICA SERIDO LTDA',
        valorTotalHomologado: 99000,
        situacaoCompraItemResultadoNome: 'Cancelado',
      }),
    ]);

    expect(formatCnpjCpf(dossie.niFornecedor)).toBe('12.345.678/0001-99');
    expect(dossie.nomeFornecedor).toBe('ELETRICA SERIDO LTDA');
    expect(dossie.totalHomologado).toBe(15000);
    expect(dossie.itensVencidosCount).toBe(1);
    expect(dossie.itensComBeneficioMeepp).toBe(1);
    expect(dossie.porOrgao).toHaveLength(1);
  });

  it('mapeia payloads aninhados do PNCP oficial e mescla com dados do Compras.gov.br sem duplicar', () => {
    const fromPncp = mapContratacao14133({
      numeroControlePNCP: '10877412000168-1-000044/2026',
      anoCompra: 2026,
      sequencialCompra: 44,
      numeroCompra: '44',
      modalidadeId: 8,
      modalidadeNome: 'Dispensa',
      objetoCompra: 'Aquisição de reagentes de laboratório',
      valorTotalEstimado: 12000,
      valorTotalHomologado: 11200,
      orgaoEntidade: { cnpj: '10877412000168', razaoSocial: 'IFRN' },
      unidadeOrgao: { codigoUnidade: '158366', nomeUnidade: 'Campus Currais Novos', ufSigla: 'RN', municipioNome: 'Currais Novos' },
      amparoLegal: { codigo: 19, nome: 'Lei 14.133/2021, Art. 75, II', descricao: 'Outros serviços e compras' },
      dataPublicacaoPncp: '2026-03-10T09:00:00',
    });

    const fromCompras = mapContratacao14133({
      idCompra: '15836606000442026',
      numeroControlePNCP: '10877412000168-1-000044/2026',
      codigoModalidade: 8,
      anoCompraPncp: 2026,
      sequencialCompraPncp: 44,
      unidadeOrgaoCodigoUnidade: '158366',
      orgaoEntidadeCnpj: '10877412000168',
    });

    const merged = mergeContratacoes14133([fromPncp], [fromCompras]);
    expect(merged).toHaveLength(1);
    expect(merged[0].uasgCodigo).toBe('158366');
    expect(merged[0].orgaoCnpj).toBe('10877412000168');
    expect(merged[0].enquadramentoArt75).toBe('inciso-ii');
    expect(merged[0].idCompra).toBe('15836606000442026');
    expect(merged[0].valorTotalHomologado).toBe(11200);
  });
});
