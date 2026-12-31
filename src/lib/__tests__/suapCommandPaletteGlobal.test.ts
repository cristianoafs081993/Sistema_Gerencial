import { readFileSync } from 'node:fs';

import { fireEvent, waitFor } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

const contentScript = readFileSync(extensionFixturePath('command-palette.js'), 'utf8');
// No manifest, user-preferences.js é carregado antes da paleta e define os atalhos configuráveis.
const preferencesScript = readFileSync(extensionFixturePath('user-preferences.js'), 'utf8');
const originalLocationDescriptor = Object.getOwnPropertyDescriptor(window, 'location');
const testUserId = '11111111-1111-4111-8111-111111111111';
const testGroupId = '22222222-2222-4222-8222-222222222222';

async function flushMicrotasks() {
  for (let index = 0; index < 30; index += 1) await Promise.resolve();
}

function createAccessToken() {
  const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: testUserId,
    email: 'servidor@example.org',
    app_metadata: {},
    user_metadata: {},
  })}.signature`;
}

function documentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '158366264352026NP000085',
    valor_original: 1250.75,
    valor_pago: 1250.75,
    estado: 'Paga',
    processo: '23000.000123/2026-01',
    favorecido_nome: 'Empresa Exemplo',
    favorecido_documento: '07.805.649/0001-29',
    data_emissao: '2026-03-01',
    fonte_sof: 'Tesouro Nacional',
    empenho_numero: '2026NE000123',
    ...overrides,
  };
}

function portalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    ug: '158366',
    empenho_numero: '2026NE000010',
    documento: '2026NS001905',
    doc_tipo: 'NS',
    fase: 'Liquidação',
    data_emissao: '2026-06-20',
    favorecido_nome: 'MERCATTO COMERCIALIZADORA DE ENERGIA LTDA',
    favorecido_codigo: '37.028.928/0001-94',
    valor: 6076.54,
    valor_documento: null,
    observacao: 'PGTO DO(S) INSTR.(S) DE COBRANCA(S) NUM.(S): 1.774',
    processo: '23421.003656/2026-76',
    documento_habil_id: '2026NP000176',
    vinculo_metodo: 'processo_favorecido',
    ns_pareada: null,
    ...overrides,
  };
}

function createFetchMock(options: {
  documents?: Record<string, unknown>[];
  portalRows?: Record<string, unknown>[];
  screenPermission?: boolean;
} = {}) {
  const requests: Array<{ url: URL; init: RequestInit }> = [];
  const documents = options.documents || [documentRow()];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    requests.push({ url, init });
    const table = url.pathname.split('/').at(-1);
    let rows: Record<string, unknown>[] = [];
    let contentRange: string | null = null;

    if (table === 'user_group_memberships') {
      rows = [{ group_id: testGroupId, user_groups: { slug: 'servidores' } }];
    } else if (table === 'user_group_screen_permissions') {
      rows = options.screenPermission === false ? [] : [{ screen_id: 'liquidacoes-pagamentos' }];
    } else if (table === 'documentos_habeis') {
      const beneficiaryFilter = url.searchParams.get('favorecido_documento');
      const documentFilter = url.searchParams.get('id');
      rows = documents.filter((documento) => {
        const id = String(documento.id || '').toUpperCase();
        if (!/(NP|RP)/.test(id)) return false;
        const normalizedDocument = String(documento.favorecido_documento || '').replace(/\D/g, '');
        const andFilter = url.searchParams.get('and') || '';
        const nameWords = Array.from(andFilter.matchAll(/favorecido_nome\.ilike\.\*([^*]+)\*/g)).map((match) => match[1]);
        if (nameWords.length) {
          const name = String(documento.favorecido_nome || '').toLowerCase();
          return nameWords.every((word) => name.includes(word));
        }
        const eitherMatch = andFilter.match(/or\(id\.ilike\.\*(\d+),favorecido_documento\.ilike\.\*(\d+)\*\)/);
        if (eitherMatch) return id.endsWith(eitherMatch[1]) || normalizedDocument.includes(eitherMatch[2]);
        if (beneficiaryFilter?.startsWith('ilike.*')) return normalizedDocument.includes(beneficiaryFilter.slice('ilike.*'.length, -1));
        if (beneficiaryFilter) {
          const wanted = beneficiaryFilter.match(/^in\.\((.*)\)$/)?.[1]?.split(',') || [];
          const normalized = String(documento.favorecido_documento || '').replace(/\D/g, '');
          return wanted.some((value) => value.replace(/\D/g, '') === normalized);
        }
        if (documentFilter?.startsWith('ilike.*')) return id.endsWith(documentFilter.slice('ilike.*'.length));
        return false;
      });

      rows.sort((left, right) => String(right.data_emissao || '').localeCompare(String(left.data_emissao || '')));
      const range = String((init.headers as Record<string, string> | undefined)?.Range || '0-19').split('-').map(Number);
      const start = range[0] || 0;
      const end = range[1] || start + 19;
      const allRows = rows;
      rows = allRows.slice(start, end + 1);
      contentRange = `${start}-${Math.max(start, start + rows.length - 1)}/${allRows.length}`;
    } else if (table === 'portal_documentos_empenho') {
      const params = url.searchParams;
      const eq = (name: string) => params.get(name)?.startsWith('eq.') ? params.get(name)!.slice(3) : null;
      const likeEnd = (name: string) => params.get(name)?.startsWith('like.*') ? params.get(name)!.slice('like.*'.length) : null;
      const pattern = (value: string | null) => (value?.startsWith('match.') ? new RegExp(value.slice('match.'.length)) : null);
      rows = (options.portalRows || [portalRow()]).filter((row) => {
        const text = (key: string) => String(row[key] ?? '');
        if (eq('doc_tipo') && text('doc_tipo') !== eq('doc_tipo')) return false;
        if (eq('documento') && text('documento') !== eq('documento')) return false;
        if (eq('empenho_numero') && text('empenho_numero') !== eq('empenho_numero')) return false;
        if (eq('ns_pareada') && text('ns_pareada') !== eq('ns_pareada')) return false;
        if (likeEnd('documento') && !text('documento').endsWith(likeEnd('documento')!)) return false;
        const codigo = pattern(params.get('favorecido_codigo'));
        if (codigo && !codigo.test(text('favorecido_codigo'))) return false;
        const nameWords = Array.from((params.get('and') || '').matchAll(/favorecido_nome\.ilike\.\*([^*]+)\*/g)).map((match) => match[1]);
        if (nameWords.length && !nameWords.every((word) => text('favorecido_nome').toLowerCase().includes(word))) return false;
        return true;
      });
      contentRange = `0-${Math.max(0, rows.length - 1)}/${rows.length}`;
    } else if (table === 'documentos_habeis_itens') {
      rows = [{ id: '158366264352026OB000176', doc_tipo: 'OB', data_emissao: '2026-03-02', valor: 1250.75, observacao: 'Pagamento efetuado' }];
    } else if (table === 'documentos_habeis_situacoes') {
      rows = [{ situacao_codigo: 'Paga', valor: 1250.75, is_retencao: false }];
    }

    return {
      ok: true,
      status: 200,
      json: async () => rows,
      headers: { get: (name: string) => name.toLowerCase() === 'content-range' ? contentRange : null },
    };
  });

  return { fetchMock, requests };
}

function installExtensionAuth() {
  vi.stubGlobal('SiagesExtensionAuth', {
    getSession: async () => ({ accessToken: createAccessToken() }),
  });
}

function openPalette() {
  fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
  return document.querySelector<HTMLInputElement>('.suape-cp-input')!;
}

afterEach(() => {
  (window as typeof window & {__suapeSolrecfin?:{destroy:()=>void}}).__suapeSolrecfin?.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.classList.remove('dark');
  document.body.innerHTML = '';
  try { localStorage.removeItem('siages-palette-theme'); } catch { /* noop */ }
  try { localStorage.removeItem('siages-palette-expanded'); } catch { /* noop */ }
  try { localStorage.removeItem('siages-palette-saved-searches'); } catch { /* noop */ }
  try { localStorage.removeItem('siages-palette-last-search'); } catch { /* noop */ }
  try { sessionStorage.removeItem('siagesFlowChainV1'); } catch { /* noop */ }
  delete (window as typeof window & Record<string, unknown>).__suapeCommandPaletteLoaded;
  if (originalLocationDescriptor) Object.defineProperty(window, 'location', originalLocationDescriptor);
});

describe('paleta global da extensao Suape', () => {
  it.each(['https://siafi.tesouro.gov.br/siafiweb/menu','https://suap.ifrn.edu.br/processo_eletronico/processo/123/','https://mail.google.com/mail/','https://contratos.comprasnet.gov.br/'])('abre solrecfin fora de um DH e sem esperar o SIAGES em %s',async href=>{
    const url=new URL(href);
    Object.defineProperty(window,'location',{configurable:true,value:{protocol:url.protocol,hostname:url.hostname,pathname:url.pathname,href}});
    const entries=[{captureId:'global-1',capturedAt:new Date().toISOString(),code:'EXE001',source:'1000000000',valueCents:123456}];
    const stored={siages_solrecfin_entries:entries};
    vi.stubGlobal('chrome',{storage:{local:{get:(_keys:unknown,callback:(data:typeof stored)=>void)=>callback(stored),set:(_data:unknown,callback:()=>void)=>callback()}},runtime:{}});
    vi.stubGlobal('SiagesSiafiEvidence',{available:()=>false,isRunning:()=>false});
    installExtensionAuth();vi.stubGlobal('fetch',vi.fn(()=>new Promise(()=>{})));
    const open=vi.spyOn(window,'open').mockImplementation(()=>null);
    window.eval(contentScript);
    const input=openPalette();
    fireEvent.input(input,{target:{value:'solrecfin'}});
    expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Solicitar financeiro (solrecfin)');
    fireEvent.keyDown(input,{key:'Enter'});
    await waitFor(()=>expect(document.querySelector('.suape-cp-detail-table')).toHaveTextContent('1.234,56'));
    expect(document.querySelector('.suape-cp-detail-table')).toHaveTextContent('EXE001');
    expect(document.querySelector('.suape-cp-detail-table')).toHaveTextContent('1000000000');
    expect(open).not.toHaveBeenCalled();
  });
  it('mantém print disponível no SIAFI mesmo enquanto outra busca espera os dados remotos', async () => {
    Object.defineProperty(window, 'location', { configurable: true, value: {
      protocol: 'https:', hostname: 'siafi.tesouro.gov.br', pathname: '/siafi/editarDH', href: 'https://siafi.tesouro.gov.br/siafi/editarDH',
    } });
    installExtensionAuth();
    const start = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('SiagesSiafiEvidence', { available: () => true, isRunning: () => false, start });
    const fetchMock = vi.fn(() => new Promise(() => {})); vi.stubGlobal('fetch', fetchMock);
    const openMock = vi.spyOn(window, 'open').mockImplementation(() => null);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.input(input, { target: { value: 'empenho' } });
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Carregando dados');
    fireEvent.input(input, { target: { value: 'print' } });
    expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Capturar liquidação (PDF e JSON)');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(start).toHaveBeenCalledTimes(1);
    expect(document.getElementById('suape-cp-overlay')).not.toHaveClass('suape-cp-visible');
    expect(openMock).not.toHaveBeenCalled();
  });
  it('comprar lista as atas do campus, depois as do IFRN e só consulta carona ao abrir o bloco', async () => {
    vi.useFakeTimers();
    installExtensionAuth();
    const row = (overrides: Record<string, unknown>) => ({
      item_key: 'item-a', ata_key: 'ata-a', numero_ata: '00001/2026', unidade_gerenciadora_codigo: '158366',
      unidade_gerenciadora_nome: 'CAMPUS CURRAIS NOVOS', data_vigencia_final: '2027-06-10', dias_para_vencer: 190,
      numero_item: '00001', codigo_item: '20460', descricao_item: 'Cadeira plástica empilhável', fornecedor_nome: 'Fornecedor A',
      valor_unitario: 50, unidade_codigo: '158366', tipo_unidade: 'GERENCIADORA', saldo_empenho: 30, aceita_adesao: true,
      ...overrides,
    });
    const rows = [
      row({}),
      row({ unidade_codigo: '158369', tipo_unidade: 'PARTICIPANTE', saldo_empenho: 10 }),
      row({ item_key: 'item-b', ata_key: 'ata-b', numero_ata: '00004/2026', unidade_gerenciadora_codigo: '158369', descricao_item: 'Cadeira giratória', unidade_codigo: '158369', saldo_empenho: 5 }),
      row({ item_key: 'item-b', ata_key: 'ata-b', numero_ata: '00004/2026', unidade_gerenciadora_codigo: '158369', descricao_item: 'Cadeira giratória', unidade_codigo: '158370', tipo_unidade: 'PARTICIPANTE', saldo_empenho: 3 }),
    ];
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, init });
      if (url.includes('/functions/v1/sync-atas-registro-precos')) {
        return { ok: true, status: 200, json: async () => ({ itens: [
          { chave: 'x', numeroAta: '00010/2026', unidadeGerenciadoraCodigo: '999999', unidadeGerenciadoraNome: 'Órgão Teste', descricaoItem: 'Cadeira de teste', valorUnitario: 40, linkAtaPncp: 'https://pncp.gov.br/app/atas/x' },
          { chave: 'y', numeroAta: '00002/2026', unidadeGerenciadoraCodigo: '158368', descricaoItem: 'Cadeira do IFRN', valorUnitario: 45 },
        ] }) };
      }
      if (url.includes('atas_registro_precos_itens_saldo')) {
        const itemKey = new URL(url).searchParams.get('item_key')?.replace(/^eq\./, '');
        const data = itemKey ? rows.filter((r) => r.item_key === itemKey) : [...rows];
        return { ok: true, status: 200, json: async () => data };
      }
      return new Promise(() => {});
    });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(preferencesScript);
    window.eval(contentScript);
    const input = openPalette();
    fireEvent.input(input, { target: { value: 'comprar ca' } });
    expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Comprar por ata de registro de preços');

    fireEvent.input(input, { target: { value: 'comprar cadeira plas' } });
    await vi.advanceTimersByTimeAsync(400);
    const ataRequest = requests.find(({ url }) => url.includes('atas_registro_precos_itens_saldo'));
    const params = new URL(ataRequest!.url).searchParams;
    expect(params.get('and')).toBe('(descricao_item.ilike."*cadeira*",descricao_item.ilike."*plas*")');
    expect(params.get('vigente')).toBe('is.true');

    const list = document.querySelector('.suape-cp-list')!;
    expect(list).toHaveTextContent('1. Atas de Currais Novos');
    expect(list).toHaveTextContent('Gerenciadora');
    expect(list).toHaveTextContent('3. Outras unidades do IFRN');
    expect(list).toHaveTextContent('Cadeira giratória');
    expect(list).toHaveTextContent('Saldo 8 em 2 unidade(s)');
    expect(list).toHaveTextContent('4. Carona em atas de outros órgãos');
    expect(requests.some(({ url }) => url.includes('/functions/v1/'))).toBe(false);

    fireEvent.click(list.querySelector('[data-comprar-toggle]')!);
    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();
    const caronaRequest = requests.find(({ url }) => url.includes('/functions/v1/sync-atas-registro-precos'));
    expect(JSON.parse(String(caronaRequest!.init!.body))).toMatchObject({ mode: 'carona', codigoItens: ['20460'], termos: ['cadeira', 'plas'] });
    await waitFor(() => expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Órgão Teste'));
    // Atas de unidades do IFRN não se repetem como carona.
    expect(document.querySelector('.suape-cp-list')).not.toHaveTextContent('Cadeira do IFRN');

    // Com muitos itens, cada bloco mostra 3 e um "Ver mais" com o restante.
    const manyRows = Array.from({ length: 8 }, (_, i) => row({ item_key: `many-${i}`, ata_key: `ata-m${i}`, descricao_item: `Mesa ${i}` }));
    const original = rows.splice(0, rows.length, ...manyRows);
    fireEvent.input(input, { target: { value: 'comprar mesa' } });
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();
    rows.splice(0, rows.length, ...original);
    await waitFor(() => expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Ver mais 5'));
    expect(Array.from(document.querySelectorAll('.suape-cp-list .suape-cp-item')).filter((el) => el.textContent?.includes('Mesa '))).toHaveLength(3);
    fireEvent.click(document.querySelector('[data-comprar-more="proprias"]')!);
    expect(Array.from(document.querySelectorAll('.suape-cp-list .suape-cp-item')).filter((el) => el.textContent?.includes('Mesa '))).toHaveLength(8);
    expect(document.querySelector('[data-comprar-more]')).toBeNull();
    fireEvent.input(input, { target: { value: 'comprar cadeira plas' } });
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();

    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const firstAta = document.querySelector<HTMLElement>('.suape-cp-item[data-index="0"]')!;
    fireEvent.click(firstAta);
    expect(open).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();
    const detailRequest = requests.filter(({ url }) => url.includes('atas_registro_precos_itens_saldo')).at(-1)!;
    expect(new URL(detailRequest.url).searchParams.get('item_key')).toBe('eq.item-a');
    await waitFor(() => expect(document.body).toHaveTextContent('Unidades (2)'));
    expect(document.body).toHaveTextContent('(seu campus)');
    expect(document.body).toHaveTextContent('Fornecedor A');
    const siagesButton = Array.from(document.querySelectorAll<HTMLElement>('.suape-cp-detail-link-btn'))
      .find((button) => button.textContent?.includes('SIAGES'))!;
    fireEvent.click(siagesButton);
    expect(open).toHaveBeenCalledWith('https://www.siages.com.br/atas-registro-precos?ata=ata-a', '_blank');
  });

  it('credito, desc e atividade mostram os dados das telas do SIAGES na própria paleta', async () => {
    installExtensionAuth();
    const requests: string[] = [];
    const json = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      requests.push(url);
      if (url.includes('creditos_disponiveis_detalhes') && url.includes('limit=1')) {
        return json([{ import_batch_id: 'lote-1', imported_at: '2026-12-01T10:53:38Z' }]);
      }
      if (url.includes('creditos_disponiveis_detalhes')) {
        return json([
          { id: 'c1', ptres: '171166', plano_interno: 'L4572P56GPN', descricao: 'DIGPE-ACOES DE CAPACITACAO', valor: '4020.76' },
          { id: 'c2', ptres: '231796', plano_interno: 'L20RLP60ADN', descricao: 'PROAD-MATERIAL DE CONSUMO', valor: '178.19' },
          { id: 'c3', ptres: '230446', plano_interno: 'CFF53M9601N', descricao: 'PNAE - ALIMENTACAO', valor: '0' },
        ]);
      }
      if (url.includes('descentralizacoes') && url.includes('origem_recurso=eq.231796')) {
        return json([{ id: 'd9', nota_credito: '2026NC000500', data_emissao: '2026-05-02', plano_interno: 'L20RLP60ADN', natureza_despesa: '339030', valor: '1500' }]);
      }
      if (url.includes('descentralizacoes')) {
        return json([
          { id: 'd1', nota_credito: '2026NC001226', data_emissao: '2026-10-26', operacao_tipo: 'DESCENTRALIZACAO DE CREDITO', dimensao: 'EN - Ensino', origem_recurso: '231798', plano_interno: 'L21B3P19ENN', descricao: 'PROCESSO 23421.006874.2026-62', valor: '2850' },
          { id: 'd2', nota_credito: '2026NC001223', data_emissao: '2026-10-23', operacao_tipo: 'ANULACAO DE DESCENTRALIZACAO DE CREDITO', dimensao: 'AE - Atividades Estudantis', origem_recurso: '261941', descricao: 'Estorno', valor: '-31732.88' },
        ]);
      }
      if (url.includes('/atividades')) {
        return json([
          { id: 'a1', atividade: 'Manutenção da infraestrutura de redes sem fio', dimensao: 'TI - Tecnologia da Informação', origem_recurso: '231796', valor_total: '12000', saldo_disponivel: '3000', sync_active: true },
          { id: 'a2', atividade: 'Atividade removida do plano', dimensao: 'AD - Administração', valor_total: '500', saldo_disponivel: '0', sync_active: false },
          { id: 'a3', atividade: 'Emissão de CDO', dimensao: 'AD - Administração', valor_total: '0', saldo_disponivel: '0', sync_active: null },
        ]);
      }
      return new Promise(() => {});
    });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(preferencesScript);
    window.eval(contentScript);
    const input = openPalette();
    const list = () => document.querySelector('.suape-cp-list')!;
    const wrap = input.parentElement!;

    fireEvent.input(input, { target: { value: 'crédito disponível' } });
    expect(wrap.querySelector('.suape-cp-command-word')?.textContent).toBe('crédito');
    await waitFor(() => expect(list()).toHaveTextContent('Crédito disponível — Currais Novos'));
    expect(list()).toHaveTextContent('2 linha(s) com saldo');
    expect(list()).toHaveTextContent('R$ 4.198,95');
    expect(list()).toHaveTextContent('DIGPE-ACOES DE CAPACITACAO');
    // Linha zerada fica de fora sem filtro.
    expect(list()).not.toHaveTextContent('PNAE');
    const loteRequest = requests.find((url) => url.includes('import_batch_id=eq.lote-1'))!;
    expect(loteRequest).toContain('campus_uasg=eq.158366');

    fireEvent.input(input, { target: { value: 'credito 231796' } });
    expect(list()).toHaveTextContent('1 resultado(s)');
    expect(list()).not.toHaveTextContent('DIGPE');
    fireEvent.click(list().querySelector('.suape-cp-item[data-index="1"]')!);
    await waitFor(() => expect(document.body).toHaveTextContent('Descentralizações do PTRES (1)'));
    expect(document.body).toHaveTextContent('2026NC000500');
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    fireEvent.click(document.querySelector<HTMLElement>('.suape-cp-detail-link-btn')!);
    expect(open).toHaveBeenCalledWith('https://www.siages.com.br/credito-disponivel', '_blank');
    // Abrir a tela do SIAGES pelos detalhes não fecha a paleta; Esc fecha os detalhes e depois a paleta.
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.getElementById('suape-cp-overlay')).not.toHaveClass('suape-cp-visible');

    const creditoRequests = requests.filter((url) => url.includes('creditos_disponiveis_detalhes')).length;
    const reopened = openPalette();
    fireEvent.input(reopened, { target: { value: 'credito' } });
    expect(list()).toHaveTextContent('DIGPE-ACOES DE CAPACITACAO');
    // Dentro de 5 minutos, reabrir não consulta de novo.
    expect(requests.filter((url) => url.includes('creditos_disponiveis_detalhes')).length).toBe(creditoRequests);

    fireEvent.input(reopened, { target: { value: 'desc anulacao' } });
    await waitFor(() => expect(list()).toHaveTextContent('Descentralizações — Currais Novos'));
    expect(list()).toHaveTextContent('2026NC001223');
    expect(list()).toHaveTextContent('Anulação');
    expect(list()).not.toHaveTextContent('2026NC001226');

    fireEvent.input(reopened, { target: { value: 'atividade redes' } });
    await waitFor(() => expect(list()).toHaveTextContent('Atividades do planejamento — Currais Novos'));
    expect(list()).toHaveTextContent('Manutenção da infraestrutura de redes sem fio');
    fireEvent.input(reopened, { target: { value: 'atividade' } });
    expect(list()).toHaveTextContent('2 atividade(s)');
    expect(list()).not.toHaveTextContent('Atividade removida do plano');
    fireEvent.click(list().querySelector('.suape-cp-item[data-index="0"]')!);
    expect(open).toHaveBeenCalledWith('https://www.siages.com.br/planejamento', '_blank');
  });

  it('destaca a palavra de comando no campo e deixa termos de busca sem destaque', () => {
    installExtensionAuth();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    window.eval(preferencesScript);
    window.eval(contentScript);
    const input = openPalette();
    const wrap = input.parentElement!;
    const commandWord = () => wrap.querySelector('.suape-cp-command-word')?.textContent || null;

    fireEvent.input(input, { target: { value: 'condh' } });
    expect(wrap).toHaveClass('suape-cp-has-command');
    expect(commandWord()).toBe('condh');

    fireEvent.input(input, { target: { value: 'condh 07.805.649/0001-29' } });
    expect(commandWord()).toBe('condh');
    expect(wrap.querySelector('.suape-cp-input-highlight')?.textContent).toBe('condh 07.805.649/0001-29');

    fireEvent.input(input, { target: { value: 'ne 2026NE000123' } });
    expect(commandWord()).toBe('ne');

    for (const term of ['construção civil', 'c', 'con', 'empresa exemplo']) {
      fireEvent.input(input, { target: { value: term } });
      expect(wrap).not.toHaveClass('suape-cp-has-command');
      expect(commandWord()).toBeNull();
    }

    fireEvent.input(input, { target: { value: 'c 12/2024' } });
    expect(commandWord()).toBe('c');

    fireEvent.input(input, { target: { value: 'encs 498930' } });
    expect(commandWord()).toBe('encs');

    for (const removed of ['capa 498930', 'desp 498930', 'acao print']) {
      fireEvent.input(input, { target: { value: removed } });
      expect(wrap).not.toHaveClass('suape-cp-has-command');
      expect(commandWord()).toBeNull();
    }
  });

  it('usa o cache compartilhado do service worker em vez de consultar o Supabase em cada página', async () => {
    installExtensionAuth();
    const fetchMock = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const contrato = { id: 'c1', numero: '00045/2025', contratada: 'SOLUCOES DIGITAIS LTDA', valor: 1000, data_inicio: '2025-01-01', data_termino: '2027-01-01' };
    const staleDatasets = { empenhos: [], contratosApi: [], contratosLocais: [] };
    const freshDatasets = { empenhos: [], contratosApi: [], contratosLocais: [contrato] };
    const messages: Array<Record<string, unknown>> = [];
    const sendMessage = vi.fn((message: Record<string, unknown>, callback: (response: unknown) => void) => {
      messages.push(message);
      if (message.source !== 'siages-palette-data') return;
      callback(message.waitFresh
        ? { ok: true, datasets: freshDatasets, stale: false }
        : { ok: true, datasets: staleDatasets, stale: true, cached: true });
    });
    vi.stubGlobal('chrome', { runtime: { sendMessage }, storage: { local: { get: (_k: unknown, cb: (v: unknown) => void) => cb({}), set: () => undefined } } });

    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();
    fireEvent.input(input, { target: { value: 'SOLUCOES' } });
    await waitFor(() => expect(document.body.textContent).toContain('00045/2025'));

    expect(fetchMock).not.toHaveBeenCalled();
    const dataRequests = messages.filter((message) => message.source === 'siages-palette-data');
    expect(dataRequests).toEqual([
      expect.objectContaining({ type: 'get-data', campusUasg: '158366', force: false }),
      expect.objectContaining({ type: 'get-data', campusUasg: '158366', waitFresh: true }),
    ]);
  });

  it('exibe consultas SUAP fora do SIAGES e resume RP/NP na própria paleta', async () => {
    vi.useFakeTimers();
    installExtensionAuth();
    const { fetchMock, requests } = createFetchMock();
    const openMock = vi.spyOn(window, 'open').mockImplementation(() => null);
    vi.stubGlobal('fetch', fetchMock);

    window.eval(contentScript);
    await vi.advanceTimersByTimeAsync(2500);
    expect(fetchMock).not.toHaveBeenCalled();

    const input = openPalette();
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const localContracts = requests.find(({ url }) => url.pathname.endsWith('/contratos'));
    expect(localContracts?.url.searchParams.get('select')).toBe('id,numero,contratada,valor,data_inicio,data_termino');

    fireEvent.input(input, { target: { value: 'processo 123' } });
    expect(document.body.textContent).toContain('no SUAP Processos');
    expect(document.body.textContent).toContain('SUAP Oficial');

    fireEvent.input(input, { target: { value: 'sincronizar processos agora' } });
    expect(document.body.textContent).not.toContain('Sincronizar processos agora');

    fireEvent.input(input, { target: { value: 'aluno 12345678901' } });
    expect(document.body.textContent).toContain('Abrir Aluno #12345678901');

    fireEvent.input(input, { target: { value: 'documento minuta' } });
    expect(document.body.textContent).toContain('no SUAP Documentos');

    fireEvent.input(input, { target: { value: 'contrato 12/2024' } });
    expect(document.body.textContent).toContain('no SUAP Contratos');

    fireEvent.input(input, { target: { value: 'condh 07.805.649/0001-29' } });
    await waitFor(() => expect(document.body.textContent).toContain('2026NP000085'));
    expect(document.body.textContent).toContain('2026NP000085');
    expect(document.body.textContent).toContain('Paga');
    expect(document.body.textContent).toContain('Empresa Exemplo');
    expect(document.body.textContent).toMatch(/R\$\s*1\.250,75/);
    expect(requests.some(({ url }) => url.pathname.endsWith('/documentos_habeis') && url.searchParams.get('or') === '(id.ilike.*NP*,id.ilike.*RP*)')).toBe(true);

    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(document.querySelector('.suape-cp-detail-body')?.textContent).toContain('Pagamento efetuado'));
    expect(document.querySelector('.suape-cp-detail-title')?.textContent).toContain('2026NP000085');
    expect(document.querySelector('.suape-cp-detail-body')?.textContent).toContain('Pagamento efetuado');
    expect(document.querySelector('.suape-cp-detail-body')?.textContent).toContain('Situações (1)');
    expect(openMock).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    const reopenedInput = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(reopenedInput, { target: { value: 'dashboard' } });
    const dashboard = Array.from(document.querySelectorAll<HTMLElement>('.suape-cp-screen-item'))
      .find((element) => element.textContent?.includes('Dashboard'));
    expect(dashboard).toBeTruthy();
    fireEvent.click(dashboard!);
    expect(openMock).toHaveBeenCalledWith('https://www.siages.com.br/', '_blank');
  });

  it('busca por CPF sem pontuação e pelo número exato da RP/NP', async () => {
    installExtensionAuth();
    const { fetchMock, requests } = createFetchMock();
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    fireEvent.input(input, { target: { value: 'condh 07805649000129' } });
    await waitFor(() => expect(document.body.textContent).toContain('2026NP000085'));
    expect(document.body.textContent).toContain('2026NP000085');
    const cnpjRequest = requests.find(({ url }) => url.pathname.endsWith('/documentos_habeis'))!;
    expect(cnpjRequest.url.searchParams.get('favorecido_documento')).toBe('in.(07805649000129,07.805.649/0001-29)');

    fireEvent.input(input, { target: { value: 'condh 2026NP000085' } });
    await waitFor(() => expect(requests.filter(({ url }) => url.pathname.endsWith('/documentos_habeis'))).toHaveLength(2));
    await waitFor(() => expect(document.body.textContent).toContain('Página 1 de 1'));
    expect(document.body.textContent).toContain('2026NP000085');
    const numberRequest = requests.filter(({ url }) => url.pathname.endsWith('/documentos_habeis')).at(-1)!;
    expect(numberRequest.url.searchParams.get('id')).toBe('ilike.*2026NP000085');
    expect(numberRequest.url.searchParams.has('favorecido_documento')).toBe(false);
  });

  it('busca RP e NP pelo sufixo numérico no comando condh', async () => {
    installExtensionAuth();
    const documents = [
      documentRow({ id: '158366264352026NP000082' }),
      documentRow({ id: '158366264352026RP000082' }),
    ];
    const { fetchMock, requests } = createFetchMock({ documents });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    fireEvent.input(input, { target: { value: 'condh 82' } });
    await waitFor(() => expect(document.body.textContent).toContain('2026NP000082'));
    expect(document.body.textContent).toContain('2026RP000082');
    const request = requests.find(({ url }) => url.pathname.endsWith('/documentos_habeis'))!;
    expect(request.url.searchParams.get('id')).toBe('ilike.*82');
    expect(request.url.searchParams.get('or')).toBe('(id.ilike.*NP*,id.ilike.*RP*)');
  });

  it('busca RP e NP pelo nome do favorecido e por parte do CPF/CNPJ no comando condh', async () => {
    installExtensionAuth();
    const documents = [
      documentRow({ id: '158366264352026NP000090', favorecido_nome: 'ASSOCIACAO DOS PRODUTORES DE ANGICOS', favorecido_documento: '45699339000166' }),
      documentRow({ id: '158366264352026NP000091', favorecido_nome: 'ECO FACILITIES LTDA', favorecido_documento: '19945028000120' }),
    ];
    const { fetchMock, requests } = createFetchMock({ documents });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();
    const documentRequests = () => requests.filter(({ url }) => url.pathname.endsWith('/documentos_habeis'));

    fireEvent.input(input, { target: { value: 'condh Associação Angicos' } });
    await waitFor(() => expect(document.body.textContent).toContain('2026NP000090'));
    expect(document.body.textContent).not.toContain('2026NP000091');
    expect(documentRequests().at(-1)!.url.searchParams.get('and')).toBe('(favorecido_nome.ilike.*associacao*,favorecido_nome.ilike.*angicos*)');
    expect(documentRequests().at(-1)!.url.searchParams.get('or')).toBe('(id.ilike.*NP*,id.ilike.*RP*)');

    fireEvent.input(input, { target: { value: 'condh 19.945.028' } });
    await waitFor(() => expect(document.body.textContent).toContain('2026NP000091'));
    expect(document.body.textContent).not.toContain('2026NP000090');
    expect(documentRequests().at(-1)!.url.searchParams.get('favorecido_documento')).toBe('ilike.*19945028*');

    fireEvent.input(input, { target: { value: 'condh 945028' } });
    await waitFor(() => expect(documentRequests().at(-1)!.url.searchParams.get('and'))
      .toBe('(or(id.ilike.*NP*,id.ilike.*RP*),or(id.ilike.*945028,favorecido_documento.ilike.*945028*))'));
    await waitFor(() => expect(document.body.textContent).toContain('2026NP000091'));
  });

  it('percorre resultados em páginas de 20 documentos', async () => {
    installExtensionAuth();
    const documents = Array.from({ length: 21 }, (_, index) => documentRow({
      id: `158366264352026NP${String(85 - index).padStart(6, '0')}`,
      data_emissao: `2026-03-${String(21 - index).padStart(2, '0')}`,
      favorecido_nome: `Favorecido ${index + 1}`,
    }));
    const { fetchMock, requests } = createFetchMock({ documents });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    fireEvent.input(input, { target: { value: 'condh 07.805.649/0001-29' } });
    await waitFor(() => expect(document.body.textContent).toContain('Página 1 de 2'));
    expect(document.body.textContent).toContain('Página 1 de 2');
    expect(document.querySelectorAll('.suape-cp-item')).toHaveLength(20);

    fireEvent.click(document.querySelector<HTMLButtonElement>('.suape-cp-condh-page-btn:not(:disabled)[data-page="2"]')!);
    await waitFor(() => expect(document.body.textContent).toContain('Página 2 de 2'));
    expect(document.body.textContent).toContain('Página 2 de 2');
    expect(document.body.textContent).toContain('Favorecido 21');
    expect(document.querySelectorAll('.suape-cp-item')).toHaveLength(1);
    expect(requests.filter(({ url }) => url.pathname.endsWith('/documentos_habeis'))).toHaveLength(2);
  });

  it('informa quando não encontra uma RP/NP correspondente', async () => {
    installExtensionAuth();
    const { fetchMock } = createFetchMock({
      documents: [
        documentRow({ id: '158366264352026NS000085' }),
        documentRow({ id: '158366264352026OB000085' }),
      ],
    });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    fireEvent.input(input, { target: { value: 'condh 2026NP000085' } });
    await waitFor(() => expect(document.body.textContent).toContain('Nenhuma RP ou NP encontrada'));
    expect(document.body.textContent).not.toContain('2026NS000085');
    expect(document.body.textContent).not.toContain('2026OB000085');
  });

  it('conns busca NS do Portal por número, final, CNPJ em parte e nome, e abre o detalhe com a RP/NP ligada', async () => {
    installExtensionAuth();
    const portalRows = [
      portalRow({ id: 1 }),
      portalRow({ id: 2, documento: '2026NS000478', favorecido_nome: 'COMPANHIA DE AGUAS E ESGOTOS', favorecido_codigo: '08.334.385/0001-35', documento_habil_id: null, vinculo_metodo: null }),
      portalRow({ id: 3, documento: '2026OB000418', doc_tipo: 'OB', fase: 'Pagamento', valor_documento: 6076.54, ns_pareada: '2026NS001905', vinculo_metodo: 'ns_anterior' }),
    ];
    const { fetchMock, requests } = createFetchMock({ portalRows });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();
    const portalRequests = () => requests.filter(({ url }) => url.pathname.endsWith('/portal_documentos_empenho'));

    fireEvent.input(input, { target: { value: 'conns' } });
    expect(document.body.textContent).toContain('Buscar NS');
    expect(portalRequests()).toHaveLength(0);

    const itemTitles = () => Array.from(document.querySelectorAll('.suape-cp-item-title-text')).map((element) => element.textContent);

    fireEvent.input(input, { target: { value: 'conns 2026NS1905' } });
    await waitFor(() => expect(itemTitles()).toEqual(['2026NS001905']));
    expect(portalRequests().at(-1)!.url.searchParams.get('documento')).toBe('eq.2026NS001905');
    expect(portalRequests().at(-1)!.url.searchParams.get('doc_tipo')).toBe('eq.NS');
    expect(portalRequests().at(-1)!.url.searchParams.get('ug')).toBe('eq.158366');
    expect(document.body.textContent).toContain('DH 2026NP000176');

    fireEvent.input(input, { target: { value: 'conns 478' } });
    await waitFor(() => expect(itemTitles()).toEqual(['2026NS000478']));
    expect(portalRequests().at(-1)!.url.searchParams.get('documento')).toBe('like.*478');
    expect(document.body.textContent).toContain('Sem RP/NP ligada');

    fireEvent.input(input, { target: { value: 'conns 08.334.385' } });
    await waitFor(() => expect(portalRequests().at(-1)!.url.searchParams.get('favorecido_codigo')).toBe('match.0[^0-9]*8[^0-9]*3[^0-9]*3[^0-9]*4[^0-9]*3[^0-9]*8[^0-9]*5'));
    await waitFor(() => expect(itemTitles()).toEqual(['2026NS000478']));

    fireEvent.input(input, { target: { value: 'conns mercatto energia' } });
    await waitFor(() => expect(portalRequests().at(-1)!.url.searchParams.get('and')).toBe('(favorecido_nome.ilike.*mercatto*,favorecido_nome.ilike.*energia*)'));
    await waitFor(() => expect(itemTitles()).toEqual(['2026NS001905']));

    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(document.querySelector('.suape-cp-detail-body')?.textContent).toContain('OB que pagaram esta NS (1)'));
    const detail = document.querySelector('.suape-cp-detail-body')!.textContent!;
    expect(document.querySelector('.suape-cp-detail-title')?.textContent).toContain('NS: 2026NS001905');
    expect(detail).toContain('2026OB000418');
    expect(detail).toContain('2026NP000176 (pelo processo e favorecido)');
    expect(detail).toContain('PGTO DO(S) INSTR.(S)');
  });

  it('conob busca OB pelo empenho e pelo processo sem cair na busca de processos do SUAP', async () => {
    installExtensionAuth();
    const portalRows = [
      portalRow({ id: 3, documento: '2026OB000418', doc_tipo: 'OB', fase: 'Pagamento', valor_documento: 6076.54, ns_pareada: '2026NS001905', vinculo_metodo: 'ns_anterior' }),
      portalRow({ id: 1 }),
    ];
    const { fetchMock, requests } = createFetchMock({ portalRows });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();
    const portalRequests = () => requests.filter(({ url }) => url.pathname.endsWith('/portal_documentos_empenho'));

    const itemTitles = () => Array.from(document.querySelectorAll('.suape-cp-item-title-text')).map((element) => element.textContent);

    fireEvent.input(input, { target: { value: 'conob 2026NE10' } });
    await waitFor(() => expect(itemTitles()).toEqual(['2026OB000418']));
    expect(portalRequests().at(-1)!.url.searchParams.get('empenho_numero')).toBe('eq.2026NE000010');
    expect(portalRequests().at(-1)!.url.searchParams.get('doc_tipo')).toBe('eq.OB');

    fireEvent.input(input, { target: { value: 'conob 23421.003656/2026-76' } });
    await waitFor(() => expect(portalRequests().at(-1)!.url.searchParams.get('processo_digitos')).toBe('eq.23421003656202676'));
    expect(document.body.textContent).not.toContain('no SUAP Processos');

    fireEvent.input(input, { target: { value: 'conob 12345678909' } });
    await waitFor(() => expect(portalRequests().at(-1)!.url.searchParams.get('favorecido_codigo')).toBe('match.4[^0-9]*5[^0-9]*6[^0-9]*7[^0-9]*8[^0-9]*9'));
  });

  it('conns busca no campus ativo e avisa quando as RP/NP do campus não estão no SIAGES', async () => {
    installExtensionAuth();
    vi.stubGlobal('chrome', {
      storage: { local: { get: (_keys: unknown, callback: (data: Record<string, string>) => void) => callback({ 'siages-user-campus-uasg': '158370' }) } },
      runtime: {},
    });
    const portalRows = [portalRow({ id: 9, ug: '158370', documento: '2026NS000077', documento_habil_id: null, vinculo_metodo: null })];
    const { fetchMock, requests } = createFetchMock({ portalRows });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();
    const portalRequests = () => requests.filter(({ url }) => url.pathname.endsWith('/portal_documentos_empenho'));

    fireEvent.input(input, { target: { value: 'conns 77' } });
    await waitFor(() => expect(document.querySelector('.suape-cp-item-title-text')?.textContent).toBe('2026NS000077'));
    expect(portalRequests().at(-1)!.url.searchParams.get('ug')).toBe('eq.158370');
    expect(document.body.textContent).toContain('RP/NP fora do SIAGES');

    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(document.querySelector('.suape-cp-detail-body')?.textContent).toContain('As RP/NP deste campus ainda não estão no SIAGES'));
    expect(portalRequests().filter(({ url }) => url.searchParams.get('documento') === 'eq.2026NS000077').every(({ url }) => url.searchParams.get('ug') === 'eq.158370')).toBe(true);
  });

  it('conns respeita a permissão de Liquidações', async () => {
    installExtensionAuth();
    const { fetchMock, requests } = createFetchMock({ screenPermission: false });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    fireEvent.input(input, { target: { value: 'conns 2026NS001905' } });
    await waitFor(() => expect(document.body.textContent).toContain('não tem acesso à tela Liquidações e Pagamentos'));
    expect(requests.some(({ url }) => url.pathname.endsWith('/portal_documentos_empenho'))).toBe(false);
  });

  it('respeita a permissão de Liquidações e não consulta documentos quando ela falta', async () => {
    installExtensionAuth();
    const { fetchMock, requests } = createFetchMock({ screenPermission: false });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    fireEvent.input(input, { target: { value: 'condh 2026NP000085' } });
    await waitFor(() => expect(document.body.textContent).toContain('não tem acesso à tela Liquidações e Pagamentos'));
    expect(document.body.textContent).toContain('não tem acesso à tela Liquidações e Pagamentos');
    expect(requests.some(({ url }) => url.pathname.endsWith('/documentos_habeis'))).toBe(false);
  });

  it('abre consultas SUAP na aba atual com Enter e em nova aba com Ctrl+Enter', async () => {
    vi.useFakeTimers();
    const { fetchMock } = createFetchMock();
    const openMock = vi.spyOn(window, 'open').mockImplementation(() => null);
    let assignedUrl = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        hostname: 'example.com',
        pathname: '/',
        search: '',
        set href(url: string) { assignedUrl = url; },
      },
    });
    vi.stubGlobal('fetch', fetchMock);

    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();
    fireEvent.input(input, { target: { value: 'processo 23000.000123/2026-01' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(assignedUrl).toBe('https://suap.ifrn.edu.br/admin/processo_eletronico/processo/?q=23000.000123%2F2026-01');

    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    const reopenedInput = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(reopenedInput, { target: { value: 'aluno 12345678901' } });
    fireEvent.keyDown(reopenedInput, { key: 'Enter', ctrlKey: true });
    expect(openMock).toHaveBeenCalledWith('https://suap.ifrn.edu.br/edu/aluno/12345678901/', '_blank');

    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    const documentInput = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(documentInput, { target: { value: 'documento termo de busca' } });
    fireEvent.keyDown(documentInput, { key: 'Enter' });
    expect(assignedUrl).toBe('https://suap.ifrn.edu.br/admin/documento_eletronico/documentotexto/?opcao=1&q=termo+de+busca');

    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    const contractInput = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(contractInput, { target: { value: 'contrato 12/2024' } });
    fireEvent.keyDown(contractInput, { key: 'Enter' });
    expect(assignedUrl).toBe('https://suap.ifrn.edu.br/admin/contratos/contrato/?campi=3&q=12%2F2024&tab=tab_ativos');
  });

  it('permite usar atalhos de processo com ID explícito (up, enc, etc.) mesmo fora da página do processo', async () => {
    vi.useFakeTimers();
    const { fetchMock } = createFetchMock();
    let assignedUrl = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        hostname: 'example.com',
        pathname: '/',
        search: '',
        set href(url: string) { assignedUrl = url; },
      },
    });
    vi.stubGlobal('fetch', fetchMock);

    window.eval(preferencesScript);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    // 1. Atalho 'up 498930' (aciona automação com payload no hash e no storage)
    fireEvent.input(input, { target: { value: 'up 498930' } });
    // "up" é o atalho inicial da lista de uploads do popup.
    expect(document.body.textContent).toContain('Upload de liquidação');
    expect(document.body.textContent).toContain('#498930');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(assignedUrl).toContain('https://suap.ifrn.edu.br/processo_eletronico/documento_upload/498930/#siagesUpload=');
    const hashPart = assignedUrl.split('#siagesUpload=')[1];
    expect(hashPart).toBeDefined();
    const parsedPayload = JSON.parse(decodeURIComponent(hashPart));
    expect(parsedPayload).toEqual({
      source: 'siages',
      version: 1,
      action: 'suap_upload_document',
      suapId: '498930',
      tipoConferencia: 'Cópia Simples',
      tipoDocumento: 'Liquidação',
      assunto: 'Liquidação',
    });
    const stored = JSON.parse(sessionStorage.getItem('siagesUploadPendingV1') || '{}');
    expect(stored.payload).toEqual(parsedPayload);

    // 2. Atalho 'enc 498930'
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    const encInput = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(encInput, { target: { value: 'enc 498930' } });
    expect(document.body.textContent).toContain('Encaminhar Processo');
    fireEvent.keyDown(encInput, { key: 'Enter' });
    expect(assignedUrl).toBe('https://suap.ifrn.edu.br/processo_eletronico/processo/encaminhar/498930/');

    // 3. Ordem invertida '498930 encs'
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    const encsInput = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(encsInput, { target: { value: '498930 encs' } });
    expect(document.body.textContent).toContain('Encaminhar sem despacho');
    fireEvent.keyDown(encsInput, { key: 'Enter' });
    expect(assignedUrl).toBe('https://suap.ifrn.edu.br/processo_eletronico/processo/encaminhar_sem_despacho/498930/');

    // 3b. Atalho 'encdg 498930' leva o preenchimento da DG/CN no hash
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    const encdgInput = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(encdgInput, { target: { value: 'encdg 498930' } });
    expect(document.body.textContent).toContain('Encaminhar à DG para Autorização de Pagamento');
    fireEvent.keyDown(encdgInput, { key: 'Enter' });
    expect(assignedUrl).toContain('https://suap.ifrn.edu.br/processo_eletronico/processo/encaminhar/498930/#siagesEncaminhar=');
    expect(JSON.parse(decodeURIComponent(assignedUrl.split('#siagesEncaminhar=')[1]))).toEqual({
      source: 'siages',
      version: 1,
      action: 'suap_forward_process',
      suapId: '498930',
      despacho: 'Ao Diretor geral para autorização de pagamento',
      campus: { id: '3', text: 'CN' },
      setor: { id: '841', text: 'DG/CN' },
    });

    // 4. Apenas o ID '498930' lista as ações do processo (sem capa e desp, que foram excluídos)
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    const idInput = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(idInput, { target: { value: '498930' } });
    expect(document.body.textContent).toContain('Ações do Processo #498930');
    expect(document.body.textContent).toContain('Fazer Upload de Documento');
    expect(document.body.textContent).toContain('Encaminhar Processo');
    expect(document.body.textContent).toContain('Encaminhar sem despacho');
    expect(document.body.textContent).toContain('Visualizar Árvore de Documentos');
    expect(document.body.textContent).not.toContain('Ver Capa do Processo');
    expect(document.body.textContent).not.toContain('Adicionar Despacho / Documento');

    // 5. Comandos removidos (capa, desp, acao) não abrem mais ações da paleta
    fireEvent.input(idInput, { target: { value: 'capa 498930' } });
    expect(document.body.textContent).not.toContain('Ver Capa do Processo');
    fireEvent.input(idInput, { target: { value: 'desp 498930' } });
    expect(document.body.textContent).not.toContain('Adicionar Despacho / Documento');
    fireEvent.input(idInput, { target: { value: 'acao print' } });
    expect(document.body.textContent).not.toContain('Capturar liquidação');
  });

  it('usa os atalhos de encaminhamento e o upload configurados pelo servidor no popup', async () => {
    vi.useFakeTimers();
    const { fetchMock } = createFetchMock();
    let assignedUrl = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        hostname: 'example.com',
        pathname: '/',
        search: '',
        set href(url: string) { assignedUrl = url; },
      },
    });
    vi.stubGlobal('fetch', fetchMock);
    const storageListeners: Array<(changes: Record<string, { newValue?: unknown }>, area: string) => void> = [];
    const preferences = {
      forwardShortcuts: [{
        shortcut: 'encfin',
        title: 'Encaminhar à Coordenação de Finanças',
        despacho: 'À COFIN para pagamento.\nUrgente.',
        campus: { id: '7', text: 'MO' },
        setor: { id: '1234', text: 'COFIN/MO' },
        papel: 'CONTADOR',
      }],
      upload: { tipoConferencia: 'Documento Original', tipoDocumento: 'Nota Fiscal', assunto: 'NF do contrato' },
    };
    vi.stubGlobal('chrome', {
      runtime: {},
      storage: {
        local: { get: (_keys: unknown, callback?: (data: object) => void) => callback?.({}), set: (_data: unknown, callback?: () => void) => callback?.() },
        sync: { get: vi.fn(async () => ({ 'siages-user-preferences': preferences })) },
        onChanged: { addListener: (listener: typeof storageListeners[number]) => storageListeners.push(listener), removeListener: vi.fn() },
      },
    });

    installExtensionAuth();
    window.eval(preferencesScript);
    window.eval(contentScript);
    await flushMicrotasks();

    // Com a extensão ativa, a paleta só lista as ações depois de carregar os dados do SIAGES.
    let input = openPalette();
    await flushMicrotasks();
    fireEvent.input(input, { target: { value: 'encfin 498930' } });
    expect(document.body.textContent).toContain('Encaminhar à Coordenação de Finanças');

    // O encdg padrão some quando o servidor não o mantém na lista.
    fireEvent.input(input, { target: { value: 'encdg 498930' } });
    expect(document.body.textContent).not.toContain('Encaminhar à DG para Autorização de Pagamento');

    fireEvent.input(input, { target: { value: 'encfin 498930' } });
    expect(document.body.textContent).toContain('Encaminhar à Coordenação de Finanças');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(assignedUrl).toContain('https://suap.ifrn.edu.br/processo_eletronico/processo/encaminhar/498930/#siagesEncaminhar=');
    expect(JSON.parse(decodeURIComponent(assignedUrl.split('#siagesEncaminhar=')[1]))).toEqual({
      source: 'siages',
      version: 1,
      action: 'suap_forward_process',
      suapId: '498930',
      despacho: 'À COFIN para pagamento.\nUrgente.',
      campus: { id: '7', text: 'MO' },
      setor: { id: '1234', text: 'COFIN/MO' },
      papel: 'CONTADOR',
    });

    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'up 498930' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(JSON.parse(decodeURIComponent(assignedUrl.split('#siagesUpload=')[1]))).toMatchObject({
      tipoConferencia: 'Documento Original',
      tipoDocumento: 'Nota Fiscal',
      assunto: 'NF do contrato',
    });

    // Um atalho criado no popup vale na hora, sem recarregar a página.
    storageListeners.forEach((listener) => listener({
      'siages-user-preferences': { newValue: { ...preferences, forwardShortcuts: [...preferences.forwardShortcuts, { ...preferences.forwardShortcuts[0], shortcut: 'encgab', title: 'Encaminhar ao Gabinete' }] } },
    }, 'sync'));
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'encgab 498930' } });
    expect(document.body.textContent).toContain('Encaminhar ao Gabinete');

    // Encaminhar sem despacho configurado com destino envia semDespacho: true no hash.
    storageListeners.forEach((listener) => listener({
      'siages-user-preferences': {
        newValue: {
          ...preferences,
          forwardShortcuts: [
            ...preferences.forwardShortcuts,
            {
              shortcut: 'encs',
              title: 'Encaminhar sem despacho à COFIN',
              semDespacho: true,
              despacho: 'texto ignorado',
              campus: { id: '3', text: 'CN' },
              setor: { id: '900', text: 'COFIN/CN' },
              papel: 'CONTADOR',
            },
          ],
        },
      },
    }, 'sync'));
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'encs 498930' } });
    expect(document.body.textContent).toContain('Encaminhar sem despacho à COFIN');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(assignedUrl).toContain('https://suap.ifrn.edu.br/processo_eletronico/processo/encaminhar_sem_despacho/498930/#siagesEncaminhar=');
    expect(JSON.parse(decodeURIComponent(assignedUrl.split('#siagesEncaminhar=')[1]))).toEqual({
      source: 'siages',
      version: 1,
      action: 'suap_forward_process',
      suapId: '498930',
      semDespacho: true,
      campus: { id: '3', text: 'CN' },
      setor: { id: '900', text: 'COFIN/CN' },
      papel: 'CONTADOR',
    });
  });

  it('usa atalhos de upload e de documento configurados no popup', async () => {
    vi.useFakeTimers();
    const { fetchMock } = createFetchMock();
    let assignedUrl = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        hostname: 'example.com',
        pathname: '/',
        search: '',
        set href(url: string) { assignedUrl = url; },
      },
    });
    vi.stubGlobal('fetch', fetchMock);
    const openSpy = vi.fn();
    vi.stubGlobal('open', openSpy);
    const preferences = {
      forwardShortcuts: [],
      uploadShortcuts: [
        { shortcut: 'upliq', title: 'Upload da liquidação', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação' },
        { shortcut: 'upnf', title: 'Upload de nota fiscal', tipoConferencia: 'Documento Original', tipoDocumento: 'Nota Fiscal', assunto: 'NF do contrato' },
      ],
      documentShortcuts: [
        { shortcut: 'despliq', title: 'Despacho de liquidação', templateId: '1026154', assunto: 'Autorização para a Liquidação da Despesa', texto: 'À Direção-Geral.\n\nAtenciosamente,' },
        { shortcut: 'despvar', title: 'Despacho com variáveis', templateId: '1026155', assunto: 'Liquidação do processo {processo}', texto: '**AUTORIZO** {valor} a {favorecido}[[, contrato {contrato}]].' },
      ],
    };
    // Último processo aberto no SUAP (registro do background.js): fora de um processo, as variáveis vêm dele.
    const recentProcesses = [
      { suapId: '498930', processNumber: '23035.000123/2026-11', process: { numProcesso: '23035.000123/2026-11', beneficiario: 'Empresa Exemplo', dadosCompletos: { val_nf: 1500 } }, updatedAt: 2 },
      { suapId: '111', processNumber: '23035.000999/2026-00', process: { beneficiario: 'Outra' }, updatedAt: 1 },
    ];
    vi.stubGlobal('chrome', {
      runtime: {},
      storage: {
        local: {
          get: (keys: unknown, callback?: (data: object) => void) => callback?.(Array.isArray(keys) && keys.includes('suape_recent_processes') ? { suape_recent_processes: recentProcesses } : {}),
          set: (_data: unknown, callback?: () => void) => callback?.(),
        },
        sync: { get: vi.fn(async () => ({ 'siages-user-preferences': preferences })) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    installExtensionAuth();
    window.eval(preferencesScript);
    window.eval(contentScript);
    await flushMicrotasks();

    let input = openPalette();
    await flushMicrotasks();
    // "up" deixou de existir quando o servidor o renomeou; "upnf" leva os próprios valores.
    fireEvent.input(input, { target: { value: 'up 498930' } });
    expect(document.body.textContent).not.toContain('Upload de nota fiscal');
    fireEvent.input(input, { target: { value: 'upnf 498930' } });
    expect(document.body.textContent).toContain('Upload de nota fiscal');
    fireEvent.keyDown(input, { key: 'Enter' });
    const uploadPayload = JSON.parse(decodeURIComponent(assignedUrl.split('#siagesUpload=')[1]));
    expect(uploadPayload).toEqual({
      source: 'siages', version: 1, action: 'suap_upload_document', suapId: '498930',
      tipoConferencia: 'Documento Original', tipoDocumento: 'Nota Fiscal', assunto: 'NF do contrato',
    });
    expect(JSON.parse(sessionStorage.getItem('siagesUploadPendingV1') || '{}').payload).toEqual(uploadPayload);

    // "upload" usa o primeiro da lista (upload padrão).
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'upload 498930' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(JSON.parse(decodeURIComponent(assignedUrl.split('#siagesUpload=')[1]))).toMatchObject({ tipoDocumento: 'Liquidação' });

    // Atalho de documento: abre a clonagem do modelo no SUAP com assunto e texto (fora do SUAP, em nova aba).
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'despliq' } });
    expect(document.body.textContent).toContain('Despacho de liquidação');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(openSpy).toHaveBeenCalledTimes(1);
    const [cloneUrl, target] = openSpy.mock.calls[0];
    expect(target).toBe('_blank');
    expect(cloneUrl).toContain('https://suap.ifrn.edu.br/documento_eletronico/clonar_documento/1026154/#siagesClone=');
    const clonePayload = JSON.parse(new URLSearchParams(cloneUrl.split('#')[1]).get('siagesClone')!);
    expect(clonePayload).toEqual({
      source: 'siages',
      version: 1,
      documentType: 'despacho',
      subject: 'Autorização para a Liquidação da Despesa',
      mode: 'review',
      contentHtml: '<p>À Direção-Geral.</p><p>Atenciosamente,</p>',
      plainText: 'À Direção-Geral.\n\nAtenciosamente,',
    });

    // Com {variáveis} e fora de um processo: usa o último processo aberto e diz isso no aviso da clonagem.
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'despvar' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await flushMicrotasks();
    await flushMicrotasks();
    expect(openSpy).toHaveBeenCalledTimes(2);
    const varPayload = JSON.parse(new URLSearchParams(openSpy.mock.calls[1][0].split('#')[1]).get('siagesClone')!);
    expect(varPayload).toMatchObject({
      subject: 'Liquidação do processo 23035.000123/2026-11',
      contentHtml: '<p><b>AUTORIZO</b> R$ 1.500,00 a EMPRESA EXEMPLO.</p>',
      plainText: 'AUTORIZO R$ 1.500,00 a EMPRESA EXEMPLO.',
      dataNote: 'dados do último processo aberto (23035.000123/2026-11)',
    });
  });

  it('etapa de despacho fora de um processo pergunta antes de usar o último processo aberto', async () => {
    const { fetchMock } = createFetchMock();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { hostname: 'example.com', pathname: '/', search: '', hash: '', href: 'https://example.com/' },
    });
    vi.stubGlobal('fetch', fetchMock);
    const openSpy = vi.fn();
    vi.stubGlobal('open', openSpy);
    const synced: Record<string, unknown> = {
      'siages-user-preferences': {
        forwardShortcuts: [],
        uploadShortcuts: [],
        documentShortcuts: [{ shortcut: 'oficio', title: 'Ofício', templateId: '55', assunto: 'Ofício' }],
        despachoDocumentos: { servico: { templateId: '777' }, pafe: { templateId: '999' } },
        documentGroups: [
          { id: 'liquida', nome: 'Liquidação', membros: ['despacho:servico', 'despacho:aquisicao'] },
          { id: 'misto', nome: 'Misto', membros: ['document:oficio', 'despacho:pafe'] },
        ],
      },
      'siages-flows': { migratedAt: '2026-12-20T00:00:00.000Z', flows: [
        { id: 'liq', nome: 'Liquidação', gatilho: 'liqf', etapas: ['despacho:servico'], ativo: true },
        { id: 'liqg', nome: 'Liquidação (grupo)', gatilho: 'liqg', etapas: ['grupo:liquida', 'command:enc'], ativo: true },
        { id: 'mix', nome: 'Misto', gatilho: 'mixf', etapas: ['grupo:misto', 'command:enc'], ativo: true },
      ] },
    };
    const recentProcesses = [{ suapId: '498930', processNumber: '23035.000123/2026-11', process: { numProcesso: '23035.000123/2026-11' } }];
    vi.stubGlobal('chrome', {
      runtime: {},
      storage: {
        local: {
          get: (keys: unknown, callback?: (data: object) => void) => callback?.(Array.isArray(keys) && keys.includes('suape_recent_processes') ? { suape_recent_processes: recentProcesses } : {}),
          set: (_data: unknown, callback?: () => void) => callback?.(),
        },
        sync: { get: vi.fn(async (key: string) => ({ [key]: synced[key] })), set: vi.fn(async () => undefined) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    installExtensionAuth();
    window.eval(preferencesScript);
    window.eval(contentScript);
    await flushMicrotasks();

    const input = openPalette();
    await flushMicrotasks();
    fireEvent.input(input, { target: { value: 'liqf' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    for (let i = 0; i < 6; i += 1) await flushMicrotasks();
    // Não gera sozinho: mostra o processo e espera a confirmação.
    expect(openSpy).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Gerar o despacho (Serviço) no processo 23035.000123/2026-11, o último aberto?');
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-flow-confirm-process]')!);
    for (let i = 0; i < 6; i += 1) await flushMicrotasks();
    expect(openSpy).toHaveBeenCalledTimes(1);
    const [url] = openSpy.mock.calls[0];
    expect(url).toContain('https://suap.ifrn.edu.br/processo_eletronico/processo/498930/#siagesDespacho=');
    expect(JSON.parse(decodeURIComponent(url.split('#siagesDespacho=')[1]))).toMatchObject({ finalidade: 'servico' });

    // Botão "Gerar documento" do SUAP: o único fluxo que começa pelo grupo leva a próxima etapa (encaminhar).
    const chain = (window as unknown as { __suapeFlowChain: {
      groupDespachoAcao: (pid: string) => Promise<Record<string, unknown> | null>;
      executeChainedAction: (ref: string, options: object) => Promise<boolean>;
    } }).__suapeFlowChain;
    const acao = await chain.groupDespachoAcao('498930');
    expect(acao).toMatchObject({ grupo: true, flowToken: { next: 'command:enc', processId: '498930', flow: { id: 'liqg', pos: 1 } } });
    expect(acao).not.toHaveProperty('finalidade');
    // Só o documento modelo dos despachos do grupo vai junto.
    expect(acao!.documentos).toEqual({ servico: { templateId: '777' } });

    // Grupo com atalho de documento: um botão por documento; o escolhido segue o fluxo a partir do grupo.
    await chain.executeChainedAction('grupo:misto', { processId: '498930', steps: 0, flow: { id: 'mix', pos: 0 } });
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-flow-group-member]'));
    expect(buttons.map((button) => button.textContent)).toEqual(['Ofício', 'Despacho de liquidação: PAFE']);
    fireEvent.click(buttons[0]);
    for (let i = 0; i < 6; i += 1) await flushMicrotasks();
    // Fora do SUAP, o documento do fluxo abre na mesma aba (navigateFlowUrl).
    const cloneUrl = window.location.href;
    expect(cloneUrl).toContain('/documento_eletronico/clonar_documento/55/');
    expect(JSON.parse(new URLSearchParams(cloneUrl.split('#')[1]).get('siagesFlow')!)).toMatchObject({ next: 'command:enc', flow: { id: 'mix', pos: 1 } });
  });

  it('relê os atalhos ao abrir a paleta, mesmo sem o aviso de mudança do Chrome', async () => {
    vi.useFakeTimers();
    const { fetchMock } = createFetchMock();
    let assignedUrl = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { hostname: 'example.com', pathname: '/', search: '', set href(url: string) { assignedUrl = url; } },
    });
    vi.stubGlobal('fetch', fetchMock);
    const forward = { shortcut: 'encdg', title: 'Encaminhar à DG', despacho: 'Ao DG.', campus: { id: '3', text: 'CN' }, setor: { id: '841', text: 'DG/CN' }, papel: '' };
    let stored: Record<string, unknown> = { forwardShortcuts: [forward] };
    vi.stubGlobal('chrome', {
      runtime: {},
      storage: {
        local: { get: (_keys: unknown, callback?: (data: object) => void) => callback?.({}), set: (_data: unknown, callback?: () => void) => callback?.() },
        sync: { get: vi.fn(async () => ({ 'siages-user-preferences': stored })) },
        // O aviso de mudança nunca chega (ex.: aba aberta antes de recarregar a extensão).
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    installExtensionAuth();
    window.eval(preferencesScript);
    window.eval(contentScript);
    await flushMicrotasks();

    stored = { forwardShortcuts: [forward, { ...forward, shortcut: 'encdiad', title: 'Encaminhar à DIAD', setor: { id: '950', text: 'DIAD/CN' } }] };
    const input = openPalette();
    await flushMicrotasks();
    fireEvent.input(input, { target: { value: 'encdiad 498930' } });
    expect(document.body.textContent).toContain('Encaminhar à DIAD');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(JSON.parse(decodeURIComponent(assignedUrl.split('#siagesEncaminhar=')[1]))).toMatchObject({ setor: { id: '950', text: 'DIAD/CN' } });
  });

  it('aceita os atalhos personalizados dos comandos fixos (processo, busca e ação)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let assignedUrl = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { hostname: 'example.com', pathname: '/', search: '', set href(url: string) { assignedUrl = url; } },
    });
    const { fetchMock } = createFetchMock({ documents: [documentRow({ id: '158366264352026NP000082' })] });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('chrome', {
      runtime: {},
      storage: {
        local: { get: (_keys: unknown, callback?: (data: object) => void) => callback?.({}), set: (_data: unknown, callback?: () => void) => callback?.() },
        sync: { get: vi.fn(async () => ({ 'siages-user-preferences': { commandShortcuts: { enc: 'tram', condh: 'rp', solrecfin: 'sf' } } })) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    installExtensionAuth();
    window.eval(preferencesScript);
    window.eval(contentScript);
    await flushMicrotasks();

    let input = openPalette();
    await flushMicrotasks();
    // Processo: "tram 498930" e "498930 tram" abrem o encaminhamento; o selo mostra o atalho do servidor.
    fireEvent.input(input, { target: { value: '498930' } });
    expect(Array.from(document.querySelectorAll('.suape-cp-kbd-shortcut')).map((kbd) => kbd.textContent)).toContain('tram');
    fireEvent.input(input, { target: { value: '498930 tram' } });
    expect(document.body.textContent).toContain('Encaminhar Processo');
    fireEvent.input(input, { target: { value: 'tram 498930' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(assignedUrl).toBe('https://suap.ifrn.edu.br/processo_eletronico/processo/encaminhar/498930/');

    // Busca: "rp 82" faz a mesma consulta de "condh 82".
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'rp 82' } });
    await waitFor(() => expect(document.body.textContent).toContain('2026NP000082'));

    // Ação: "sf" encontra a solicitação financeira.
    fireEvent.input(input, { target: { value: 'sf' } });
    expect(document.body.textContent).toContain('Solicitar financeiro (solrecfin)');
  });

  it('mostra os comandos enquanto os dados do SIAGES ainda carregam', async () => {
    installExtensionAuth();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    fireEvent.input(input, { target: { value: 'enc 498930' } });
    expect(document.body.textContent).toContain('Encaminhar Processo');
    // O aviso de carregamento fica no fim da lista, depois dos comandos.
    expect(document.querySelector('.suape-cp-list .suape-cp-item')).not.toBeNull();
    expect(document.querySelector('.suape-cp-loading-note')).toHaveTextContent('Carregando dados do SIAGES');
    fireEvent.input(input, { target: { value: 'dedcod' } });
    expect(document.body.textContent).toContain('Consultar códigos históricos de dedução');
    fireEvent.input(input, { target: { value: 'solrecfin' } });
    expect(document.body.textContent).toContain('Solicitar financeiro (solrecfin)');
    // Empenho depende dos dados do SIAGES: continua aguardando.
    fireEvent.input(input, { target: { value: 'ne 2026NE000123' } });
    expect(document.body.textContent).toContain('Carregando dados');
  });

  it('põe o atalho exato primeiro e avisa quando o comando é de outro site', async () => {
    installExtensionAuth();
    const { fetchMock } = createFetchMock();
    vi.stubGlobal('fetch', fetchMock);
    let assignedUrl = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { hostname: 'example.com', pathname: '/', search: '', set href(url: string) { assignedUrl = url; } },
    });
    window.eval(contentScript);
    let input = openPalette();
    await flushMicrotasks();

    // "deducao" é o DOB035, não a consulta de códigos históricos (que só cita a palavra).
    fireEvent.input(input, { target: { value: 'deducao' } });
    const titles = () => Array.from(document.querySelectorAll('.suape-cp-screen-title')).map((item) => item.textContent);
    expect(titles()[0]).toBe('Preencher dedução DOB035');
    expect(document.body.textContent).toContain('Disponível no SIAFI, com um documento hábil aberto.');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(document.getElementById('suape-process-sync-notice')?.textContent).toBe('Preencher dedução DOB035: Disponível no SIAFI, com um documento hábil aberto.');
    expect(assignedUrl).toBe('');

    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'sincronizar' } });
    expect(titles()[0]).toBe('Sincronizar processos agora');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(document.getElementById('suape-process-sync-notice')?.textContent).toBe('Sincronizar processos agora: Disponível só nas páginas do SUAP.');

    // Fora do atalho exato, a ação de outro site não aparece na busca comum.
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'captura' } });
    expect(titles()).not.toContain('Capturar liquidação (PDF e JSON)');
  });

  it('abre DDF055 e DOB035 pelo atalho exato no SIAFI, inclusive com atalho personalizado', async () => {
    Object.defineProperty(window, 'location', { configurable: true, value: {
      protocol: 'https:', hostname: 'siafi.tesouro.gov.br', pathname: '/siafi/editarDH', href: 'https://siafi.tesouro.gov.br/siafi/editarDH',
    } });
    installExtensionAuth();
    vi.stubGlobal('SiagesSiafiEvidence', { available: () => true, isRunning: () => false, start: vi.fn() });
    const open = vi.fn();
    vi.stubGlobal('SiagesDeducoesAssistidas', { open });
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    vi.stubGlobal('chrome', {
      runtime: {},
      storage: {
        local: { get: (_keys: unknown, callback?: (data: object) => void) => callback?.({}), set: (_data: unknown, callback?: () => void) => callback?.() },
        sync: { get: vi.fn(async () => ({ 'siages-user-preferences': { commandShortcuts: { ddf055: 'retencao' } } })) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });
    window.eval(preferencesScript);
    window.eval(contentScript);
    await flushMicrotasks();
    const titles = () => Array.from(document.querySelectorAll('.suape-cp-screen-title')).map((item) => item.textContent);
    const run = async (value: string) => {
      fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
      const input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
      await flushMicrotasks();
      fireEvent.input(input, { target: { value } });
      const first = titles()[0];
      fireEvent.keyDown(input, { key: 'Enter' });
      return first;
    };

    // A consulta de códigos históricos também cita "ddf055" e "dob035", mas o atalho exato vem primeiro.
    expect(await run('ddf055')).toBe('Preencher dedução DDF055');
    expect(open).toHaveBeenLastCalledWith('DDF055');
    expect(await run('retencao')).toBe('Preencher dedução DDF055');
    expect(open).toHaveBeenCalledTimes(2);
    expect(await run('dob035')).toBe('Preencher dedução DOB035');
    expect(await run('deducao')).toBe('Preencher dedução DOB035');
  });

  it('injeta badges com ID do processo na tela de caixas de processos com clique para copiar', async () => {
    vi.useFakeTimers();
    let assignedUrl = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        hostname: 'suap.ifrn.edu.br',
        pathname: '/processo_eletronico/caixa_processos/',
        search: '',
        set href(url: string) { assignedUrl = url; },
      },
    });

    const row = document.createElement('tr');
    row.innerHTML = `
      <td>2</td>
      <td>
        <a href="/processo_eletronico/processo/498930/">23035.002761.2026-41 - Auxílio Financeiro</a>
      </td>
    `;
    document.body.appendChild(row);

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextMock,
      },
    });

    window.eval(preferencesScript);
    window.eval(contentScript);

    const initBadges =(window as unknown as { __suapeInitProcessBoxIdBadges?: () => void }).__suapeInitProcessBoxIdBadges;
    expect(typeof initBadges).toBe('function');
    initBadges?.();

    const badge = row.querySelector<HTMLElement>('.suape-process-id-badge');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toContain('#498930');
    expect(badge?.dataset.processId).toBe('498930');

    // Clique simples deve copiar o ID
    fireEvent.click(badge!);
    await flushMicrotasks();
    expect(writeTextMock).toHaveBeenCalledWith('498930');
    expect(badge?.textContent).toContain('Copiado!');

    // Alt+Clique deve navegar direto para upload com automação
    fireEvent.click(badge!, { altKey: true });
    expect(assignedUrl).toContain('/processo_eletronico/documento_upload/498930/#siagesUpload=');
    const badgeHashPart = assignedUrl.split('#siagesUpload=')[1];
    const badgePayload = JSON.parse(decodeURIComponent(badgeHashPart));
    expect(badgePayload).toEqual({
      source: 'siages',
      version: 1,
      action: 'suap_forward_process',
    }.action === 'suap_upload_document' ? badgePayload : {
      source: 'siages',
      version: 1,
      action: 'suap_upload_document',
      suapId: '498930',
      tipoConferencia: 'Cópia Simples',
      tipoDocumento: 'Liquidação',
      assunto: 'Liquidação',
    });
    const storedFromBadge = JSON.parse(sessionStorage.getItem('siagesUploadPendingV1') || '{}');
    expect(storedFromBadge.payload).toEqual(badgePayload);
  });

  it('filtra empenhos pela UASG vinculada (158366 — Currais Novos) e exibe o saldo ao digitar o número da NE, sequencial com zero ou código completo SIAFI', async () => {
    installExtensionAuth();
    const requests: URL[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url);
      const table = url.pathname.split('/').at(-1);
      if (table === 'empenhos') {
        const campusFilter = url.searchParams.get('campus_uasg');
        const allEmpenhos = [
          {
            id: 'emp-reitoria-150',
            campus_uasg: '158155',
            numero: '2026NE000150',
            descricao: 'Empenho da Reitoria',
            valor: 90000,
            valor_liquidado: 0,
            status: 'pendente',
            tipo: 'exercicio',
            favorecido_nome: 'FORNECEDOR REITORIA LTDA',
          },
          {
            id: 'emp-cn-110',
            campus_uasg: '158366',
            numero: '2026NE000110',
            descricao: 'Combustível Campus Currais Novos',
            valor: 10000,
            valor_liquidado_a_pagar: 1000,
            valor_pago_oficial: 2590.67,
            status: 'liquidado',
            tipo: 'exercicio',
            plano_interno: 'L20RLP0100N',
            favorecido_nome: 'PRIME CONSULTORIA E ASSESSORIA EMPRESARIAL LTDA',
          },
        ];
        const filtered = campusFilter?.startsWith('eq.')
          ? allEmpenhos.filter((e) => e.campus_uasg === campusFilter.slice(3))
          : allEmpenhos;
        return { ok: true, status: 200, json: async () => filtered, headers: { get: () => null } };
      }
      return { ok: true, status: 200, json: async () => [], headers: { get: () => null } };
    });
    vi.stubGlobal('fetch', fetchMock);

    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    const empenhosReq = requests.find((u) => u.pathname.endsWith('/empenhos'));
    expect(empenhosReq?.searchParams.get('campus_uasg')).toBe('eq.158366');

    // Digitar sequencial com zeros à esquerda ('000110') não pode ser engolido pelo filtro de processos
    fireEvent.input(input, { target: { value: '000110' } });
    await waitFor(() => expect(document.body.textContent).toContain('2026NE000110'));
    expect(document.body.textContent).toContain('PRIME CONSULTORIA E ASSESSORIA EMPRESARIAL LTDA');
    expect(document.body.textContent).toMatch(/R\$\s*6\.409,33/);
    expect(document.body.textContent).not.toContain('FORNECEDOR REITORIA LTDA');

    // Digitar número completo do SIAFI com prefixo de UG e Gestão ('158366264352026NE000110')
    fireEvent.input(input, { target: { value: '158366264352026NE000110' } });
    expect(document.body.textContent).toContain('2026NE000110');
    expect(document.body.textContent).toMatch(/R\$\s*6\.409,33/);

    // Abrir detalhes do empenho e verificar exibição da UASG / Campus
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(document.querySelector('.suape-cp-detail-body')?.textContent).toContain('158366 — Currais Novos'));
  });

  it('busca empenhos pelo nome sem acento e pelo CPF/CNPJ com ou sem máscara', async () => {
    installExtensionAuth();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const table = url.pathname.split('/').at(-1);
      if (table === 'empenhos') {
        const rows = [
          {
            id: 'emp-cn-120', campus_uasg: '158366', numero: '2026NE000120', descricao: 'Merenda', valor: 5000,
            status: 'pendente', tipo: 'exercicio', favorecido_nome: 'ASSOCIACAO DOS PRODUTORES RURAIS DE ANGICOS',
            favorecido_documento: '45.699.339/0001-66',
          },
          {
            id: 'emp-cn-121', campus_uasg: '158366', numero: '2026NE000121', descricao: 'Bolsa', valor: 700,
            status: 'pendente', tipo: 'exercicio', favorecido_nome: 'LUCAS GABRIEL GUEDES LIMEIRA',
            favorecido_documento: '133.884.434-24',
          },
        ];
        return { ok: true, status: 200, json: async () => rows, headers: { get: () => null } };
      }
      return { ok: true, status: 200, json: async () => [], headers: { get: () => null } };
    });
    vi.stubGlobal('fetch', fetchMock);
    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    for (const value of ['associação angicos', '45699339000166', '45.699.339/0001-66']) {
      fireEvent.input(input, { target: { value } });
      await waitFor(() => expect(document.body.textContent).toContain('2026NE000120'));
      expect(document.body.textContent).not.toContain('2026NE000121');
    }
    for (const value of ['limeira lucas', '133.884.434', '13388443424']) {
      fireEvent.input(input, { target: { value } });
      await waitFor(() => expect(document.body.textContent).toContain('2026NE000121'));
      expect(document.body.textContent).not.toContain('2026NE000120');
    }
    expect(document.querySelector('.suape-cp-highlight')?.textContent).toBe('133.884.434-24');
  });

  it('exibe contratos com busca por CNPJ, badge de vigência e dossiê com 4 abas (Empenhos, Faturas, Itens, Termos) usando as colunas reais do PostgREST', async () => {
    installExtensionAuth();
    const requests: URL[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url);
      const table = url.pathname.split('/').at(-1);
      if (table === 'contratos_api') {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 'api-777',
              api_contrato_id: 777,
              numero: '00045/2025',
              unidade_codigo: '158155',
              unidade_nome: 'REITORIA IFRN',
              fornecedor_nome: 'SOLUCOES DIGITAIS LTDA',
              fornecedor_documento: '11.222.333/0001-44',
              objeto: 'Licenciamento corporativo de software',
              processo: '23000.000777/2025-99',
              situacao: 'Ativo',
              situacao_derivada: true,
              campus_scope_reason: 'reitoria_com_empenho_campus',
              vigencia_inicio: '2025-01-01',
              vigencia_fim: '2026-12-31',
              vigencia_inicio_derivada: '2025-01-01',
              vigencia_fim_derivada: '2026-12-31',
              valor_global: 120000,
              valor_acumulado: 180000,
            },
          ],
          headers: { get: () => null },
        };
      }
      if (table === 'contratos_api_empenhos') {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 'emp-api-901',
              contrato_api_id: 'api-777',
              numero: '2026NE000555',
              unidade_gestora: '158366',
              valor_empenhado: 90000,
              valor_a_liquidar: 40000,
              valor_liquidado: 20000,
              valor_pago: 30000,
            },
          ],
          headers: { get: () => null },
        };
      }
      if (table === 'contratos_api_faturas') {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 'fat-501',
              contrato_api_id: 'api-777',
              numero_instrumento_cobranca: 'FAT-10',
              data_emissao: '2026-03-10',
              processo: '23000.000777/2025-99',
              valor_liquido: 8500,
              situacao: 'Ateste Pendente',
            },
          ],
          headers: { get: () => null },
        };
      }
      if (table === 'contratos_api_itens') {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 'item-301',
              contrato_api_id: 'api-777',
              numero_item_compra: '1',
              tipo_material: 'Serviço',
              descricao_complementar: 'Subscrição anual de licenças',
              quantidade: 12,
              valor_unitario: 10000,
              valor_total: 120000,
            },
          ],
          headers: { get: () => null },
        };
      }
      if (table === 'contratos_api_historico') {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 'hist-201',
              contrato_api_id: 'api-777',
              receita_despesa: 'Despesa',
              tipo: 'Termo Aditivo',
              numero: '01/2026',
              data_assinatura: '2026-01-10',
              vigencia_inicio: '2026-01-10',
              vigencia_fim: '2027-01-10',
              valor_inicial: 200000,
              novo_valor_global: 200000,
              observacao: 'Prorrogação contratual de 12 meses',
            },
          ],
          headers: { get: () => null },
        };
      }
      return { ok: true, status: 200, json: async () => [], headers: { get: () => null } };
    });
    vi.stubGlobal('fetch', fetchMock);

    window.eval(contentScript);
    const input = openPalette();
    await flushMicrotasks();

    // Busca pelo CNPJ do fornecedor
    fireEvent.input(input, { target: { value: '11.222.333/0001-44' } });
    await waitFor(() => expect(document.body.textContent).toContain('Contrato 00045/2025'));
    expect(document.body.textContent).toContain('SOLUCOES DIGITAIS LTDA');
    expect(document.body.textContent).not.toContain('Origem Reitoria');

    // Seleciona o item do contrato (não a linha de consulta SUAP)
    const contractItem = Array.from(document.querySelectorAll<HTMLElement>('.suape-cp-item'))
      .find((el) => el.textContent?.includes('Contrato 00045/2025'));
    expect(contractItem).toBeTruthy();
    fireEvent.click(contractItem!);

    await waitFor(() => expect(document.querySelector('.suape-cp-detail-body')?.textContent).toContain('2026NE000555'));

    // Verifica que a query de itens usou numero_item_compra.asc
    const itensReq = requests.find((u) => u.pathname.endsWith('/contratos_api_itens'));
    expect(itensReq?.searchParams.get('order')).toBe('numero_item_compra.asc');

    // Verifica as 4 abas e alternância para Faturas, Itens e Termos
    const detailBody = document.querySelector('.suape-cp-detail-body')!;
    expect(detailBody.textContent).toContain('Empenhos (1)');
    expect(detailBody.textContent).toContain('Faturas (1)');
    expect(detailBody.textContent).toContain('Itens (1)');
    expect(detailBody.textContent).toContain('Termos (1)');

    fireEvent.click(detailBody.querySelector<HTMLElement>('[data-tab="faturas"]')!);
    expect(detailBody.textContent).toContain('FAT-10');
    expect(detailBody.textContent).toContain('Ateste Pendente');

    fireEvent.click(detailBody.querySelector<HTMLElement>('[data-tab="itens"]')!);
    expect(detailBody.textContent).toContain('Subscrição anual de licenças');

    fireEvent.click(detailBody.querySelector<HTMLElement>('[data-tab="termos"]')!);
    expect(detailBody.textContent).toContain('Termo Aditivo');
    expect(detailBody.textContent).toContain('Prorrogação contratual de 12 meses');
  });

  it('abre a paleta com Ctrl+K no Google mesmo quando TrustedHTML bloqueia innerHTML e createPolicy é restrito', async () => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        protocol: 'https:',
        hostname: 'www.google.com',
        pathname: '/search',
        search: '?q=ifrn',
        hash: '',
        href: 'https://www.google.com/search?q=ifrn',
      },
    });
    installExtensionAuth();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } })));

    const originalInnerHtmlDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    const googleDocKeydownStopper = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.stopPropagation();
      }
    };
    document.addEventListener('keydown', googleDocKeydownStopper, false);

    const childIframe = document.createElement('iframe');
    childIframe.src = 'https://ogs.google.com/widget/app';
    document.body.appendChild(childIframe);
    document.documentElement.classList.add('dark');
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, media: '(prefers-color-scheme: dark)', addEventListener: vi.fn(), removeEventListener: vi.fn() })));

    vi.stubGlobal('trustedTypes', {
      createPolicy: vi.fn(() => {
        throw new TypeError("Failed to execute 'createPolicy' on 'TrustedTypePolicyFactory': Policy disallowed.");
      }),
    });

    Object.defineProperty(Element.prototype, 'innerHTML', {
      configurable: true,
      get() {
        return originalInnerHtmlDesc?.get?.call(this) ?? '';
      },
      set(value: unknown) {
        if (typeof value === 'string') {
          throw new TypeError("Failed to set the 'innerHTML' property on 'Element': This document requires 'TrustedHTML' assignment.");
        }
        originalInnerHtmlDesc?.set?.call(this, value);
      },
    });

    try {
      window.eval(contentScript);
      fireEvent.keyDown(document.body, { key: 'k', code: 'KeyK', ctrlKey: true });

      const overlay = document.getElementById('suape-cp-overlay');
      const detailOverlay = document.getElementById('suape-cp-detail-overlay');
      expect(overlay).toHaveClass('suape-cp-visible');
      expect(overlay?.dataset.theme).toBe('light');
      expect(detailOverlay?.dataset.theme).toBe('light');

      const themeToggle = overlay?.querySelector<HTMLButtonElement>('#suape-cp-theme-toggle');
      expect(themeToggle).toBeTruthy();
      fireEvent.click(themeToggle!);
      expect(overlay?.dataset.theme).toBe('dark');
      expect(detailOverlay?.dataset.theme).toBe('dark');
      fireEvent.click(themeToggle!);
      expect(overlay?.dataset.theme).toBe('light');
      expect(detailOverlay?.dataset.theme).toBe('light');

      const input = document.querySelector<HTMLInputElement>('.suape-cp-input');
      expect(input).toBeTruthy();
      expect(document.activeElement).toBe(input);
      expect(overlay?.querySelectorAll('svg').length).toBeGreaterThan(0);

      await flushMicrotasks();
      fireEvent.input(input!, { target: { value: 'dashboard' } });
      await waitFor(() => expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Dashboard'));
    } finally {
      document.removeEventListener('keydown', googleDocKeydownStopper, false);
      if (originalInnerHtmlDesc) {
        Object.defineProperty(Element.prototype, 'innerHTML', originalInnerHtmlDesc);
      }
    }
  });

  it('recupera o foco preso em PDF embutido no SUAP e abre Ctrl+K sem precisar clicar fora do PDF', async () => {
    vi.useFakeTimers();
    const windowFocusSpy = vi.spyOn(window, 'focus').mockImplementation(() => undefined);
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        protocol: 'https:',
        hostname: 'suap.ifrn.edu.br',
        pathname: '/documento_eletronico/visualizar_documento_digitalizado/2693291/',
        search: '',
        hash: '',
        href: 'https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento_digitalizado/2693291/',
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } })));

    const embed = document.createElement('embed');
    embed.setAttribute('type', 'application/pdf');
    embed.setAttribute('src', '/documento_eletronico/visualizar_documento_digitalizado/2693291/?original=sim');
    embed.tabIndex = 0;
    document.body.appendChild(embed);
    embed.focus();
    expect(document.activeElement).toBe(embed);

    window.eval(contentScript);
    // Na carga inicial já retira o foco do <embed> sem precisar clicar fora
    expect(document.activeElement).not.toBe(embed);
    expect(document.activeElement).toBe(document.body);

    // Simula clique posterior no PDF (<embed> captura o foco e dispara blur na window)
    embed.focus();
    expect(document.activeElement).toBe(embed);
    window.dispatchEvent(new Event('blur'));
    await vi.advanceTimersByTimeAsync(250);
    expect(document.activeElement).toBe(document.body);

    // Simula Ctrl+K enquanto um <object> ou <iframe> de PDF ainda detém document.activeElement
    const pdfObject = document.createElement('object');
    pdfObject.setAttribute('type', 'application/pdf');
    pdfObject.setAttribute('data', '/documento_eletronico/visualizar_documento_digitalizado/2693291/?original=sim');
    pdfObject.tabIndex = 0;
    document.body.appendChild(pdfObject);

    const pdfIframe = document.createElement('iframe');
    pdfIframe.setAttribute('src', '/documento_eletronico/visualizar_documento_digitalizado/2693291/?original=sim');
    document.body.appendChild(pdfIframe);

    const activeElementSpy = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(pdfIframe);
    const iframeBlurSpy = vi.spyOn(pdfIframe, 'blur');
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    activeElementSpy.mockRestore();

    expect(iframeBlurSpy).toHaveBeenCalled();
    expect(windowFocusSpy).toHaveBeenCalled();
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');

    // Fechar com Escape não devolve o foco ao plugin de PDF
    const input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.keyDown(input, { key: 'Escape', code: 'Escape' });
    expect(document.getElementById('suape-cp-overlay')).not.toHaveClass('suape-cp-visible');
    expect(document.activeElement).toBe(document.body);
  });

  it('encaminha Ctrl+K de iframes filhos para o topo e evita alternância duplicada entre evento e mensagem', async () => {
    vi.useFakeTimers();

    // 1. Comportamento no frame filho (window !== window.top)
    const originalTopDescriptor = Object.getOwnPropertyDescriptor(window, 'top');
    const topPostMessage = vi.fn();
    const childSendMessage = vi.fn((_msg: unknown, cb?: () => void) => cb?.());
    Object.defineProperty(window, 'top', {
      configurable: true,
      value: { postMessage: topPostMessage },
    });
    vi.stubGlobal('chrome', {
      runtime: { sendMessage: childSendMessage, lastError: undefined },
    });

    try {
      window.eval(contentScript);
      expect((window as unknown as { __suapeCommandPaletteFrameForwarderLoaded?: boolean }).__suapeCommandPaletteFrameForwarderLoaded).toBe(true);
      expect(document.getElementById('suape-cp-overlay')).toBeNull();

      fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
      expect(topPostMessage).toHaveBeenCalledTimes(1);
      expect(topPostMessage).toHaveBeenCalledWith(
        { source: 'siages-command-palette', action: 'toggle-command-palette' },
        '*',
      );
      expect(childSendMessage).toHaveBeenCalledTimes(1);
      expect(childSendMessage.mock.calls[0][0]).toEqual({
        source: 'siages-command-palette',
        type: 'toggle-in-top-frame',
      });

      fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
      expect(topPostMessage).toHaveBeenLastCalledWith(
        { source: 'siages-command-palette', action: 'close-command-palette' },
        '*',
      );
    } finally {
      (window as typeof window & { __suapeSolrecfin?: { destroy: () => void } }).__suapeSolrecfin?.destroy();
      delete (window as typeof window & Record<string, unknown>).__suapeCommandPaletteLoaded;
      if (originalTopDescriptor) {
        Object.defineProperty(window, 'top', originalTopDescriptor);
      }
    }

    // 2. Comportamento no frame principal recebendo evento + postMessage + runtime.onMessage
    let onMessageListener: ((message: unknown, sender: unknown, sendResponse: (res: unknown) => void) => void) | undefined;
    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: {
          addListener: (cb: typeof onMessageListener) => { onMessageListener = cb; },
          removeListener: vi.fn(),
        },
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } })));

    window.eval(contentScript);

    const sendResponse = vi.fn();
    onMessageListener?.({ source: 'siages-command-palette', action: 'toggle-command-palette' }, {}, sendResponse);
    expect(sendResponse).toHaveBeenCalledWith({ ok: true });
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');

    // Deduplicação imediata impede que postMessage/onMessage simultâneos fechem a paleta recém-aberta
    window.dispatchEvent(new MessageEvent('message', {
      data: { source: 'siages-command-palette', action: 'toggle-command-palette' },
    }));
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');

    // Após fechar, keydown + mensagem simultânea mantém aberta
    onMessageListener?.({ source: 'siages-command-palette', action: 'close-command-palette' }, {}, sendResponse);
    expect(document.getElementById('suape-cp-overlay')).not.toHaveClass('suape-cp-visible');

    await vi.advanceTimersByTimeAsync(250);
    fireEvent.keyDown(document, { key: 'k', code: 'KeyK', ctrlKey: true });
    window.dispatchEvent(new MessageEvent('message', {
      data: { source: 'siages-command-palette', action: 'toggle-command-palette' },
    }));
    onMessageListener?.({ source: 'siages-command-palette', action: 'toggle-command-palette' }, {}, sendResponse);
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');
  });

  it('abre a paleta automaticamente via #siagesOpenPalette=1 e roteia open-command-palette no background.js', async () => {
    const replaceState = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        protocol: 'https:',
        hostname: 'www.google.com',
        pathname: '/',
        search: '',
        hash: '#siagesOpenPalette=1',
        href: 'https://www.google.com/#siagesOpenPalette=1',
      },
    });
    vi.spyOn(window.history, 'replaceState').mockImplementation(replaceState);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } })));

    window.eval(contentScript);
    expect(replaceState).toHaveBeenCalledWith(null, expect.any(String), '/');
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');

    // Testa o background.js para comando open-command-palette e nova guia
    const commandListeners: Array<(command: string, tab?: { id: number; url?: string }) => Promise<void> | void> = [];
    const messageListeners: Array<(message: unknown, sender: unknown, sendResponse: (res: unknown) => void) => unknown> = [];
    const tabsSendMessage = vi.fn((_tabId: number, _msg: unknown, cb?: (res: unknown) => void) => cb?.(undefined));
    const tabsUpdate = vi.fn(async () => ({}));
    const scriptingInsertCss = vi.fn(async (_details: { target: unknown; files: string[] }) => undefined);
    const scriptingExecuteScript = vi.fn(
      async (_details: { target: unknown; files?: string[]; func?: unknown }) => [] as Array<{ frameId?: number; result?: unknown }>,
    );
    type TabUpdatedListener = (tabId: number, changeInfo: { status?: string }, tab: { url?: string }) => void;
    const tabUpdatedListeners: TabUpdatedListener[] = [];
    const tabsOnUpdated = {
      addListener: vi.fn((cb: TabUpdatedListener) => { tabUpdatedListeners.push(cb); }),
      removeListener: vi.fn((cb: TabUpdatedListener) => {
        const index = tabUpdatedListeners.indexOf(cb);
        if (index >= 0) tabUpdatedListeners.splice(index, 1);
      }),
    };

    const chromeBg = {
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) } },
      runtime: {
        onMessage: { addListener: (cb: typeof messageListeners[number]) => messageListeners.push(cb) },
        onInstalled: { addListener: vi.fn() },
        onStartup: { addListener: vi.fn() },
      },
      alarms: { create: vi.fn(), get: vi.fn().mockResolvedValue(undefined), onAlarm: { addListener: vi.fn() } },
      tabs: {
        query: vi.fn(async () => [{ id: 10, url: 'chrome://newtab/' }]),
        sendMessage: tabsSendMessage,
        update: tabsUpdate,
        onUpdated: tabsOnUpdated,
      },
      scripting: {
        insertCSS: scriptingInsertCss,
        executeScript: scriptingExecuteScript,
      },
      commands: {
        onCommand: { addListener: (cb: typeof commandListeners[number]) => commandListeners.push(cb) },
      },
    };

    const bgScope: Record<string, unknown> = {};
    new Function('chrome', 'fetch', 'globalThis', readFileSync(extensionFixturePath('background.js'), 'utf8'))(chromeBg, globalThis.fetch, bgScope);

    const paletteFiles = ['extension-auth-client.js', 'user-preferences.js', 'command-palette.js'];
    // Ouvintes permanentes do background (popup da ação, retorno do login SUAP) ficam antes do da paleta.
    const permanentTabListeners = tabUpdatedListeners.length;
    const paletteLoadListener = () => tabUpdatedListeners[permanentTabListeners];

    // Nova guia redireciona para Google com hash de abertura automática
    await commandListeners[0]('open-command-palette', { id: 10, url: 'chrome://newtab/' });
    expect(tabsUpdate).toHaveBeenCalledWith(10, { url: 'https://www.google.com/#siagesOpenPalette=1' });
    expect(tabUpdatedListeners).toHaveLength(permanentTabListeners + 1);

    // Modelo híbrido: o Google não pré-carrega a paleta, então ela é injetada quando a página termina de carregar.
    // Outra aba, eventos intermediários e a própria Nova Guia não disparam a injeção.
    paletteLoadListener()(11, { status: 'complete' }, { url: 'https://www.google.com/' });
    paletteLoadListener()(10, { status: 'loading' }, { url: 'https://www.google.com/#siagesOpenPalette=1' });
    paletteLoadListener()(10, { status: 'complete' }, { url: 'chrome://newtab/' });
    expect(scriptingExecuteScript).not.toHaveBeenCalled();

    // Leitura dos frames (função com allFrames): só o iframe http(s) comum recebe o encaminhador;
    // o frame principal já tem a paleta, o gov.br de autenticação e o about:blank ficam de fora.
    const tabFrames = [
      { frameId: 0, result: { url: 'https://www.google.com/', focused: true } },
      { frameId: 3, result: { url: 'https://ads.example.com/frame', focused: false } },
      { frameId: 4, result: { url: 'https://sso.acesso.gov.br/login', focused: false } },
      { frameId: 5, result: { url: 'about:blank', focused: false } },
    ];
    const answerScripts = (probeResult: boolean) => async (details: { target: unknown; files?: string[]; func?: unknown }) => {
      if (!details.func) return [];
      if ((details.target as { allFrames?: boolean }).allFrames) return tabFrames;
      return [{ result: probeResult }];
    };

    // O script injetado abre a paleta pela âncora; o background confirma e não envia alternância (fecharia a paleta)
    scriptingExecuteScript.mockImplementation(answerScripts(true));
    const sendCallsBeforeLoad = tabsSendMessage.mock.calls.length;
    paletteLoadListener()(10, { status: 'complete' }, { url: 'https://www.google.com/#siagesOpenPalette=1' });
    await vi.waitFor(() => expect(scriptingExecuteScript).toHaveBeenCalledWith({
      target: { tabId: 10, frameIds: [3] },
      files: ['command-palette.js'],
    }));
    expect(scriptingInsertCss).toHaveBeenCalledWith({ target: { tabId: 10 }, files: ['command-palette.css'] });
    expect(scriptingExecuteScript).toHaveBeenNthCalledWith(1, { target: { tabId: 10 }, files: paletteFiles });
    expect(scriptingExecuteScript).not.toHaveBeenCalledWith(expect.objectContaining({
      target: { tabId: 10, allFrames: true },
      files: expect.anything(),
    }));
    expect(tabsSendMessage.mock.calls.length).toBe(sendCallsBeforeLoad);
    expect(tabUpdatedListeners).toHaveLength(permanentTabListeners);

    // Se a âncora se perder no redirecionamento, a mensagem de alternância abre a paleta
    await commandListeners[0]('open-command-palette', { id: 12, url: 'chrome://newtab/' });
    scriptingExecuteScript.mockImplementation(answerScripts(false));
    paletteLoadListener()(12, { status: 'complete' }, { url: 'https://www.google.com/' });
    await vi.waitFor(() => expect(tabsSendMessage).toHaveBeenLastCalledWith(
      12,
      { source: 'siages-command-palette', action: 'toggle-command-palette' },
      expect.any(Function),
    ));
    await vi.waitFor(() => expect(scriptingExecuteScript).toHaveBeenLastCalledWith({
      target: { tabId: 12, frameIds: [3] },
      files: ['command-palette.js'],
    }));

    // Aba HTTP sem content script recebe injeção sob demanda no frame principal e reenvio da mensagem
    scriptingExecuteScript.mockReset();
    scriptingInsertCss.mockClear();
    let injected = false;
    scriptingExecuteScript.mockImplementation(async (details) => {
      injected = true;
      return answerScripts(false)(details);
    });
    tabsSendMessage.mockImplementation((_tabId: number, _msg: unknown, cb?: (res: unknown) => void) => {
      cb?.(injected ? { ok: true } : undefined);
    });
    await commandListeners[0]('open-command-palette', { id: 20, url: 'https://www.google.com/' });
    expect(scriptingInsertCss).toHaveBeenCalledWith({
      target: { tabId: 20 },
      files: ['command-palette.css'],
    });
    expect(scriptingExecuteScript).toHaveBeenNthCalledWith(1, {
      target: { tabId: 20 },
      files: paletteFiles,
    });
    expect(tabsSendMessage).toHaveBeenLastCalledWith(
      20,
      { source: 'siages-command-palette', action: 'toggle-command-palette' },
      expect.any(Function),
    );
    // Os iframes só recebem o encaminhador de Ctrl+K depois que a paleta já abriu no frame principal
    await vi.waitFor(() => expect(scriptingExecuteScript).toHaveBeenNthCalledWith(3, {
      target: { tabId: 20, frameIds: [3] },
      files: ['command-palette.js'],
    }));
    expect(scriptingExecuteScript).toHaveBeenNthCalledWith(2, expect.objectContaining({
      target: { tabId: 20, allFrames: true },
      func: expect.any(Function),
    }));
    const lastToggleOrder = tabsSendMessage.mock.invocationCallOrder[tabsSendMessage.mock.invocationCallOrder.length - 1];
    expect(scriptingExecuteScript.mock.invocationCallOrder[1]).toBeGreaterThan(lastToggleOrder);
  });

  it('encadeia ações no SUAP com banner Cancelar próxima, proteção contra erro/reload e ponte do printup', async () => {
    window.sessionStorage.clear();
    let assignedUrl = '';
    const mockLocation = {
      protocol: 'https:',
      hostname: 'suap.ifrn.edu.br',
      origin: 'https://suap.ifrn.edu.br',
      pathname: '/processo_eletronico/processo/498930/',
      search: '',
      hash: '',
      get href() { return assignedUrl || `${this.origin}${this.pathname}${this.search}${this.hash}`; },
      set href(value: string) { assignedUrl = String(value); },
    };
    Object.defineProperty(window, 'location', { configurable: true, value: mockLocation });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } })));
    vi.stubGlobal('chrome', {
      runtime: { sendMessage: vi.fn(), lastError: undefined },
      storage: {
        sync: {
          get: vi.fn(async () => ({
            'siages-user-preferences': {
              uploadShortcuts: [
                { shortcut: 'up', title: 'Upload de liquidação', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação', nextAction: 'forward:encdg' },
              ],
              documentShortcuts: [
                { shortcut: 'despliq', title: 'Despacho liquidação', templateId: '1026154', assunto: 'Liquidação', texto: 'Corpo do despacho', nextAction: 'forward:encdg' },
              ],
              commandNextActions: { printup: 'forward:encdg' },
            },
          })),
        },
        local: { get: vi.fn(async () => ({})), set: vi.fn() },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    const reloadPalette = () => {
      (window as unknown as { __suapeSolrecfin?: { destroy: () => void } }).__suapeSolrecfin?.destroy();
      delete (window as unknown as Record<string, unknown>).__suapeCommandPaletteLoaded;
      window.eval(contentScript);
    };

    window.eval(preferencesScript);
    window.eval(contentScript);
    await Promise.resolve();
    await Promise.resolve();

    // Os fluxos (convertidos do encadeamento up -> encdg, atalho "upf") carregam em segundo plano.
    await new Promise((resolve) => setTimeout(resolve, 20));

    // 1a. O atalho da ação ("up") roda só a ação: sem siagesFlow.
    let input = openPalette();
    fireEvent.input(input, { target: { value: 'up' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(assignedUrl).toContain('#siagesUpload=');
    expect(assignedUrl).not.toContain('siagesFlow=');

    // 1b. O atalho do fluxo ("upf") anexa siagesFlow na URL de upload.
    assignedUrl = '';
    input = openPalette();
    fireEvent.input(input, { target: { value: 'upf' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(assignedUrl).toContain('&siagesFlow='));
    expect(assignedUrl).toContain('#siagesUpload=');
    const flowRaw = new URLSearchParams(assignedUrl.split('#')[1]).get('siagesFlow')!;
    expect(JSON.parse(flowRaw)).toMatchObject({ v: 1, next: 'forward:encdg', processId: '498930', steps: 1, flow: { pos: 1 } });

    // 2. Na página do formulário de upload (com Trusted Types bloqueando innerHTML), arma formulário e exibe banner.
    document.body.innerHTML = '<form id="up-form" method="post"><button type="submit">Salvar</button></form>';
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string, opts?: ElementCreationOptions) => {
      const el = originalCreateElement(tag, opts);
      Object.defineProperty(el, 'innerHTML', {
        configurable: true,
        set() { throw new TypeError('TrustedHTML required'); },
      });
      return el;
    }) as typeof document.createElement);
    mockLocation.pathname = '/processo_eletronico/documento_upload/498930/';
    mockLocation.hash = `#siagesFlow=${flowRaw}`;
    assignedUrl = '';

    reloadPalette();
    await waitFor(() => expect(document.getElementById('siages-flow-chain-banner')).not.toBeNull());
    expect(document.getElementById('siages-flow-chain-banner')).toHaveAttribute('role', 'status');
    expect(document.getElementById('siages-flow-chain-banner')).toHaveTextContent('encdg');

    // Submit do formulário grava estado submitted, sem clicar Salvar automaticamente.
    fireEvent.submit(document.getElementById('up-form')!);
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!).stage).toBe('submitted');

    // Cancelar próxima limpa sessionStorage e remove banner.
    fireEvent.click(document.querySelector('[data-flow-cancel]')!);
    expect(window.sessionStorage.getItem('siagesFlowChainV1')).toBeNull();
    expect(document.getElementById('siages-flow-chain-banner')).toBeNull();

    // Regrava estado submitted simulando redirect de sucesso para a página do processo.
    window.sessionStorage.setItem('siagesFlowChainV1', JSON.stringify({
      v: 1, next: 'forward:encdg', processId: '498930', steps: 1, stage: 'submitted',
      submittedPath: '/processo_eletronico/documento_upload/498930/', createdAt: Date.now(),
    }));
    vi.restoreAllMocks();
    mockLocation.pathname = '/processo_eletronico/processo/498930/';
    mockLocation.hash = '';
    assignedUrl = '';

    reloadPalette();
    await waitFor(() => expect(assignedUrl).toContain('/processo_eletronico/processo/encaminhar/498930/#siagesEncaminhar='));
    expect(window.sessionStorage.getItem('siagesFlowChainV1')).toBeNull();

    // Recarregar a mesma página não reexecuta (sessionStorage já foi limpo).
    assignedUrl = '';
    reloadPalette();
    await Promise.resolve();
    expect(assignedUrl).toBe('');

    // 3. Erro de validação no SUAP (.errorlist) aborta a próxima ação sem navegar.
    window.sessionStorage.setItem('siagesFlowChainV1', JSON.stringify({
      v: 1, next: 'forward:encdg', processId: '498930', steps: 1, stage: 'submitted',
      submittedPath: '/processo_eletronico/documento_upload/498930/', createdAt: Date.now(),
    }));
    document.body.innerHTML = '<ul class="errorlist"><li>Campo obrigatório</li></ul>';
    reloadPalette();
    await waitFor(() => expect(window.sessionStorage.getItem('siagesFlowChainV1')).toBeNull());
    expect(assignedUrl).toBe('');
    expect(document.getElementById('suape-process-sync-notice')).toHaveTextContent('cancelada');

    // 4. Fluxo de documento em 2 etapas (expectEditor) aguarda editar_documento antes de encadear;
    // quando não há processId, abre Ctrl+K pré-preenchido com o atalho da próxima ação.
    window.sessionStorage.setItem('siagesClonePendingV1', JSON.stringify({ payload: { contentHtml: '<p>x</p>' }, createdAt: Date.now() }));
    window.sessionStorage.setItem('siagesFlowChainV1', JSON.stringify({
      v: 1, next: 'forward:encdg', steps: 1, expectEditor: true, stage: 'submitted',
      submittedPath: '/documento_eletronico/clonar_documento/1026154/', createdAt: Date.now(),
    }));
    document.body.innerHTML = '<div id="conteudo">Visualização</div>';
    mockLocation.pathname = '/documento_eletronico/visualizar_documento/777/';
    reloadPalette();
    await waitFor(() => expect(document.getElementById('siages-flow-chain-banner')).toHaveTextContent('aguardando editor'));
    expect(assignedUrl).toBe('');

    // Entra em editar_documento -> passa para expectEditor=false e arma o formulário do editor.
    document.body.innerHTML = '<form id="editor-form" method="post"><button type="submit">Salvar e Visualizar</button></form>';
    mockLocation.pathname = '/documento_eletronico/editar_documento/777/';
    await (window as unknown as { __suapeFlowChain: { initSuapFlowChain: () => Promise<void> } }).__suapeFlowChain.initSuapFlowChain();
    expect(document.getElementById('siages-flow-chain-banner')).toHaveTextContent('após concluir esta etapa');
    fireEvent.submit(document.getElementById('editor-form')!);
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!).expectEditor).toBeUndefined();

    // Após salvar editor -> volta a visualizar_documento (apenas doc ID, sem processId) -> abre Ctrl+K "encdg ".
    window.sessionStorage.removeItem('siagesClonePendingV1');
    document.body.innerHTML = '';
    mockLocation.pathname = '/documento_eletronico/visualizar_documento/777/';
    await (window as unknown as { __suapeFlowChain: { initSuapFlowChain: () => Promise<void> } }).__suapeFlowChain.initSuapFlowChain();
    await waitFor(() => expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible'));
    expect(document.querySelector<HTMLInputElement>('.suape-cp-input')!.value).toBe('encdg ');
    expect(window.sessionStorage.getItem('siagesFlowChainV1')).toBeNull();

    // 5. Upload vindo de printup (siafiUploadId em outro perfil via sync) arma formulário automaticamente.
    window.sessionStorage.clear();
    document.body.innerHTML = '<form id="printup-form" method="post"><button type="submit">Salvar</button></form>';
    mockLocation.pathname = '/processo_eletronico/documento_upload/498930/';
    mockLocation.hash = `#siagesUpload=${encodeURIComponent(JSON.stringify({ source: 'siages', version: 1, action: 'suap_upload_document', suapId: '498930', siafiUploadId: 'cap-1' }))}`;
    reloadPalette();
    await waitFor(() => expect(document.getElementById('siages-flow-chain-banner')).toHaveTextContent('encdg'));
    fireEvent.submit(document.getElementById('printup-form')!);
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!)).toMatchObject({ next: 'forward:encdg', processId: '498930', stage: 'submitted' });

    // 6. Limite de recursão (5 etapas) encerra com aviso seguro.
    window.sessionStorage.clear();
    const stopped = await (window as unknown as { __suapeFlowChain: { executeChainedAction: (ref: string, opts: { processId: string; steps: number }) => Promise<boolean> } })
      .__suapeFlowChain.executeChainedAction('forward:encdg', { processId: '498930', steps: 5 });
    expect(stopped).toBe(false);
    expect(document.getElementById('suape-process-sync-notice')).toHaveTextContent('limite de 5');
  });

  it('encadeia ações no SIAFI (print -> solrecfin e deducao -> ddf055 aguardando confirmação sem clicar por si)', async () => {
    window.localStorage.clear();
    const mockLocation = {
      protocol: 'https:',
      hostname: 'siafi.tesouro.gov.br',
      origin: 'https://siafi.tesouro.gov.br',
      pathname: '/siafiweb/private/inc/dh/incluirDH.jsf',
      search: '',
      hash: '',
      href: 'https://siafi.tesouro.gov.br/siafiweb/private/inc/dh/incluirDH.jsf',
    };
    Object.defineProperty(window, 'location', { configurable: true, value: mockLocation });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } })));
    const evidenceStart = vi.fn(async () => {
      window.dispatchEvent(new CustomEvent('siages-siafi-capture-complete', {
        detail: {
          record: {
            captureId: 'cap-flow-1',
            capturedAt: '2026-12-02T14:00:00.000Z',
            document: { year: '2026', type: 'NP', number: '42' },
            sections: [{ tabTitle: 'Dados Básicos', fields: [{ label: 'Valor do Documento', value: '500,00' }, { label: 'Empenho', value: '2026NE000042' }] }],
          },
        },
      }));
    });
    const deducaoOpen = vi.fn();
    vi.stubGlobal('SiagesSiafiEvidence', { available: () => true, isRunning: () => false, show: vi.fn(), start: evidenceStart });
    vi.stubGlobal('SiagesDeducoesAssistidas', { open: deducaoOpen });
    vi.stubGlobal('chrome', {
      runtime: { sendMessage: vi.fn(), lastError: undefined },
      storage: {
        sync: {
          get: vi.fn(async () => ({
            'siages-user-preferences': {
              commandNextActions: { print: 'command:solrecfin', deducao: 'command:ddf055' },
            },
          })),
        },
        local: { get: vi.fn((_k: unknown, cb?: (v: Record<string, unknown>) => void) => cb?.({})), set: vi.fn((_v: unknown, cb?: () => void) => cb?.()) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    window.eval(preferencesScript);
    window.eval(contentScript);
    await Promise.resolve();
    await Promise.resolve();

    // Os fluxos (print -> solrecfin = "printf"; deducao -> ddf055 = "deducaof") carregam em segundo plano.
    await new Promise((resolve) => setTimeout(resolve, 20));

    // 1. Fluxo print -> solrecfin abre resumo financeiro após captura concluir, sem clicar nada no SIAFI.
    const input = openPalette();
    fireEvent.input(input, { target: { value: 'printf' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(evidenceStart).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('.suape-cp-detail-title')).toHaveTextContent('Solicitação financeira (solrecfin)'));

    // 2. deducao -> ddf055 aguarda preenchimento e clique do usuário em Confirmar + sucesso no SIAFI.
    document.body.insertAdjacentHTML('beforeend', '<button id="siafi-confirmar" type="button">Confirmar</button><div id="siafi-msg"></div>');
    const input2 = openPalette();
    fireEvent.input(input2, { target: { value: 'deducaof' } });
    fireEvent.keyDown(input2, { key: 'Enter' });
    await waitFor(() => expect(deducaoOpen).toHaveBeenCalledWith());
    await waitFor(() => expect(document.getElementById('siages-flow-chain-banner')).toHaveTextContent('DDF055'));

    // Antes de confirmar no SIAFI, DDF055 não abre automaticamente.
    window.dispatchEvent(new CustomEvent('siages-siafi-deduction-filled', { detail: { situacao: 'DOB035', commandId: 'deducao' } }));
    expect(deducaoOpen).toHaveBeenCalledTimes(1);

    document.getElementById('siafi-msg')!.innerHTML = '<span class="msgSucesso">Dedução registrada com sucesso</span>';
    fireEvent.click(document.getElementById('siafi-confirmar')!);
    await waitFor(() => expect(deducaoOpen).toHaveBeenLastCalledWith('DDF055'));
  });

  it('suporta formulários secundários antes do upload, submit programático (pagehide), fallback launching, upload padrão/Alt+Clique e alertas não impeditivos no SUAP (1.9.114)', async () => {
    window.sessionStorage.clear();
    let assignedUrl = '';
    const mockLocation = {
      protocol: 'https:',
      hostname: 'suap.ifrn.edu.br',
      origin: 'https://suap.ifrn.edu.br',
      pathname: '/processo_eletronico/processo/498930/',
      search: '',
      hash: '',
      get href() { return assignedUrl || `${this.origin}${this.pathname}${this.search}${this.hash}`; },
      set href(value: string) { assignedUrl = String(value); },
    };
    Object.defineProperty(window, 'location', { configurable: true, value: mockLocation });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } })));
    vi.stubGlobal('chrome', {
      runtime: { sendMessage: vi.fn(), lastError: undefined },
      storage: {
        sync: {
          get: vi.fn(async () => ({
            'siages-user-preferences': {
              uploadShortcuts: [
                { shortcut: 'up', title: 'Upload de liquidação', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação', nextAction: 'forward:encdg' },
              ],
              forwardShortcuts: [
                { shortcut: 'encdg', title: 'Encaminhar à DG', despacho: 'À DG.', campus: { id: '7', text: 'CN' }, setor: { id: '10', text: 'DG/CN' } },
              ],
            },
          })),
        },
        local: { get: vi.fn(async () => ({})), set: vi.fn() },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    const reloadPalette = () => {
      (window as unknown as { __suapeSolrecfin?: { destroy: () => void } }).__suapeSolrecfin?.destroy();
      delete (window as unknown as Record<string, unknown>).__suapeCommandPaletteLoaded;
      window.eval(contentScript);
    };

    window.eval(preferencesScript);
    window.eval(contentScript);
    await Promise.resolve();
    await Promise.resolve();

    await new Promise((resolve) => setTimeout(resolve, 20));

    // 1. "upload 498930" (command:upload) roda só o upload: fluxo só pelo atalho dele.
    let input = openPalette();
    fireEvent.input(input, { target: { value: 'upload 498930' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(assignedUrl).toContain('#siagesUpload=');
    expect(assignedUrl).not.toContain('siagesFlow=');

    // O atalho do fluxo ("upf 498930") anexa siagesFlow e grava stage="launching".
    assignedUrl = '';
    input = openPalette();
    fireEvent.input(input, { target: { value: 'upf 498930' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(assignedUrl).toContain('&siagesFlow='));
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!)).toMatchObject({
      stage: 'launching',
      next: 'forward:encdg',
      processId: '498930',
      targetPath: '/processo_eletronico/documento_upload/498930',
    });
    const launchingState = window.sessionStorage.getItem('siagesFlowChainV1')!;

    // Alt+Clique no badge abre só o upload padrão, sem fluxo.
    assignedUrl = '';
    window.sessionStorage.clear();
    document.body.innerHTML = '<div id="box"><a href="/processo_eletronico/processo/498930/">Processo</a></div>';
    (window as unknown as { __suapeInitProcessBoxIdBadges: () => void }).__suapeInitProcessBoxIdBadges();
    const badge = document.querySelector('.suape-process-id-badge')!;
    fireEvent.click(badge, { altKey: true });
    expect(assignedUrl).toContain('#siagesUpload=');
    expect(assignedUrl).not.toContain('siagesFlow=');
    expect(window.sessionStorage.getItem('siagesFlowChainV1')).toBeNull();
    window.sessionStorage.setItem('siagesFlowChainV1', launchingState);

    // 2. Na página documento_upload sem hash (recuperada via stage="launching"), ignora <form> de logout antes do conteúdo e aceita <form> de upload;
    // submit programático sem evento "submit" (clicando input[type="submit"] + pagehide) promove para submitted.
    document.body.innerHTML = `
      <form id="logout-form" method="post" action="/accounts/logout/"><button type="submit">Sair</button></form>
      <div id="content">
        <form id="real-upload-form" method="post" action="">
          <input type="file" name="arquivo" />
          <a id="prog-save" class="btn success" href="#save">Salvar</a>
        </form>
        <a id="voltar-link" href="/processo_eletronico/processo/498930/">Voltar</a>
      </div>
    `;
    mockLocation.pathname = '/processo_eletronico/documento_upload/498930/';
    mockLocation.hash = '';
    reloadPalette();
    await waitFor(() => expect(document.getElementById('siages-flow-chain-banner')).not.toBeNull());
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!).stage).toBe('armed');

    // Submit do form de logout não marca submitted.
    fireEvent.submit(document.getElementById('logout-form')!);
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!).stage).toBe('armed');

    // Clicar Salvar (controle programático sem evento "submit") e depois clicar Voltar limpa o pending submit.
    fireEvent.click(document.getElementById('prog-save')!);
    fireEvent.click(document.getElementById('voltar-link')!);
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!).stage).toBe('armed');

    // Clicar Salvar sem navegar para fora + pagehide (submit programático form.submit()) promove para submitted!
    fireEvent.click(document.getElementById('prog-save')!);
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!).stage).toBe('submitted');

    // 3. No retorno à página do processo com .alert-danger informacional e .errorlist oculto, encdg AINDA dispara!
    document.body.innerHTML = `
      <div class="alert alert-danger">Prazo próximo do vencimento</div>
      <ul class="errorlist" hidden><li>Erro oculto</li></ul>
      <div style="display:none"><div class="errornote">Oculto</div></div>
    `;
    mockLocation.pathname = '/processo_eletronico/processo/498930/';
    assignedUrl = '';
    reloadPalette();
    await waitFor(() => expect(assignedUrl).toContain('/processo_eletronico/processo/encaminhar/498930/#siagesEncaminhar='));
    expect(window.sessionStorage.getItem('siagesFlowChainV1')).toBeNull();
  });

  it('continua o fluxo encadeado ao passar do Passo 1 para o Passo 2 (Assinar Documento) na mesma URL de upload no SUAP (1.9.115)', async () => {
    window.sessionStorage.clear();
    let assignedUrl = '';
    const mockLocation = {
      protocol: 'https:',
      hostname: 'suap.ifrn.edu.br',
      origin: 'https://suap.ifrn.edu.br',
      pathname: '/processo_eletronico/documento_upload/498930/',
      search: '',
      hash: '',
      get href() { return assignedUrl || `${this.origin}${this.pathname}${this.search}${this.hash}`; },
      set href(value: string) { assignedUrl = String(value); },
    };
    Object.defineProperty(window, 'location', { configurable: true, value: mockLocation });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } })));
    vi.stubGlobal('chrome', {
      runtime: { sendMessage: vi.fn(), lastError: undefined },
      storage: {
        sync: {
          get: vi.fn(async () => ({
            'siages-user-preferences': {
              uploadShortcuts: [
                { shortcut: 'up', title: 'Upload de liquidação', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação', nextAction: 'forward:encdg' },
              ],
            },
          })),
        },
        local: { get: vi.fn(async () => ({})), set: vi.fn() },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    const reloadPalette = () => {
      (window as unknown as { __suapeSolrecfin?: { destroy: () => void } }).__suapeSolrecfin?.destroy();
      delete (window as unknown as Record<string, unknown>).__suapeCommandPaletteLoaded;
      window.eval(contentScript);
    };

    window.eval(preferencesScript);

    // Passo 1 de 2 na rota /processo_eletronico/documento_upload/498930/
    document.body.innerHTML = `
      <div id="content">
        <p>Passos 1 de 2</p>
        <form id="upload-wizard-step1" method="post" action="">
          <input type="hidden" name="upload-current_step" value="0" />
          <input type="file" name="arquivo" />
          <button type="submit">Avançar</button>
        </form>
      </div>
    `;
    mockLocation.hash = `#siagesFlow=${encodeURIComponent(JSON.stringify({ v: 1, next: 'forward:encdg', processId: '498930', steps: 1 }))}`;
    reloadPalette();
    await waitFor(() => expect(document.getElementById('siages-flow-chain-banner')).not.toBeNull());
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!)).toMatchObject({ stage: 'armed', stepKey: 'wizard:0' });

    fireEvent.submit(document.getElementById('upload-wizard-step1')!);
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!)).toMatchObject({ stage: 'submitted', submittedStepKey: 'wizard:0' });

    // SUAP recarrega a MESMA URL /processo_eletronico/documento_upload/498930/ agora em "Passos 2 de 2" (Assinar Documento).
    document.body.innerHTML = `
      <div id="content">
        <div class="alert alert-warning">Somente serão carregados arquivos com extensão: application/pdf.</div>
        <p>Passos 2 de 2</p>
        <form id="upload-wizard-step2" method="post" action="">
          <input type="hidden" name="upload-current_step" value="1" />
          <select name="papel"><option value="1">SERVIDOR</option></select>
          <input type="password" name="senha" />
          <button type="submit" class="btn success">Assinar Documento</button>
          <button type="submit" name="wizard_goto_step" value="0">Primeiro passo</button>
        </form>
      </div>
    `;
    mockLocation.hash = '';
    reloadPalette();
    await waitFor(() => expect(document.getElementById('siages-flow-chain-banner')).not.toBeNull());
    expect(document.getElementById('suape-process-sync-notice')).toBeNull();
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!)).toMatchObject({ stage: 'armed', stepKey: 'wizard:1' });

    // Senha errada no Passo 2 (mesma URL, mesmo stepKey e .errorlist visível) deve cancelar o fluxo com segurança.
    fireEvent.submit(document.getElementById('upload-wizard-step2')!);
    document.body.insertAdjacentHTML('afterbegin', '<ul class="errorlist"><li>Senha incorreta</li></ul>');
    reloadPalette();
    await waitFor(() => expect(window.sessionStorage.getItem('siagesFlowChainV1')).toBeNull());
    expect(document.getElementById('suape-process-sync-notice')).toHaveTextContent('cancelada');
    expect(assignedUrl).toBe('');

    // Reexecutando o Passo 2 com assinatura válida -> SUAP volta à página inicial do processo e encdg dispara!
    document.querySelector('.errorlist')?.remove();
    window.sessionStorage.setItem('siagesFlowChainV1', JSON.stringify({
      v: 1, next: 'forward:encdg', processId: '498930', steps: 1, stage: 'armed',
      armedPath: '/processo_eletronico/documento_upload/498930/', stepKey: 'wizard:1', createdAt: Date.now(),
    }));
    reloadPalette();
    await waitFor(() => expect(document.getElementById('siages-flow-chain-banner')).not.toBeNull());
    fireEvent.submit(document.getElementById('upload-wizard-step2')!);
    expect(JSON.parse(window.sessionStorage.getItem('siagesFlowChainV1')!)).toMatchObject({ stage: 'submitted', submittedStepKey: 'wizard:1' });

    document.body.innerHTML = '<h2>Processo 23035.002988/2026-97</h2>';
    mockLocation.pathname = '/processo_eletronico/processo/498930/';
    reloadPalette();
    await waitFor(() => expect(assignedUrl).toContain('/processo_eletronico/processo/encaminhar/498930/#siagesEncaminhar='));
    expect(window.sessionStorage.getItem('siagesFlowChainV1')).toBeNull();
  });

  it('modo ampliado mostra os detalhes do item selecionado ao lado da lista e os outros itens da mesma ata', async () => {
    vi.useFakeTimers();
    installExtensionAuth();
    const row = (overrides: Record<string, unknown>) => ({
      item_key: 'item-a', ata_key: 'ata-a', numero_ata: '00001/2026', unidade_gerenciadora_codigo: '158366',
      unidade_gerenciadora_nome: 'CAMPUS CURRAIS NOVOS', data_vigencia_final: '2027-06-10', dias_para_vencer: 190,
      numero_item: '00001', codigo_item: '20460', descricao_item: 'Cadeira plástica empilhável', fornecedor_nome: 'Fornecedor A',
      valor_unitario: 50, unidade_codigo: '158366', tipo_unidade: 'GERENCIADORA', saldo_empenho: 30, aceita_adesao: true,
      ...overrides,
    });
    const rows = [
      row({}),
      row({ unidade_codigo: '158369', tipo_unidade: 'PARTICIPANTE', saldo_empenho: 10 }),
      row({ item_key: 'item-c', numero_item: '00002', descricao_item: 'Cadeira escolar com prancheta', valor_unitario: 120, saldo_empenho: 7 }),
      row({ item_key: 'item-b', ata_key: 'ata-b', numero_ata: '00004/2026', unidade_gerenciadora_codigo: '158369', descricao_item: 'Cadeira giratória', unidade_codigo: '158369', saldo_empenho: 5 }),
    ];
    const requests: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requests.push(url);
      if (url.includes('atas_registro_precos_itens_saldo')) {
        const params = new URL(url).searchParams;
        const itemKey = params.get('item_key')?.replace(/^eq\./, '');
        const ataKey = params.get('ata_key')?.replace(/^eq\./, '');
        const data = rows.filter((r) => (!itemKey || r.item_key === itemKey) && (!ataKey || r.ata_key === ataKey));
        return { ok: true, status: 200, json: async () => data };
      }
      return new Promise(() => {});
    }));
    const settle = async () => { for (let i = 0; i < 3; i += 1) { await vi.advanceTimersByTimeAsync(250); await flushMicrotasks(); } };
    window.eval(preferencesScript);
    window.eval(contentScript);
    const input = openPalette();
    fireEvent.input(input, { target: { value: 'comprar cadeira' } });
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();

    const overlay = document.getElementById('suape-cp-overlay')!;
    expect(overlay).not.toHaveClass('suape-cp-expanded');
    fireEvent.click(document.getElementById('suape-cp-expand-toggle')!);
    expect(overlay).toHaveClass('suape-cp-expanded');
    expect(localStorage.getItem('siages-palette-expanded')).toBe('1');
    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();

    const preview = () => document.querySelector('.suape-cp-preview')!;
    await settle();
    expect(preview()).toHaveTextContent('Unidades (2)');
    expect(document.querySelector('.suape-cp-preview-title')).toHaveTextContent('Ata 00001/2026');
    expect(preview()).toHaveTextContent('Outros itens desta ata (1)');
    expect(preview()).toHaveTextContent('Cadeira escolar com prancheta');
    // Os detalhes ficam no painel, sem abrir o modal por cima da lista.
    expect(document.getElementById('suape-cp-detail-overlay')).not.toHaveClass('suape-cp-visible');
    expect(requests.some((url) => new URL(url).searchParams.get('ata_key') === 'eq.ata-a')).toBe(true);

    // Clicar num item da mesma ata troca o painel para ele.
    fireEvent.click(preview().querySelector('[data-sibling-index="0"]')!);
    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();
    await settle();
    expect(preview()).toHaveTextContent('item 00002');
    expect(preview()).toHaveTextContent('Outros itens desta ata (1)');
    expect(preview()).toHaveTextContent('Cadeira plástica empilhável');

    // Navegar com as setas atualiza o painel com o item selecionado.
    const giratoriaIndex = Array.from(document.querySelectorAll<HTMLElement>('.suape-cp-list .suape-cp-item'))
      .find((el) => el.textContent?.includes('Cadeira giratória'))!.dataset.index;
    let steps = 0;
    while (document.querySelector('.suape-cp-item-selected')?.getAttribute('data-index') !== giratoriaIndex && steps < 10) {
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      steps += 1;
    }
    await vi.advanceTimersByTimeAsync(250);
    await flushMicrotasks();
    await settle();
    expect(document.querySelector('.suape-cp-preview-title')).toHaveTextContent('Ata 00004/2026');

    // Shift+Enter volta ao tamanho normal; Enter abre o modal de detalhes como antes.
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(overlay).not.toHaveClass('suape-cp-expanded');
    expect(localStorage.getItem('siages-palette-expanded')).toBe('0');
    fireEvent.keyDown(input, { key: 'Enter' });
    await vi.advanceTimersByTimeAsync(0);
    await flushMicrotasks();
    await settle();
    expect(document.getElementById('suape-cp-detail-overlay')).toHaveClass('suape-cp-visible');
    expect(document.querySelector('#suape-cp-detail-overlay .suape-cp-detail-body')).not.toHaveTextContent('Outros itens desta ata');
  });

  it('modo ampliado mostra no painel as atas de carona, com espera, erro e nova tentativa', async () => {
    vi.useFakeTimers();
    installExtensionAuth();
    localStorage.setItem('siages-palette-expanded', '1');
    let respond: (payload: unknown) => void = () => {};
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/functions/v1/sync-atas-registro-precos')) {
        calls += 1;
        const payload = await new Promise((resolve) => { respond = resolve; });
        return { ok: true, status: 200, json: async () => payload };
      }
      if (url.includes('atas_registro_precos_itens_saldo')) {
        return { ok: true, status: 200, json: async () => [{
          item_key: 'item-a', ata_key: 'ata-a', numero_ata: '00001/2026', unidade_gerenciadora_codigo: '158369', numero_item: '1',
          codigo_item: '20460', descricao_item: 'Cadeira plástica', valor_unitario: 6, unidade_codigo: '158369', tipo_unidade: 'GERENCIADORA', saldo_empenho: 5,
        }] };
      }
      return new Promise(() => {});
    }));
    const settle = async () => { for (let i = 0; i < 3; i += 1) { await vi.advanceTimersByTimeAsync(250); await flushMicrotasks(); } };
    window.eval(preferencesScript);
    window.eval(contentScript);
    fireEvent.input(openPalette(), { target: { value: 'comprar cadeira' } });
    await vi.advanceTimersByTimeAsync(400);
    await settle();
    const preview = () => document.querySelector('.suape-cp-preview')!;
    const toggle = () => document.querySelector('[data-comprar-toggle]')!;

    fireEvent.mouseEnter(toggle());
    fireEvent.click(toggle());
    await settle();
    expect(preview()).toHaveTextContent('Consultando o Compras.gov');
    expect(preview()).not.toHaveTextContent('Este item não tem detalhes');

    // Resposta só com falhas não vira "nenhuma ata": mostra o erro e deixa tentar de novo.
    respond({ itens: [], errors: [{ scope: '20460', message: 'API 429' }] });
    await settle();
    expect(preview()).toHaveTextContent('não respondeu a consulta');
    fireEvent.click(preview().querySelector('[data-carona-run]')!);
    await settle();
    expect(calls).toBe(2);
    respond({ itens: [{ chave: 'x', numeroAta: '00010/2026', unidadeGerenciadoraCodigo: '999999', unidadeGerenciadoraNome: 'Órgão Teste', descricaoItem: 'Cadeira de teste', fornecedorNome: 'Fornecedor X', valorUnitario: 40 }], errors: [{ scope: 'y', message: 'API 429' }] });
    await settle();
    expect(preview()).toHaveTextContent('Itens encontrados (1)');
    expect(preview()).toHaveTextContent('Órgão Teste');
    expect(preview()).toHaveTextContent('não devolveu tudo');

    fireEvent.click(preview().querySelector('[data-carona-index="0"]')!);
    expect(document.querySelector('.suape-cp-preview-title')).toHaveTextContent('Carona: ata 00010/2026');
    expect(preview()).toHaveTextContent('Fornecedor X');
  });

  it('comprar mostra os pregões do próprio campus sem registro de preços, com o resultado nos detalhes', async () => {
    vi.useFakeTimers();
    installExtensionAuth();
    const requests: string[] = [];
    const pregaoItem = {
      numero_controle_pncp: '10877412000168-1-000132/2026', numero_item: 3, descricao: 'Cadeira fixa para auditório',
      material_ou_servico: 'M', unidade_medida: 'Unidade', quantidade: '40.0000', valor_unitario_estimado: '310.5000',
      valor_total_estimado: '12420', situacao_item: 'Homologado', tem_resultado: true,
      licitacoes_pncp: {
        numero_compra: '90007', ano_compra: 2026, sequencial_compra: 132, cnpj_orgao: '10877412000168', processo: '23035.000123/2026-11',
        objeto_compra: 'Mobiliário para o auditório', srp: false, uasg_codigo: '158366', uasg_nome: 'CAMPUS CURRAIS NOVOS',
        modalidade_nome: 'Pregão - Eletrônico', situacao_compra_nome: 'Divulgada no PNCP', data_publicacao_pncp: '2026-07-17T10:00:00+00:00',
      },
    };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requests.push(url);
      if (url.includes('atas_registro_precos_itens_saldo')) return { ok: true, status: 200, json: async () => [] };
      if (url.includes('licitacoes_pncp_itens')) return { ok: true, status: 200, json: async () => [pregaoItem] };
      if (url.includes('licitacoes_pncp_resultados')) {
        return { ok: true, status: 200, json: async () => [
          { fornecedor_nome: 'Móveis Seridó LTDA', quantidade_homologada: 40, valor_unitario_homologado: 289.9, valor_total_homologado: 11596, situacao: 'Informado', data_resultado: '2026-08-02' },
        ] };
      }
      return new Promise(() => {});
    }));
    const opened: string[] = [];
    vi.spyOn(window, 'open').mockImplementation(((url?: string | URL) => { opened.push(String(url)); return null; }) as typeof window.open);
    window.eval(preferencesScript);
    window.eval(contentScript);
    const input = openPalette();
    fireEvent.input(input, { target: { value: 'comprar cadeira fixa' } });
    for (let i = 0; i < 3; i += 1) { await vi.advanceTimersByTimeAsync(250); await flushMicrotasks(); }

    const pregaoRequest = new URL(requests.find((url) => url.includes('licitacoes_pncp_itens'))!);
    expect(pregaoRequest.searchParams.get('licitacoes_pncp.uasg_codigo')).toBe('eq.158366');
    expect(pregaoRequest.searchParams.get('licitacoes_pncp.srp')).toBe('is.false');
    expect(pregaoRequest.searchParams.get('and')).toBe('(descricao.ilike."*cadeira*",descricao.ilike."*fixa*")');
    expect(pregaoRequest.searchParams.get('select')).toContain('licitacoes_pncp!inner(');

    const list = document.querySelector('.suape-cp-list')!;
    expect(list).toHaveTextContent('2. Pregões de Currais Novos sem ata');
    expect(list).toHaveTextContent('Cadeira fixa para auditório');
    expect(list).toHaveTextContent('Pregão 90007/2026');
    expect(list).toHaveTextContent('Publicado em 17/07/2026');

    const item = Array.from(list.querySelectorAll<HTMLElement>('.suape-cp-item')).find((el) => el.textContent?.includes('Cadeira fixa para auditório'))!;
    fireEvent.click(item);
    for (let i = 0; i < 3; i += 1) { await vi.advanceTimersByTimeAsync(250); await flushMicrotasks(); }
    const detail = document.querySelector('#suape-cp-detail-overlay .suape-cp-detail-body')!;
    expect(document.querySelector('#suape-cp-detail-overlay .suape-cp-detail-title')).toHaveTextContent('Pregão 90007/2026 • item 3');
    expect(detail).toHaveTextContent('Resultado (1)');
    expect(detail).toHaveTextContent('Móveis Seridó LTDA');
    expect(detail).toHaveTextContent('não há ata para empenhar de novo');
    const resultadoRequest = new URL(requests.find((url) => url.includes('licitacoes_pncp_resultados'))!);
    expect(resultadoRequest.searchParams.get('numero_controle_pncp')).toBe('eq.10877412000168-1-000132/2026');
    expect(resultadoRequest.searchParams.get('numero_item')).toBe('eq.3');

    fireEvent.click(Array.from(detail.querySelectorAll<HTMLButtonElement>('.suape-cp-detail-link-btn')).find((b) => b.textContent?.includes('PNCP'))!);
    expect(opened).toEqual(['https://pncp.gov.br/app/editais/10877412000168/2026/132']);
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');
  });

  it('abrir no PNCP ou no SIAGES pelos detalhes deixa a paleta aberta com a pesquisa', async () => {
    vi.useFakeTimers();
    installExtensionAuth();
    const row = {
      item_key: 'item-a', ata_key: 'ata-a', numero_ata: '00001/2026', unidade_gerenciadora_codigo: '158366',
      unidade_gerenciadora_nome: 'CAMPUS CURRAIS NOVOS', data_vigencia_final: '2027-06-10', dias_para_vencer: 190,
      numero_item: '00001', codigo_item: '20460', descricao_item: 'Cadeira plástica empilhável', fornecedor_nome: 'Fornecedor A',
      valor_unitario: 50, unidade_codigo: '158366', tipo_unidade: 'GERENCIADORA', saldo_empenho: 30, aceita_adesao: true,
      link_ata_pncp: 'https://pncp.gov.br/app/atas/10877412000168/2026/77/1',
    };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('atas_registro_precos_itens_saldo')) return { ok: true, status: 200, json: async () => [row] };
      return new Promise(() => {});
    }));
    const opened: string[] = [];
    vi.spyOn(window, 'open').mockImplementation(((url?: string | URL) => { opened.push(String(url)); return null; }) as typeof window.open);
    window.eval(preferencesScript);
    window.eval(contentScript);
    const input = openPalette();
    fireEvent.input(input, { target: { value: 'comprar cadeira' } });
    for (let i = 0; i < 3; i += 1) { await vi.advanceTimersByTimeAsync(250); await flushMicrotasks(); }
    fireEvent.keyDown(input, { key: 'Enter' });
    for (let i = 0; i < 3; i += 1) { await vi.advanceTimersByTimeAsync(250); await flushMicrotasks(); }

    const pncp = Array.from(document.querySelectorAll<HTMLButtonElement>('#suape-cp-detail-overlay .suape-cp-detail-link-btn'))
      .find((button) => button.textContent?.includes('Abrir no PNCP'))!;
    fireEvent.click(pncp);
    expect(opened).toEqual(['https://pncp.gov.br/app/atas/10877412000168/2026/77/1']);
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');
    expect(document.getElementById('suape-cp-detail-overlay')).toHaveClass('suape-cp-visible');
    expect(input.value).toBe('comprar cadeira');

    const siages = Array.from(document.querySelectorAll<HTMLButtonElement>('#suape-cp-detail-overlay .suape-cp-detail-link-btn'))
      .find((button) => button.textContent?.includes('Abrir no SIAGES'))!;
    fireEvent.click(siages);
    expect(opened[1]).toBe('https://www.siages.com.br/atas-registro-precos?ata=ata-a');
    expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible');
  });

  it('salva a busca com Ctrl+S e a mostra para retomar quando a paleta abre de novo', async () => {
    vi.useFakeTimers();
    installExtensionAuth();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    window.eval(preferencesScript);
    window.eval(contentScript);
    const flush = async () => { await vi.advanceTimersByTimeAsync(50); await flushMicrotasks(); };

    let input = openPalette();
    await flush();
    const saveButton = () => document.getElementById('suape-cp-save-search') as HTMLButtonElement;
    expect(saveButton()).toBeDisabled();
    fireEvent.input(input, { target: { value: 'comprar cadeira' } });
    expect(saveButton()).not.toBeDisabled();
    fireEvent.keyDown(input, { key: 's', code: 'KeyS', ctrlKey: true });
    expect(saveButton()).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem('siages-palette-saved-searches') || '[]')).toEqual([
      expect.objectContaining({ query: 'comprar cadeira', scope: 'all' }),
    ]);
    expect(document.querySelector('.suape-cp-footer')).toHaveTextContent('Busca salva');

    // Uma segunda busca, sem salvar, fica guardada como a última busca ao fechar.
    fireEvent.input(input, { target: { value: 'ne 2026ne000123' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(document.getElementById('suape-cp-overlay')).not.toHaveClass('suape-cp-visible');
    expect(JSON.parse(localStorage.getItem('siages-palette-last-search') || 'null')).toEqual(
      expect.objectContaining({ query: 'ne 2026ne000123' }),
    );

    input = openPalette();
    await flush();
    expect(input.value).toBe('');
    const saved = () => Array.from(document.querySelectorAll<HTMLElement>('.suape-cp-list .suape-cp-saved-search'));
    expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Buscas salvas');
    expect(saved().map((el) => el.querySelector('.suape-cp-screen-title')?.textContent)).toEqual(['ne 2026ne000123', 'comprar cadeira']);
    expect(saved()[0]).toHaveTextContent('Última busca');

    // Delete tira a última busca; Enter retoma a salva com o mesmo texto.
    fireEvent.keyDown(input, { key: 'Delete' });
    expect(localStorage.getItem('siages-palette-last-search')).toBeNull();
    expect(saved().map((el) => el.querySelector('.suape-cp-screen-title')?.textContent)).toEqual(['comprar cadeira']);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('comprar cadeira');
    expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Procurando atas');
    expect(saveButton()).toHaveAttribute('aria-pressed', 'true');

    // Ctrl+S de novo tira a busca das salvas.
    fireEvent.keyDown(input, { key: 's', code: 'KeyS', ctrlKey: true });
    expect(JSON.parse(localStorage.getItem('siages-palette-saved-searches') || '[]')).toEqual([]);
  });

  it('no SIAGES, "comprar" digitado na paleta do site passa para a paleta da extensão com o mesmo texto', async () => {
    Object.defineProperty(window, 'location', { configurable: true, value: {
      protocol: 'https:', hostname: 'www.siages.com.br', pathname: '/empenhos', href: 'https://www.siages.com.br/empenhos',
    } });
    installExtensionAuth();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    window.eval(preferencesScript);
    window.eval(contentScript);

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const nativeInput = document.createElement('input');
    nativeInput.setAttribute('cmdk-input', '');
    dialog.appendChild(nativeInput);
    document.body.appendChild(dialog);
    const escapes: string[] = [];
    nativeInput.addEventListener('keydown', (event) => escapes.push(event.key));

    // Busca comum continua na paleta do site.
    fireEvent.input(nativeInput, { target: { value: 'compras' } });
    fireEvent.input(nativeInput, { target: { value: 'atividades' } });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(escapes).toEqual([]);
    expect(document.getElementById('suape-cp-overlay')).toBeNull();

    fireEvent.input(nativeInput, { target: { value: 'comprar ca' } });
    expect(escapes).toEqual(['Escape']);
    await waitFor(() => expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible'));
    expect(document.querySelector<HTMLInputElement>('.suape-cp-input')!.value).toBe('comprar ca');
    expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Comprar por ata de registro de preços');
  });

  it('no SIAGES, mostra as buscas salvas dentro da paleta do site e refaz a busca ao clicar', async () => {
    Object.defineProperty(window, 'location', { configurable: true, value: {
      protocol: 'https:', hostname: 'www.siages.com.br', pathname: '/empenhos', href: 'https://www.siages.com.br/empenhos',
    } });
    localStorage.setItem('siages-palette-saved-searches', JSON.stringify([
      { query: 'credito', scope: 'all', at: 1 }, { query: 'limpeza', scope: 'contratos', at: 1 },
    ]));
    installExtensionAuth();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    window.eval(preferencesScript);
    window.eval(contentScript);

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.innerHTML = '<div><input cmdk-input=""><div cmdk-list=""></div></div>';
    document.body.appendChild(dialog);
    const nativeInput = dialog.querySelector('input')!;
    const escapes: string[] = [];
    nativeInput.addEventListener('keydown', (event) => escapes.push(event.key));

    await waitFor(() => expect(document.getElementById('suape-native-saved-searches')).not.toBeNull());
    const block = document.getElementById('suape-native-saved-searches')!;
    const labels = () => Array.from(block.querySelectorAll('.suape-native-saved-open')).map((el) => el.textContent);
    expect(block.nextElementSibling).toBe(dialog.querySelector('[cmdk-list]'));
    expect(labels()).toEqual(['credito', 'limpeza (Contratos)']);

    // Some enquanto há texto no campo e volta quando ele fica vazio.
    fireEvent.input(nativeInput, { target: { value: 'empenho' } });
    expect(block.hidden).toBe(true);
    fireEvent.input(nativeInput, { target: { value: '' } });
    expect(block.hidden).toBe(false);

    fireEvent.click(block.querySelectorAll('.suape-native-saved-remove')[1]);
    expect(labels()).toEqual(['credito']);
    expect(JSON.parse(localStorage.getItem('siages-palette-saved-searches') || '[]')).toHaveLength(1);

    fireEvent.click(block.querySelector('.suape-native-saved-open')!);
    expect(escapes).toEqual(['Escape']);
    await waitFor(() => expect(document.getElementById('suape-cp-overlay')).toHaveClass('suape-cp-visible'));
    expect(document.querySelector<HTMLInputElement>('.suape-cp-input')!.value).toBe('credito');
  });
});
