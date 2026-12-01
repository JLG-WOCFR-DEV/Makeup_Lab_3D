import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogEntry } from '../packages/domain/src';
import { nextTutorialStep, rememberTutorial, seenTutorials, stepTutorial } from '../apps/web-studio/src/step-tutorials';
import { TOOL_CHOICES } from '../apps/web-studio/src/ToolOverlay';
import { DETAIL_VIEWS, MOUTH_VIEWS, VIEW_CYCLE } from '../apps/web-studio/src/shortcuts';
import { GUIDED_STEPS, WORKFLOW_STEPS, makeupStepOf } from '../apps/web-studio/src/workflow-steps';

const VIEWS = new Set<string>([...VIEW_CYCLE, ...Object.keys(DETAIL_VIEWS), ...Object.keys(MOUTH_VIEWS)]);
const TOOLS = new Map(TOOL_CHOICES.map(tool => [tool.id, tool.label]));
const text = (lines: readonly string[]) => lines.join(' ');

describe('tutoriels des étapes', () => {
  it('chaque étape a un tutoriel de plusieurs pas non vides', () => {
    for (const step of WORKFLOW_STEPS) {
      const { pages } = stepTutorial(step.id);
      expect(pages.length, step.id).toBeGreaterThanOrEqual(3);
      expect(pages.length, step.id).toBeLessThanOrEqual(7);
      for (const page of pages) {
        expect(page.title.trim(), step.id).not.toBe('');
        expect(page.text.length).toBeGreaterThan(0);
        expect(
          page.text.every(line => line.trim().length > 20),
          `${step.id} · ${page.title}`,
        ).toBe(true);
      }
      expect(new Set(pages.map(page => page.title)).size, `${step.id} : titres distincts`).toBe(pages.length);
    }
  });
  it('chaque outil cité existe et figure dans le texte du pas', () => {
    for (const step of WORKFLOW_STEPS)
      for (const page of stepTutorial(step.id).pages) {
        for (const tool of page.tools ?? []) {
          expect(TOOLS.has(tool), tool).toBe(true);
          expect(text(page.text), `${step.id} · ${tool}`).toContain(TOOLS.get(tool)!);
        }
        // Un nom d'outil écrit dans le texte doit être déclaré, pour rester vérifié si l'outil change.
        for (const [id, label] of TOOLS)
          if (new RegExp(`outil ${label}`).test(text(page.text)))
            expect(page.tools ?? [], `${step.id} · ${page.title} cite ${label}`).toContain(id);
      }
  });
  it('chaque produit cité existe au catalogue, appartient à l’étape et est nommé par son type', () => {
    for (const step of WORKFLOW_STEPS)
      for (const page of stepTutorial(step.id).pages)
        for (const id of page.products ?? []) {
          const entry = catalogEntry(id);
          expect(entry, id).toBeDefined();
          expect(makeupStepOf(entry!.product), id).toBe(step.id);
          expect(text(page.text).toLowerCase(), `${step.id} · ${id}`).toContain(entry!.kind.toLowerCase());
        }
  });
  it('les étapes de maquillage citent leurs produits et les gestes Déposer et Estomper ou Effacer', () => {
    for (const id of ['complexion', 'sculpt', 'brow-makeup', 'eyes', 'mascara', 'lips'] as const) {
      const pages = stepTutorial(id).pages,
        tools = new Set(pages.flatMap(page => page.tools ?? []));
      expect(
        pages.some(page => page.products?.length),
        id,
      ).toBe(true);
      expect(tools.has('deposit') && tools.has('erase'), id).toBe(true);
    }
  });
  it('les préparations ne font que cadrer ou tourner, jamais peindre', () => {
    for (const step of WORKFLOW_STEPS)
      for (const page of stepTutorial(step.id).pages) {
        const action = page.action;
        if (!action) continue;
        if (action.kind === 'view') expect(VIEWS.has(action.view), action.view).toBe(true);
        else expect(action.tool).toBe('orbit');
        expect(action.label.length).toBeGreaterThan(4);
      }
  });
  it('conseille l’étape suivante du parcours, puis le rendu', () => {
    expect(GUIDED_STEPS.map(step => nextTutorialStep(step.id))).toEqual([
      ...GUIDED_STEPS.slice(1).map(step => step.id),
      'render',
    ]);
    expect(nextTutorialStep('render')).toBeNull();
    expect(nextTutorialStep('makeup')).toBe('complexion');
  });
});

describe('préférence « tutoriel déjà ouvert »', () => {
  // Stockage local simulé : aucune préférence réelle n'est lue ni écrite.
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('mémorise les étapes ouvertes sous une clé versionnée et ignore une valeur corrompue', () => {
    expect(seenTutorials().size).toBe(0);
    rememberTutorial('lips');
    rememberTutorial('lips');
    rememberTutorial('face');
    expect(JSON.parse(localStorage.getItem('makeup-lab.tutorials.v1')!)).toEqual(['lips', 'face']);
    localStorage.setItem('makeup-lab.tutorials.v1', '{oops');
    expect(seenTutorials().size).toBe(0);
    localStorage.setItem('makeup-lab.tutorials.v1', '["lips","inconnue",3]');
    expect([...seenTutorials()]).toEqual(['lips']);
  });
});
