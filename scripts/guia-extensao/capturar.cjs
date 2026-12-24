/**
 * Fotografa as telas da própria extensão (painel do processo, paleta, Alt+V e configurações)
 * para o guia de uso (guide.js). O código da extensão é o verdadeiro; o processo, os
 * fornecedores e os valores são fictícios, e nenhuma requisição sai para a rede.
 *
 *   node scripts/guia-extensao/capturar.cjs [pasta da extensão] [pasta de saída]
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const EXT = path.resolve(process.argv[2] || path.join(__dirname, '../../SUAP-Atividades-Scraper-1.9'));
const OUT = path.resolve(process.argv[3] || path.join(EXT, 'guide-images'));
const SIZE = { width: 620, height: 420 };
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
const has = (file) => fs.existsSync(path.join(EXT, file));

const VERSION = JSON.parse(read('manifest.json')).version;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const SESSION = {
  accessToken: `${encode({ alg: 'HS256' })}.${encode({ sub: '11111111-1111-4111-8111-111111111111', email: 'maria@example.com', app_metadata: {}, user_metadata: {} })}.x`,
  user: { email: 'maria@example.com' },
  expiresAt: 4102444800,
};
const PROCESS = {
  suapId: '498930', numProcesso: '23035.000123.2026-11', status: 'success', beneficiario: 'Empresa Exemplo Ltda.',
  cpfCnpj: '12.345.678/0001-90', assunto: 'Liquidação de material de consumo', contrato: '00012/2026',
  dadosCompletos: {
    val_nf: '12.500,00', notas_fiscais: [{ numero: '2350', data_emissao: '10/12/2026', valor: '12.500,00' }],
    empenhos: ['2026NE000123'], dados_bancarios: { banco: '001 - Banco do Brasil', agencia: '1234-5', conta: '98765-4' },
    retencoes_tributarias: { ir: '150,00', csll: '125,00', cofins: '375,00', pis_pasep: '81,25' },
  },
};
const FINANCE = {
  status: 'ready', beneficiario: { nome: 'Empresa Exemplo Ltda.' }, contrato: { numero: '00012/2026' }, escopoContrato: true,
  totais: { empenhado: 180000, saldo: 62000 },
  empenhos: [
    { numero: '2026NE000123', empenhado: 180000, saldo: 62000, liquidacoes: [{ numero: 'NF 2310', data: '2026-11-12', situacao: 'Liquidada', valor: 12500 }] },
    { numero: '2026NE000098', empenhado: 40000, saldo: 8500, liquidacoes: [] },
  ],
};
const ata = (extra) => ({
  item_key: 'a', ata_key: 'ata-a', numero_ata: '00001/2026', unidade_gerenciadora_codigo: '158366', unidade_gerenciadora_nome: 'CAMPUS CURRAIS NOVOS',
  data_vigencia_final: '2027-06-10', dias_para_vencer: 169, numero_item: '00001', codigo_item: '20460', descricao_item: 'Cadeira giratória',
  fornecedor_nome: 'Móveis Exemplo Ltda.', valor_unitario: 410, unidade_codigo: '158366', tipo_unidade: 'GERENCIADORA', saldo_empenho: 35, aceita_adesao: true, ...extra,
});
const empenho = (numero, descricao, nome, valor, pago) => ({
  id: numero, campus_uasg: '158366', numero, descricao, valor, valor_liquidado_a_pagar: 0, valor_pago_oficial: pago,
  status: 'liquidado', tipo: 'exercicio', plano_interno: 'L20RLP0100N', favorecido_nome: nome, favorecido_documento: '12.345.678/0001-90',
});
const documento = (tipo, valor, estado) => ({
  id: `158366264352026${tipo}000082`, valor_original: valor, valor_pago: estado === 'Paga' ? valor : 0, estado, processo: '23035.000123.2026-11',
  favorecido_nome: 'Empresa Exemplo Ltda.', favorecido_documento: '12.345.678/0001-90', data_emissao: '2026-12-10', fonte_sof: 'Tesouro Nacional', empenho_numero: '2026NE000123',
});
// Configurações de exemplo: um documento por modelo e o fluxo "updg".
const PREFERENCES = {
  'siages-user-preferences': { documentShortcuts: [{ shortcut: 'despliq', title: 'Despacho de liquidação', templateId: '1026154', assunto: 'Liquidação de {favorecido}', texto: 'Encaminho a nota de {valor} para pagamento.' }] },
  'siages-flows': { migratedAt: '2026-12-19', flows: [{ id: 'updg', nome: 'Anexar e enviar à DG', gatilho: 'updg', etapas: ['upload:up', 'forward:encdg'], ativo: true }] },
};
const SOLRECFIN = [['EXE001', 6768162], ['EXE001', 1250000], ['RAP001', 932000]].map(([code, valueCents], index) => ({
  captureId: `guia-${index}`, capturedAt: new Date().toISOString(), code, source: '1000000000', valueCents, document: `2026NP00012${index}`,
}));
const TABLES = {
  user_group_memberships: [{ group_id: 'g', user_groups: { slug: 'servidores' } }],
  user_group_screen_permissions: [{ screen_id: 'liquidacoes-pagamentos' }],
  empenhos: [empenho('2026NE000123', 'Energia elétrica', 'Companhia Exemplo de Energia', 180000, 118000), empenho('2026NE000098', 'Material de consumo', 'Empresa Exemplo Ltda.', 40000, 31500)],
  contratos_api: [{
    id: 'c1', api_contrato_id: 1, numero: '00012/2026', unidade_codigo: '158366', unidade_nome: 'CAMPUS CURRAIS NOVOS', fornecedor_nome: 'Empresa Exemplo Ltda.',
    fornecedor_documento: '12.345.678/0001-90', objeto: 'Manutenção predial', processo: '23035.000045.2026-10', situacao: 'Ativo', situacao_derivada: true,
    vigencia_inicio: '2026-01-01', vigencia_fim: '2027-12-31', vigencia_inicio_derivada: '2026-01-01', vigencia_fim_derivada: '2027-12-31', valor_global: 180000, valor_acumulado: 180000,
  }],
  documentos_habeis: [documento('NP', 12500, 'Paga'), documento('RP', 3200, 'Pendente')],
  atas_registro_precos_itens_saldo: [
    ata({}), ata({ item_key: 'b', ata_key: 'ata-b', numero_ata: '00004/2026', unidade_gerenciadora_codigo: '158369', unidade_codigo: '158369', descricao_item: 'Cadeira fixa', valor_unitario: 295, saldo_empenho: 12 }),
  ],
  creditos_disponiveis_detalhes: [
    { id: 'c1', import_batch_id: 'l', imported_at: '2026-12-01T10:00:00Z', ptres: '231796', plano_interno: 'L20RLP60ADN', descricao: 'MATERIAL DE CONSUMO', valor: '48300' },
  ],
  descentralizacoes: [{ id: 'd', nota_credito: '2026NC001226', data_emissao: '2026-10-26', operacao_tipo: 'DESCENTRALIZACAO DE CREDITO', dimensao: 'EN - Ensino', origem_recurso: '231796', plano_interno: 'L21B3P19ENN', descricao: 'Aulas de campo', valor: '25000' }],
  atividades: [{ id: 'a', atividade: 'Manutenção predial', dimensao: 'AD - Administração', origem_recurso: '231796', valor_total: '96000', saldo_disponivel: '41200', sync_active: true }],
};

/** Substitui as APIs do Chrome; roda dentro da página, antes dos scripts da extensão. */
function installChrome({ session, processState, preferences, version }) {
  localStorage.clear();
  const values = {
    local: { 'siages-extension-session': session, 'siages-toolkit-theme': 'light', ...processState },
    sync: { 'siages-snippets': { '/cn': 'Currais Novos', '/ifrn': 'Instituto Federal do Rio Grande do Norte' }, ...preferences },
  };
  const area = (store) => ({
    get(keys, callback) {
      const names = keys == null ? Object.keys(store) : typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const found = Object.fromEntries(names.filter((name) => name in store).map((name) => [name, store[name]]));
      if (callback) { callback(found); return undefined; }
      return Promise.resolve(found);
    },
    set(entries, callback) { Object.assign(store, entries); callback?.(); return Promise.resolve(); },
    remove(name, callback) { delete store[name]; callback?.(); return Promise.resolve(); },
  });
  const listeners = { addListener() {}, removeListener() {} };
  const chromeApi = {
    runtime: {
      id: 'guia', getURL: (file) => file, getManifest: () => ({ version }), onMessage: listeners,
      sendMessage(message, callback) {
        const known = message?.type === 'get-session' ? { ok: true, session } : { ok: false };
        callback?.(known);
        return Promise.resolve(known);
      },
    },
    storage: { local: area(values.local), sync: area(values.sync), onChanged: listeners },
    tabs: { query: async () => [], get: async () => ({}), getCurrent: async () => null },
  };
  Object.defineProperty(window, 'chrome', { value: chromeApi, configurable: true, writable: true });
}

