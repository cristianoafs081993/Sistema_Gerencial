import fs from 'node:fs';

import { describe, expect, it } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

describe('pacote da extensao Suape 1.9', () => {
  it('mantem versao, permissoes e scripts restritos as rotas corretas', () => {
    const manifest = JSON.parse(fs.readFileSync(extensionFixturePath('manifest.json'), 'utf8'));

    expect(manifest.version).toBe('1.9.185');
    expect(manifest.name).toBe('SIAGES');
    expect(manifest.icons['128']).toBe('logo-transparent.png');
    expect(manifest.action.default_icon['32']).toBe('logo-transparent.png');
    expect(fs.existsSync(extensionFixturePath('logo-transparent.png'))).toBe(true);
    expect(manifest.host_permissions).toContain('<all_urls>');
    expect(manifest.permissions).toEqual(expect.arrayContaining(['activeTab', 'scripting', 'storage', 'alarms', 'cookies']));
    expect(manifest.background).toEqual({ service_worker: 'background.js' });

    const expander = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('text-expander.js'));
    const process = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('process-document.js'));
    const uploadDoc = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('upload-document.js'));
    const plan = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('plan-summary.js'));
    const comprasnet = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('comprasnet-etp.js'));
    const comprasnetPredocAlert = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('comprasnet-predoc-alert.js'));
    const siafi = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('siafi-favorecidos.js'));
    const siafiPredocAlert = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('siafi-predoc-alert.js'));
    const commandPalettes = manifest.content_scripts.filter((entry: { js: string[] }) => entry.js.includes('command-palette.js'));
    const clickHints = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('click-hints.js'));
    const suapCommandPalette = commandPalettes.find((entry: { matches: string[] }) => entry.matches.includes('https://suap.ifrn.edu.br/*'));
    const workSitesCommandPalette = commandPalettes.find((entry: { matches: string[] }) => entry.matches.includes('https://siafi.tesouro.gov.br/*'));
    const siagesCommandBridge=commandPalettes.find((entry:{matches:string[]})=>entry.matches.includes('https://www.siages.com.br/*'));
    expect(siagesCommandBridge).toMatchObject({js:['extension-auth-client.js','user-preferences.js','command-palette.js'],css:['command-palette.css']});

    expect(uploadDoc).toMatchObject({
      matches: ['https://suap.ifrn.edu.br/processo_eletronico/documento_upload/*'],
      js: ['suap-theme.js', 'upload-document.js'],
      run_at: 'document_idle',
    });
    const select2Bridge = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('select2-bridge-main.js'));
    expect(select2Bridge).toMatchObject({
      matches: ['https://suap.ifrn.edu.br/processo_eletronico/documento_upload/*'],
      js: ['select2-bridge-main.js'],
      run_at: 'document_idle',
      world: 'MAIN',
    });
    const forwardProcess = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('forward-process-main.js'));
    expect(forwardProcess).toMatchObject({
      matches: [
        'https://suap.ifrn.edu.br/processo_eletronico/processo/encaminhar/*',
        'https://suap.ifrn.edu.br/processo_eletronico/processo/encaminhar_sem_despacho/*',
      ],
      js: ['forward-process-main.js'],
      run_at: 'document_idle',
      world: 'MAIN',
    });
    const portalSync = manifest.content_scripts.find((entry: { js: string[] }) => entry.js.includes('siages-portal-sync.js'));
    expect(portalSync).toMatchObject({
      matches: ['https://www.siages.com.br/*'],
      js: ['siages-portal-sync.js', 'siages-session-bridge.js', 'siages-price-research-bridge.js'],
      run_at: 'document_idle',
    });
    expect(portalSync.all_frames).toBeUndefined();
    expect(fs.existsSync(extensionFixturePath('siages-session-bridge.js'))).toBe(true);
    expect(fs.existsSync(extensionFixturePath('siages-price-research-bridge.js'))).toBe(true);
    expect(fs.existsSync(extensionFixturePath('price-research-parser.js'))).toBe(true);
    expect(fs.existsSync(extensionFixturePath('price-research-capture-background.js'))).toBe(true);
    // O TinyMCE 6 do SUAP renderiza o texto num iframe `about:srcdoc`; sem estas flags o content script
    // nao entra nele e os atalhos de texto (/cn, /ifrn...) deixam de funcionar no editor de documentos.
    expect(expander).toMatchObject({ matches: ['<all_urls>'], all_frames: true, match_about_blank: true, match_origin_as_fallback: true });
    expect(process.matches).toEqual([
      'https://suap.ifrn.edu.br/processo_eletronico/processo/*',
      'https://suap.ifrn.edu.br/processo_eletronico/visualizar_processo/*',
      'https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/*',
      'https://suap.ifrn.edu.br/documento_eletronico/*',
    ]);
    expect(plan.matches).toEqual(['https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/*']);
    // O filtro de unidade do SUAP envia o formulário por GET e acrescenta a query string
    // (?unidade_gestora=...&relatorioplanoatividade_form=...). O padrão do Chrome compara
    // caminho e query, então sem o curinga o script só entrava na URL sem parâmetros.
    const planPattern = new RegExp(`^${plan.matches[0].replace(/[.?+^$()[\]{}|\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    expect(planPattern.test('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/')).toBe(true);
    expect(planPattern.test('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/?unidade_gestora=17&projeto=&etapa=&origem_recurso=&relatorioplanoatividade_form=Aguarde...')).toBe(true);
    expect(planPattern.test('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/?unidade_gestora=1&projeto=&etapa=&origem_recurso=&relatorioplanoatividade_form=Aguarde...')).toBe(true);
    expect(planPattern.test('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/7/')).toBe(false);
    expect(plan.js).toEqual(['extension-auth-client.js', 'plan-summary.js']);
    expect(process.js).toEqual(['extension-auth-client.js', 'user-preferences.js', 'invoice-dedupe.js', 'suap-theme.js', 'siafi-deduction-rules.js', 'process-classifier.js', 'process-document.js']);
    expect(fs.existsSync(extensionFixturePath('siafi-deduction-rules.js'))).toBe(true);
    expect(fs.existsSync(extensionFixturePath('suap-theme.js'))).toBe(true);
    expect(fs.readFileSync(extensionFixturePath('plan-summary.js'), 'utf8')).toContain('siages-plan-column-sort');
    expect(process.matches).not.toContain(plan.matches[0]);
    expect(comprasnet).toMatchObject({
      matches: ['https://cnetmobile.estaleiro.serpro.gov.br/*'],
      css: ['comprasnet-etp.css'],
      js: ['extension-auth-client.js', 'comprasnet-etp.js'],
      run_at: 'document_idle',
    });
    expect(suapCommandPalette).toMatchObject({
      matches: ['https://suap.ifrn.edu.br/*'],
      css: ['command-palette.css'],
      js: ['extension-auth-client.js', 'user-preferences.js', 'suap-theme.js', 'command-palette.js'],
      run_at: 'document_idle',
      all_frames: true,
    });
    expect(siafi).toMatchObject({
      matches: ['https://siafi.tesouro.gov.br/*'],
      js: ['siafi-favorecidos.js'],
      run_at: 'document_idle',
      all_frames: true,
    });
    expect(siafiPredocAlert).toMatchObject({
      matches: ['https://siafi.tesouro.gov.br/*'],
      css: ['siafi-predoc-alert.css', 'siafi-evidence.css'],
      js: ['extension-auth-client.js', 'siafi-predoc-alert.js', 'siafi-deduction-rules.js', 'siafi-deducoes-assistidas.js', 'siafi-evidence-core.js', 'siafi-evidence-pdf.js', 'siafi-analysis.js', 'siafi-evidence.js', 'siafi-evidence-batch.js'],
      run_at: 'document_idle',
    });
    expect(comprasnetPredocAlert).toMatchObject({
      matches: ['https://contratos.comprasnet.gov.br/apropriacao/fatura-form/*'],
      css: ['comprasnet-predoc-alert.css'],
      js: ['comprasnet-predoc-alert.js'],
      run_at: 'document_idle',
    });
    // Modelo híbrido (1.9.135): a paleta só fica pré-carregada nos sites de trabalho; nos demais o
    // background.js injeta sob demanda pelo comando Ctrl+K, sem custo nas páginas em que não é usada.
    expect(workSitesCommandPalette).toMatchObject({
      matches: [
        'https://siafi.tesouro.gov.br/*',
        'https://*.comprasnet.gov.br/*',
        'https://cnetmobile.estaleiro.serpro.gov.br/*',
      ],
      css: ['command-palette.css'],
      js: ['extension-auth-client.js', 'user-preferences.js', 'command-palette.js'],
      run_at: 'document_idle',
      all_frames: true,
    });
    expect(commandPalettes.some((entry: { matches: string[] }) => entry.matches.includes('<all_urls>'))).toBe(false);
    expect(fs.existsSync(extensionFixturePath('user-preferences.js'))).toBe(true);
    expect(manifest.commands?.['open-command-palette']).toEqual({
      suggested_key: {
        default: 'Ctrl+K',
        mac: 'Command+K',
      },
      description: expect.stringContaining('Ctrl+K'),
    });
    // Carregamento híbrido: os atalhos de clique só entram de antemão nos sites de trabalho.
    expect(clickHints).toMatchObject({
      matches: [
        'https://www.siages.com.br/*',
        'https://suap.ifrn.edu.br/*',
        'https://siafi.tesouro.gov.br/*',
        'https://*.comprasnet.gov.br/*',
        'https://cnetmobile.estaleiro.serpro.gov.br/*',
      ],
      css: ['click-hints.css'],
      js: ['click-hints.js'],
      run_at: 'document_idle',
      all_frames: true,
    });
  });

  it('suporta atalhos rapidos de acoes em processos eletronicos no command-palette (Ctrl+K)', () => {
    const cpScript = fs.readFileSync(extensionFixturePath('command-palette.js'), 'utf8');
    const cpCss = fs.readFileSync(extensionFixturePath('command-palette.css'), 'utf8');

    expect(cpScript).toContain('getCurrentProcessId');
    expect(cpScript).toContain('getProcessActions');
    expect(cpScript).toContain('scoreProcessAction');
    expect(cpScript).toContain('/processo_eletronico/documento_upload/');
    expect(cpScript).toContain('/processo_eletronico/processo/encaminhar/');
    expect(cpScript).toContain('/processo_eletronico/processo/encaminhar_sem_despacho/');
    // "up" virou o atalho inicial (configurável) da lista de uploads em user-preferences.js.
    expect(cpScript).toContain("'upload'");
    expect(cpScript).toContain('getUploadShortcuts');
    expect(cpScript).toContain("'enc'");
    expect(cpScript).toContain('getForwardShortcuts');
    expect(fs.readFileSync(extensionFixturePath('user-preferences.js'), 'utf8')).toContain("'encs'");
    expect(cpScript).toContain('suape-cp-chip-processo');
    expect(cpScript).toContain('suape-cp-kbd-shortcut');

    expect(cpCss).toContain('.suape-cp-group-title.process-group');
    expect(cpCss).toContain('.suape-cp-chip-count.count-teal');
    expect(cpCss).toContain('.suape-cp-kbd-shortcut');
    expect(cpCss).toContain('grid-template-columns: repeat(4, minmax(0, 1fr)) !important;');
    expect(cpCss).toContain('width: 100% !important;');
    expect(cpCss).toContain('@media (max-width: 700px)');
    expect(cpScript).toContain("const IS_SUAP_PAGE = window.location.hostname === 'suap.ifrn.edu.br';");
    expect(cpScript).toContain('if (!IS_SUAP_PAGE) return null;');
  });

  it('suporta pesquisa direta de contratos no SUAP via parâmetro q no command-palette (Ctrl+K)', () => {
    const cpScript = fs.readFileSync(extensionFixturePath('command-palette.js'), 'utf8');

    expect(cpScript).toContain("const SUAP_APP_URL = 'https://suap.ifrn.edu.br';");
    expect(cpScript).toContain('new URL(`/admin/contratos/contrato/?${baseParams.toString()}`, SUAP_APP_URL).href');
    expect(cpScript).toContain('getSuapContractSearchUrl');
    expect(cpScript).toContain('/admin/contratos/contrato/?');
    expect(cpScript).toContain("baseParams.set('campi', campi)");
    expect(cpScript).toContain("baseParams.set('q', query.trim())");
    expect(cpScript).toContain("baseParams.set('tab', 'tab_ativos')");
    expect(cpScript).toContain('suap_contract_search');
    expect(cpScript).toContain('isExplicitContractSearch');
  });

  it('suporta pesquisa direta de processos eletrônicos no SUAP via parâmetro q no command-palette (Ctrl+K)', () => {
    const cpScript = fs.readFileSync(extensionFixturePath('command-palette.js'), 'utf8');

    expect(cpScript).toContain('new URL(`/admin/processo_eletronico/processo/?${baseParams.toString()}`, SUAP_APP_URL).href');
    expect(cpScript).toContain('getSuapProcessSearchUrl');
    expect(cpScript).toContain('/admin/processo_eletronico/processo/?');
    expect(cpScript).toContain("baseParams.set('q', query.trim())");
    expect(cpScript).toContain('suap_process_search');
    expect(cpScript).toContain('isExplicitProcessSearch');
  });

  it('suporta abertura de registro de aluno e busca de documentos no SUAP via command-palette (Ctrl+K)', () => {
    const cpScript = fs.readFileSync(extensionFixturePath('command-palette.js'), 'utf8');

    expect(cpScript).toContain('getSuapStudentUrl');
    expect(cpScript).toContain('/edu/aluno/');
    expect(cpScript).toContain('suap_student_search');
    expect(cpScript).toContain('isExplicitStudentSearch');

    expect(cpScript).toContain('getSuapDocumentSearchUrl');
    expect(cpScript).toContain('/admin/documento_eletronico/documentotexto/?');
    expect(cpScript).toContain("baseParams.set('opcao', '1')");
    expect(cpScript).toContain("baseParams.set('q', query.trim())");
    expect(cpScript).toContain('suap_document_search');
    expect(cpScript).toContain('isExplicitDocumentSearch');
  });

  it('preserva autenticacao e extracao no popup sem expor a origem configuravel', () => {
    const popup = fs.readFileSync(extensionFixturePath('popup.html'), 'utf8');
    const popupScript = fs.readFileSync(extensionFixturePath('popup.js'), 'utf8');
    const processScript = fs.readFileSync(extensionFixturePath('process-document.js'), 'utf8');
    const planScript = fs.readFileSync(extensionFixturePath('plan-summary.js'), 'utf8');
    const backgroundScript = fs.readFileSync(extensionFixturePath('background.js'), 'utf8');
    const scheduledSyncScript = fs.readFileSync(extensionFixturePath('scheduled-process-sync.js'), 'utf8');
    const manifest = JSON.parse(fs.readFileSync(extensionFixturePath('manifest.json'), 'utf8'));

    expect(popup).toContain('id="extension-auth-email"');
    expect(popup).toContain('id="btn-extension-sign-in"');
    expect(popup).toContain('id="btn-extension-sign-out"');
    expect(popup).toContain('id="btn-extract-en"');
    expect(popup).toContain('id="btn-extract-all"');
    expect(popup).toContain('id="btn-retry-failed-plan"');
    expect(popup).toContain('Sincronizar atividades de todas as unidades');
    expect(popup).toContain('Sincronizar atividades desta unidade');
    expect(popup).toContain('id="btn-collect-all-rds"');
    expect(popup).toContain('id="btn-apply-all-rds"');
    expect(popupScript).not.toContain('await startRdCollection(activeTab, captured.unit)');
    expect(popupScript).not.toContain('await startAllRdCollection(activeTab)');
    expect(fs.readFileSync(extensionFixturePath('background.js'), 'utf8')).toContain("importScripts('rd-sync.js')");
    expect(popup).toContain('extension-auth-client.js');
    expect(popup).not.toContain('id="siages-app-origin"');
    expect(popup).not.toContain('id="btn-save-siages-app-origin"');
    expect(popupScript).not.toContain('siages-app-origin');
    expect(popupScript).not.toContain('sistema-gerencial-gamma.vercel.app');
    expect(processScript).toContain("form.querySelector('input[name=\"email\"]')");
    expect(processScript).toContain("form.querySelector('input[name=\"password\"]')");
    expect(processScript).not.toContain('form.elements.email.value');
    expect(processScript).not.toContain('form.elements.password.value');
    expect(backgroundScript).toContain("message.type === 'sign-out'");
    expect(backgroundScript).toContain('refreshInFlight');
    expect(backgroundScript).toContain('Ela continua salva e a extensão tentará novamente');
    expect(processScript).toContain('SiagesExtensionAuth');
    expect(popupScript).toContain('SiagesExtensionAuth');
    expect(processScript).toContain('extension context invalidated');
    const processKey = processScript.match(/SUPABASE_ANON_KEY = '([^']+)'/)?.[1];
    const planKey = planScript.match(/SUPABASE_ANON_KEY = '([^']+)'/)?.[1];
    const popupKey = popupScript.match(/SUPABASE_KEY = '([^']+)'/)?.[1];
    const backgroundKey = backgroundScript.match(/SUPABASE_KEY = '([^']+)'/)?.[1];
    expect(processKey).toBe(planKey);
    expect(popupKey).toBe(planKey);
    expect(backgroundKey).toBe(planKey);
    expect(backgroundScript).toContain("const EXTENSION_SESSION_STORAGE_KEY = 'siages-extension-session'");
    expect(backgroundScript).toContain('refresh_token');
    expect(backgroundScript).toContain('toPublicSession');
    expect(processScript).not.toContain('refreshToken: session.refreshToken');
    expect(processScript).toContain("state.syncStatus.stage === 'error' && !state.hasFinanceSummary");
    expect(processScript).toContain('renderFinanceEmpty(state.syncStatus.message)');
    expect(backgroundScript).toContain('chrome.alarms.create');
    expect(backgroundScript).toContain("message.type === 'sync-now'");
    expect(backgroundScript).toContain("message.type === 'get-status'");
    expect(backgroundScript).toContain("const CLICK_HINTS_SOURCE = 'suape-click-hints'");
    expect(backgroundScript).toContain('chrome.tabs.create({ url: url.href, active: true })');
    expect(backgroundScript).toContain("importScripts('scheduled-process-sync.js')");
    expect(backgroundScript).toContain("importScripts('process-registry-sync.js')");
    expect(fs.existsSync(extensionFixturePath('process-registry-sync.js'))).toBe(true);
    expect(backgroundScript).toContain("importScripts('snippets-sync.js')");
    expect(backgroundScript).toContain("const SNIPPETS_SYNC_SOURCE = 'siages-snippets-sync'");
    expect(fs.existsSync(extensionFixturePath('snippets-sync.js'))).toBe(true);
    expect(backgroundScript).toContain("importScripts('preferences-sync.js')");
    expect(backgroundScript).toContain("const PREFERENCES_SYNC_SOURCE = 'siages-preferences-sync'");
    expect(fs.existsSync(extensionFixturePath('preferences-sync.js'))).toBe(true);
    expect(backgroundScript).toContain("importScripts('usage-telemetry.js')");
    expect(fs.existsSync(extensionFixturePath('usage-telemetry.js'))).toBe(true);
    expect(backgroundScript).toContain("importScripts('palette-data-cache.js')");
    expect(backgroundScript).toContain("const PALETTE_DATA_SOURCE = 'siages-palette-data'");
    expect(fs.existsSync(extensionFixturePath('palette-data-cache.js'))).toBe(true);
    expect(backgroundScript).toContain("trackExtensionUsage('keyboard_command', command, tab?.url || '')");
    expect(backgroundScript).toContain('void usageTelemetry?.flush()');
    expect(backgroundScript).toContain("if (USAGE_TELEMETRY && message?.source === USAGE_TELEMETRY.SOURCE && message.type === 'track')");
    expect(backgroundScript).toContain("importScripts('siafi-upload-bridge.js')");
    expect(fs.existsSync(extensionFixturePath('siafi-upload-bridge.js'))).toBe(true);
    expect(backgroundScript).toContain("importScripts('imr-upload-bridge.js')");
    expect(fs.existsSync(extensionFixturePath('imr-upload-bridge.js'))).toBe(true);
    expect(backgroundScript).toContain("importScripts('bolsa-upload-bridge.js')");
    expect(fs.existsSync(extensionFixturePath('bolsa-upload-bridge.js'))).toBe(true);
    expect(scheduledSyncScript).toContain('atribuido_para=304806');
    expect(scheduledSyncScript).toContain('setor=857');
    expect(scheduledSyncScript).toContain('getNextRunAt');
    expect(processScript).toContain("type: 'process-status'");
    expect(popup).toContain('id="process-box-sync-status"');
    expect(popupScript).toContain("type: 'get-status'");
    expect(manifest.background).toEqual({ service_worker: 'background.js' });
    expect(popup).toContain('id="siafi-list-select"');
    expect(popup).toContain('id="btn-siafi-fill"');
    expect(popupScript).toContain("siafi:fill-favorecidos");
    expect(fs.readFileSync(extensionFixturePath('siafi-favorecidos.js'), 'utf8')).toContain("Incluir Favorecido");
  });

  it('abre telas e acoes da paleta na origem publica do SIAGES', () => {
    const cpScript = fs.readFileSync(extensionFixturePath('command-palette.js'), 'utf8');

    expect(cpScript).toContain("const SIAGES_APP_URL = 'https://www.siages.com.br';");
    expect(cpScript).not.toContain("const SIAGES_APP_URL = 'http://localhost:5173';");
    expect(cpScript).toContain('if (IS_SUAP_PAGE)');
    expect(cpScript).toContain("id: 'action-suap-sync-now'");
    expect(cpScript).toContain("title: 'Sincronizar processos agora'");
    expect(cpScript).toContain("type: 'sync-now'");
    // Fora do SUAP, a sincronização só aparece como aviso quando o atalho é digitado por inteiro.
    expect(cpScript).toContain('act.suapOnly && !IS_SUAP_PAGE');
    expect(cpScript).toContain("'Disponível só nas páginas do SUAP.'");
    expect(cpScript).toContain('result.data.unavailableReason');
  });

  it('pré-carrega a paleta no Comprasnet e no SIAFI sem duplicar a paleta nativa do SIAGES', () => {
    const manifest = JSON.parse(fs.readFileSync(extensionFixturePath('manifest.json'), 'utf8'));
    const palettes = manifest.content_scripts.filter((entry: { js: string[] }) => entry.js.includes('command-palette.js'));
    const workSitesPalette = palettes.find((entry: { matches: string[] }) => entry.matches.includes('https://siafi.tesouro.gov.br/*'));

    // Cada site tem uma única entrada da paleta: SIAGES e SUAP nas próprias, os demais sites de trabalho juntos.
    const allMatches = palettes.flatMap((entry: { matches: string[] }) => entry.matches);
    expect(new Set(allMatches).size).toBe(allMatches.length);
    expect(workSitesPalette.matches).toEqual(expect.arrayContaining([
      'https://*.comprasnet.gov.br/*',
      'https://cnetmobile.estaleiro.serpro.gov.br/*',
    ]));
    expect(workSitesPalette.matches).not.toContain('https://www.siages.com.br/*');
    expect(workSitesPalette.matches).not.toContain('https://suap.ifrn.edu.br/*');
    expect(allMatches).not.toContain('<all_urls>');
  });

  it('inclui o modo global de atalhos mnemônicos sem permissões adicionais', () => {
    const clickHints = fs.readFileSync(extensionFixturePath('click-hints.js'), 'utf8');
    const clickHintsCss = fs.readFileSync(extensionFixturePath('click-hints.css'), 'utf8');

    expect(clickHints).toContain("window.__suapeClickHintsLoaded");
    expect(clickHints).toContain("event.key === ';'");
    expect(clickHints).toContain("event.code === 'Semicolon'");
    expect(clickHints).toContain("event.key === 'Enter'");
    expect(clickHints).toContain('mnemonicFromLabel');
    expect(clickHints).toContain("type: 'open-new-tab'");
    expect(clickHints).toContain('assignInitialCodes');
    expect(clickHintsCss).toContain('#suape-click-hints-root');
  });

  it('inclui o seletor inteligente de colagem Alt+V com suporte multi-processos', () => {
    const pastePicker = fs.readFileSync(extensionFixturePath('process-paste-picker.js'), 'utf8');
    const pastePickerCss = fs.readFileSync(extensionFixturePath('process-paste-picker.css'), 'utf8');
    const manifest = JSON.parse(fs.readFileSync(extensionFixturePath('manifest.json'), 'utf8'));

    expect(pastePicker).toContain('window.__suapeProcessPastePickerLoaded');
    expect(pastePicker).toContain("e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'v' || e.key === 'V' || e.code === 'KeyV')");
    expect(pastePicker).toContain('extractIdentifiedFields');
    expect(pastePicker).toContain('fetchActiveProcesses');
    expect(pastePicker).toContain('suape-paste-overlay');
    expect(pastePicker).toContain('suape-paste-modal');
    expect(pastePickerCss).toContain('#suape-paste-overlay');
    expect(pastePickerCss).toContain('.suape-paste-group-header');

    expect(manifest.commands?.['open-process-paste']?.suggested_key?.default).toBe('Alt+V');
    const pickerScript = manifest.content_scripts.find((entry: { js?: string[] }) =>
      entry.js?.includes('process-paste-picker.js')
    );
    // Carregamento híbrido: o menu do Alt+V só entra de antemão nos sites de trabalho.
    expect(pickerScript).toMatchObject({
      matches: [
        'https://www.siages.com.br/*',
        'https://suap.ifrn.edu.br/*',
        'https://siafi.tesouro.gov.br/*',
        'https://*.comprasnet.gov.br/*',
        'https://cnetmobile.estaleiro.serpro.gov.br/*',
      ],
      css: ['process-paste-picker.css'],
      js: ['invoice-dedupe.js', 'suap-theme.js', 'process-paste-picker.js'],
      run_at: 'document_idle',
      all_frames: true,
    });
  });

  it('carrega Ctrl+; e Alt+V sob demanda fora dos sites de trabalho com um gatilho leve', () => {
    const manifest = JSON.parse(fs.readFileSync(extensionFixturePath('manifest.json'), 'utf8')) as {
      content_scripts: Array<{ matches: string[]; exclude_matches?: string[]; js: string[]; all_frames?: boolean }>;
    };
    const trigger = manifest.content_scripts.find((entry) => entry.js.includes('on-demand-shortcuts.js'));
    const clickHints = manifest.content_scripts.find((entry) => entry.js.includes('click-hints.js'));
    const picker = manifest.content_scripts.find((entry) => entry.js.includes('process-paste-picker.js'));
    const triggerScript = fs.readFileSync(extensionFixturePath('on-demand-shortcuts.js'), 'utf8');
    const backgroundScript = fs.readFileSync(extensionFixturePath('background.js'), 'utf8');

    expect(trigger).toMatchObject({ matches: ['<all_urls>'], js: ['on-demand-shortcuts.js'], run_at: 'document_idle', all_frames: true });
    // Cada frame recebe o recurso completo (sites de trabalho) ou só o gatilho (demais sites), nunca os dois.
    expect(clickHints?.matches).toEqual(picker?.matches);
    expect(trigger?.exclude_matches).toEqual(expect.arrayContaining(clickHints?.matches ?? []));
    expect(manifest.content_scripts.filter((entry) => entry.js.includes('click-hints.js'))).toHaveLength(1);
    expect(manifest.content_scripts.filter((entry) => entry.js.includes('process-paste-picker.js'))).toHaveLength(1);
    // O gatilho não carrega nada pesado: só escuta as duas teclas e pede a injeção ao background.
    expect(Buffer.byteLength(triggerScript, 'utf8')).toBeLessThan(4096);
    expect(triggerScript).toContain("source: SOURCE, type: 'load-feature', feature");
    expect(backgroundScript).toContain("const ON_DEMAND_SHORTCUTS_SOURCE = 'siages-on-demand-shortcuts'");
  });

  it('não injeta scripts globais no domínio de autenticação gov.br', () => {
    const manifest = JSON.parse(fs.readFileSync(extensionFixturePath('manifest.json'), 'utf8')) as {
      content_scripts: Array<{ matches: string[]; exclude_matches?: string[] }>;
    };
    const authExclusions = ['https://acesso.gov.br/*', 'https://*.acesso.gov.br/*'];
    const globalEntries = manifest.content_scripts.filter((entry) => entry.matches.includes('<all_urls>'));

    // Restam o expansor de texto e o gatilho leve dos atalhos sob demanda.
    expect(globalEntries).toHaveLength(2);
    for (const entry of globalEntries) {
      expect(entry.exclude_matches).toEqual(expect.arrayContaining(authExclusions));
    }
  });

  it('configura abertura em aba cheia e popup condicional no SIAFI com controles de expansão e fechamento', () => {
    const manifest = JSON.parse(fs.readFileSync(extensionFixturePath('manifest.json'), 'utf8'));
    const backgroundScript = fs.readFileSync(extensionFixturePath('background.js'), 'utf8');
    const popupHtml = fs.readFileSync(extensionFixturePath('popup.html'), 'utf8');

    expect(manifest.action.default_popup).toBeUndefined();
    expect(manifest.options_ui).toEqual({ page: 'popup.html', open_in_tab: true });
    expect(manifest.permissions).toContain('tabs');
    expect(backgroundScript).toContain('chrome?.action?.onClicked');
    expect(backgroundScript).toContain('setPopup');
    expect(popupHtml).toContain('id="workspace-header"');
    expect(popupHtml).not.toContain('id="btn-close-settings"');
    expect(popupHtml).toContain('id="btn-expand-fullscreen"');
    expect(popupHtml).toContain('id="btn-header-user-menu"');
    expect(popupHtml).toContain('id="header-user-dropdown"');
    expect(popupHtml).toContain('id="summary-blocks-policy-panel"');
    expect(popupHtml).not.toContain('header-user-session-pill');
    expect(backgroundScript).toContain('extension_summary_blocks_policy');
    expect(popupHtml).toContain('<span class="brand-badge">Extensão</span>');
    expect(popupHtml).toContain('<a class="brand-mark" href="https://www.siages.com.br"');
    expect(popupHtml).not.toContain('class="sidebar-footer"');
    expect(popupHtml).not.toContain('data-section="account" aria-current="page"');
  });
});
