import * as THREE from 'three/webgpu';
import { HAIR_DIRECTORY, wearHairstyle, wornHairstyle, type AvatarHair } from './avatar-hair';
import type { AvatarSurface } from './avatar-surface';
import type { FaceHairFit } from './face-hair-fit';
import { HEAD_CENTRE, profileSample } from './hair-scalp-geometry';
import type { HairSkullSurface } from './hair-skull-fit';
import { loadStrandSet } from './hair-strands';
import {
  SalonGroom,
  SALON_DEFAULTS,
  type SalonCurlParams,
  type SalonLengthParams,
  type SalonPreset,
  type SalonSettings,
  type SalonZone,
} from './hair-salon';
import { SkinField, measureSkin, shirtThickness } from './hair-salon-skin';
import { DRAFT_ID, hairstylesChanged, listHairstyles, loadHairstyle, saveHairstyle } from './hair-salon-store';

/**
 * Salon de coiffure (hair-salon-v1) : le pointeur coiffe la coupe affichée. Outil de l'étape Cheveux, chargé à la
 * demande, hors look et hors projet. Comme la sphère de test, ses écouteurs passent avant ceux du studio : un appui sur la
 * tête coiffe, un appui à côté ou au bouton droit tourne la vue.
 */
export interface SalonHost {
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  surface: AvatarSurface;
  controls?: { target: THREE.Vector3; update: () => void };
  poseHead?: (yaw: number, pitch?: number) => void;
  restHead?: () => void;
  /** Rotation temporaire (Espace) ou studio occupé : le salon laisse passer l'appui. */
  idle: () => boolean;
  render: () => void;
}
export type SalonMotionPreview = 'shake' | 'orbit';
export interface SalonState {
  canUndo: boolean;
  canRedo: boolean;
  /** Longueur médiane de la zone choisie, en mètres. */
  length: number;
  edited: boolean;
  /** Essai de mouvement ou de rotation en cours dans le salon. */
  preview: SalonMotionPreview | null;
  /** Échec d'enregistrement du travail en cours. */
  warning: string | null;
}
type Vector = [number, number, number];
interface Sample {
  x: number;
  y: number;
  time: number;
}

const HOLD: ReadonlySet<SalonSettings['tool']> = new Set([
  'grow',
  'curl',
  'straighten',
  'volume',
  'flatten',
  'clump',
  'restore',
]);

/** Peau du visage ouvert, ramenée sur la tête neutre où les mèches sont coiffées. */
function salonSkin(surface: HairSkullSurface, frame: THREE.Matrix4, fit: FaceHairFit | null) {
  const skin = surface.neutralSkin.clone().applyMatrix4(frame.clone().invert()),
    positions = skin.getAttribute('position').array as Float32Array,
    p = new THREE.Vector3(),
    d = new THREE.Vector3();
  if (fit)
    for (let i = 0; i < positions.length; i += 3) {
      p.fromArray(positions, i);
      d.subVectors(p, HEAD_CENTRE).normalize();
      p.addScaledVector(d, -profileSample(fit.radialOffsetMetres, p)).toArray(positions, i);
    }
  const field = new SkinField(measureSkin(positions, skin.getIndex()!.array, shirtThickness));
  skin.dispose();
  return field;
}

