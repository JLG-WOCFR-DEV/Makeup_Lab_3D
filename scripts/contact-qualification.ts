import * as THREE from 'three/webgpu';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { CATALOG, contactLook, createStudyLook, kitFrom, setLookFlow, type BrushStroke } from '../packages/domain/src';
import { BRUSH_CONTACTS, type ContactBrush } from '../packages/domain/src/brush-contact';
import { FACE_SUBZONES } from '../packages/domain/src/face-subzones';
import { buildMask, parseCanonicalOBJ, REGION_IDS, regionGrid } from '../packages/face-canonical/src/model';
import { subzoneCells } from '../packages/paint-engine/src/contact';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';

export async function qualifyContacts(host: HTMLElement) {
  const renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  host.append(renderer.domElement);
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  const size = new URLSearchParams(location.search).get('size') === '1024' ? 1024 : 256;
  const mask = buildMask(face, size, 'p1-regions-v2'),
    zones = subzoneCells({ resolution: size, x0: 0, y0: 0, width: size, height: size, mask });
  const grids = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
    regionGrid(face, 'p1-regions-v2', region, resolution);
  const look = contactLook(setLookFlow(createStudyLook(kitFrom(CATALOG, ['fond-teint-clair', 'fard-prune'])), false));
  const add = (brush: ContactBrush, target: string, cell: number, mode: BrushStroke['mode'], angle: number) => {
    const region = REGION_IDS[mask[cell]! - 1],
      layer = look.layers.find(layer => layer.region === region)!;
    const uv = { u: ((cell % size) + 0.5) / size, v: 1 - (Math.floor(cell / size) + 0.5) / size };
    const stroke: BrushStroke = {
      id: `contact-${look.strokes.length}`,
      layerId: layer.id,
      mode,
      radiusUV: 0.06,
      load: 0.65,
      seed: 41,
      applicator: 'soft-brush',
      contact: { model: 'brush-contact-v1', brush, target },
      material: { model: 'surface-film-v1' },
      ...(mode === 'deposit' ? { transfer: { model: 'finite-brush-v1' as const, flow: 1 } } : {}),
      ...(mode === 'smudge' ? { pickup: { model: 'brush-pickup-v1' as const } } : {}),
      samples: [0, 1].map(i => ({
        uv: { u: uv.u + i * 0.012, v: uv.v },
        pressure: 0.65,
        angleRad: angle,
        tMs: i * 70,
        simulationTick: 0,
      })),
    };
    look.strokes.push(stroke);
  };
  let n = 0;
  for (const zone of FACE_SUBZONES) {
    const cells: number[] = [];
    for (let i = 0; i < zones.length; i++) if (zones[i]! & zone.bit) cells.push(i);
    if (!cells.length) throw new Error(`Zone vide : ${zone.id}`);
    add('kabuki', zone.id, cells[Math.floor(cells.length / 2)]!, 'deposit', 0.7);
    // Inspect the canonical boundaries visually, clipped by the immutable region mask.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!,
      pixels = ctx.createImageData(size, size);
    for (let i = 0; i < mask.length; i++)
      pixels.data.set(
        zones[i]! & zone.bit ? [160, 69, 96, 255] : mask[i] ? [219, 205, 190, 255] : [246, 246, 244, 255],
        i * 4,
      );
    ctx.putImageData(pixels, 0, 0);
    const figure = document.createElement('figure'),
      label = document.createElement('figcaption');
    label.textContent = zone.label;
    figure.append(canvas, label);
    document.querySelector('#zones')!.append(figure);
    n++;
  }
  const forehead = FACE_SUBZONES[0]!,
    cells: number[] = [];
  for (let i = 0; i < zones.length; i++) if (zones[i]! & forehead.bit) cells.push(i);
  const cell = cells[Math.floor(cells.length / 2)]!;
  for (const brush of Object.keys(BRUSH_CONTACTS) as ContactBrush[])
    for (const angle of [0, 0.73])
      for (const mode of ['deposit', 'erase', 'smudge'] as const) add(brush, 'forehead', cell, mode, angle);
  const cpu = new PaintAtlas(size, mask, grids),
    gpu = new GPUPaintAtlas(renderer, size, mask, look, undefined, grids);
  try {
    await gpu.warmup();
    cpu.configureSimulation(look);
    let fieldError = 0,
      toolError = 0,
      nonEmpty = 0;
    // Compare every gesture: no cancellation of an earlier mismatch by later strokes.
    for (const stroke of look.strokes) {
      const layer = look.layers.find(layer => layer.id === stroke.layerId)!,
        product = look.products.find(product => product.id === layer.productId)!;
      cpu.applyStroke(stroke, product, layer);
      gpu.apply(stroke, product);
      const expected = cpu.checkpoint(look),
        actual = await gpu.checkpoint(look);
      for (let i = 0; i < expected.material.length; i++) {
        fieldError = Math.max(fieldError, Math.abs(actual.material[i]! - expected.material[i]!));
        if (expected.material[i]! > 0) nonEmpty++;
      }
      for (let i = 0; i < expected.brush!.values.length; i++)
        toolError = Math.max(toolError, Math.abs(actual.brush!.values[i]! - expected.brush!.values[i]!));
      if (fieldError > 1e-5 || toolError > 1e-6)
        throw new Error(
          `Divergence ${stroke.contact!.brush}/${stroke.mode}/${stroke.contact!.target} : ${fieldError}, outil ${toolError}`,
        );
    }
    if (!nonEmpty) throw new Error('Aucun dépôt lors du contrôle.');
    const before = await gpu.checkpoint(look);
    gpu.replay(look);
    const replay = await gpu.checkpoint(look);
    const a = new Uint32Array(before.material.buffer),
      b = new Uint32Array(replay.material.buffer);
    let changed = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed++;
    if (changed) throw new Error(`Rejeu GPU différent : ${changed} valeurs.`);
    return {
      passed: true,
      size,
      zones: n,
      brushes: Object.keys(BRUSH_CONTACTS).length,
      strokes: look.strokes.length,
      fieldError,
      toolError,
      replayChangedValues: changed,
      input: 'Gestes synthétiques ; aucune lecture/écriture IndexedDB.',
    };
  } finally {
    gpu.dispose();
    renderer.dispose();
  }
}
