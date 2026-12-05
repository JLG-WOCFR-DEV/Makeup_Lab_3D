// Lot 6 · audit d'accessibilité du studio : contrastes WCAG AA, focus visible au clavier, cibles, annonces aria-live.
// Bureau 1440 × 900 et mobile 390 × 844, sur plusieurs étapes. Un seul thème existe (clair, `color-scheme: light`).
// Prérequis (via Portly) : bundle `output/lot6/dist` servi par node scripts/perf-static-serve.mjs 5473 output/lot6/dist apps/web-studio/public.
// AUDIT_ONLY=1 relève sans échouer (état initial). Contextes jetables : l'étude de l'utilisateur n'est ni lue ni écrite.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const URL = process.env.PROOF_URL ?? 'http://127.0.0.1:5473/';
const AUDIT_ONLY = process.env.AUDIT_ONLY === '1';
const out = process.env.A11Y_OUT ?? 'output/lot6/a11y';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const report = { url: URL, states: [] },
  errors = [];

/** Contrastes de tous les textes visibles et actifs ; les commandes désactivées sont exemptées (WCAG 1.4.3). */
const contrastAudit = () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }),
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = color => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, bottom) => {
    const a = top[3] + bottom[3] * (1 - top[3]);
    return a
      ? [0, 1, 2].map(i => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat(a)
      : [0, 0, 0, 0];
  };
  const lum = c => {
    const [r, g, b] = c.slice(0, 3).map(v => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const stage = rgba(getComputedStyle(document.documentElement).getPropertyValue('--surface-stage') || '#e7e7e3');
  const background = el => {
    const layers = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const style = getComputedStyle(node),
        bg = rgba(style.backgroundColor);
      if (bg[3] > 0) layers.push(bg);
      if (bg[3] >= 1) break;
      if (node.classList.contains('stage') || node.classList.contains('viewport-section')) {
        layers.push(stage);
        break;
      }
    }
    return layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255, 1]);
  };
  const name = el => {
    const id = el.id ? `#${el.id}` : '';
    const cls =
      typeof el.className === 'string' && el.className
        ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
        : '';
    return `${el.tagName.toLowerCase()}${id}${cls}`;
  };
  const failures = [],
    seen = new Set();
  let checked = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (!el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
    const text = [...el.childNodes]
      .filter(node => node.nodeType === 3)
      .map(node => node.textContent.trim())
      .join(' ')
      .trim();
    if (!text || el.closest('.sr-only, [aria-hidden="true"], svg, canvas')) continue;
    // Tout le texte rendu, y compris sous le pli des panneaux défilants.
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    const style = getComputedStyle(el);
    let opacity = 1;
    for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    const disabled = !!el.closest(':disabled, [aria-disabled="true"], [inert]');
    const bg = background(el),
      fg = rgba(style.color);
    fg[3] *= opacity;
    const value = ratio(over(fg, bg), bg);
    const size = parseFloat(style.fontSize),
      bold = Number(style.fontWeight) >= 700,
      large = size >= 24 || (bold && size >= 18.66);
    checked++;
    if (!disabled && value < (large ? 3 : 4.5)) {
      const key = `${name(el)}|${text.slice(0, 30)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      failures.push({
        element: name(el),
        parent: el.parentElement ? name(el.parentElement) : '',
        text: text.slice(0, 60),
        ratio: Math.round(value * 100) / 100,
        size,
        fg: style.color,
        bg: `rgb(${bg.slice(0, 3).map(Math.round).join(' ')})`,
      });
    }
  }
  return { checked, failures };
};
/** Cibles visibles et actives sous 44 px (règle du projet ; WCAG 2.5.8 exige 24 px). */
const targetAudit = () => {
  const small = [];
  for (const el of document.querySelectorAll(
    'button, a[href], select, input:not([type=hidden]):not([tabindex="-1"]), summary, [role=slider], [tabindex]:not([tabindex="-1"])',
  )) {
    if (
      !el.checkVisibility?.({ visibilityProperty: true }) ||
      el.closest(':disabled, [inert], .dialkit-root .dialkit-versions')
    )
      continue;
    if (el.matches('input[type=range], input[type=checkbox], input[type=radio]') && el.closest('label')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue;
    if (Math.min(r.width, r.height) < 44)
      small.push({
        element: `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''}`,
        name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40),
        width: Math.round(r.width),
        height: Math.round(r.height),
        under24: Math.min(r.width, r.height) < 24,
      });
  }
  return small;
};
/** Parcourt la page au clavier : chaque élément atteint doit montrer un indicateur de focus. */
async function focusAudit(page, presses) {
  const missing = [],
    visited = new Set();
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
  });
  await page.locator('body').focus();
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press('Tab');
    const state = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el),
        inner = el.matches(':focus-visible');
      const ring =
        (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
        (style.boxShadow && style.boxShadow !== 'none');
      const label = `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''}|${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}`;
      return { label, ring: !!ring, visible: inner };
    });
    if (!state) continue;
    if (visited.has(state.label)) continue;
    visited.add(state.label);
    if (!state.ring) missing.push(state.label);
  }
  return { visited: visited.size, missing };
}
const ready = page =>
  page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive === true, null, { timeout: 120000 });
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(90000);
    page.on('pageerror', e => errors.push(String(e)));
    // Annonces : le contenu de chaque région vivante persistante est relevé à chaque changement.
    await page.addInitScript(() => {
      window.__announcements = [];
      new MutationObserver(records => {
        for (const record of records) {
          const region = (record.target.nodeType === 1 ? record.target : record.target.parentElement)?.closest(
            '[aria-live]',
          );
          const text = region?.textContent.trim();
          if (region && text && window.__announcements.at(-1)?.text !== text)
            window.__announcements.push({ live: region.getAttribute('aria-live'), text });
        }
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await ready(page);
    const audit = async label => {
      const state = { mobile, label, ...(await page.evaluate(contrastAudit)), small: await page.evaluate(targetAudit) };
      await page.screenshot({ path: `${out}/${mobile ? 'mobile' : 'bureau'}-${label}.png` });
      report.states.push(state);
      console.log(
        JSON.stringify({
          mobile,
          label,
          checked: state.checked,
          contrast: state.failures.length,
          small: state.small.length,
          under24: state.small.filter(s => s.under24).length,
        }),
      );
      return state;
    };
    await audit('accueil');
    await page
      .locator('.welcome-card')
      .getByRole('button', { name: /Maquillage libre/ })
      .click()
      .catch(() => {});
    await page.waitForTimeout(600);
    await audit('teint');
    if (!mobile) {
      const focus = await focusAudit(page, 90);
      report.states.push({ mobile, label: 'clavier', focus });
      console.log(JSON.stringify({ mobile, label: 'clavier', visited: focus.visited, missing: focus.missing.length }));
      for (const [label, name] of [
        ['visage', 'Visage'],
        ['cheveux', 'Cheveux'],
        ['levres', 'Lèvres'],
        ['rendu', 'Rendu'],
      ]) {
        await page.locator('.step-rail').getByRole('button', { name, exact: true }).click();
        await page.waitForTimeout(500);
        if (label === 'levres' && !(await page.locator('#studio-inspector').isVisible()))
          await page.locator('.inspector-toggle').click();
        await audit(label);
        if (label === 'rendu') {
          const focus = await focusAudit(page, 70);
          report.states.push({ mobile, label: 'clavier-rendu', focus });
          console.log(
            JSON.stringify({ mobile, label: 'clavier-rendu', visited: focus.visited, missing: focus.missing.length }),
          );
        }
      }
    } else {
      // Lot 40b : le plein écran mobile n'a plus d'onglets ; les étapes passent par la capsule (bandeau horizontal).
      const immersive = !(await page.locator('.mobile-nav').count());
      for (const [label, tab, step] of [
        ['personnage', 'Personnage', 'Visage'],
        ['rendu', 'Rendu', 'Rendu'],
      ]) {
        if (immersive) {
          await page.locator('.tool-capsule .capsule-step').click();
          await page.locator('.capsule-steps').getByRole('button', { name: step, exact: true }).click();
        } else await page.locator('.mobile-nav').getByRole('button', { name: tab }).click();
        await page.waitForTimeout(500);
        await audit(label);
      }
      if (immersive) {
        await page.locator('.tool-capsule .capsule-step').click();
        await page.waitForTimeout(300);
        await audit('bandeau');
        await page.keyboard.press('Escape');
        // Lot 40e : menu « Plus » de la barre haute (contrastes, cibles), puis Échap rend le focus au bouton.
        await page.locator('.top-island-history .more-toggle').click();
        await page.locator('#mobile-more-menu').waitFor({ state: 'visible' });
        await page.waitForTimeout(300);
        await audit('plus');
        await page.keyboard.press('Escape');
        const back = await page.evaluate(() => document.activeElement?.classList.contains('more-toggle'));
        report.states.push({ mobile, label: 'plus-focus', focus: { missing: back ? [] : ['retour au bouton Plus'] } });
      }
    }
    // Enregistrement : annoncé dans une région vivante (contexte jetable).
    if (!mobile) {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Enregistrer' }).click();
      await page
        .waitForFunction(
          () => window.__announcements.some(entry => /enregistr/i.test(entry.text) && /navigateur/.test(entry.text)),
          null,
          { timeout: 30000 },
        )
        .catch(() => {});
    }
    report.states.push({ mobile, label: 'annonces', announcements: await page.evaluate(() => window.__announcements) });
    console.log(
      JSON.stringify({
        mobile,
        announcements: (await page.evaluate(() => window.__announcements)).map(
          entry => `${entry.live}: ${entry.text.slice(0, 70)}`,
        ),
      }),
    );
    await context.close();
  }
  if (!AUDIT_ONLY) {
    const contrast = report.states.flatMap(state => state.failures ?? []);
    assert.deepEqual(contrast, [], 'contrastes AA');
    const focus = report.states.flatMap(state => state.focus?.missing ?? []);
    assert.deepEqual(focus, [], 'focus visible');
    // Exception documentée : la poignée de largeur (12 px) est isolée (WCAG 2.5.8, espacement) et se règle aussi au clavier.
    const under24 = report.states.flatMap(state =>
      (state.small ?? []).filter(s => s.under24 && s.element !== 'div.panel-resizer'),
    );
    assert.deepEqual(under24, [], 'cibles de 24 px au moins');
    for (const mobile of [false, true]) {
      const texts = report.states
        .find(state => state.label === 'annonces' && state.mobile === mobile)
        .announcements.map(entry => entry.text)
        .join('\n');
      assert.match(texts, /Visage affiché/);
      assert.match(texts, /Pinceau prêt/);
      if (!mobile) assert.match(texts, /enregistr/i);
    }
    assert.deepEqual(errors, [], 'aucune erreur de page');
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = String(error?.stack ?? error);
  report.errors = errors;
  throw error;
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(AUDIT_ONLY ? 'audit relevé' : 'accessibilité : OK');
