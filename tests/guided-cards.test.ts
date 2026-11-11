import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { AvatarHair, DEFAULT_HAIR_RENDERING, HAIR_STYLES, hairRendering } from '../apps/web-studio/src/avatar-hair';

const DIRECTORY = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/';
const manifest = JSON.parse(readFileSync(DIRECTORY + 'manifest.json', 'utf8')) as { styles: Record<string, { geometry: string; triangles: number; files: Record<string, { bytes: number; sha256: string }>; rendering?: unknown }> };

describe('guided-cards-v1 : coupes à exemplaires de cartes', () => {
  it('valide le rendu déclaré par le manifeste', () => {
    expect(hairRendering(undefined)).toBe(DEFAULT_HAIR_RENDERING);
    expect(hairRendering({ cardCopies: 5, fibreScale: .5 })).toEqual({ cardCopies: 5, fibreScale: .5 });
    for (const bad of [null, {}, { cardCopies: 0, fibreScale: 1 }, { cardCopies: 2.5, fibreScale: 1 }, { cardCopies: 9, fibreScale: 1 }, { cardCopies: 2, fibreScale: 0 }, { cardCopies: 2, fibreScale: 1.2 }])
      expect(() => hairRendering(bad), JSON.stringify(bad)).toThrow('incompatible');
  });
  it.each(['long-glam-waves', 'long-curls'])('%s : entrée additive, fichier intact, rendu déclaré', id => {
    expect(HAIR_STYLES.some(style => style.id === id)).toBe(true);
    const entry = manifest.styles[id]!, bytes = readFileSync(DIRECTORY + entry.geometry);
    expect(entry.geometry).toMatch(new RegExp(`^${id}\\.[a-f0-9]{10}\\.glb$`));
    expect(bytes.byteLength).toBe(entry.files[entry.geometry]!.bytes);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.files[entry.geometry]!.sha256);
    expect(hairRendering(entry.rendering)).toEqual({ cardCopies: 5, fibreScale: .5 });
    expect(entry.triangles % 5).toBe(0);
  });
  it('les coupes historiques ne déclarent aucun rendu particulier', () => {
    for (const [id, entry] of Object.entries(manifest.styles)) if (!['long-glam-waves', 'long-curls'].includes(id)) expect(entry.rendering, id).toBeUndefined();
  });
  it("l'ombre ne dessine qu'un exemplaire, couverture multipliée, puis restaure les plages", () => {
    const geometry = new THREE.PlaneGeometry(2, 2, 5, 1); geometry.computeTangents();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()), mask = { width: 1, height: 1, red: new Uint8Array([255]) };
    const plain = new AvatarHair('bob', mesh.clone(), new THREE.Texture(), new THREE.Texture(), mask);
    const plainShadow = plain.beginShadow(); expect(plainShadow.cardWeight).toBe(1); expect(plain.shadowStride).toBe(1); plainShadow.restore();
    const hair = new AvatarHair('long-curls', mesh, new THREE.Texture(), new THREE.Texture(), mask, 0, null, { cardCopies: 5, fibreScale: .5 });
    const index = geometry.index!.count, before = { ...geometry.drawRange };
    const shadow = hair.beginShadow();
    expect(shadow.cardWeight).toBe(5); expect(geometry.drawRange.count).toBe(index / 5);
    shadow.restore(); expect(geometry.drawRange).toEqual(before);
    hair.dispose(); plain.dispose();
  });
});
