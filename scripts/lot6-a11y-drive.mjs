// Lot 6 · audit d'accessibilité du studio : contrastes WCAG AA, focus visible au clavier, cibles, annonces aria-live.
// Bureau 1440 × 900 et mobile 390 × 844, sur plusieurs étapes. Un seul thème existe (clair, `color-scheme: light`).
// PROFILE=desktop|mobile, PROOF_URL (voir studio-ui.mjs).
// AUDIT_ONLY=1 relève sans échouer (état initial). Contextes jetables : l'étude de l'utilisateur n'est ni lue ni écrite.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  DESKTOP,
  MOBILE,
  STUDIO_URL,
  address,
  goToStep,
  interactive as ready,
  launchStudio,
  profiles,
  shot,
} from './studio-ui.mjs';

const AUDIT_ONLY = process.env.AUDIT_ONLY === '1';
const out = process.env.A11Y_OUT ?? 'output/lot6/a11y';
await mkdir(out, { recursive: true });
const browser = await launchStudio();
const report = { url: STUDIO_URL, states: [] },
  errors = [];

/**
 * Contrastes de tous les textes visibles et actifs ; les commandes désactivées sont exemptées (WCAG 1.4.3).
 * Le fond d'un îlot est la scène rendue, déjà assombrie par le verre dans le canevas : la couleur derrière chaque texte est
 * lue sur l'image présentée (nombres seulement, aucune capture), puis les calques CSS et leurs `backdrop-filter` s'ajoutent.
 * Le texte est jugé sur la case de 12 px la plus défavorable.
 */
