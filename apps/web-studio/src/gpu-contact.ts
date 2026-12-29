import * as THREE from 'three/webgpu';
import { If, float, max, select, storage, uniform, uint, vec2 } from 'three/tsl';
import { footprintInverse } from '../../../packages/domain/src/skin-width';
import { contactProfile } from '../../../packages/domain/src/brush-contact';
import { BRUSH_STENCIL, stencilCode } from '../../../packages/domain/src/brush-stencil';
import { stencilDistanceNode } from './gpu-stencil';
import { faceTarget } from '../../../packages/domain/src/face-subzones';
import { subzoneCells } from '../../../packages/paint-engine/src/contact';
import { tileResolution, type LayerTile, type PaintLayout } from '../../../packages/paint-engine/src/layout';
import type { BrushStroke, BrushSample } from '../../../packages/domain/src';

export const tileGeometryKey = (tile: LayerTile) =>
  `${tile.regionCode}|${tile.x}|${tile.y}|${tile.width}|${tile.height}|${tile.resolution ?? 0}`;

/** Shared contact kernel for deposition, erasing and all pickup passes. */
export class GPUContact {
  private enabled = uniform(0);
  private shape = uniform(0);
  private profile = uniform(new THREE.Vector4(1, 1, 1, 0)); // aspect, hardness, cos, sin
  private target = uniform(0, 'uint');
  /** brush-stencil-v1 : code du pochoir (0 = aucun) et retournement gauche ↔ droite (±1). */
  private stencil = uniform(0);
  private flip = uniform(1);
  /** brush-contact-v4 : passage de l'atlas au repère de la peau ; l'identité pour tous les autres contacts. */
  private skin = uniform(new THREE.Vector3(1, 0, 1));
  private shaped = uniform(0);
  private attribute: THREE.StorageBufferAttribute;
  private zones;
  /** `same` : contact d'un moteur compatible, dont les cellules inchangées sont reprises tuile par tuile. */
  constructor(layout: PaintLayout, mask: Uint8Array, same?: GPUContact, previousLayout?: PaintLayout) {
    let cells: Uint32Array;
    if (same && !previousLayout) {
      cells = (same.attribute.array as Uint32Array).slice();
    } else {
      cells = new Uint32Array(layout.count);
      const prevByKey = new Map<string, { source: Uint32Array; tile: LayerTile }>();
      if (same && previousLayout) {
        const prevCells = same.attribute.array as Uint32Array;
        for (const tile of previousLayout.tiles) {
          const key = tileGeometryKey(tile);
          if (!prevByKey.has(key)) prevByKey.set(key, { source: prevCells, tile });
        }
      }
      for (const tile of layout.tiles) {
        const key = tileGeometryKey(tile);
        const reused = prevByKey.get(key);
        const length = tile.width * tile.height;
        if (reused) {
          cells.set(reused.source.subarray(reused.tile.offset, reused.tile.offset + length), tile.offset);
        } else {
          cells.set(
            subzoneCells({
              resolution: tileResolution(tile, layout.size),
              x0: tile.x,
              y0: tile.y,
              width: tile.width,
              height: tile.height,
              mask: mask.subarray(tile.offset, tile.offset + length),
            }),
            tile.offset,
          );
          prevByKey.set(key, { source: cells, tile });
        }
      }
    }
    this.attribute = new THREE.StorageBufferAttribute(cells, 1);
    this.zones = storage(this.attribute, 'uint', cells.length).toReadOnly();
  }
  set(stroke: BrushStroke, stamp: BrushSample) {
    this.enabled.value = stroke.contact ? 1 : 0;
    this.stencil.value = 0;
    this.shaped.value = stamp.footprint ? 1 : 0;
    if (stamp.footprint) this.skin.value.set(...footprintInverse(stamp.footprint));
    else this.skin.value.set(1, 0, 1);
    if (!stroke.contact) return;
    if (stroke.contact.stencil) {
      this.stencil.value = stencilCode(stroke.contact.stencil);
      this.flip.value = stroke.contact.stencil.flip ? -1 : 1;
    }
    const p = contactProfile(stroke.contact);
    this.shape.value = p.shape;
    this.profile.value.set(p.aspect, p.hardness, Math.cos(stamp.angleRad), Math.sin(stamp.angleRad));
    this.target.value = faceTarget(stroke.contact.target).bits;
  }
  /** Le point est-il sous le pinceau ? `inDisk` : rond de l'atlas des contacts antérieurs, inchangé. */
  covers(dx: THREE.Node<'float'>, dy: THREE.Node<'float'>, inDisk: THREE.Node<'bool'>) {
    return select(this.shaped.greaterThan(0), this.onSkin(dx, dy).length().lessThan(1), inDisk);
  }
  private onSkin(dx: THREE.Node<'float'>, dy: THREE.Node<'float'>) {
    return vec2(dx.mul(this.skin.x).add(dy.mul(this.skin.y)), dx.mul(this.skin.y).add(dy.mul(this.skin.z)));
  }
  weight(index: THREE.Node<'uint'>, u: THREE.Node<'float'>, v: THREE.Node<'float'>, historical: THREE.Node<'float'>) {
    const square = (value: THREE.Node<'float'>) => value.mul(value);
    const weight = historical.toVar();
    If(this.enabled.greaterThan(0), () => {
      const local = select(this.shaped.greaterThan(0), this.onSkin(u, v), vec2(u, v)).toVar(),
        dx = local.x,
        dy = local.y;
      const x = dx.mul(this.profile.z).add(dy.mul(this.profile.w)).toVar();
      const y = dy.mul(this.profile.z).sub(dx.mul(this.profile.w)).toVar();
      const q = x
        .mul(x)
        .add(square(y.div(this.profile.x)))
        .toVar();
      If(this.shape.equal(1), () => {
        q.assign(square(x.div(0.9)).add(square(y.div(this.profile.x).sub(x.mul(0.35)))));
      });
      If(this.shape.equal(2), () => {
        q.assign(square(x.div(0.95)).add(square(y.sub(float(1).sub(x.mul(x)).mul(0.18)).div(this.profile.x))));
      });
      If(this.shape.equal(3), () => {
        q.assign(square(x.abs().add(y.div(this.profile.x).abs())));
      });
      If(this.shape.equal(4), () => {
        q.assign(square(y.div(0.95)).add(square(x.div(this.profile.x.mul(float(1).sub(y.mul(0.42)))))));
      });
      weight.assign(max(float(1).sub(q), 0).pow(this.profile.y));
      // brush-stencil-v1 : branche prise seulement par brush-contact-v3 ; v1/v2 gardent exactement leur poids.
      If(this.stencil.greaterThan(0.5), () => {
        const distance = stencilDistanceNode(this.stencil, dx.mul(this.flip), dy);
        const mask = float(0.5).sub(distance.div(BRUSH_STENCIL.soft)).clamp(0, 1);
        weight.assign(mask.mul(float(BRUSH_STENCIL.base).add(weight.mul(1 - BRUSH_STENCIL.base))));
      });
      If(this.target.notEqual(uint(0)).and(this.zones.element(index).bitAnd(this.target).equal(uint(0))), () => {
        weight.assign(0);
      });
    });
    return weight;
  }
  dispose() {
    this.attribute.dispose();
  }
}
