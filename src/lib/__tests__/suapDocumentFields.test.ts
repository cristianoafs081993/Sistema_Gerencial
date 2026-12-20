import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type Field = { name: string; label: string; type: string; options: Array<{ value: string; text: string }>; value: string; text: string; required: boolean; remote?: boolean };
type PrefsApi = {
  parseSuapCloneForm: (source: string | Document) => Field[];
  normalizeDocumentShortcut: (raw: unknown) => { campos?: Array<{ name: string; label: string; value: string; text: string }> };
  normalizeDocumentFields: (raw: unknown) => Array<{ name: string; label: string; value: string; text: string }>;
};
type CloneApi = {
  parsePayloadFromHash: (hash: string) => { fields?: Array<{ name: string; value: string }> } | null;
  applyCloneFields: (root: ParentNode, fields: Array<{ name: string; value: string; label?: string }>) => string[];
};

// Formulário de clonagem no molde do SUAP (Django admin): selects, rádios e uma lista carregada por busca.
const CLONE_FORM = `
  <form method="post" action="/accounts/logout/"><button>Sair</button></form>
  <div id="content">
    <form method="post" action="">
      <input type="hidden" name="csrfmiddlewaretoken" value="x">
      <div class="form-row required"><label for="id_tipo">Tipo do Documento:</label>
        <select name="tipo" id="id_tipo" required><option value="">---------</option><option value="10" selected>Despacho</option><option value="11">Memorando</option></select></div>
      <div class="form-row required"><label for="id_assunto">Assunto:</label><input name="assunto" id="id_assunto"></div>
      <div class="form-row"><label>Nível de Acesso:</label>
        <ul><li><label for="id_nivel_0"><input type="radio" name="nivel_acesso" id="id_nivel_0" value="1"> Público</label></li>
        <li><label for="id_nivel_1"><input type="radio" name="nivel_acesso" id="id_nivel_1" value="2" checked> Restrito</label></li></ul></div>
      <div class="form-row"><label for="id_hipotese_legal">Hipótese Legal:</label>
        <select name="hipotese_legal" id="id_hipotese_legal"><option value="">---------</option><option value="5">Informação pessoal</option></select></div>
      <div class="form-row"><label for="id_classificacao">Classificação:</label><select name="classificacao" id="id_classificacao"></select></div>
      <div class="form-row"><label for="id_setor_dono">Setor Dono:</label><select name="setor_dono" id="id_setor_dono"><option value="841" selected>DG/CN</option><option value="950">DIAD/CN</option></select></div>
      <input type="submit" name="_save" value="Salvar">
    </form>
  </div>`;

let prefs: PrefsApi;
let clone: CloneApi;

beforeAll(() => {
  window.eval(readFileSync(extensionFixturePath('user-preferences.js'), 'utf8'));
  prefs = (window as unknown as { SiagesUserPreferences: PrefsApi }).SiagesUserPreferences;
  (window as unknown as { __SIAGES_SUAP_CLONE_TEST__: boolean }).__SIAGES_SUAP_CLONE_TEST__ = true;
  window.eval(readFileSync(extensionFixturePath('clone-document.js'), 'utf8'));
  clone = (window as unknown as { __siagesSuapCloneAutomation: CloneApi }).__siagesSuapCloneAutomation;
});

describe('campos do SUAP no modelo de documento', () => {
  it('lê os campos e as opções do formulário de clonagem do SUAP, sem assunto, token e botões', () => {
    const fields = prefs.parseSuapCloneForm(CLONE_FORM);
    expect(fields.map((field) => field.name)).toEqual(['tipo', 'nivel_acesso', 'hipotese_legal', 'classificacao', 'setor_dono']);
    expect(fields[0]).toMatchObject({ label: 'Tipo do Documento', type: 'select', value: '10', text: 'Despacho', required: true });
    expect(fields[0].options).toEqual([{ value: '10', text: 'Despacho' }, { value: '11', text: 'Memorando' }]);
    expect(fields[1]).toMatchObject({ label: 'Nível de Acesso', type: 'radio', value: '2', text: 'Restrito' });
    expect(fields[1].options.map((option) => option.text)).toEqual(['Público', 'Restrito']);
    expect(fields[3]).toMatchObject({ name: 'classificacao', remote: true });
  });

  it('o modelo guarda só o escolhido e descarta nomes inválidos ou campos que a extensão já preenche', () => {
    const item = prefs.normalizeDocumentShortcut({
      shortcut: 'despliq', templateId: '1026154', assunto: 'Liquidação',
      campos: [
        { name: 'tipo', label: 'Tipo do Documento', value: '10', text: 'Despacho', options: ['ignorado'] },
        { name: 'assunto', value: 'x' },
        { name: 'bad name', value: '1' },
        { name: 'tipo', value: '11' },
      ],
    });
    expect(item.campos).toEqual([{ name: 'tipo', label: 'Tipo do Documento', value: '10', text: 'Despacho' }]);
    expect(prefs.normalizeDocumentShortcut({ shortcut: 'doc', templateId: '1', assunto: 'a' }).campos).toBeUndefined();
  });

  it('a clonagem aceita os campos no #siagesClone e os preenche, avisando o que não existe mais', () => {
    const payload = { source: 'siages', version: 1, documentType: 'despacho', subject: 'Liquidação', mode: 'review', fields: [{ name: 'tipo', value: '11', label: 'Tipo' }, { name: 'nivel_acesso', value: '1', label: 'Nível' }, { name: 'sumiu', value: '1', label: 'Sumiu' }, { name: 'hipotese_legal', value: '99', label: 'Hipótese' }] };
    const parsed = clone.parsePayloadFromHash(`#siagesClone=${encodeURIComponent(JSON.stringify(payload))}`);
    expect(parsed?.fields).toHaveLength(4);
    document.body.innerHTML = CLONE_FORM;
    const missing = clone.applyCloneFields(document, parsed!.fields!);
    expect(missing).toEqual(['Sumiu', 'Hipótese']);
    expect((document.getElementById('id_tipo') as HTMLSelectElement).value).toBe('11');
    expect((document.getElementById('id_nivel_0') as HTMLInputElement).checked).toBe(true);
  });
});
