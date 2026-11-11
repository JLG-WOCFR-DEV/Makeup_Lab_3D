import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { AvatarHair } from '../apps/web-studio/src/avatar-hair';
import { HAIR_LAYER, HAIR_SHADING, HAIR_SHADING_MODELS, HAIR_SHADING_V2, HAIR_TINTS, HairNodeMaterial, hairFresnel, isFibreModel, isHairShadingModel,
  isHairTint, melaninAbsorption } from '../apps/web-studio/src/hair-shading';

/** CPU mirror of the shader's volume albedo, for the calibration against the historical brown. */
function volumeAlbedo(eumelanin: number, pheomelanin: number) {
  const f0 = hairFresnel(1), { gain, grey } = HAIR_SHADING.volume;
  return melaninAbsorption(eumelanin, pheomelanin).map(sigma => {
    const forward = Math.exp(-sigma * HAIR_SHADING.meanChord) * (1 - f0) ** 2;
    return gain * forward * forward + grey;
  }) as [number, number, number];
}

describe('hair-shading-v1 : fibre et mélanine', () => {
  it('fige les spectres d’absorption publiés et l’indice de la kératine', () => {
    expect(HAIR_SHADING.eumelaninSigma).toEqual([.419, .697, 1.37]);
    expect(HAIR_SHADING.pheomelaninSigma).toEqual([.187, .4, 1.05]);
    expect(HAIR_SHADING.ior).toBe(1.55);
    expect(hairFresnel(1)).toBeCloseTo(.0465, 3);
    expect(hairFresnel(0)).toBe(1);
  });
  it('absorbe davantage le bleu que le rouge, l’eumélanine plus que la phéomélanine', () => {
    const [r, g, b] = melaninAbsorption(1, 0);
    expect(r).toBeLessThan(g); expect(g).toBeLessThan(b);
    const red = melaninAbsorption(0, 1);
    // Pheomelanin spares red relative to blue more than eumelanin does: red hair.
    expect(red[0] / red[2]).toBeLessThan(r / b);
  });
  it('retrouve la teinte du brun historique par défaut', () => {
    const legacy = new THREE.Color('#493025');
    const [r, g, b] = volumeAlbedo(HAIR_TINTS[0].eumelanin, HAIR_TINTS[0].pheomelanin);
    expect(g / r).toBeCloseTo(legacy.g / legacy.r, 1);
    expect(b / r).toBeCloseTo(legacy.b / legacy.r, 1);
    expect(r).toBeGreaterThan(legacy.r * .6); expect(r).toBeLessThan(legacy.r * 1.2);
  });
  it('ordonne les teintes du noir au blond', () => {
    const luminance = (id: string) => { const tint = HAIR_TINTS.find(t => t.id === id)!; const [r, g, b] = volumeAlbedo(tint.eumelanin, tint.pheomelanin); return .2126 * r + .7152 * g + .0722 * b; };
    expect(luminance('black')).toBeLessThan(luminance('brown'));
    expect(luminance('brown')).toBeLessThan(luminance('chestnut'));
    expect(luminance('chestnut')).toBeLessThan(luminance('blond'));
  });
  it('valide les identifiants de réglage', () => {
    expect(HAIR_SHADING_MODELS).toEqual(['hair-shading-v16', 'hair-shading-v15', 'hair-shading-v14', 'hair-shading-v13', 'hair-shading-v12', 'hair-shading-v11', 'hair-shading-v10', 'hair-shading-v9', 'hair-shading-v8', 'hair-shading-v7', 'hair-shading-v6', 'hair-shading-v5', 'hair-shading-v4', 'hair-shading-v3', 'hair-shading-v2', 'hair-shading-v1', 'epic-hair-cards-v1']);
    expect(isHairShadingModel('hair-shading-v1')).toBe(true); expect(isHairShadingModel('hair-shading-v2')).toBe(true);
    expect(isHairShadingModel('v2')).toBe(false);
    expect(HAIR_SHADING_MODELS.filter(isFibreModel)).toEqual(['hair-shading-v16', 'hair-shading-v15', 'hair-shading-v14', 'hair-shading-v13', 'hair-shading-v12', 'hair-shading-v11', 'hair-shading-v10', 'hair-shading-v9', 'hair-shading-v8', 'hair-shading-v7', 'hair-shading-v6', 'hair-shading-v5', 'hair-shading-v4', 'hair-shading-v3', 'hair-shading-v2', 'hair-shading-v1']);
    expect(isHairTint('auburn')).toBe(true); expect(isHairTint('green')).toBe(false);
  });
  it('hair-shading-v2 ne change que la silhouette : constantes de v1 intactes', () => {
    expect(HAIR_SHADING.model).toBe('hair-shading-v1');
    expect(HAIR_SHADING.coverage).toEqual({ edge: .12, dither: .22, discard: .03 });
    expect(HAIR_SHADING_V2).toEqual({ model: 'hair-shading-v2', coverage: { edge: .5, sharpen: [.6, 1.4], ramp: .35 } });
  });
  it('garde des couches d’opacité croissantes', () => {
    const layers = HAIR_SHADING.deepShadow.layers;
    for (let i = 1; i < layers.length; i++) expect(layers[i]!).toBeGreaterThan(layers[i - 1]!);
  });
});

