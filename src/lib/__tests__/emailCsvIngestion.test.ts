// @vitest-environment node
import { decodeCsvBytes, parseEmailCsvImport } from '@/lib/emailCsvIngestion';

describe('emailCsvIngestion', () => {
  it('detecta e parseia o CSV financeiro automaticamente', () => {
    const parsed = parseEmailCsvImport({
      fileName: '4 - Financeiro.csv',
      text: [
        'linha ignorada;;;;;;;',
        'UG Executora;Nome UG;Mes Lancamento;Fonte;Fonte Desc;Vinculacao;Vinculacao Desc;Saldo - R$',
        '153103;Reitoria;MAR/2026;0100;Tesouro;144;Custeio;1.234,56',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('financeiro');
    expect(parsed.rowCount).toBe(1);
    if (parsed.pipeline !== 'financeiro') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows[0]).toMatchObject({
      ugCodigo: '153103',
      ugNome: 'Reitoria',
      fonteCodigo: '0100',
      vinculacaoCodigo: '144',
      saldo: 1234.56,
    });
  });

  it('monta documentos habeis com situacoes e itens a partir do CSV tabulado', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'documentos-habeis.csv',
      text: [
        'Documento Habil\tDH - Valor Doc.Origem\tDH - Processo\tDH - Estado\tDH - Credor\tFavorecido Nome\tDH - Situacao\tDH - Item\tDH - Doc Origem\tObservacao',
        '158366264352026DH000001\t1.250,00\t23001.000001/2026-01\tPENDENTE\t12345678000190\tFornecedor A\tDDF025\t\t\t',
        '158366264352026DH000001\t1.250,00\t23001.000001/2026-01\tPENDENTE\t12345678000190\tFornecedor A\t\tOB\tOB2026001\tPagamento principal',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('documentos_habeis');
    if (parsed.pipeline !== 'documentos_habeis') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.documentos).toHaveLength(1);
    expect(parsed.documentos[0]).toMatchObject({
      id: '2026DH000001',
      valor_original: 1250,
      processo: '23001.000001/2026-01',
      estado: 'PENDENTE',
      favorecido_documento: '12345678000190',
      favorecido_nome: 'Fornecedor A',
    });
    expect(parsed.situacoes).toHaveLength(1);
    expect(parsed.situacoes[0]).toMatchObject({
      documento_habil_id: '2026DH000001',
      situacao_codigo: 'DDF025',
      is_retencao: true,
    });
    expect(parsed.itens).toHaveLength(1);
    expect(parsed.itens[0]).toMatchObject({
      id: 'OB2026001',
      documento_habil_id: '2026DH000001',
      doc_tipo: 'OB',
      valor: 1250,
    });
  });

  it('ignora a celula DESTINO da anulacao e grava a ORIGEM como negativa', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'descentralizacoes.csv',
      text: [
        'NC\tNC Celula - Tipo\tNC - Operacao (Tipo)\tNC - Dia Emissao\tNC - Descricao\tNC Celula - PTRES\tNC Celula - Natureza Despesa\tNC Celula - Plano Interno\tNC Celula - Valor',
        '2026NC000001\tORIGEM\tANULACAO DE DESCENTRALIZACAO DE CREDITO\t08/04/2026\tAnulacao de credito\t123456\t339030\tPI123ADN\t500,00',
        '2026NC000001\tDESTINO\tANULACAO DE DESCENTRALIZACAO DE CREDITO\t08/04/2026\tAnulacao de credito\t123456\t339030\tPI123ADN\t500,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('descentralizacoes');
    if (parsed.pipeline !== 'descentralizacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      notaCredito: '2026NC000001',
      operacaoTipo: 'ANULACAO DE DESCENTRALIZACAO DE CREDITO',
      origemRecurso: '123456',
      valor: -500,
    });
  });

  it('guarda o detalhamento por PI do credito disponivel alem do agregado por PTRES', () => {
    const parsed = parseEmailCsvImport({
      fileName: '3 - Crédito DIsponível.csv',
      text: [
        '"PTRES"\t"PI"\t\t"Métrica"\t',
        '"231796"\t"L20RLP01ADN"\t"PROAD-GESTAO ADMINISTRATIVA"\t"Saldo - Moeda Origem (Conta Contábil)"\t"189,32"',
        '"231796"\t"L20RLP19ENN"\t"PROEN-ACOES DO ENSINO"\t"Saldo - Moeda Origem (Conta Contábil)"\t"10,00"',
        '"171166"\t"L4572P56GPN"\t"DIGPE-ACOES DE CAPACITACAO"\t"Saldo - Moeda Origem (Conta Contábil)"\t"0,00"',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('creditos_disponiveis');
    if (parsed.pipeline !== 'creditos_disponiveis') {
      throw new Error('pipeline inesperado');
    }

    const metrica = 'Saldo - Moeda Origem (Conta Contábil)';
    expect(parsed.rows).toEqual([
      { ptres: '231796', metrica, valor: 199.32 },
      { ptres: '171166', metrica, valor: 0 },
    ]);
    expect(parsed.detalhes).toEqual([
      { ptres: '231796', planoInterno: 'L20RLP01ADN', descricao: 'PROAD-GESTAO ADMINISTRATIVA', metrica, valor: 189.32 },
      { ptres: '231796', planoInterno: 'L20RLP19ENN', descricao: 'PROEN-ACOES DO ENSINO', metrica, valor: 10 },
      { ptres: '171166', planoInterno: 'L4572P56GPN', descricao: 'DIGPE-ACOES DE CAPACITACAO', metrica, valor: 0 },
    ]);
  });

  it('separa a conta de descentralizacoes de todos os campi pela UG Executora', () => {
    const parsed = parseEmailCsvImport({
      fileName: '13 - Conta descentralizações.csv',
      text: [
        '"PTRES"\t"UG Executora"\t\t"Métrica"\t',
        '"171166"\t"152711"\t"CAMPUS NATAL - CIDADE ALTA"\t"Saldo - Moeda Origem (Conta Contábil)"\t"21.087,59"',
        '"171166"\t"158366"\t"CAMPUS CURRAIS NOVOS"\t"Saldo - Moeda Origem (Conta Contábil)"\t"25.773,63"',
        '"231796"\t"158366"\t"CAMPUS CURRAIS NOVOS"\t"Saldo - Moeda Origem (Conta Contábil)"\t"2.340.348,02"',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('descentralizacoes_conta_saldos');
    if (parsed.pipeline !== 'descentralizacoes_conta_saldos') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toEqual([
      { campusUasg: '152711', ptres: '171166', metrica: 'Saldo - Moeda Origem (Conta Contábil)', valor: 21087.59 },
      { campusUasg: '158366', ptres: '171166', metrica: 'Saldo - Moeda Origem (Conta Contábil)', valor: 25773.63 },
      { campusUasg: '158366', ptres: '231796', metrica: 'Saldo - Moeda Origem (Conta Contábil)', valor: 2340348.02 },
    ]);
  });

  it('separa a descentralizacao por campus favorecido e ignora detalhamento de credito', () => {
    const header = [
      'NC',
      'NC Celula - Tipo',
      'NC - Operacao (Tipo)',
      'NC Item - Favorecido',
      '',
      'NC - Dia Emissao',
      'NC - Descricao',
      'NC Celula - PTRES',
      'NC Celula - Natureza Despesa',
      'NC Celula - Plano Interno',
      'NC Celula - Valor',
    ].join('\t');
    const line = (cols: string[]) => cols.map((col) => '"' + col + '"').join('\t');
    const parsed = parseEmailCsvImport({
      fileName: 'descentralizacoes.csv',
      pipelineHint: 'descentralizacoes',
      text: [
        header,
        line(['158155264352026NC000001', 'DESTINO', 'DETALHAMENTO DE CREDITO', '-8', 'SEM INFORMACAO', '09/01/2026', 'DET', '231796', '339000', 'L20RLP01ADN', '10000']),
        line(['158155264352026NC000002', 'ORIGEM', 'DESCENTRALIZACAO DE CREDITO', '158366', 'CURRAIS NOVOS', '09/01/2026', 'DESC', '231796', '339000', 'L20RLP01ADN', '10000']),
        line(['158155264352026NC000002', 'DESTINO', 'DESCENTRALIZACAO DE CREDITO', '158366', 'CURRAIS NOVOS', '09/01/2026', 'DESC', '231796', '339000', 'L20RLP01ADN', '10000']),
        line(['158155264352026NC000002', 'DESTINO', 'DESCENTRALIZACAO DE CREDITO', '152711', 'NATAL CIDADE ALTA', '09/01/2026', 'DESC', '231796', '339000', 'L20RLP01ADN', '10000']),
        line(['158155264352026NC000003', 'DESTINO', 'DETALHAMENTO DE CREDITO', '158366', 'CURRAIS NOVOS', '10/01/2026', 'DET', '231796', '339000', 'L20RLP01ADN', '500']),
        line(['158155264352026NC000004', 'DESTINO', 'DESCENTRALIZACAO DE CREDITO', '-8', 'SEM INFORMACAO', '11/01/2026', 'DESC', '231796', '339000', 'L20RLP01ADN', '700']),
        line(['158155264352026NC000005', 'ORIGEM', 'ANULACAO DE DESCENTRALIZACAO DE CREDITO', '158366', 'CURRAIS NOVOS', '12/01/2026', 'ANUL', '231796', '339000', 'L20RLP01ADN', '300']),
      ].join('\r\n'),
    });

    if (parsed.pipeline !== 'descentralizacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows.map((row) => [row.campusUasg, row.notaCredito, row.valor])).toEqual([
      ['158366', '2026NC000002', 10000],
      ['152711', '2026NC000002', 10000],
      ['158366', '2026NC000005', -300],
    ]);
    // a mesma NC/PI/PTRES/valor de campi diferentes nao pode colapsar numa chave so
    expect(parsed.rows[0].rowKey).toBe(parsed.rows[1].rowKey);
    expect(parsed.rows[0].campusUasg).not.toBe(parsed.rows[1].campusUasg);
  });

  it('mantem campusUasg vazio quando o arquivo nao tem a coluna de favorecido', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'descentralizacoes.csv',
      pipelineHint: 'descentralizacoes',
      text: [
        'NC\tNC Celula - Tipo\tNC - Operacao (Tipo)\tNC - Dia Emissao\tNC - Descricao\tNC Celula - PTRES\tNC Celula - Natureza Despesa\tNC Celula - Plano Interno\tNC Celula - Valor',
        '2026NC000001\tDESTINO\tDESCENTRALIZACAO DE CREDITO\t08/04/2026\tCredito\t123456\t339030\tPI123ADN\t500,00',
      ].join('\n'),
    });

    if (parsed.pipeline !== 'descentralizacoes') {
      throw new Error('pipeline inesperado');
    }
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].campusUasg).toBe('');
  });

  it('importa ORIGEM negativo apenas em anulacao e ignora ORIGEM sem anulacao', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'descentralizacoes.csv',
      text: [
        'NC\tNC Celula - Tipo\tNC - Operacao (Tipo)\tNC - Dia Emissao\tNC - Descricao\tNC Celula - PTRES\tNC Celula - Natureza Despesa\tNC Celula - Plano Interno\tNC Celula - Valor',
        '2026NC000002\tORIGEM\tANULACAO DE DESCENTRALIZACAO DE CREDITO\t08/04/2026\tAnulacao de credito\t123456\t339030\tPI123ADN\t500,00',
        '2026NC000003\tORIGEM\tDESCENTRALIZACAO DE CREDITO\t09/04/2026\tCredito regular\t123456\t339037\tPI123ADN\t600,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('descentralizacoes');
    if (parsed.pipeline !== 'descentralizacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      notaCredito: '2026NC000002',
      origemRecurso: '123456',
      naturezaDespesa: '339030',
      valor: -500,
    });
  });

  it('ignora linha de origem com rotulo complementar em descentralizacao normal', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'descentralizacoes.csv',
      text: [
        'NC\tNC Celula - Tipo\tNC - Operacao (Tipo)\tNC - Dia Emissao\tNC - Descricao\tNC Celula - PTRES\tNC Celula - Natureza Despesa\tNC Celula - Plano Interno\tNC Celula - Valor',
        '2026NC000004\tDestino da NC\tDESCENTRALIZACAO DE CREDITO\t10/04/2026\tCredito regular\t123456\t339000\tPI123ADN\t700,00',
        '2026NC000004\tOrigem da NC\tDESCENTRALIZACAO DE CREDITO\t10/04/2026\tCredito regular\t123456\t339039\tPI123ADN\t700,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('descentralizacoes');
    if (parsed.pipeline !== 'descentralizacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      notaCredito: '2026NC000004',
      origemRecurso: '123456',
      naturezaDespesa: '339000',
      planoInterno: 'PI123ADN',
      valor: 700,
    });
  });

  it('ignora a natureza origem inferida quando o CSV vier sem NC Celula - Tipo', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'descentralizacoes.csv',
      text: [
        'NC\tNC - Operacao (Tipo)\tNC - Dia Emissao\tNC - Descricao\tNC Celula - PTRES\tNC Celula - Natureza Despesa\tNC Celula - Plano Interno\tNC Celula - Valor',
        '158155264352026NC000283\tDESCENTRALIZACAO DE CREDITO\t16/04/2026\tPROCESSO 23421.001340.2026-40\t260296\t339000\tL21IHP19ENN\t25.600,00',
        '158155264352026NC000283\tDESCENTRALIZACAO DE CREDITO\t16/04/2026\tPROCESSO 23421.001340.2026-40\t260296\t339037\tL21IHP19ENN\t25.600,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('descentralizacoes');
    if (parsed.pipeline !== 'descentralizacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      notaCredito: '2026NC000283',
      origemRecurso: '260296',
      naturezaDespesa: '339000',
      planoInterno: 'L21IHP19ENN',
      valor: 25600,
    });
  });

  it('ignora origem inferida mesmo quando a coluna de operacao diverge entre as linhas pareadas', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'descentralizacoes.csv',
      text: [
        'NC\tNC - Operacao (Tipo)\tNC - Dia Emissao\tNC - Descricao\tNC Celula - PTRES\tNC Celula - Natureza Despesa\tNC Celula - Plano Interno\tNC Celula - Valor',
        '158155264352026NC000283\tDESCENTRALIZACAO DE CREDITO\t15/04/2026\tPROCESSO 23421.001340.2026-40\t260296\t339000\tL21IHP19ENN\t25.600,00',
        '158155264352026NC000283\tCREDITO RECEBIDO\t15/04/2026\tPROCESSO 23421.001340.2026-40\t260296\t339037\tL21IHP19ENN\t25.600,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('descentralizacoes');
    if (parsed.pipeline !== 'descentralizacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      notaCredito: '2026NC000283',
      naturezaDespesa: '339000',
      valor: 25600,
    });
  });

  it('mantem linhas distintas quando a mesma NC vier quebrada em planos internos diferentes', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'descentralizacoes.csv',
      text: [
        'NC\tNC - Operacao (Tipo)\tNC - Dia Emissao\tNC - Descricao\tNC Celula - PTRES\tNC Celula - Natureza Despesa\tNC Celula - Plano Interno\tNC Celula - Valor',
        '158155264352026NC000179\tANULACAO DE DESCENTRALIZACAO DE CREDITO\t19/03/2026\tESTORNO PARA AJUSTE NO PI\t231798\t339000\tL21B3P19ENN\t3217,5',
        '158155264352026NC000179\tANULACAO DE DESCENTRALIZACAO DE CREDITO\t19/03/2026\tESTORNO PARA AJUSTE NO PI\t231798\t339000\tL21B3P21EXN\t3217,5',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('descentralizacoes');
    if (parsed.pipeline !== 'descentralizacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].notaCredito).toBe('2026NC000179');
    expect(parsed.rows[1].notaCredito).toBe('2026NC000179');
    expect(parsed.rows[0].planoInterno).toBe('L21B3P19ENN');
    expect(parsed.rows[1].planoInterno).toBe('L21B3P21EXN');
    expect(parsed.rows[0].rowKey).not.toBe(parsed.rows[1].rowKey);
    expect(parsed.rows[0].valor).toBe(-3217.5);
    expect(parsed.rows[1].valor).toBe(-3217.5);
  });

  it('diferencia FD-Reinf de situacoes simples pelo cabecalho', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'retencoes-efd-reinf.csv',
      text: [
        'Documento Habil\tDH - Processo\tDH - Estado\tDH - UG Pagadora\tDH Item - UG Pagadora\tDH - Credor Documento\tDH - Credor Nome\tDH - Situacao\tDH - Data Emissao Doc.Origem\tDH - Dia Pagamento\tDH Item - Dia Vencimento\tDH Item - Dia Pagamento\tDH Item - Liquidado\tDH - Valor Doc.Origem\tMetrica\tValor Retencao',
        '2026DH0001\t230010001\tRN\t153103\t158155\t12345678000190\tFornecedor A\tDDF025\t01/03/2026\t15/03/2026\t20/04/2026\t20/04/2026\tSim\t1.000,00\tINSS\t110,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('retencoes_efd_reinf');
    if (parsed.pipeline !== 'retencoes_efd_reinf') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows[0]).toMatchObject({
      documentoHabil: '2026DH0001',
      dhSituacao: 'DDF025',
      dhItemLiquidado: true,
      valorRetencao: 110,
    });
  });

  it('le retencoes FD-Reinf quando o valor da retencao vem em coluna sem cabecalho', () => {
    const parsed = parseEmailCsvImport({
      fileName: '22 - Retencoes.csv',
      text: [
        '"Documento Habil","DH - Processo","DH - Estado","DH - UG Pagadora","DH Item - UG Pagadora","DH - Credor",,"DH - Situacao","DH - Data Emissao Doc.Origem","DH - Dia Pagamento","DH Item - Dia Vencimento","DH Item - Dia Pagamento","DH Item - Liquidado (S/N)","DH - Valor Doc.Origem","Metrica",',
        '"158366264352026NP000009","23035.000131/2026-32","REALIZADO","158366","158155","18891594000133","ELITE EMPRESA","DDF021","07/01/2026","30/01/2026","20/02/2026","20/02/2026","SIM","9385,19","Atual","1.032,37"',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('retencoes_efd_reinf');
    if (parsed.pipeline !== 'retencoes_efd_reinf') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      documentoHabil: '158366264352026NP000009',
      dhCredorDocumento: '18891594000133',
      dhCredorNome: 'ELITE EMPRESA',
      dhSituacao: 'DDF021',
      dhValorDocOrigem: 9385.19,
      metrica: 'Atual',
      valorRetencao: 1032.37,
    });
  });

  it('mantem Dia Lancamento como data_emissao das ordens bancarias na ingestao por e-mail', () => {
    const parsed = parseEmailCsvImport({
      fileName: '12 - Ordens Bancarias.csv',
      text: [
        'Dia Lancamento\tDocumento\tDocumento Origem\tNE CCor\tDoc - Tipo\tDoc - Observacao\tDESPESAS PAGAS\tRESTOS A PAGAR PAGOS (PROC E N PROC)',
        '08/01/2026\t158366264352026OB000001\t158366264352025NP000421\t158366264352025NE000021\tOB\tPGTO DO(S) INSTR.(S) DE COBRANCA(S)\t\t744,61',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('ordens_bancarias');
    if (parsed.pipeline !== 'ordens_bancarias') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      id: '2026OB000001',
      documento_habil_id: '2025NP000421',
      doc_tipo: 'OB',
      valor: 744.61,
      data_emissao: '2026-01-08',
      observacao: 'PGTO DO(S) INSTR.(S) DE COBRANCA(S)',
    });
  });

  it('agrega creditos disponiveis por PTRES', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'credito-disponivel.csv',
      text: [
        'PTRES;Metrica;Valor',
        '123456;Disponivel;100,00',
        '123456;Disponivel;50,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('creditos_disponiveis');
    if (parsed.pipeline !== 'creditos_disponiveis') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toEqual([
      {
        ptres: '123456',
        metrica: 'Disponivel',
        valor: 150,
      },
    ]);
  });

  it('le creditos disponiveis quando a coluna de valor vem sem cabecalho', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'credito-disponivel.csv',
      text: [
        '"PTRES"\t"Metrica"\t""',
        '"230446"\t"Saldo - Moeda Origem (Conta Contabil)"\t"12.345,67"',
        '"230446"\t"Saldo - Moeda Origem (Conta Contabil)"\t""',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('creditos_disponiveis');
    if (parsed.pipeline !== 'creditos_disponiveis') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toEqual([
      {
        ptres: '230446',
        metrica: 'Saldo - Moeda Origem (Conta Contabil)',
        valor: 12345.67,
      },
    ]);
  });

  it('roteia conta de descentralizacoes para a tabela de saldos agregados', () => {
    const parsed = parseEmailCsvImport({
      fileName: '13 - Conta descentralizacoes.csv',
      text: [
        '"PTRES"\t"Metrica"\t""',
        '"231796"\t"Saldo - Moeda Origem (Conta Contabil)"\t"3.217,50"',
        '"231796"\t"Saldo - Moeda Origem (Conta Contabil)"\t"782,50"',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('descentralizacoes_conta_saldos');
    if (parsed.pipeline !== 'descentralizacoes_conta_saldos') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toEqual([
      {
        campusUasg: '',
        ptres: '231796',
        metrica: 'Saldo - Moeda Origem (Conta Contabil)',
        valor: 4000,
      },
    ]);
  });

  it('ignora a linha de cabecalho repetida no meio do CSV do SIAFI', () => {
    const cabecalho = 'NE CCor;Num. Processo;Data Emissao;Favorecido Nome;Favorecido Numero;Descricao;Natureza Despesa;PI Codigo;PTRES;DESPESAS EMPENHADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS A PAGAR(CONTROLE EMPENHO);DESPESAS PAGAS (CONTROLE EMPENHO);RESTOS A PAGAR INSCRITOS;RESTOS A PAGAR NAO PROCESSADOS A LIQUIDAR;RESTOS A PAGAR NAO PROCES. LIQUIDADOS A PAGAR;RESTOS A PAGAR PAGOS;RESTOS A PAGAR A PAGAR';
    const parsed = parseEmailCsvImport({
      fileName: 'Exec_NE_Exercicio_RAP_UG_Executora.csv',
      text: [
        cabecalho,
        '158366264352026NE000010;23001.000010/2026-11;15/03/2026;Fornecedor B;12345678000190;Empenho exercicio;339039;PI123ADN;123456;2.000,00;1.500,00;500,00;1.000,00;0,00;0,00;0,00;0,00;0,00',
        cabecalho,
        '158366264352025NE000011;23001.000011/2025-11;2025-04-20;Fornecedor C;98765432000190;Empenho RAP;339030;PI456ADN;654321;0,00;0,00;0,00;0,00;3.000,00;1.000,00;300,00;500,00;2.500,00',
      ].join('\n'),
    });

    if (parsed.pipeline !== 'siafi_empenhos') {
      throw new Error('pipeline inesperado');
    }
    expect(parsed.rows.map((row) => row.numeroResumido)).toEqual(['2026NE000010', '2025NE000011']);
  });

  it('parseia o CSV do SIAFI com valores de exercicio e RAP usando a nova coluna de liquidado a pagar', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'Exec_NE_Exercicio_RAP_UG_Executora.csv',
      text: [
        'NE CCor;Num. Processo;Data Emissao;Favorecido Nome;Favorecido Numero;Descricao;Natureza Despesa;PI Codigo;PTRES;DESPESAS EMPENHADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS A PAGAR(CONTROLE EMPENHO);DESPESAS PAGAS (CONTROLE EMPENHO);RESTOS A PAGAR INSCRITOS;RESTOS A PAGAR NAO PROCESSADOS A LIQUIDAR;RESTOS A PAGAR NAO PROCES. LIQUIDADOS A PAGAR;RESTOS A PAGAR PAGOS;RESTOS A PAGAR A PAGAR',
        '158366264352026NE000010;23001.000010/2026-11;15/03/2026;Fornecedor B;12345678000190;Empenho exercicio;339039;PI123ADN;123456;2.000,00;1.500,00;500,00;1.000,00;0,00;0,00;0,00;0,00;0,00',
        '158366264352025NE000011;23001.000011/2025-11;2025-04-20;Fornecedor C;98765432000190;Empenho RAP;339030;PI456ADN;654321;0,00;0,00;0,00;0,00;3.000,00;1.000,00;300,00;500,00;2.500,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('siafi_empenhos');
    if (parsed.pipeline !== 'siafi_empenhos') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      numeroResumido: '2026NE000010',
      isRap: false,
      dataEmpenho: '2026-03-15',
      valorEmpenhado: 2000,
      valorLiquidadoOficial: 1500,
      valorPagoOficial: 1000,
      valorLiquidadoAPagar: 500,
    });
    expect(parsed.rows[1]).toMatchObject({
      numeroResumido: '2025NE000011',
      isRap: true,
      dataEmpenho: '2025-04-20',
      rapInscrito: 3000,
      rapALiquidar: 1000,
      valorLiquidadoAPagar: 300,
      rapPago: 500,
      rapAPagar: 2500,
    });
  });  it('parseia o layout SIAFI virgulado com colunas RAP PROC E N PROC sem perder totais do exercicio', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'Empenhos (3).csv',
      text: [
        '"NE CCor","NE CCor - N??m. Processo","UG Respons??vel","Fonte Recursos Detalhada","PTRES","PI C??digo PI","PI Nome","Natureza Despesa","NE CCor - Favorecido N??mero","NE CCor - Favorecido Nome","NE CCor - Descri????o","DESPESAS EMPENHADAS (CONTROLE EMPENHO)","DESPESAS EMPENHADAS A LIQUIDAR (CONTROLE EMP)","DESPESAS LIQUIDADAS (CONTROLE EMPENHO)","DESPESAS LIQUIDADAS A PAGAR(CONTROLE EMPENHO)","DESPESAS PAGAS (CONTROLE EMPENHO)","RESTOS A PAGAR NAO PROCESSADOS REINSCRITOS","RESTOS A PAGAR INSCRITOS (PROC E N PROC)","RESTOS A PAGAR PAGOS (PROC E N PROC)","RESTOS A PAGAR A PAGAR (PROC E N PROC)"',
        '"158366264352024NE000010","23035.000105.2024-42","151606","1000000000","231796","L20RLP99CIN","DICI-COMUNIC E EVENTOS OUTRAS DESPESAS","339039","33083309000141","VITA SERVICOS DE CERIMONIAL E EVENTOS LTDA","RAP antigo","","","","","","3.570,00","3.570,00","","3.570,00"',
        '"158366264352026NE000003","23035.000003.2026-11","151606","1000000000","231796","L20RLP99ADN","PROAD-GESTAO ADMINISTRATIVA","339039","11111111000111","Fornecedor A","Empenho existente","6.095,00","4.345,41","1.749,59","0,00","1.749,59","","","",""',
        '"158366264352026NE000017","23035.000017.2026-11","151606","1000000000","231796","L20RLP99IEN","DIENG-CONTRATOS CONTINUADOS-INFRAESTRUTURA","339039","22222222000122","Fornecedor B","Empenho pago","105.812,82","88.177,35","17.635,47","3.606,45","14.029,02","","","",""',
        '"158366264352026NE000024","23035.000024.2026-11","151606","1000000000","231796","L20RLP99ADN","PROAD-GESTAO ADMINISTRATIVA","339039","33333333000133","Fornecedor C","Empenho novo","3.217,50","3.217,50","0,00","0,00","0,00","","","",""',
      ].join('\n'),
    });
    expect(parsed.pipeline).toBe('siafi_empenhos');
    if (parsed.pipeline !== 'siafi_empenhos') {
      throw new Error('pipeline inesperado');
    }
    const exercicioRows = parsed.rows.filter((row) => !row.isRap);
    expect(exercicioRows).toHaveLength(3);
    expect(exercicioRows.reduce((total, row) => total + row.valorLiquidadoOficial, 0)).toBeCloseTo(19385.06);
    expect(exercicioRows.reduce((total, row) => total + row.valorPagoOficial, 0)).toBeCloseTo(15778.61);
    expect(parsed.rows.find((row) => row.numeroResumido === '2026NE000017')).toMatchObject({
      valorPagoOficial: 14029.02,
    });
    expect(parsed.rows.find((row) => row.numeroResumido === '2024NE000010')).toMatchObject({
      isRap: true,
      rapInscrito: 3570,
      rapPago: 0,
      rapAPagar: 3570,
    });
  });
  it('usa zero no liquidado a pagar do RAP quando a coluna nova nao existir', () => {
    const parsed = parseEmailCsvImport({
      fileName: 'Exec_NE_Exercicio_RAP_UG_Executora.csv',
      text: [
        'NE CCor;Num. Processo;Favorecido Nome;Favorecido Numero;Descricao;Natureza Despesa;PI Codigo;PTRES;DESPESAS EMPENHADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS (CONTROLE EMPENHO);DESPESAS PAGAS (CONTROLE EMPENHO);RESTOS A PAGAR INSCRITOS;RESTOS A PAGAR NAO PROCESSADOS REINSCRITOS;RESTOS A PAGAR PAGOS;RESTOS A PAGAR A PAGAR',
        '158366264352026NE000010;23001.000010/2026-11;Fornecedor B;12345678000190;Empenho exercicio;339039;PI123ADN;123456;2.000,00;1.500,00;1.000,00;0,00;0,00;0,00;0,00',
        '158366264352025NE000011;23001.000011/2025-11;Fornecedor C;98765432000190;Empenho RAP;339030;PI456ADN;654321;0,00;0,00;0,00;3.000,00;1.000,00;500,00;2.500,00',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('siafi_empenhos');
    if (parsed.pipeline !== 'siafi_empenhos') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows[1]).toMatchObject({
      numeroResumido: '2025NE000011',
      valorLiquidadoAPagar: 0,
    });
  });

  it('detecta e parseia automaticamente o CSV especifico de saldo de RAP', () => {
    const parsed = parseEmailCsvImport({
      fileName: '6 - restos a pagar-_NE-_RO-_Documento (1).csv',
      text: [
        '"NE CCor"\t"Metrica"\t""',
        '"158366264352024NE000010"\t"Saldo - Moeda Origem (Conta Contabil)"\t"3.570,00"',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('siafi_empenhos');
    if (parsed.pipeline !== 'siafi_empenhos') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toEqual([
      expect.objectContaining({
        numeroResumido: '2024NE000010',
        isRap: true,
        saldoRapOficial: 3570,
        rapSaldoOnly: true,
      }),
    ]);
  });

  it('faz fallback para ISO-8859-1 quando UTF-8 vier corrompido', () => {
    const bytes = new Uint8Array([0x43, 0x72, 0xe9, 0x64, 0x69, 0x74, 0x6f]);
    expect(decodeCsvBytes(bytes)).toBe('Crédito');
  });

  it('detecta e parseia solicitacoes de PFs (11- PFs - solicitaçãode recurso.csv)', () => {
    const parsed = parseEmailCsvImport({
      fileName: '11- PFs - solicitaçãode recurso.csv',
      text: [
        'PF;Favorecido Doc.;PF - Evento;PF - Ação;PF - Fonte Recursos;PF - Vinculação Pagamento;PF - Situação;PF - Mês;Emissão - Dia;PF - Valor Linha;Doc - Observação',
        '158366000012026PF000001;158366;591292;1;0100;144;NORMAL;MAR;18/03/2026;5.000,00;Solicitacao de recurso para diarias',
        '158366000012026PF000002;158366;591296;2;0100;144;NORMAL;MAR;19/03/2026;3.000,00;Solicitacao complementar',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('pf_solicitacoes');
    if (parsed.pipeline !== 'pf_solicitacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      numeroPf: '158366000012026PF000001',
      ugEmitente: '158366',
      ugFavorecida: '158366',
      evento: '591292',
      acao: '1',
      fonteRecurso: '0100',
      vinculacao: '144',
      modalidade: 'NORMAL',
      mesReferencia: 'MAR',
      dataEmissao: '2026-03-18',
      valor: 5000,
      finalidade: 'Solicitacao de recurso para diarias',
    });
  });

  it('detecta e parseia aprovacoes e liberacoes de PFs (10 - Aprovações PFs.csv)', () => {
    const parsed = parseEmailCsvImport({
      fileName: '10 - Aprovações PFs.csv',
      text: [
        'PF;PF - Evento;PF - Ação;PF - Fonte Recursos;PF - Vinculação Pagamento;PF - Situação;Emissão - Dia;PF - Valor Linha;Doc - Observação',
        '158366000012026PF000003;591290;3;0100;144;NORMAL;19/03/2026;5.000,00;Aprovacao de PF',
        '158366000012026PF000004;561611;7;0100;144;NORMAL;19/03/2026;5.000,00;Liberacao de PF',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('pf_aprovacoes');
    if (parsed.pipeline !== 'pf_aprovacoes') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      numeroPf: '158366000012026PF000003',
      ugEmitente: '158366',
      evento: '591290',
      acao: '3',
      fonteRecurso: '0100',
      valor: 5000,
      dataEmissao: '2026-03-19',
      observacao: 'Aprovacao de PF',
    });
    expect(parsed.rows[1]).toMatchObject({
      numeroPf: '158366000012026PF000004',
      acao: '7',
      evento: '561611',
      valor: 5000,
    });
  });

  it('detecta 6 - restos a pagar-NE-RO-Documento.csv mesmo com subject formatado com setas', () => {
    const parsed = parseEmailCsvImport({
      fileName: '6 - restos a pagar-NE-RO-Documento.csv',
      subject: '6 - restos a pagar->NE->RO->Documento',
      text: [
        '"NE CCor"\t"Restos a Pagar"\t"Observacao"',
        '"158366264352024NE000015"\t"12.450,00"\t"Saldo empenho"',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('siafi_empenhos');
    if (parsed.pipeline !== 'siafi_empenhos') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.rows[0]).toMatchObject({
      numeroResumido: '2024NE000015',
      isRap: true,
      saldoRapOficial: 12450,
      rapSaldoOnly: true,
    });
  });

  it('parseia 12 - Ordens Bancárias.csv com nomes de colunas alternativos e datas com traco/ponto', () => {
    const parsed = parseEmailCsvImport({
      fileName: '12 - Ordens Bancárias.csv',
      text: [
        'Documento\tDocumento Origem\tNE CCor\tDoc - Tipo\tDESPESAS PAGAS\tRESTOS A PAGAR PAGOS\tDia de Lancamento',
        '2026OB800001\t2026DH000001\t158366264352026NE000001\tOB\t1.500,00\t0,00\t21/08/2026',
        '2026OB800002\t2026DH000002\t2026NE000002\tOB\t0,00\t750,50\t21-08-2026',
      ].join('\n'),
    });

    expect(parsed.pipeline).toBe('ordens_bancarias');
    if (parsed.pipeline !== 'ordens_bancarias') {
      throw new Error('pipeline inesperado');
    }

    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      id: '2026OB800001',
      documento_habil_id: '2026DH000001',
      doc_tipo: 'OB',
      valor: 1500,
      data_emissao: '2026-08-21',
    });
    expect(parsed.parentUpdates).toHaveLength(2);
    expect(parsed.parentUpdates[0]).toMatchObject({
      documentoHabilId: '2026DH000001',
      empenhoNumero: '2026NE000001',
    });
  });
});

