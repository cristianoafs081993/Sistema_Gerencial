import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

const html = readFileSync(extensionFixturePath('popup.html'), 'utf8');
const script = readFileSync(extensionFixturePath('guide.js'), 'utf8');

type Scene = { type: string; src?: string; rows?: unknown[]; selected?: number };
type Lesson = { id: string; title: string; hint: string; where: string; section?: string; sectionLabel?: string; steps: Array<[string, Scene]> };
type Guide = { GROUPS: Array<{ title: string; lessons: Lesson[] }> };

const root = () => document.getElementById('guide-root')!;
const rows = () => Array.from(root().querySelectorAll<HTMLButtonElement>('.guide-row'));
const click = (selector: string) => root().querySelector<HTMLButtonElement>(selector)!.click();
const activeStep = () => root().querySelector('.guide-step[aria-current="step"] .guide-step-number')?.textContent;

// Encaminhamentos, documentos, uploads e comandos são abas da seção Ações, não itens do menu.
const sectionTarget = (section: string) => document.querySelector<HTMLElement>(`.nav-item[data-section="${section}"]`)
  ?? document.querySelector<HTMLElement>(`.actions-tab[data-action-tab="${section.replace('templates-', '')}"]`);

function openGuide(reducedMotion = false) {
  document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)![1];
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
  new Function(script)();
  return (globalThis as unknown as { SiagesGuide: Guide }).SiagesGuide.GROUPS.flatMap((group) => group.lessons);
}

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ''; });

it('carrega o guia no popup e lista todas as aulas', () => {
  expect(html).toContain('<script src="guide.js"></script>');
  expect(html).toContain('<link rel="stylesheet" href="guide.css">');
  const lessons = openGuide();
  expect(rows().map((row) => row.dataset.lesson)).toEqual(lessons.map((lesson) => lesson.id));
  expect(new Set(lessons.map((lesson) => lesson.id)).size).toBe(lessons.length);
});

it('toda aula abre, desenha cada passo e aponta para uma seção que existe', () => {
  const lessons = openGuide(true);
  for (const lesson of lessons) {
    click(`.guide-row[data-lesson="${lesson.id}"]`);
    const steps = Array.from(root().querySelectorAll<HTMLButtonElement>('.guide-step'));
    expect(steps).toHaveLength(lesson.steps.length);
    steps.forEach((step, index) => {
      step.click();
      expect(activeStep()).toBe(String(index + 1));
      expect(root().querySelector('.guide-stage')!.childElementCount).toBe(1);
      const scene = lesson.steps[index][1];
      if (scene.selected !== undefined) expect(scene.rows![scene.selected]).toBeDefined();
    });
    if (lesson.section) {
      expect(lesson.sectionLabel).toBeTruthy();
      expect(lesson.section === 'gemini-key' ? document.querySelector('#btn-open-gemini-key') : sectionTarget(lesson.section)).not.toBeNull();
    }
    click('.guide-back');
  }
});

it('abre a aula sem a lista, avança sozinha até o último passo e para', () => {
  const [lesson] = openGuide();
  click('.guide-row');
  expect(rows()).toHaveLength(0);
  expect(activeStep()).toBe('1');
  vi.advanceTimersByTime(120_000);
  expect(activeStep()).toBe(String(lesson.steps.length));
  expect(root().querySelector('.guide-play')!.textContent).toBe('Ver de novo');
  expect(vi.getTimerCount()).toBe(0);
});

it('não anima quando o sistema pede menos movimento', () => {
  openGuide(true);
  click('.guide-row');
  expect(vi.getTimerCount()).toBe(0);
  expect(root().querySelector('.guide-play')!.textContent).toBe('Reproduzir');
});

it('marca a aula como concluída, segue para a próxima e lembra o progresso', () => {
  const lessons = openGuide();
  click('.guide-row');
  click('.guide-next');
  expect(root().querySelector('.guide-lesson')!.getAttribute('data-lesson')).toBe(lessons[1].id);
  openGuide();
  expect(root().textContent).toContain(`1 de ${lessons.length} aulas concluídas`);
  expect(root().querySelector('.guide-continue')!.textContent).toBe(`Próxima: ${lessons[1].title}`);
});

it('busca sem depender de acento e avisa quando não encontra', () => {
  openGuide();
  const search = root().querySelector<HTMLInputElement>('.guide-search')!;
  search.value = 'deducoes';
  search.dispatchEvent(new Event('input'));
  expect(rows().map((row) => row.dataset.lesson)).toContain('deducoes');
  expect(rows().length).toBeLessThan(5);
  search.value = 'zzz';
  search.dispatchEvent(new Event('input'));
  expect(root().querySelector('[role="status"]')!.textContent).toContain('Nenhuma aula encontrada');
});

it('para a animação ao abrir a configuração da aula', () => {
  openGuide();
  click('.guide-row[data-lesson="textos"]');
  const opened = vi.fn();
  document.querySelector('.nav-item[data-section="snippets"]')!.addEventListener('click', opened);
  click('.guide-actions .secondary');
  expect(opened).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('abre a aba de Ações quando a configuração da aula não é um item do menu', () => {
  openGuide();
  click('.guide-row[data-lesson="upload"]');
  const opened: string[] = [];
  document.querySelector('.nav-item[data-section="templates-actions"]')!.addEventListener('click', () => opened.push('acoes'));
  document.querySelector('.actions-tab[data-action-tab="uploads"]')!.addEventListener('click', () => opened.push('uploads'));
  click('.guide-actions .secondary');
  expect(opened).toEqual(['acoes', 'uploads']);
});

it('as aulas de configuração começam pelo menu lateral, com os nomes que existem no menu', () => {
  const lessons = openGuide(true);
  for (const id of ['textos', 'encaminhar', 'upload', 'documentos', 'fluxos']) {
    const lesson = lessons.find((item) => item.id === id)!;
    const [text] = lesson.steps.find(([, scene]) => scene.src?.includes('/menu-'))!;
    const target = sectionTarget(lesson.section!)!;
    expect(text).toContain((target.querySelector('.nav-text') ?? target).textContent!.trim());
  }
});

it('toda imagem usada existe no pacote e nenhuma fica sobrando', () => {
  const used = openGuide(true).flatMap((lesson) => lesson.steps.map(([, scene]) => scene.src)).filter(Boolean) as string[];
  expect(used.length).toBeGreaterThan(30);
  const files = readdirSync(extensionFixturePath('guide-images')).map((name) => `guide-images/${name}`);
  expect([...new Set(used)].sort()).toEqual(files.sort());
});