function ring() {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(0.955, 1, 72),
    new THREE.MeshBasicNodeMaterial({
      color: 0xffffff,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  mesh.name = 'hair-salon-cursor';
  mesh.renderOrder = 10;
  mesh.visible = false;
  mesh.raycast = () => {};
  mesh.userData.skipAOPrepass = true;
  return mesh;
}

export class HairSalonSession {
  settings: SalonSettings = { ...SALON_DEFAULTS };
  /** Rayon du pinceau, en mètres. */
  radius = 0.022;
  /** « Tourner la vue » : le salon laisse passer tous les appuis. */
  paused = false;
  line = { height: 1.53, slope: 0 };
  state: SalonState;
  onChange: ((state: SalonState) => void) | null = null;
  /** La coupe affichée a changé sous le salon. */
  onLost: (() => void) | null = null;
  readonly style: AvatarHair['style'];
  readonly stats = { dabs: 0, dabMs: 0, touched: 0, endMs: 0 };
  private edited = false;
  private readonly cursor = ring();
  private readonly twin = ring();
  private readonly level: THREE.Mesh;
  private readonly scope = new AbortController();
  private readonly raycaster = new THREE.Raycaster();
  private readonly inverse = new THREE.Matrix4();
  private pointer: number | null = null;
  private queue: Sample[] = [];
  private hover: Sample | null = null;
  private last: { at: Vector; plane: number; time: number } | null = null;
  private touched = new Set<number>();
  private saving: ReturnType<typeof setTimeout> | null = null;
  private saved: Promise<void> = Promise.resolve();
  private motion: {
    kind: SalonMotionPreview;
    startedAt: number | null;
    durationMs: number;
    orbitOffset?: THREE.Vector3;
  } | null = null;
  private closed = false;

  constructor(
    private readonly host: SalonHost,
    private readonly hair: AvatarHair,
    readonly groom: SalonGroom,
  ) {
    this.style = hair.style;
    this.edited = !!wornHairstyle(hair.style);
    this.state = this.read(null);
    this.level = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.0011, 6, 120),
      new THREE.MeshBasicNodeMaterial({
        color: 0xffd9a0,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    this.level.name = 'hair-salon-line';
    this.level.visible = false;
    this.level.raycast = () => {};
    this.level.userData.skipAOPrepass = true;
    hair.root.add(this.level);
    host.scene.add(this.cursor, this.twin);
    const options = { capture: true, signal: this.scope.signal };
    host.canvas.addEventListener('pointerdown', this.down, options);
    host.canvas.addEventListener('pointermove', this.move, options);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      host.canvas.addEventListener(type, this.up, options);
    host.canvas.addEventListener(
      'pointerleave',
      () => {
        if (this.pointer === null) this.point(null);
      },
      options,
    );
    // Coiffer se fait sur la coupe au repos : ni balancement, ni écart autour des bijoux.
    hair.strandMotion?.hold(true);
    // Les points du salon sont régulièrement espacés : l'affichage prend les mêmes.
    hair.tailor(groom.set);
    host.render();
  }

  /** Vrai pendant l'essai « Secouer » : laisse temporairement la physique des mèches jouer. */
  get previewing() {
    return this.motion?.kind === 'shake';
  }
  private read(warning: string | null): SalonState {
    const { groom } = this;
    return {
      canUndo: groom.canUndo,
      canRedo: groom.canRedo,
      length: groom.medianLength(this.settings.zone),
      edited: this.edited,
      preview: this.motion?.kind ?? null,
      warning,
    };
  }
  private emit(warning = this.state.warning) {
    this.state = this.read(warning);
    this.onChange?.(this.state);
  }

  // Réglages -----------------------------------------------------------------------------------------------------------

  change(settings: Partial<SalonSettings>) {
    this.settings = { ...this.settings, ...settings };
    if (this.groom.prepare(this.settings)) this.show();
    this.emit();
    this.host.render();
  }
  setRadius(metres: number) {
    this.radius = THREE.MathUtils.clamp(metres, 0.006, 0.06);
    this.host.render();
  }
  /** Trait de coupe montré autour de la tête ; null le range. */
  setLine(line: { height: number; slope: number } | null) {
    this.level.visible = !!line;
    if (line) {
      this.line = line;
      this.level.position.set(HEAD_CENTRE.x, line.height, HEAD_CENTRE.z);
      this.level.rotation.set(Math.PI / 2 + Math.atan(line.slope), 0, 0);
    }
    this.host.render();
  }

  // Actions d'ensemble -------------------------------------------------------------------------------------------------

  private action(run: () => ArrayLike<number>) {
    this.stopMotion();
    this.finish();
    const { groom } = this;
    groom.begin();
    const changed = run();
    groom.end();
    if (changed.length) this.settle(changed);
    return changed.length;
  }
  whole() {
    return this.action(() => this.groom.whole(this.settings));
  }
  preset(id: SalonPreset) {
    return this.action(() => this.groom.preset(id));
  }
  cut(zone: SalonZone = this.settings.zone) {
    return this.action(() => this.groom.cutLine(this.line.height, this.line.slope, zone));
  }
  /** hair-salon-parametric-v1 : règle la longueur cible d'une zone en un seul geste annulable. */
  applyLength(params: SalonLengthParams, zone: SalonZone = this.settings.zone) {
    return this.action(() => this.groom.setZoneLength(zone, params));
  }
  /** hair-salon-parametric-v1 : applique ondulations ou boucles paramétriques en un seul geste annulable. */
  applyCurls(params: SalonCurlParams, zone: SalonZone = this.settings.zone) {
    this.stopMotion();
    this.finish();
    if (params.curl > 0.01 && this.groom.prepare({ tool: 'curl', zone })) this.show();
    return this.action(() => this.groom.shapeZoneCurls(zone, params));
  }
  /** hair-salon-parametric-v1 : aperçu rapide (secouer « Non » ou tour 360°), annulable au clic ou à la fermeture. */
  testMotion(kind: SalonMotionPreview | null) {
    if (this.closed) return;
    if (!kind || this.motion?.kind === kind) {
      this.stopMotion();
      return;
    }
    this.stopMotion();
    this.finish();
    this.point(null);
    if (kind === 'shake') {
      this.hair.strandMotion?.hold(false);
      this.motion = { kind: 'shake', startedAt: null, durationMs: 1650 };
    } else {
      const target = this.host.controls?.target ?? HEAD_CENTRE;
      this.motion = {
        kind: 'orbit',
        startedAt: null,
        durationMs: 2400,
        orbitOffset: this.host.camera.position.clone().sub(target),
      };
    }
    this.emit();
    this.host.render();
  }
  stopMotion() {
    const active = this.motion;
    if (!active) return;
    this.motion = null;
    if (active.kind === 'shake') {
      this.host.restHead?.();
      this.hair.strandMotion?.hold(true);
      this.host.surface.resetHairMotion();
    }
    this.emit();
    this.host.render();
  }
  undo() {
    this.stopMotion();
    this.finish();
    const changed = this.groom.undo();
    if (changed) this.settle(changed);
  }
  redo() {
    this.stopMotion();
    this.finish();
    const changed = this.groom.redo();
    if (changed) this.settle(changed);
  }
  private show(strands?: ArrayLike<number>) {
    const { groom, hair } = this;
    hair.tailor(groom.set, groom.rebuilt ? undefined : strands);
    groom.rebuilt = false;
    this.host.render();
  }
  /** Fin d'un geste : affichage complet, mesures du cuir chevelu et du volume, brouillon. */
  private settle(strands: ArrayLike<number>) {
    const started = performance.now();
    this.show(strands);
    this.host.surface.hairTailored();
    this.edited = true;
    this.stats.endMs = performance.now() - started;
    this.emit();
    if (this.saving) clearTimeout(this.saving);
    this.saving = setTimeout(() => void this.draft(), 1200);
  }

  // Pointeur -----------------------------------------------------------------------------------------------------------

  private ray(x: number, y: number) {
    const rect = this.host.canvas.getBoundingClientRect(),
      { raycaster, hair } = this;
    raycaster.setFromCamera(
      new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2),
      this.host.camera,
    );
    hair.root.updateWorldMatrix(true, false);
    const ray = raycaster.ray.clone().applyMatrix4(this.inverse.copy(hair.root.matrixWorld).invert());
    return {
      origin: ray.origin.toArray() as Vector,
      direction: ray.direction.toArray() as Vector,
    };
  }
  /** Cheveux ou peau sous le pointeur, repère des mèches : `shown` où dessiner, `at` où coiffer. */
  private pick(x: number, y: number) {
    const tailoring = this.hair.tailoring;
    if (!tailoring) return null;
    const { origin, direction } = this.ray(x, y),
      shown = tailoring.strands.set.points,
      hit = this.groom.pick(origin, direction, shown);
    if (!hit) return null;
    const at = hit.at.slice() as Vector;
    if (hit.index >= 0)
      for (let c = 0; c < 3; c++) at[c] = at[c]! + this.groom.points[hit.index + c]! - shown[hit.index + c]!;
    return { at, shown: hit.at, direction, distance: hit.distance };
  }
  private point(shown: Vector | null) {
    const { cursor, twin, hair, host } = this,
      was = cursor.visible;
    cursor.visible = !!shown;
    twin.visible = !!shown && this.settings.mirror;
    if (shown) {
      const place = (mesh: THREE.Mesh, x: number) => {
        hair.root.localToWorld(mesh.position.set(x, shown[1], shown[2]));
        mesh.quaternion.copy(host.camera.quaternion);
        mesh.scale.setScalar(this.radius * hair.root.matrixWorld.getMaxScaleOnAxis());
      };
      place(cursor, shown[0]);
      place(twin, 2 * HEAD_CENTRE.x - shown[0]);
      (twin.material as THREE.MeshBasicNodeMaterial).opacity = 0.35;
    }
    if (shown || was) host.render();
  }
  private readonly down = (event: PointerEvent) => {
    if (this.motion) this.stopMotion();
    if (event.button !== 0 || !event.isPrimary || this.pointer !== null || this.paused || !this.host.idle()) return;
    const hit = this.pick(event.clientX, event.clientY);
    if (!hit) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    this.pointer = event.pointerId;
    try {
      this.host.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* Pointeur synthétique d'un banc. */
    }
    this.groom.begin();
    this.touched.clear();
    this.last = { at: hit.at, plane: hit.distance, time: event.timeStamp };
    this.queue = [{ x: event.clientX, y: event.clientY, time: event.timeStamp }];
    this.host.render();
  };
  private readonly move = (event: PointerEvent) => {
    if (this.pointer === null) {
      if (!this.paused && event.pointerType === 'mouse' && event.buttons === 0)
        this.hover = {
          x: event.clientX,
          y: event.clientY,
          time: event.timeStamp,
        };
      else this.point(null);
      this.host.render();
      return;
    }
    if (event.pointerId !== this.pointer) return;
    event.stopImmediatePropagation();
    this.queue.push({
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
    });
    this.host.render();
  };
  private readonly up = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    event.stopImmediatePropagation();
    if (event.type === 'pointerup')
      this.queue.push({
        x: event.clientX,
        y: event.clientY,
        time: event.timeStamp,
      });
    this.finish();
  };
  private finish() {
    if (this.pointer === null) return;
    const pointer = this.pointer;
    this.work(true);
    this.pointer = null;
    this.last = null;
    this.queue = [];
    if (this.host.canvas.hasPointerCapture(pointer)) this.host.canvas.releasePointerCapture(pointer);
    this.groom.end();
    if (this.touched.size) this.settle([...this.touched]);
    this.touched.clear();
  }
  /** Une fois par image, avant le rendu : tous les contacts reçus depuis la précédente. */
  frame(time: number) {
    if (this.closed) return;
    if (this.host.surface.visibleHair !== this.hair || !this.hair.tailoring) {
      this.onLost?.();
      return;
    }
    if (this.motion) {
      const m = this.motion;
      if (m.startedAt === null) m.startedAt = time;
      const t = THREE.MathUtils.clamp((time - m.startedAt) / m.durationMs, 0, 1);
      if (m.kind === 'shake') {
        const yaw = Math.sin(t * Math.PI * 4) * (1 - t) * 0.42;
        this.host.poseHead?.(yaw, 0);
      } else if (m.orbitOffset) {
        const target = this.host.controls?.target ?? HEAD_CENTRE,
          angle = (0.5 - 0.5 * Math.cos(Math.PI * t)) * Math.PI * 2,
          rotated = m.orbitOffset.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle);
        this.host.camera.position.copy(target).add(rotated);
        this.host.controls?.update();
      }
      if (t >= 1) this.stopMotion();
      else this.host.render();
      return;
    }
    if (this.pointer !== null) {
      // Un outil chaud agit aussi sans bouger.
      const last = this.last,
        rest = this.stationary;
      if (last && rest && !this.queue.length && HOLD.has(this.settings.tool))
        this.queue.push({ ...rest, time: Math.max(time, last.time) });
      this.work(false);
      if (HOLD.has(this.settings.tool)) this.host.render();
    } else if (this.hover) {
      const { x, y } = this.hover;
      this.hover = null;
      this.point(this.pick(x, y)?.shown ?? null);
    }
  }
  private stationary: { x: number; y: number } | null = null;
  private work(final: boolean) {
    const { queue, last, groom, settings } = this;
    if (!last || !queue.length) return;
    const started = performance.now(),
      sample = queue.at(-1)!;
    this.queue = [];
    this.stationary = { x: sample.x, y: sample.y };
    const seconds = THREE.MathUtils.clamp((sample.time - last.time) / 1000, final ? 0 : 0.004, 0.05),
      // Le peigne tire dans le plan où il a saisi la mèche ; les autres outils suivent la surface.
      dragging = settings.tool === 'comb',
      hit = dragging ? null : this.pick(sample.x, sample.y),
      { origin, direction } = this.ray(sample.x, sample.y);
    if (hit) last.plane = hit.distance;
    const at = hit?.at ?? (origin.map((v, c) => v + direction[c]! * last.plane) as Vector),
      move = at.map((v, c) => v - last.at[c]!) as Vector,
      length = Math.hypot(...move),
      // D'une surface à une autre (de l'épaule à la joue), le pinceau saute au lieu de tracer entre les deux.
      jump = !dragging && length > this.radius * 6,
      steps = jump ? 1 : Math.max(1, Math.min(8, Math.ceil(length / (this.radius * (dragging ? 0.35 : 0.5))))),
      changed = new Set<number>();
    for (let k = 1; k <= steps; k++) {
      const share = k / steps,
        middle = (jump ? at : at.map((v, c) => last.at[c]! + (v - last.at[c]!) * share)) as Vector;
      for (const s of groom.dab(
        {
          at: middle,
          radius: this.radius,
          view: direction,
          move: move.map(v => v / steps) as Vector,
          seconds: seconds / steps,
        },
        settings,
      ))
        changed.add(s);
    }
    this.last = { at, plane: last.plane, time: sample.time };
    for (const s of changed) this.touched.add(s);
    if (changed.size) this.show([...changed]);
    this.point(hit?.shown ?? at);
    this.stats.dabs += steps;
    this.stats.touched = changed.size;
    this.stats.dabMs = performance.now() - started;
  }

  // Enregistrement -----------------------------------------------------------------------------------------------------

  private write(id: string, name: string) {
    const thumbnail = drawHairstyle(this.groom);
    this.saved = this.saved
      .catch(() => {})
      .then(() => saveHairstyle({ id, name, base: this.style, thumbnail }, this.groom.set))
      .then(() => {
        wearHairstyle(this.style, id);
        hairstylesChanged();
      });
    return this.saved;
  }
  private async draft() {
    this.saving = null;
    try {
      await this.write(DRAFT_ID, 'Travail en cours');
      if (this.state.warning) this.emit(null);
    } catch (error) {
      this.emit(error instanceof Error ? error.message : String(error));
    }
  }
  async save(name: string) {
    this.finish();
    if (this.saving) clearTimeout(this.saving);
    this.saving = null;
    // Même nom et même coupe : la coiffure enregistrée est mise à jour.
    const known = (await listHairstyles()).find(
      style => style.id !== DRAFT_ID && style.name === name && style.base === this.style,
    );
    await this.write(known?.id ?? `style-${Date.now().toString(36)}`, name);
  }
  /** Exporte la coiffure en fichier `.mlhair` (coupes dessinées uniquement ; bloque les coupes Epic). */
  async exportFile(name: string) {
    this.finish();
    const { encodeHairstyleFile, downloadHairstyleFile } = await import('./hair-salon-file'),
      thumbnail = drawHairstyle(this.groom),
      packed = encodeHairstyleFile({ name, base: this.style, savedAt: Date.now(), thumbnail }, this.groom.set);
    downloadHairstyleFile(name, packed);
  }
  /** Range l'outil ; la coiffure reste sur la tête, ou la coupe livrée revient si rien n'a changé. */
  async close() {
    if (this.closed) return;
    this.stopMotion();
    this.finish();
    this.closed = true;
    this.scope.abort();
    this.hair.root.remove(this.level);
    for (const mesh of [this.cursor, this.twin, this.level]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.host.render();
    if (this.saving) {
      clearTimeout(this.saving);
      await this.draft();
    }
    this.hair.strandMotion?.hold(false);
    const { surface } = this.host;
    if (!this.edited && surface.visibleHair === this.hair) await surface.reloadStrands();
  }
  /** Oublie le salon : la coupe livrée revient. */
  async revert() {
    this.edited = false;
    if (this.saving) clearTimeout(this.saving);
    this.saving = null;
    await this.saved.catch(() => {});
    wearHairstyle(this.style, null);
    hairstylesChanged();
    await this.close();
  }
}

/** Dessin rapide de la coiffure, de trois quarts : une vignette sans passer par le rendu. */
export function drawHairstyle({ points, starts, count }: SalonGroom) {
  const canvas = document.createElement('canvas'),
    size = 96;
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const turn = 0.55,
    c = Math.cos(turn),
    s = Math.sin(turn),
    scale = 300,
    put = (i: number): Vector => {
      const x = points[i * 3]!,
        z = points[i * 3 + 2]! - HEAD_CENTRE.z;
      return [size / 2 + (x * c - z * s) * -scale, (1.735 - points[i * 3 + 1]!) * scale + 4, x * s + z * c];
    },
    strands: { depth: number; line: Vector[] }[] = [];
  for (let k = 0; k < count; k += 7) {
    const line: Vector[] = [];
    for (let i = starts[k]!; i < starts[k + 1]!; i += 2) line.push(put(i));
    line.push(put(starts[k + 1]! - 1));
    strands.push({
      depth: line.reduce((sum, p) => sum + p[2], 0) / line.length,
      line,
    });
  }
  strands.sort((a, b) => a.depth - b.depth);
  const head = () => {
    context.fillStyle = '#cfc8c2';
    context.beginPath();
    context.ellipse(size / 2, 38, 21, 31, 0, 0, Math.PI * 2);
    context.fill();
    context.fillRect(size / 2 - 9, 60, 18, 30);
  };
  let drawn = false;
  context.lineWidth = 0.8;
  for (const { depth, line } of strands) {
    if (!drawn && depth > 0) {
      head();
      drawn = true;
    }
    context.strokeStyle = `hsl(26 ${30 + ((line.length * 7) % 12)}% ${18 + Math.max(0, depth) * 150}%)`;
    context.beginPath();
    line.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
    context.stroke();
  }
  return canvas.toDataURL('image/webp', 0.8);
}

export async function openHairSalon(host: SalonHost): Promise<HairSalonSession> {
  const { surface } = host;
  await surface.scalpPending;
  const hair = surface.visibleHair;
  if (!hair) throw new Error('Choisissez d’abord une coupe : le salon coiffe des mèches.');
  const worn = wornHairstyle(hair.style),
    source = (worn && (await loadHairstyle(worn))) || (await loadStrandSet(hair.style, `${HAIR_DIRECTORY}strands/`));
  if (!source)
    throw new Error('Cette coupe n’existe qu’en cartes. Choisissez-en une autre pour la coiffer mèche par mèche.');
  if (!hair.tailoring) {
    // Coupe affichée en cartes : passer aux mèches le temps du salon.
    hair.tailored = true;
    await hair.loadStrands();
    hair.tailored = true;
    hair.useStrands(surface.hairRender);
  }
  const tailoring = hair.tailoring;
  if (!tailoring || surface.visibleHair !== hair)
    throw new Error('Les mèches de cette coupe n’ont pas pu être chargées.');
  const { frame, fit } = tailoring;
  return new HairSalonSession(host, hair, new SalonGroom(source, salonSkin(frame.surface, frame.matrix, fit)));
}