const contrastAudit = async () => {
  const CELL = 12,
    scene = Object.assign(document.createElement('canvas'), {
      width: Math.ceil(innerWidth / CELL),
      height: Math.ceil(innerHeight / CELL),
    }),
    sceneCtx = scene.getContext('2d', { willReadFrequently: true });
  sceneCtx.imageSmoothingQuality = 'high';
  // Dans l'image même où le studio vient de rendre : après présentation, un canevas WebGPU se lit vide.
  let lit = false;
  for (let i = 0; i < 40 && !lit; i++) {
    window.__makeupLab.renderRequested = true;
    await new Promise(done =>
      requestAnimationFrame(() => {
        const view = document.querySelector('.stage canvas'),
          r = view.getBoundingClientRect();
        sceneCtx.clearRect(0, 0, scene.width, scene.height);
        sceneCtx.drawImage(view, r.left / CELL, r.top / CELL, r.width / CELL, r.height / CELL);
        const { data } = sceneCtx.getImageData(0, 0, scene.width, scene.height);
        lit = data.filter((_, k) => k % 4 === 3 && data[k] === 255).length > data.length / 8;
        done();
      }),
    );
  }
  if (!lit) throw Error('scène illisible : aucun fond mesuré');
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
  const filtered = (color, filter) => {
    ctx.clearRect(0, 0, 1, 1);
    // Le flou est déjà dans la moyenne de chaque case ; restent luminosité, saturation et contraste.
    ctx.filter = filter.replace(/blur\([^)]*\)/g, '').trim() || 'none';
    ctx.fillStyle = `rgb(${color.slice(0, 3).join(' ')})`;
    ctx.fillRect(0, 0, 1, 1);
    ctx.filter = 'none';
    return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), 1];
  };
  // Les îlots ont un reflet en dégradé, clair en haut : il se dessine à part, puis se lit par point.
  const sheens = new Map();
  for (const node of document.querySelectorAll('.app-shell, .app-shell *, body > *')) {
    const image = getComputedStyle(node).backgroundImage;
    if (!image.includes('gradient(') || image.includes('url(') || !node.checkVisibility?.()) continue;
    const { width, height } = node.getBoundingClientRect();
    if (width < 1 || height < 1) continue;
    const [w, h] = [Math.ceil(width), Math.ceil(height)],
      style = getComputedStyle(node),
      div = document.createElement('div');
    div.style.cssText = `width:${w}px;height:${h}px;background-image:${image};background-size:${style.backgroundSize};background-position:${style.backgroundPosition};background-repeat:${style.backgroundRepeat}`;
    const markup = new XMLSerializer().serializeToString(div),
      picture = new Image();
    picture.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`)}`;
    await picture.decode();
    const sheet = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    sheet.drawImage(picture, 0, 0);
    sheens.set(node, sheet);
  }
  const sheenAt = (node, x, y) => {
    const sheet = sheens.get(node);
    if (!sheet) return [0, 0, 0, 0];
    const r = node.getBoundingClientRect(),
      at = (v, size) => Math.min(size - 1, Math.max(0, Math.floor(v))),
      [red, green, blue, a] = sheet.getImageData(
        at(x - r.left, sheet.canvas.width),
        at(y - r.top, sheet.canvas.height),
        1,
        1,
      ).data;
    return [red, green, blue, a / 255];
  };
  /** Fonds possibles d'un texte, un par case : les calques traversés, puis la scène s'ils sont translucides. */
  const backgrounds = el => {
    const layers = [];
    let opaque = false;
    for (let node = el; node && node.nodeType === 1 && !opaque; node = node.parentElement) {
      // Un ancêtre de la scène est peint derrière elle : il ne sert jamais de fond à un îlot.
      if (node.classList.contains('stage') || node.querySelector('.stage')) break;
      const style = getComputedStyle(node),
        bg = rgba(style.backgroundColor);
      layers.push({ node, bg, filter: style.backdropFilter });
      opaque = bg[3] >= 1;
    }
    const stack = (under, x, y) =>
      layers.reduceRight(
        (color, { node, bg, filter }) =>
          over(sheenAt(node, x, y), over(bg, filter && filter !== 'none' ? filtered(color, filter) : color)),
        under,
      );
    const r = el.getBoundingClientRect(),
      cells = [];
    for (let y = Math.max(0, r.top); y < Math.min(r.bottom, innerHeight); y += CELL)
      for (let x = Math.max(0, r.left); x < Math.min(r.right, innerWidth); x += CELL)
        cells.push(stack([...sceneCtx.getImageData(x / CELL, y / CELL, 1, 1).data.slice(0, 3), 1], x, y));
    // Hors de l'écran, un fond opaque ne dépend pas de la scène : le texte reste jugé.
    if (!cells.length && opaque) cells.push(stack([255, 255, 255, 1], r.left, r.top));
    return cells;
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
  let checked = 0,
    lowest = 99;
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
    // Texte réservé aux lecteurs d'écran : un parent réduit à 1 px et rogné ne montre rien.
    let clipped = false;
    for (let node = el.parentElement; node && !clipped; node = node.parentElement)
      clipped = node.offsetWidth <= 1 && node.offsetHeight <= 1 && getComputedStyle(node).overflow === 'hidden';
    if (clipped) continue;
    const style = getComputedStyle(el);
    let opacity = 1;
    for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    const disabled = !!el.closest(':disabled, [aria-disabled="true"], [inert]');
    const fg = rgba(style.color);
    fg[3] *= opacity;
    // Hors de l'écran, sous le pli d'un panneau : le même texte est jugé quand il est visible.
    const behind = backgrounds(el);
    if (!behind.length) continue;
    const [value, bg] = behind.map(color => [ratio(over(fg, color), color), color]).sort((a, b) => a[0] - b[0])[0];
    const size = parseFloat(style.fontSize),
      bold = Number(style.fontWeight) >= 700,
      large = size >= 24 || (bold && size >= 18.66);
    checked++;
    if (!disabled) lowest = Math.min(lowest, value);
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
  return { checked, lowest: Math.round(lowest * 100) / 100, failures };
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
/** Champs, listes et boutons sans nom pour un lecteur d'écran, blocs repliés compris. */
const nameAudit = () =>
  [...document.querySelectorAll('button, select, textarea, input:not([type=hidden]), [role=slider]')]
    .filter(
      el =>
        !el.closest('.dialkit-root .dialkit-versions') &&
        ![
          el.getAttribute('aria-label'),
          ...(el.getAttribute('aria-labelledby') ?? '')
            .split(/\s+/)
            .map(id => document.getElementById(id)?.textContent),
          // Un `<label>` qui entoure aussi un `<output>` nomme cet `<output>`, pas le champ : `labels` en tient compte.
          ...[...(el.labels ?? [])].map(label => label.textContent),
          el.matches('input') ? '' : el.tagName === 'SELECT' ? '' : el.textContent,
          el.querySelector?.('img[alt]')?.alt,
          el.title,
          el.placeholder,
        ].some(name => name?.trim()),
    )
    .map(el => el.outerHTML.slice(0, 160));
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
try {
  for (const mobile of profiles()) {
    const context = await browser.newContext({
      ...(mobile ? MOBILE : DESKTOP),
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
    await page.goto(address(), { waitUntil: 'domcontentloaded' });
    await ready(page);
    const audit = async label => {
      const state = {
        mobile,
        label,
        ...(await page.evaluate(contrastAudit)),
        small: await page.evaluate(targetAudit),
        nameless: await page.evaluate(nameAudit),
      };
      await shot(page, `${out}/${mobile ? 'mobile' : 'bureau'}-${label}.png`);
      report.states.push(state);
      console.log(
        JSON.stringify({
          mobile,
          label,
          checked: state.checked,
          lowest: state.lowest,
          contrast: state.failures.length,
          small: state.small.length,
          under24: state.small.filter(s => s.under24).length,
          nameless: state.nameless.length,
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
        await goToStep(page, name);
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
      for (const [label, step] of [
        ['personnage', 'Visage'],
        ['rendu', 'Rendu'],
      ]) {
        await goToStep(page, step);
        await page.waitForTimeout(500);
        await audit(label);
      }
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
    // « Mon profil beauté » : questions, conseils, puis la carte posée sur la scène.
    await goToStep(page, 'Yeux');
    const profile = page.locator('.beauty-profile');
    const shown = await profile.waitFor({ timeout: 2500 }).then(
      () => true,
      () => false,
    );
    if (mobile && !shown) await page.locator('.tool-capsule .capsule-product').click();
    await profile.locator('summary').click();
    await profile.getByRole('radio', { name: /^Tombante/ }).check();
    await audit('profil-questions');
    await profile.getByRole('button', { name: 'Voir mes conseils' }).click();
    await profile.locator('article').first().scrollIntoViewIfNeeded();
    await audit('profil-conseils');
    await profile.getByRole('button', { name: 'Montrer où' }).click();
    await page.locator('.placement-card').waitFor();
    await page.waitForTimeout(900);
    await audit('profil-emplacement');
    await page.locator('.placement-card button').click();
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
    const nameless = [...new Set(report.states.flatMap(state => state.nameless ?? []))];
    assert.deepEqual(nameless, [], 'chaque champ a un nom');
    const focus = report.states.flatMap(state => state.focus?.missing ?? []);
    assert.deepEqual(focus, [], 'focus visible');
    // Exception documentée : la poignée de largeur (12 px) est isolée (WCAG 2.5.8, espacement) et se règle aussi au clavier.
    const under24 = report.states.flatMap(state =>
      (state.small ?? []).filter(s => s.under24 && s.element !== 'div.panel-resizer'),
    );
    assert.deepEqual(under24, [], 'cibles de 24 px au moins');
    for (const mobile of profiles()) {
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