// Página neutra no lugar do SUAP e dos outros sistemas: só o necessário para a extensão se instalar.
const HOST_PAGE = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Processo 23035.000123.2026-11</title><style>
body{margin:0;background:#eef2f5;font:14px/1.5 "Segoe UI",Arial,sans-serif;color:#243b53}main{display:flex;gap:16px;padding:16px}
.doc{flex:1;background:#fff;border-radius:6px;padding:16px}.doc h1{font-size:17px;margin:0 0 12px}.doc i{display:block;height:10px;margin:12px 0;border-radius:5px;background:#e4eaf0}
aside{width:350px;background:#fff;border-radius:6px}input{width:90%;padding:8px;border:1px solid #9fb3c8;border-radius:4px;font:inherit}label{font-weight:600}</style>
<main><section class="doc"><h1>Processo 23035.000123.2026-11</h1><p id="campo"></p><i></i><i style="width:80%"></i><i style="width:60%"></i><i></i><i style="width:70%"></i></section><aside class="right"></aside></main></html>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 2, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  await context.route(/^https?:/, async (route) => {
    const url = new URL(route.request().url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*' };
    if (route.request().isNavigationRequest()) {
      const isBridge = url.hostname === 'www.siages.com.br';
      return route.fulfill({ contentType: 'text/html', body: isBridge ? '' : HOST_PAGE });
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const rows = TABLES[url.pathname.split('/').at(-1)] || [];
      return route.fulfill({ json: rows, headers: { ...headers, 'content-range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` } });
    }
    return route.fulfill({ status: 404, json: {}, headers });
  });

  const open = async (url, scripts, styles, state = {}) => {
    const page = await context.newPage();
    page.on('pageerror', (error) => console.error(`  erro na página: ${error.message}`));
    await page.addInitScript(installChrome, { session: SESSION, preferences: PREFERENCES, version: VERSION, ...state });
    await page.goto(url);
    for (const style of styles) await page.addStyleTag({ content: read(style) });
    for (const script of scripts.filter(has)) await page.addScriptTag({ content: read(script) });
    await page.waitForTimeout(500);
    return page;
  };
  const shot = async (page, name, options = {}) => {
    const png = await page.screenshot({ type: 'png', ...options });
    // O próprio Chromium converte para WebP, sem dependência a mais.
    const data = await converter.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', 0.86).split(',')[1];
    }, png.toString('base64'));
    fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(data, 'base64'));
    console.log(name);
  };
  const converter = await browser.newPage();

  // ===== Painel do processo =====
  const panel = await open('https://suap.ifrn.edu.br/processo_eletronico/processo/498930/',
    ['suap-theme.js', 'extension-auth-client.js', 'user-preferences.js', 'invoice-dedupe.js', 'process-classifier.js', 'process-document.js'], ['process-toolkit.css']);
  await panel.waitForSelector('#siages-suap-finance-frame', { state: 'attached' });
  await shot(panel, 'painel-lendo');
  await panel.evaluate(({ process, finance }) => {
    const frame = document.getElementById('siages-suap-finance-frame');
    const send = (type, payload) => window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://www.siages.com.br', source: frame.contentWindow, data: { source: 'siages', type, version: 1, payload },
    }));
    send('siages:suap-process-snapshot', { process, fallback: { suapId: process.suapId, processNumber: process.numProcesso } });
    send('siages:suap-process-sync-status', { stage: 'ready', message: '' });
    window.__siagesSuapProcessDocument.renderFinanceSummary(finance);
  }, { process: PROCESS, finance: FINANCE });
  await shot(panel, 'painel-resumo');
  await panel.click('[aria-label="Copiar Valor"]').catch(() => undefined);
  await shot(panel, 'painel-copiar');
  await panel.evaluate(() => window.scrollTo(0, 0));
  // Nem toda versão do painel tem abas; sem elas, o orçamentário fica na mesma página.
  if (await panel.$('[data-tab="finance"]')) await panel.click('[data-tab="finance"]');
  await shot(panel, 'painel-orcamentario');

  // ===== Colar dados (Alt+V) =====
  const paste = await open('https://siafi.tesouro.gov.br/guia', ['suap-theme.js', 'invoice-dedupe.js', 'process-paste-picker.js'], ['process-paste-picker.css'],
    { processState: { 'siages-process-state:498930': { suapId: '498930', updatedAt: Date.now(), snapshot: { process: PROCESS } } } });
  await paste.evaluate(() => { document.querySelector('#campo').innerHTML = '<label>Valor</label><br><input id="valor">'; document.querySelector('#valor').focus(); window.__suapeProcessPastePicker.openPicker(); });
  await paste.waitForTimeout(500);
  await shot(paste, 'colar-menu');

  // ===== Paleta =====
  const palette = async (name, query, { url = 'https://suap.ifrn.edu.br/admin/', down = 0, press = '', size = SIZE, saved = null } = {}) => {
    const page = await open(url, ['suap-theme.js', 'extension-auth-client.js', 'user-preferences.js', 'command-palette.js'], ['command-palette.css'], { processState: { siages_solrecfin_entries: SOLRECFIN, 'siages-palette-saved-searches': saved } });
    await page.setViewportSize(size);
    await page.evaluate(() => { window.SiagesSiafiEvidence = { available: () => true, isRunning: () => false, start: async () => undefined }; });
    await page.keyboard.press('Control+k');
    await page.waitForSelector('.suape-cp-input');
    await page.fill('.suape-cp-input', query);
    await page.waitForTimeout(1200);
    for (let index = 0; index < down; index += 1) await page.keyboard.press('ArrowDown');
    if (press) await page.keyboard.press(press);
    await page.waitForTimeout(700);
    await shot(page, name);
    await page.close();
  };
  const siafi = { url: 'https://siafi.tesouro.gov.br/siafi/editarDH' };
  await palette('paleta-ampliada', 'ne energia', { press: 'Shift+Enter', size: { width: 1000, height: 677 } });
  await palette('paleta-salvar', 'comprar cadeira', { press: 'Control+s' });
  await palette('paleta-salvas', '', { saved: [{ query: 'comprar cadeira', scope: 'all' }, { query: 'ne energia', scope: 'all' }] });
  await palette('paleta-ne', 'ne energia');
  await palette('paleta-con', 'con 12/2026', { down: 1 });
  await palette('paleta-condh', 'condh 82');
  await palette('paleta-condh-detalhe', 'condh 82', { press: 'Enter' });
  await palette('paleta-credito', 'credito 231796', { down: 1 });
  await palette('paleta-desc', 'desc 2026NC001226', { down: 1 });
  await palette('paleta-atividade', 'atividade manutenção', { down: 1 });
  await palette('paleta-comprar', 'comprar cadeira');
  await palette('paleta-comprar-detalhe', 'comprar cadeira', { press: 'Enter' });
  await palette('paleta-encdg', 'encdg 498930');
  await palette('paleta-up', 'up 498930');
  await palette('paleta-print', 'print', siafi);
  await palette('paleta-printup', 'printup', siafi);
  await palette('paleta-prints', 'prints 2026RP000261 2026RP000263', siafi);
  await palette('paleta-solrecfin', 'solrecfin', siafi);
  await palette('paleta-solrecfin-soma', 'solrecfin', { ...siafi, press: 'Enter' });
  await palette('paleta-despliq', 'despliq', { url: 'https://suap.ifrn.edu.br/processo_eletronico/processo/498930/' });
  await palette('paleta-updg', 'updg 498930');
  await palette('paleta-dedcod', 'dedcod', siafi);

  // ===== Configurações da extensão =====
  // No modo popup, o menu lateral ocupa 248 px; o restante da largura é a seção.
  const settings = await context.newPage();
  settings.on('pageerror', (error) => console.error(`  erro na página: ${error.message}`));
  await settings.setViewportSize({ width: 248 + SIZE.width, height: 720 });
  await settings.addInitScript(installChrome, { session: SESSION, preferences: PREFERENCES, version: VERSION });
  await settings.goto(`file://${path.join(EXT, 'popup.html')}?mode=popup`);
  await settings.waitForTimeout(800);
  // A versão muda a cada publicação e deixaria as imagens com cara de antigas.
  await settings.addStyleTag({ content: '.brand-version { visibility: hidden; }' });
  const go = async (section) => {
    const nav = `.nav-item[data-section="${section}"]`;
    const inTab = !(await settings.$(nav));
    const target = inTab ? '.nav-item[data-section="templates-actions"]' : nav;
    // Submenu fechado: abre pelo item pai, como a pessoa faria.
    if (!(await settings.isVisible(target))) await settings.click('#nav-templates');
    await settings.click(target);
    if (inTab) await settings.click(`.actions-tab[data-action-tab="${section.replace('templates-', '')}"]`);
    return target;
  };
  const scrollTo = (selector) => settings.evaluate((query) => {
    const scroller = document.getElementById('popup-content');
    scroller.scrollTop = 0;
    document.documentElement.scrollTop = 0;
    if (query) scroller.scrollTop = document.querySelector(query).getBoundingClientRect().top - scroller.getBoundingClientRect().top - 44;
    // Sem o SUAP aberto não há de onde ler as listas; o aviso de falha não faz parte da tela normal.
    scroller.querySelectorAll('p, span, div').forEach((node) => { if (!node.children.length && node.textContent.trim() === 'Failed to fetch') node.textContent = ''; });
  }, selector);
  const ring = (selector) => settings.evaluate((query) => {
    document.querySelectorAll('[data-guia]').forEach((node) => { node.style.boxShadow = ''; delete node.dataset.guia; });
    const node = query && document.querySelector(query);
    if (node) { node.dataset.guia = ''; node.style.boxShadow = '0 0 0 3px #1976d2'; }
  }, selector);
  const menuShot = async (name, section) => {
    await ring(await go(section));
    await scrollTo('');
    await settings.mouse.move(860, 5);
    await shot(settings, name, { clip: { x: 0, y: 0, ...SIZE } });
    await ring('');
  };
  const formShot = async (name, { fields = {}, focus, target }) => {
    for (const [id, value] of Object.entries(fields)) await settings.fill(`#${id}`, value);
    await settings.waitForTimeout(300);
    await settings.evaluate(() => document.activeElement?.blur());
    await scrollTo(focus);
    if (target) await ring(target);
    await settings.mouse.move(860, 5);
    await shot(settings, name, { clip: { x: 248, y: 64, ...SIZE } });
    await ring('');
  };
  await menuShot('menu-textos', 'snippets');
  await formShot('config-textos', { fields: { 'snippet-trigger': '/cn', 'snippet-expansion': 'Currais Novos' }, focus: '#snippets-panel', target: '#snippet-form button[type="submit"]' });
  await menuShot('menu-encaminhamentos', 'templates-forwards');
  await settings.click('#btn-forward-new');
  await formShot('config-encaminhamentos', { fields: { 'forward-shortcut': 'encdg', 'forward-title': 'Encaminhar à DG', 'forward-despacho': 'Ao Diretor-Geral para autorização.' }, focus: '#forward-form', target: '#forward-form button[type="submit"]' });
  await menuShot('menu-uploads', 'templates-uploads');
  await settings.click('#btn-upload-new');
  await formShot('config-uploads', { fields: { 'upload-shortcut': 'upnf', 'upload-title': 'Upload de nota fiscal', 'upload-tipo-conferencia': 'Cópia Simples', 'upload-tipo-documento': 'Nota Fiscal', 'upload-assunto': 'Nota fiscal' }, focus: '#upload-form' });
  await menuShot('menu-documentos', 'templates-documents');
  await settings.click('#btn-document-new');
  await formShot('config-documentos', { fields: { 'document-shortcut': 'despliq', 'document-title': 'Despacho de liquidação', 'document-template-id': '1026154' }, focus: '#document-form', target: '#btn-document-template-capture' });
  await formShot('config-documentos-texto', { fields: { 'document-assunto': 'Liquidação de {favorecido}', 'document-texto': 'Encaminho a nota de {valor} para pagamento.' }, focus: '#document-assunto' });
  await menuShot('menu-fluxos', 'templates-flows');
  await formShot('config-fluxos', { focus: '#flows-root' });
  await settings.click('#flows-root .fe-card [aria-label*="ditar"]');
  await settings.waitForTimeout(400);
  await formShot('config-fluxo-editor', { focus: '#flows-root' });
  await go('snippets');
  await scrollTo('');
  await settings.click('#btn-header-user-menu');
  await settings.waitForTimeout(200);
  await ring('#btn-open-gemini-key');
  await shot(settings, 'menu-gemini', { clip: { x: 248, y: 0, ...SIZE } });
  await settings.click('#btn-open-gemini-key');
  await settings.waitForTimeout(400);
  await formShot('config-gemini', { focus: '#gemini-key-panel' });

  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
