import type * as THREE from 'three/webgpu';
import { imageType, losslessImage } from './lossless-assets';

/**
 * skin-preview-v1 : au démarrage, le relief, la brillance de la peau et les dents (12 Mo sur 22) paraissent en version
 * réduite (`previews` de `lossless.v1.json`), puis la définitive prend leur place dans le même objet Texture. Matériaux,
 * shaders et réglages de lecture ne changent pas : une fois `settle()` fini, l'image est celle d'un chargement direct.
 * Les yeux n'en ont pas : la clarté moyenne de l'iris est calculée une seule fois, à partir de l'image chargée.
 */
export interface PreviewedMap {
  texture: THREE.Texture;
  url: string;
  entry: { file: string; bytes: number; sha256: string };
}
interface Job {
  map: PreviewedMap;
  arrived: boolean;
  image: Promise<ImageBitmap>;
}
const RETRIES_MS = [2000, 6000];

async function download({ url, entry }: PreviewedMap) {
  for (let turn = 0; ; turn++) {
    try {
      const twin = await losslessImage(url, entry);
      if (twin) return twin;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Texture de peau indisponible (${response.status}).`);
      return await response.arrayBuffer();
    } catch (error) {
      if (turn >= RETRIES_MS.length) throw error;
      await new Promise(resolve => setTimeout(resolve, RETRIES_MS[turn]));
    }
  }
}

export class SkinPreview {
  private jobs: Job[] = [];
  private stopped = false;
  error: string | null = null;
  constructor(private waiting: PreviewedMap[]) {}
  /** Des textures réduites sont encore à l'écran, et la définitive peut encore venir. */
  get loading() {
    return !this.stopped && !this.error && this.waiting.length + this.jobs.length > 0;
  }
  /** À appeler quand le visage n'a plus rien à télécharger : la définitive ne doit pas retarder l'affichage. */
  fetch() {
    for (const map of this.waiting) {
      const job: Job = {
        map,
        arrived: false,
        // Décodée hors du fil principal, sans prémultiplier : la brillance range un canal dans l'alpha.
        image: download(map).then(bytes => {
          job.arrived = true;
          return createImageBitmap(new Blob([bytes], { type: imageType(bytes) }), {
            premultiplyAlpha: 'none',
            colorSpaceConversion: 'none',
          });
        }),
      };
      job.image.catch(() => {});
      this.jobs.push(job);
    }
    this.waiting = [];
  }
  /** Pose ce qui est déjà téléchargé (visite suivante, réseau rapide) : la version réduite ne paraît alors jamais. */
  async settleArrived() {
    await this.place(this.jobs.filter(job => job.arrived));
  }
  /** Pose le reste, une texture par tranche. */
  async settle(pace: () => Promise<void>, placed: () => void) {
    await this.place([...this.jobs], pace, placed);
  }
  private async place(jobs: Job[], pace?: () => Promise<void>, placed?: () => void) {
    // Chacune dès qu'elle est prête ; l'envoi au GPU se fait à l'image suivante.
    let turn = Promise.resolve();
    await Promise.all(
      jobs.map(async job => {
        try {
          const image = await job.image;
          turn = turn.then(async () => {
            await pace?.();
            this.swap(job, image);
            placed?.();
          });
          await turn;
        } catch (error) {
          this.error = error instanceof Error ? error.message : String(error);
        }
      }),
    );
  }
  private swap(job: Job, image: ImageBitmap) {
    this.jobs = this.jobs.filter(entry => entry !== job);
    if (this.stopped) return image.close();
    const { texture } = job.map;
    // La texture du GPU a la taille de la version réduite : elle est rendue, puis recréée.
    texture.dispose();
    texture.image = image;
    texture.needsUpdate = true;
    // Une fois sur le GPU, l'image ne sert plus (16 Mo chacune).
    texture.onUpdate = () => {
      texture.onUpdate = null;
      image.close();
    };
  }
  dispose() {
    this.stopped = true;
    for (const job of this.jobs)
      void job.image.then(
        image => image.close(),
        () => {},
      );
    this.jobs = [];
    this.waiting = [];
  }
}
