const { fromMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: fromMock,
  },
}));

import { parseSiafiCsv, parseSiafiCsvText, syncSiafiDataToDb } from '@/lib/siafi-parser';
import { createEmpenhosTableMock } from './helpers/empenhosTableMock';

describe('siafi-parser', () => {
  beforeEach(() => {
    fromMock.mockReset();
  });

  it('parseia a coluna abreviada de RAP liquidado a pagar e aceita variacoes de pontuacao', () => {
    const rows = parseSiafiCsvText(
      [
        'NE CCor;Num. Processo;Favorecido Nome;Favorecido Numero;Descricao;Natureza Despesa;PI Codigo;PTRES;DESPESAS EMPENHADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS A PAGAR(CONTROLE EMPENHO);DESPESAS PAGAS (CONTROLE EMPENHO);RESTOS A PAGAR INSCRITOS;RESTOS A PAGAR NAO PROCESSADOS REINSCRITOS;RESTOS A PAGAR NAO PROCES. LIQUIDADOS A PAGAR;RESTOS A PAGAR PAGOS;RESTOS A PAGAR A PAGAR',
        '158366264352026NE000010;23001.000010/2026-11;Fornecedor B;12345678000190;Empenho exercicio;339039;PI123ADN;123456;2.000,00;1.500,00;500,00;1.000,00;0,00;0,00;0,00;0,00;0,00',
        '158366264352025NE000011;23001.000011/2025-11;Fornecedor C;98765432000190;Empenho RAP;339030;PI456ADN;654321;0,00;0,00;0,00;0,00;3.000,00;1.000,00;300,00;500,00;2.500,00',
      ].join('\n'),
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      numeroResumido: '2026NE000010',
      isRap: false,
      valorLiquidadoAPagar: 500,
    });
    expect(rows[1]).toMatchObject({
      numeroResumido: '2025NE000011',
      isRap: true,
      valorLiquidadoAPagar: 300,
      rapPago: 500,
      rapAPagar: 2500,
    });
  });

  it('ignora a linha de cabecalho repetida no meio do CSV', () => {
    const cabecalho = 'NE CCor;Num. Processo;Favorecido Nome;Favorecido Numero;Descricao;Natureza Despesa;PI Codigo;PTRES;DESPESAS EMPENHADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS A PAGAR(CONTROLE EMPENHO);DESPESAS PAGAS (CONTROLE EMPENHO);RESTOS A PAGAR INSCRITOS;RESTOS A PAGAR NAO PROCESSADOS REINSCRITOS;RESTOS A PAGAR NAO PROCES. LIQUIDADOS A PAGAR;RESTOS A PAGAR PAGOS;RESTOS A PAGAR A PAGAR';
    const rows = parseSiafiCsvText(
      [
        cabecalho,
        '158366264352026NE000010;23001.000010/2026-11;Fornecedor B;12345678000190;Empenho exercicio;339039;PI123ADN;123456;2.000,00;1.500,00;500,00;1.000,00;0,00;0,00;0,00;0,00;0,00',
        cabecalho,
        '158366264352026NE000012;23001.000012/2026-11;Fornecedor C;98765432000190;Outro empenho;339030;PI456ADN;654321;300,00;0,00;0,00;0,00;0,00;0,00;0,00;0,00;0,00',
      ].join('\n'),
    );

    expect(rows.map((row) => row.numeroResumido)).toEqual(['2026NE000010', '2026NE000012']);
  });

  it('usa zero quando a coluna nova nao vier no CSV RAP', () => {
    const rows = parseSiafiCsvText(
      [
        'NE CCor;Num. Processo;Favorecido Nome;Favorecido Numero;Descricao;Natureza Despesa;PI Codigo;PTRES;DESPESAS EMPENHADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS (CONTROLE EMPENHO);DESPESAS PAGAS (CONTROLE EMPENHO);RESTOS A PAGAR INSCRITOS;RESTOS A PAGAR NAO PROCESSADOS REINSCRITOS;RESTOS A PAGAR PAGOS;RESTOS A PAGAR A PAGAR',
        '158366264352026NE000010;23001.000010/2026-11;Fornecedor B;12345678000190;Empenho exercicio;339039;PI123ADN;123456;2.000,00;1.500,00;1.000,00;0,00;0,00;0,00;0,00',
        '158366264352025NE000011;23001.000011/2025-11;Fornecedor C;98765432000190;Empenho RAP;339030;PI456ADN;654321;0,00;0,00;0,00;3.000,00;1.000,00;500,00;2.500,00',
      ].join('\n'),
    );

    expect(rows[1]).toMatchObject({
      numeroResumido: '2025NE000011',
      valorLiquidadoAPagar: 0,
    });
  });

  it('parseia a data de emissao do empenho para montar evolucao mensal', () => {
    const rows = parseSiafiCsvText(
      [
        'NE CCor;Num. Processo;Data Emissao;Favorecido Nome;Favorecido Numero;Descricao;Natureza Despesa;PI Codigo;PTRES;DESPESAS EMPENHADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS (CONTROLE EMPENHO);DESPESAS LIQUIDADAS A PAGAR(CONTROLE EMPENHO);DESPESAS PAGAS (CONTROLE EMPENHO)',
        '158366264352026NE000010;23001.000010/2026-11;15/03/2026;Fornecedor B;12345678000190;Empenho exercicio;339039;PI123ADN;123456;2.000,00;1.500,00;500,00;1.000,00',
      ].join('\n'),
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      numeroResumido: '2026NE000010',
      dataEmpenho: '2026-03-15',
      valorEmpenhado: 2000,
    });
  });

  it('parseia o CSV especifico de saldo de RAP e marca a linha como saldo direto', () => {
    const rows = parseSiafiCsvText(
      [
        '"NE CCor"\t"Metrica"\t""',
        '"158366264352024NE000010"\t"Saldo - Moeda Origem (Conta Contabil)"\t"3.570,00"',
      ].join('\n'),
    );

    expect(rows).toEqual([
      expect.objectContaining({
        numeroResumido: '2024NE000010',
        isRap: true,
        saldoRapOficial: 3570,
        rapSaldoOnly: true,
        valorLiquidadoAPagar: 0,
      }),
    ]);
  });

  it('persiste saldo RAP ajustado e status liquidado quando ha valor liquidado a pagar sem pagamento', async () => {
    const tabela = createEmpenhosTableMock([
      { id: 'rap-1', campus_uasg: '158366', numero: '2025NE000011', tipo: 'rap' },
    ]);
    fromMock.mockImplementation(tabela.from);

    await syncSiafiDataToDb([
      {
        numeroCompleto: '158366264352025NE000011',
        numeroResumido: '2025NE000011',
        processo: '23001.000011/2025-11',
        favorecidoNome: 'Fornecedor C',
        favorecidoDocumento: '98.765.432/0001-90',
        descricao: 'Empenho RAP',
        naturezaDespesa: '339030',
        planoInterno: 'PI456ADN',
        ptres: '654321',
        isRap: true,
        dataEmpenho: '2025-04-20',
        valorLiquidadoOficial: 0,
        valorPagoOficial: 0,
        valorEmpenhado: 0,
        rapInscrito: 3000,
        rapALiquidar: 1000,
        rapLiquidado: 2000,
        rapPago: 0,
        rapAPagar: 300,
        valorLiquidadoAPagar: 300,
      },
    ]);

    expect(tabela.updates).toHaveLength(1);
    expect(tabela.updates[0].payload).toEqual(
      expect.objectContaining({
        valor_liquidado_a_pagar: 300,
        data_empenho: '2025-04-20',
        saldo_rap_oficial: 0,
        status: 'liquidado',
        rap_pago: 0,
      }),
    );
    expect(tabela.updates[0]).toMatchObject({ id: 'rap-1', campus_uasg: '158366' });
  });

  it('atualiza apenas o saldo oficial quando o CSV de RAP trouxer somente saldo', async () => {
    const tabela = createEmpenhosTableMock([
      { id: 'rap-2', campus_uasg: '158366', numero: '2024NE000010', tipo: 'rap', status: 'liquidado' },
    ]);
    fromMock.mockImplementation(tabela.from);

    await syncSiafiDataToDb([
      {
        numeroCompleto: '158366264352024NE000010',
        numeroResumido: '2024NE000010',
        processo: '',
        favorecidoNome: '',
        favorecidoDocumento: '',
        descricao: '',
        naturezaDespesa: '',
        planoInterno: '',
        ptres: '',
        isRap: true,
        valorLiquidadoOficial: 0,
        valorPagoOficial: 0,
        valorEmpenhado: 0,
        rapInscrito: 0,
        rapALiquidar: 0,
        rapLiquidado: 0,
        rapPago: 0,
        rapAPagar: 3570,
        valorLiquidadoAPagar: 0,
        saldoRapOficial: 3570,
        rapSaldoOnly: true,
      },
    ]);

    expect(tabela.updates).toHaveLength(1);
    expect(tabela.updates[0].payload).toEqual(
      expect.objectContaining({
        saldo_rap_oficial: 3570,
        status: 'liquidado',
        tipo: 'rap',
      }),
    );
    expect(tabela.updates[0].payload).not.toHaveProperty('valor_liquidado_a_pagar');
    expect(tabela.updates[0].payload).not.toHaveProperty('rap_inscrito');
    expect(tabela.updates[0].id).toBe('rap-2');
  });

  it('parseia o CSV de saldo de RAP com separador por virgula e cabecalho NE CCor / Metrica', () => {
    const csvContent = [
      '"NE CCor","Métrica",',
      '"158366264352024NE000010","Saldo - Moeda Origem (Conta Contábil)","0,00"',
      '"158366264352024NE000046","Saldo - Moeda Origem (Conta Contábil)","0,00"',
      '"158366264352025NE000016","Saldo - Moeda Origem (Conta Contábil)","1.246,27"',
      '"158366264352025NE000023","Saldo - Moeda Origem (Conta Contábil)","2.429,56"',
    ].join('\n');

    const rows = parseSiafiCsvText(csvContent);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({
      numeroResumido: '2024NE000010',
      saldoRapOficial: 0,
      isRap: true,
      rapSaldoOnly: true,
    });
    expect(rows[2]).toMatchObject({
      numeroResumido: '2025NE000016',
      saldoRapOficial: 1246.27,
      isRap: true,
      rapSaldoOnly: true,
    });
    expect(rows[3]).toMatchObject({
      numeroResumido: '2025NE000023',
      saldoRapOficial: 2429.56,
      isRap: true,
      rapSaldoOnly: true,
    });
  });

  it('parseia arquivo File com caracteres nulos ou codificado em UTF-16LE sem BOM', async () => {
    const csvContent = [
      '"NE CCor","Métrica",',
      '"158366264352025NE000016","Saldo - Moeda Origem (Conta Contábil)","1.246,27"',
    ].join('\n');

    const buf = Buffer.from(csvContent, 'utf16le');
    const file = new File([buf], 'saldo_rap_le.csv', { type: 'text/csv' });
    const rows = await parseSiafiCsv(file);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      numeroResumido: '2025NE000016',
      saldoRapOficial: 1246.27,
      isRap: true,
    });
  });
});
