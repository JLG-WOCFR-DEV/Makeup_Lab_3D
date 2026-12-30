import * as THREE from 'three/webgpu';
import type { FaceGem } from '../../../packages/domain/src';
import type { AvatarSurface } from './avatar-surface';
import { CpuFxTextures } from './cpu-fx-textures';
import { FaceGems } from './face-gems';
import type { GPUPaintAtlas } from './gpu-paint';
import type { SparkleLight } from './makeup-sparkle';
import { MakeupFxOverlay, cpuFxInputs, gpuFxInputs } from './makeup-fx-overlay';

export type CpuFxData = { duo: Uint8Array; glow: Uint8Array; params: Uint8Array; tint: Uint8Array };
export interface FxSceneState {
  mesh: THREE.Mesh;
  surface: AvatarSurface;
  gpu: GPUPaintAtlas | null;
  sparkleLight: SparkleLight;
  /** Un calque visible porte un fini FX et la vue est celle des matières. */
  wantsFx: boolean;
  gems: readonly FaceGem[];
  /** pearl-luster-v1 ; `null` = perle d'origine. */
  pearl: THREE.Material | null;
  ultraviolet: number;
  before: boolean;
  wireframe: boolean;
  /** Sorties FX de la dernière composition CPU, et leur numéro de composition. */
  cpu: CpuFxData | null;
  cpuSerial: number;
}

/**
 * makeup-fx-v1 et face-gems-v1 (lot 30) : objets de scène de l'Atelier FX, dans un module chargé seulement quand
 * l'étude ouverte porte un fini FX ou un strass. Le studio ne garde que la décision ; sans ce module, la scène et les
 * pipelines restent ceux d'avant (0/255).
 */
export class MakeupFxScene {
  overlay: MakeupFxOverlay | null = null;
  private gems: FaceGems | null = null;
  private cpuTextures: CpuFxTextures | null = null;
  private cpuSerial = -1;
  private gemsShown: readonly FaceGem[] | null = null;
  /** Peau sur laquelle les gemmes ont été résolues : un changement de visage, d'avatar ou de repère UV les résout de nouveau. */
  private gemsSkin: THREE.Mesh | null = null;
  private gemsUvVersion = -1;
  /** Scène où le halo des éclats (makeup-fx-halo-v1) est posé pour l'éclairage du studio. */
  private haloScene: THREE.Object3D | null = null;

  sync(state: FxSceneState) {
    const { mesh, surface, gpu, gems } = state;
    this.syncCpu(state);
    if (!state.wantsFx) this.overlay?.detach();
    else {
      const fx = (this.overlay ??= new MakeupFxOverlay());
      const coordinates = surface.paintCoordinates;
      fx.attach(
        mesh,
        coordinates,
        () =>
          gpu
            ? gpuFxInputs(gpu.surfaceNodes(coordinates).fx())
            : cpuFxInputs((this.cpuTextures ??= new CpuFxTextures()), coordinates),
        surface.paintEdgeWeight,
        state.sparkleLight,
        [gpu, coordinates, surface, state.sparkleLight.shadow],
      );
      fx.ultraviolet.value = state.ultraviolet;
      fx.show(!state.before);
    }
    this.placeHalo(mesh);
    if (!gems.length) {
      if (this.gems) {
        this.gems.dispose();
        this.gems = null;
      }
      this.gemsShown = null;
      this.gemsSkin = null;
      this.gemsUvVersion = -1;
      return;
    }
    const placed = (this.gems ??= new FaceGems());
    placed.setPearl(state.pearl);
    const uvVersion = (mesh.geometry.userData.paintUVVersion as number | undefined) ?? 0;
    if (this.gemsShown !== gems || this.gemsSkin !== mesh || this.gemsUvVersion !== uvVersion) {
      // Les tailles de gemmes sont en mètres ; la tête est agrandie par sa racine, la peau a sa propre échelle.
      const metres = surface.root.getWorldScale(new THREE.Vector3()).x,
        units = mesh.getWorldScale(new THREE.Vector3()).x;
      placed.set([...gems], mesh, surface.id === 'canonical', metres / units);
      this.gemsShown = gems;
      this.gemsSkin = mesh;
      this.gemsUvVersion = uvVersion;
    } else placed.update();
    placed.show(!state.before && !state.wireframe);
  }
  /** Pose la source du halo sur la scène qui affiche la surimpression, et la retire sans surimpression. */
  private placeHalo(mesh: THREE.Object3D | null) {
    let root = mesh;
    while (root?.parent) root = root.parent;
    const scene = this.overlay?.attached && (root as THREE.Scene | null)?.isScene ? root : null;
    if (scene === this.haloScene) return;
    if (this.haloScene) delete this.haloScene.userData.makeupFxHalo;
    if (scene) scene.userData.makeupFxHalo = this.overlay!.halo;
    this.haloScene = scene;
  }
  /** Textures du repli CPU : recopiées seulement après une nouvelle composition, libérées hors FX. */
  private syncCpu(state: FxSceneState) {
    if (!state.wantsFx && !state.cpu && this.cpuTextures) {
      this.cpuTextures.dispose();
      this.cpuTextures = null;
      this.cpuSerial = state.cpuSerial;
      return;
    }
    if (state.cpuSerial === this.cpuSerial || (!state.cpu && !this.cpuTextures)) return;
    this.cpuSerial = state.cpuSerial;
    if (state.cpu) (this.cpuTextures ??= new CpuFxTextures()).update(state.cpu);
    else this.cpuTextures?.clear();
  }
  get attached() {
    return !!this.overlay?.attached;
  }
  get gemCount() {
    return this.gems?.count ?? 0;
  }
  /** Preuves : écarts (m) entre le dos des gemmes et la peau affichée, et leurs positions monde. */
  diagnostics(mesh: THREE.Mesh) {
    return {
      count: this.gems?.count ?? 0,
      /** Les gemmes sont résolues sur la peau affichée (et non sur celle d'un visage précédent). */
      onShownSkin: !!this.gems && this.gemsSkin === mesh,
      unresolved: this.gems?.unresolved ?? 0,
      gaps: this.gems?.gaps() ?? [],
      positions: (this.gems?.worldPositions() ?? []).map(point => point.toArray()),
    };
  }
  dispose() {
    this.placeHalo(null);
    this.overlay?.dispose();
    this.gems?.dispose();
    this.cpuTextures?.dispose();
  }
}
