import * as THREE from 'three/webgpu';
import type { MakeupLook } from '../../../packages/domain/src';
import { neutralFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import type { FaceShape } from './face-shape';
import { buildEyelashFibres, eyelashSource } from './eyelash-fibres';
import { eyelashSettings, eyelashSettingsKey, eyelashGeometryKey, type EyelashSettings } from './eyelash-styles';
import { setEyelashColors } from './eyelash-color';
import { bareCoating, hasMascaraFilm, type GroomCoating } from './groom-coating';
import { GroomSystem } from './groom-system';

/** Géométrie de rendu remplaçable ; matériau, journal de maquillage et sources restent indépendants. */
export class EyelashController {
  private meshes: THREE.Mesh[] = [];
  private settings = eyelashSettings();
  private shape: FaceShape | null = null;
  private profile: FaceProfile = neutralFaceProfile();
  private groom: GroomSystem | null = null;
  private look: MakeupLook | null = null;
  private before = false;
  private coating: GroomCoating = bareCoating;
  /** Les brins reconstruits doivent retrouver les morphs du rig. */
  onGeometry: ((mesh: THREE.Mesh) => void) | null = null;
  readonly initialTriangles: number;
  constructor(
    private root: THREE.Object3D,
    private face: CanonicalFace,
    private shapeFor: (meshes: THREE.Mesh[]) => FaceShape,
  ) {
    root.traverse(object => {
      if (object instanceof THREE.Mesh && eyelashSource(object)) this.meshes.push(object);
    });
    this.initialTriangles = this.triangles;
  }
  get triangles() {
    return this.meshes.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? 0) / 3, 0);
  }
  owns(mesh: THREE.Mesh) {
    return this.meshes.includes(mesh);
  }
  get surfaces(): readonly THREE.Mesh[] {
    return this.meshes;
  }
  get shapeBytes() {
    return this.shape?.bytes ?? 0;
  }
  get groomedGuides() {
    return this.groom?.changedGuides ?? 0;
  }
  dispose() {
    this.groom?.dispose();
    this.groom = null;
  }
  get fiberContactsPending() {
    return this.groom?.contactPending ?? false;
  }
  get fiberContactError() {
    return this.groom?.contactError ?? null;
  }
  get fiberContacts() {
    return this.groom?.contactReport ?? null;
  }
  setSettings(input?: EyelashSettings) {
    const settings = eyelashSettings(input);
    if (!this.meshes.length || eyelashSettingsKey(settings) === eyelashSettingsKey(this.settings)) return;
    const geometryChanged = eyelashGeometryKey(settings) !== eyelashGeometryKey(this.settings);
    if (geometryChanged) this.replaceGeometry(settings);
    this.settings = settings;
    for (const mesh of this.meshes) {
      setEyelashColors(mesh, settings);
      mesh.geometry.userData.eyelashes.settings = settings;
    }
    if (geometryChanged) {
      if (JSON.stringify(this.profile) !== JSON.stringify(neutralFaceProfile()))
        this.prepareShape().apply(this.profile);
      if (this.look) this.setGroom(this.look, this.before);
    }
  }
  private replaceGeometry(settings: EyelashSettings) {
    const geometries: THREE.BufferGeometry[] = [];
    try {
      for (const mesh of this.meshes) geometries.push(buildEyelashFibres(eyelashSource(mesh)!, undefined, settings));
    } catch (error) {
      geometries.forEach(geometry => geometry.dispose());
      throw error;
    }
    this.meshes.forEach((mesh, i) => {
      const old = mesh.geometry;
      mesh.geometry = geometries[i]!;
      old.dispose();
      (mesh.material as THREE.Material).userData.eyelashModel = mesh.geometry.userData.eyelashes.model;
      this.onGeometry?.(mesh);
    });
    this.shape = null;
    this.groom?.dispose();
    this.groom = null;
  }
  private prepareShape() {
    return (this.shape ??= this.shapeFor(this.meshes));
  }
  captureNeutralShape() {
    if (!this.meshes.length) return;
    const shape = this.prepareShape();
    shape.captureNeutral();
    return shape;
  }
  hasShape(shape: FaceShape) {
    return this.shape === shape;
  }
  async warmupShape() {
    if (this.meshes.length) await this.prepareShape().warmup();
  }
  setProfile(profile: FaceProfile) {
    if (!this.meshes.length || JSON.stringify(profile) === JSON.stringify(this.profile)) return;
    // La première édition de visage repart de la source, jamais de la géométrie brossée.
    // Évite de précalculer tous les champs de morphologie à chaque déplacement d'un curseur de cils.
    if (!this.shape && this.groom) this.replaceGeometry(this.settings);
    this.prepareShape().apply(profile);
    this.groom?.rebase();
    this.profile = structuredClone(profile);
    if (this.look) this.setGroom(this.look, this.before);
  }
  setGroom(look: MakeupLook, before: boolean) {
    this.look = look;
    this.before = before;
    if (!this.meshes.length) return;
    if (!this.groom && look.strokes.some(stroke => 'grooming' in stroke || hasMascaraFilm(stroke))) {
      this.shape?.captureNeutral();
      this.groom = new GroomSystem(this.root, this.meshes, this.face);
      this.groom.setCoating(this.coating);
    }
    this.groom?.update(look, before);
  }
  setCoating(coating: GroomCoating) {
    this.coating = coating;
    this.groom?.setCoating(coating);
  }
}
