// Application réelle figée pour les essais ; aucune étude utilisateur n'est chargée.
import * as catalog from '../packages/domain/src/catalog';
import * as application from '../packages/domain/src/skin-application';
import * as presets from '../apps/web-studio/src/brush-presets';
import { FACE_MOTION, FACE_MOTION_CHANNELS, type FaceMotionChannel } from '../apps/web-studio/src/face-motion';
import { regionAt, regionClassifier } from '../packages/face-canonical/src/model';
import type { CanonicalFace } from '../packages/face-canonical/src/model';
import type { RegionMasks } from '../apps/web-studio/src/region-masks';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import type { Studio } from '../apps/web-studio/src/studio';
import type { BrushStroke, CanonicalUV, FaceRegion, MakeupLook } from '../packages/domain/src';
import type { Intersection, Material, Mesh } from 'three/webgpu';
import '../apps/web-studio/src/main';

function pinPose(lab: Studio, name: 'open' | 'closed' | 'up') {
  const pose: Partial<Record<FaceMotionChannel, number>> =
    name === 'closed'
      ? { blinkLeftOpen: 1, blinkLeftClosed: 1, blinkRightOpen: 1, blinkRightClosed: 1 }
      : name === 'up'
        ? { lookUp: FACE_MOTION.lookUp }
        : {};
  lab.pinFaceMotion(Float32Array.from(FACE_MOTION_CHANNELS, channel => pose[channel] ?? 0));
}

/** Même rayon et même masque que le pointeur. Observation hors mutation du look. */
function inspectPoint(lab: Studio, { x, y }: { x: number; y: number }) {
  const runtime = lab as unknown as {
    face: CanonicalFace;
    look: MakeupLook;
    regions: RegionMasks;
    surface: AvatarSurface;
    hit(x: number, y: number): Intersection<Mesh> | undefined;
    contactRegion?(uv: CanonicalUV): FaceRegion | null;
  };
  const hit = runtime.hit(x, y);
  if (!hit) return { surface: null, uv: null, region: null };
  const uv = runtime.surface.paintUV(hit);
  const surface =
    hit.object === runtime.surface.paintMesh
      ? 'skin'
      : ((hit.object.material as Material).userData?.makeupSurface ?? hit.object.name);
  const region =
    uv &&
    (runtime.contactRegion
      ? runtime.contactRegion(uv)
      : regionAt(runtime.face, uv, runtime.regions.version(runtime.look)));
  return { surface, uv, region };
}

function sampleRegions(lab: Studio, strokes: BrushStroke[]) {
  const runtime = lab as unknown as {
    face: CanonicalFace;
    look: MakeupLook;
    regions: RegionMasks;
    contactRegion?(uv: CanonicalUV): FaceRegion | null;
  };
  const classify =
    runtime.contactRegion?.bind(runtime) ?? regionClassifier(runtime.face, runtime.regions.version(runtime.look));
  const hits = new Set(strokes.flatMap(stroke => stroke.samples.map(sample => classify(sample.uv))));
  return [...hits].filter(Boolean);
}

Object.assign(window, {
  __lookTemplateModules: { catalog, application, presets, pinPose, inspectPoint, sampleRegions },
});