describe('hair-shading-v1/v2 : branchement des cartes', () => {
  it('bascule entre fibres et cartes historiques sans toucher la géométrie ni le picking', () => {
    const mask = { width: 2, height: 2, red: new Uint8Array([0, 255, 255, 0]) };
    const geometry = new THREE.PlaneGeometry(2, 2); geometry.computeTangents();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const hair = new AvatarHair('bob', mesh, new THREE.Texture(), new THREE.Texture(), mask);
    hair.root.updateMatrixWorld(true);
    const positions = Float32Array.from(geometry.getAttribute('position').array);
    const ray = (x: number, y: number) => new THREE.Raycaster(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1)).intersectObject(hair.root, true);
    // hair-shading-v2 by default: fibre material, deep opacity layer, no binary cast into the shadow map.
    expect(mesh.material).toBeInstanceOf(HairNodeMaterial);
    expect(mesh.layers.isEnabled(HAIR_LAYER)).toBe(true); expect(mesh.layers.isEnabled(0)).toBe(true);
    expect(mesh.castShadow).toBe(false); expect(mesh.receiveShadow).toBe(true);
    expect((mesh.material as unknown as HairNodeMaterial).alphaToCoverage).toBe(true);
    const fibreHits = [ray(-.5, -.5).length, ray(.5, -.5).length];
    hair.setShading('epic-hair-cards-v1');
    expect(mesh.material).not.toBeInstanceOf(HairNodeMaterial);
    expect(mesh.castShadow).toBe(true);
    expect([ray(-.5, -.5).length, ray(.5, -.5).length]).toEqual(fibreHits);
    hair.setShading('hair-shading-v1');
    expect(mesh.material).toBeInstanceOf(HairNodeMaterial); expect(mesh.castShadow).toBe(false);
    // v1 and v2 share one material: a uniform switches the silhouette, nothing recompiles.
    const fibre = mesh.material;
    hair.setShading('hair-shading-v2');
    expect(mesh.material).toBe(fibre); expect(mesh.castShadow).toBe(false);
    expect(Array.from(geometry.getAttribute('position').array)).toEqual(Array.from(positions));
    expect(fibreHits[0]).toBe(0); expect(fibreHits[1]).toBeGreaterThan(0);
    expect(hair.coverage).toBeInstanceOf(THREE.Texture);
    hair.dispose();
  });
});

describe('hair-tint-gradient-v1 (hair-shading-v16)', () => {
  it('ajoute deux teintes à dégradé sans changer les six historiques', async () => {
    const { HAIR_TINTS_V1, HAIR_TINTS_V10, HAIR_TINT_GRADIENTS } = await import('../apps/web-studio/src/hair-shading');
    expect(HAIR_TINTS_V1.map(t => t.id)).toEqual(['brown', 'black', 'chestnut', 'auburn', 'blond', 'beige-blond']);
    expect(HAIR_TINTS.slice(0, 6)).toEqual(HAIR_TINTS_V1);
    for (const id of Object.keys(HAIR_TINT_GRADIENTS.tints)) { expect(isHairTint(id)).toBe(true); expect(HAIR_TINTS_V10[id as 'copper']).toBeDefined(); }
    const luminance = ([r, g, b]: number[]) => .2126 * Math.exp(-r!) + .7152 * Math.exp(-g!) + .0722 * Math.exp(-b!);
    // Le blond ombré s'éclaircit vers les pointes ; le roux garde plus de rouge que de vert aux pointes.
    const { tip } = HAIR_TINT_GRADIENTS.tints['ombre-blond'], root = HAIR_TINTS_V10['ombre-blond'];
    expect(luminance(melaninAbsorption(tip.eumelanin, tip.pheomelanin))).toBeGreaterThan(luminance(melaninAbsorption(root.eumelanin, root.pheomelanin)));
    const copper = HAIR_TINT_GRADIENTS.tints.copper, [r, g] = melaninAbsorption(copper.tip.eumelanin, copper.tip.pheomelanin).map((sigma, i) => Math.exp(-(sigma + copper.extra[i]!)));
    expect(r!).toBeGreaterThan(g! * 1.4);
  });
  it('v16 seul rend le dégradé ; les racines des teintes à dégradé convertissent HAIR_TINTS_V10 en unités Blender', async () => {
    const { HAIR_TINTS_V10, HAIR_SHADING_MODELS, hasTintGradient, melaninAbsorption } = await import('../apps/web-studio/src/hair-shading');
    const { HAIR_TINTS_V13, hairColorAbsorption, hairColorSettings } = await import('../apps/web-studio/src/hair-color');
    expect(HAIR_SHADING_MODELS.filter(hasTintGradient)).toEqual(['hair-shading-v16']);
    for (const id of ['ombre-blond', 'copper'] as const) {
      const v10 = HAIR_TINTS_V10[id], pbrt = melaninAbsorption(v10.eumelanin, v10.pheomelanin);
      const blender = hairColorAbsorption(hairColorSettings({ tint: id, ...HAIR_TINTS_V13[id] }, id));
      const sigma = [0, 1, 2].map(i => blender.eumelanin[i]! + blender.pheomelanin[i]!);
      sigma.forEach((value, i) => expect(Math.abs(value / pbrt[i]! - 1)).toBeLessThan(.03));
    }
  });
});
