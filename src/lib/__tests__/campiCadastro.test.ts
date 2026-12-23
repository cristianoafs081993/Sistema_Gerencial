import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import {
  cadastroCampusDaBrasilApi,
  campusDaFilial,
  cidadeCampus,
  cnpjDaFilial,
  cnpjsFiliaisIfrn,
  cpfDescaracterizado,
  dataIsoPorExtenso,
  enderecoCampus,
  mapCampusCadastroRow,
  portariaDoSignatario,
} from '@/lib/campiCadastro';

const updates: Array<{ valores: Record<string, unknown>; filtros: Array<[string, string, string]> }> = [];
let campiDoBanco: Array<Record<string, unknown>> = [];

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const estado: { valores?: Record<string, unknown>; filtros: Array<[string, string, string]> } = { filtros: [] };
    const api = {
      select: () => api,
      order: () => Promise.resolve({ data: campiDoBanco, error: null }),
      update: (valores: Record<string, unknown>) => {
        estado.valores = valores;
        return api;
      },
      eq: (coluna: string, valor: string) => {
        estado.filtros.push(['eq', coluna, valor]);
        return api;
      },
      neq: (coluna: string, valor: string) => {
        estado.filtros.push(['neq', coluna, valor]);
        return api;
      },
      then: (resolve: (v: { error: null }) => void) => {
        if (estado.valores) updates.push({ valores: estado.valores, filtros: estado.filtros });
        resolve({ error: null });
      },
    };
    return api;
  };
  return { supabase: { from: () => builder() } };
});

// Linhas semeadas pela migration (nome e município de cada UASG).
const sementes = Array.from(
  readFileSync('supabase/migrations/20261206174553_campi_cadastro.sql', 'utf8').matchAll(/\('(\d{6})', '([^']+)', (?:'(\d{14})'|NULL), '([^']+)'\)/g),
  ([, codigoUasg, nome, cnpj, municipio]) => ({ codigoUasg, nome, cnpj: cnpj ?? null, municipio }),
);

describe('cadastro dos campi', () => {
  it('calcula os CNPJs das filiais do IFRN com os dígitos confirmados na Receita', () => {
    expect(cnpjDaFilial('10877412', 1)).toBe('10877412000168');
    expect(cnpjDaFilial('10877412', 11)).toBe('10877412001130');
    expect(cnpjDaFilial('10877412', 20)).toBe('10877412002020');
    const lista = cnpjsFiliaisIfrn();
    expect(lista).toHaveLength(30);
    // Todo CNPJ semeado na migration é uma filial válida da faixa consultada.
    for (const s of sementes.filter((x) => x.cnpj)) expect(lista).toContain(s.cnpj);
  });

  it('semeia os 24 campi da lista interna', () => {
    expect(sementes).toHaveLength(24);
    expect(new Set(sementes.map((s) => s.cnpj).filter(Boolean)).size).toBe(19);
  });

  it.each([
    ['10877412001130', 'CAMPUS CURRAIS NOVOS/IFRN', 'CURRAIS NOVOS', '158366'],
    ['10877412000915', 'CAMPUS NATAL-ZONA NORTE/IFRN', 'NATAL', '158368'],
    ['10877412001059', 'CAMPUS NATAL CENTRAL/IFRN', 'NATAL', '158369'],
    ['10877412001300', 'CAMPUS CIDADE ALTA', 'NATAL', '152711'],
    ['10877412001644', 'IFRN - CAMPUS SAO GONCALO DO AMARANTE', 'SAO GONCALO DO AMARANTE', '154582'],
    ['10877412001725', 'IFRN - CAMPUS SAO PAULO DO POTENGI', 'SAO PAULO DO POTENGI', '154840'],
    ['10877412002020', 'INSTITUTO FEDERAL DO RN - CAMPUS LAJES', 'LAJES', '158887'],
    ['10877412000168', 'IFRN', 'NATAL', '158155'],
    ['10877412000834', '', 'JOAO CAMARA', '158373'],
  ])('associa %s (%s) ao campus certo', (cnpj, nomeFantasia, municipio, uasg) => {
    expect(campusDaFilial({ cnpj, nomeFantasia, municipio }, sementes)).toBe(uasg);
  });

  it('não associa filial de cidade sem campus nem nome que case', () => {
    expect(campusDaFilial({ cnpj: '10877412002101', nomeFantasia: 'POLO EAD', municipio: 'JUCURUTU' }, sementes)).toBeNull();
    expect(campusDaFilial({ cnpj: '10877412002101', nomeFantasia: '', municipio: 'NATAL' }, sementes)).toBeNull();
  });

  it('monta endereço e cidade a partir da Receita', () => {
    const campos = cadastroCampusDaBrasilApi({
      nome_fantasia: 'CAMPUS CURRAIS NOVOS/IFRN',
      descricao_tipo_de_logradouro: 'RUA',
      logradouro: 'MANOEL LOPES FILHO',
      numero: '773',
      complemento: '',
      bairro: 'VALFREDO GALVAO',
      municipio: 'CURRAIS NOVOS',
      uf: 'RN',
      cep: '59380000',
      ddd_telefone_1: '8434052100',
      email: 'X@IFRN.EDU.BR',
      descricao_situacao_cadastral: 'ATIVA',
    });
    expect(campos).toMatchObject({ logradouro: 'RUA MANOEL LOPES FILHO', complemento: null, cep: '59380000', telefone: '(84) 3405-2100', email: 'x@ifrn.edu.br' });
    expect(enderecoCampus(campos)).toBe('RUA MANOEL LOPES FILHO, nº 773, VALFREDO GALVAO, Currais Novos/RN, CEP 59380-000');
    expect(cidadeCampus({ municipio: 'SAO GONCALO DO AMARANTE', uf: 'RN' })).toBe('Sao Goncalo do Amarante/RN');
    expect(enderecoCampus({ logradouro: null, numero: null, complemento: null, bairro: null, municipio: 'X', uf: 'RN', cep: null })).toBeNull();
    expect(enderecoCampus({ logradouro: 'Rodovia RN 288', numero: 's/n', complemento: null, bairro: 'Nova Caicó', municipio: 'Caicó', uf: 'RN', cep: '59300000' })).toBe('Rodovia RN 288, s/n, Nova Caicó, Caicó/RN, CEP 59300-000');
  });
});

describe('atualizarCampiPelaReceita', () => {
  it('consulta as filiais, grava CNPJ e endereço no campus certo e lista o que faltou', async () => {
    const { atualizarCampiPelaReceita } = await import('@/services/campiCadastro');
    campiDoBanco = sementes.map((s) => ({ codigo_uasg: s.codigoUasg, nome: s.nome, cnpj: s.cnpj, municipio: s.municipio }));
    updates.length = 0;
    const receita: Record<string, Record<string, unknown>> = {
      '10877412000168': { nome_fantasia: 'IFRN', logradouro: 'SAO BRAZ', numero: '304', municipio: 'NATAL', uf: 'RN', cep: '59054500' },
      '10877412001130': { nome_fantasia: 'CAMPUS CURRAIS NOVOS/IFRN', logradouro: 'MANOEL LOPES FILHO', numero: '773', municipio: 'CURRAIS NOVOS', uf: 'RN', cep: '59380000' },
      '10877412002101': { nome_fantasia: 'POLO EAD', municipio: 'JUCURUTU', uf: 'RN' },
    };
    const consultar = vi.fn(async (cnpj: string) => receita[cnpj] ?? null);
    const r = await atualizarCampiPelaReceita(consultar);
    expect(consultar).toHaveBeenCalledTimes(30);
    expect(r.atualizados.map((a) => a.codigoUasg)).toEqual(['158155', '158366']);
    expect(r.filiaisSemCampus.map((f) => f.cnpj)).toEqual(['10877412002101']);
    expect(r.semFilial).toHaveLength(22);
    const gravacao = updates.find((u) => u.filtros.some(([op, col, v]) => op === 'eq' && col === 'codigo_uasg' && v === '158366'));
    expect(gravacao?.valores).toMatchObject({ cnpj: '10877412001130', logradouro: 'MANOEL LOPES FILHO', cep: '59380000', fonte: 'Receita Federal via BrasilAPI' });
  });
});

describe('quem assina pelo campus', () => {
  it('descaracteriza o CPF como pede o modelo da AGU nov/2026', () => {
    expect(cpfDescaracterizado('123.456.789-09')).toBe('XXX.456.789-XX');
    expect(cpfDescaracterizado('12345678909')).toBe('XXX.456.789-XX');
    expect(cpfDescaracterizado('xxx.456.789-xx')).toBe('XXX.456.789-XX');
    expect(cpfDescaracterizado('XXX456789XX')).toBe('XXX.456.789-XX');
    expect(cpfDescaracterizado('1234')).toBeNull();
    expect(cpfDescaracterizado('')).toBeNull();
  });

  it('escreve a portaria de nomeação por extenso para o preâmbulo', () => {
    expect(dataIsoPorExtenso('2024-03-01')).toBe('1º de março de 2024');
    expect(portariaDoSignatario({ signatarioPortaria: '1.234/2024-RE/IFRN', signatarioPortariaData: '2024-03-01', signatarioDouData: '2024-03-05' }))
      .toBe('Portaria nº 1.234/2024-RE/IFRN, de 1º de março de 2024, publicada no DOU de 5 de março de 2024');
    expect(portariaDoSignatario({ signatarioPortaria: 'Portaria nº 77/2025', signatarioPortariaData: null, signatarioDouData: null })).toBe('Portaria nº 77/2025');
    expect(portariaDoSignatario({ signatarioPortaria: '  ', signatarioPortariaData: '2024-03-01', signatarioDouData: null })).toBeNull();
  });

  it('lê as colunas novas e aceita linha antiga sem elas', () => {
    const base = {
      codigo_uasg: '158366', nome: 'Campus Currais Novos', cnpj: null, nome_receita: null, logradouro: null, numero: null, complemento: null,
      bairro: null, municipio: null, uf: null, cep: null, telefone: null, email: null, situacao_cadastral: null, atualizado_receita_em: null,
    };
    expect(mapCampusCadastroRow(base).signatarioNome).toBeNull();
    const c = mapCampusCadastroRow({ ...base, signatario_nome: 'Maria', signatario_cpf: 'XXX.456.789-XX', foro_justica_federal: 'Caicó' });
    expect([c.signatarioNome, c.signatarioCpf, c.foroJusticaFederal]).toEqual(['Maria', 'XXX.456.789-XX', 'Caicó']);
  });
});
