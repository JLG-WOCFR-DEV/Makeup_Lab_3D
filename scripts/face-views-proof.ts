import * as THREE from 'three/webgpu';
import { Studio } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { isMetaHumanFace, metaHumanFaceLabel } from '../apps/web-studio/src/metahuman-faces';
import { FACE_PRESETS, FACE_PRESET_MODEL, applyFacePreset } from '../packages/domain/src/face-presets';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const check = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
export async function run() {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink'),
    withHair = params.get('hair') === 'bob';
  check(sink, 'Récepteur local de captures requis.');
  const avatar = params.get('avatar') ?? 'makeup-neutral';
  if (!isMetaHumanFace(avatar)) throw new Error('Personnage inconnu.');
  const avatarLabel = metaHumanFaceLabel(avatar),
    cranialControl = params.get('control') !== 'off';
  const studio = new Studio(
    document.querySelector<HTMLDivElement>('#stage')!,
    document.querySelector<HTMLCanvasElement>('#atlas')!,
    {
      tool: 'orbit',
      productId: 'blush-rose',
      radius: 0.03,
      pressure: 0.6,
      before: false,
      view: 'material',
      lighting: 'softbox',
      metahumanFace: avatar,
      hairStyle: withHair ? 'bob' : 'none',
      hairMotion: false,
      brows: 'natural',
      browTint: 'brown',
      skinShading: true,
      eyeShading: true,
      eyeColor: 'blue',
    },
    () => {},
  );
  const runtime = studio as unknown as {
    surface: AvatarSurface;
    renderer: THREE.WebGPURenderer;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; maxAzimuthAngle: number; update(): void };
  };
  const errors: string[] = [],
    shots: { label: string; image: HTMLImageElement; group: string }[] = [];
  const post = async (name: string, body: Blob | string) =>
    check(
      (
        await fetch(
          `http://127.0.0.1:${sink}/save?name=${avatar === 'makeup-neutral' ? '' : avatar + '-'}${withHair ? 'hair-' : ''}${name}`,
          { method: 'POST', body },
        )
      ).ok,
      'Capture non enregistrée.',
    );
  const views = [
    { id: 'face', label: 'Face', angle: 0 },
    { id: 'profil', label: 'Profil à 90°', angle: -Math.PI / 2 },
    { id: 'dos', label: 'Dos à 180°', angle: Math.PI },
  ];
  const camera = new THREE.Vector3(),
    target = new THREE.Vector3();
  const view = (angle: number) => {
    const distance = camera.distanceTo(target);
    runtime.controls.target.copy(target);
    runtime.camera.position
      .copy(target)
      .add(new THREE.Vector3(Math.sin(angle) * distance, 0, Math.cos(angle) * distance));
    runtime.controls.update();
  };
  const shot = async (name: string, label: string, group: string) => {
    document.querySelector('#status')!.textContent = label;
    studio.screenshot();
    await wait(160);
    studio.screenshot();
    await wait(160);
    const image = new Image();
    image.src = studio.screenshot();
    await image.decode();
    image.alt = label;
    const figure = document.createElement('figure'),
      caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(image, caption);
    document.querySelector('#captures')!.append(figure);
    shots.push({ label, image, group });
    await post(name + '.png', await (await fetch(image.src)).blob());
    check(!studio.diagnostics().error, studio.diagnostics().error ?? 'Erreur de rendu.');
  };
  try {
    await studio.init();
    check(studio.diagnostics().ready, studio.diagnostics().error ?? 'Studio indisponible.');
    check(studio.diagnostics().metahumanFace === avatar, 'Le personnage chargé ne correspond pas à la demande.');
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    check(runtime.controls.maxAzimuthAngle === Infinity, 'Rotation arrière bloquée.');
    for (let i = 0; i < 100 && studio.diagnostics().browLoading; i++) await wait(100);
    if (withHair) {
      await runtime.surface.setHair('bob');
      check(!!runtime.surface.visibleHair && !runtime.surface.hairError, 'Coiffure indisponible.');
    }
    const originalHair = runtime.surface.visibleHair?.root.matrix.clone();
    studio.view('front');
    const distance = runtime.camera.position.distanceTo(runtime.controls.target) * 0.95;
    target.copy(runtime.controls.target);
    target.z -= 5;
    camera.copy(target).add(new THREE.Vector3(0, 0, distance));
    const choices = FACE_PRESETS.find(category => category.id === 'face-outline')!.choices;
    for (const choice of choices) {
      studio.setFaceProfile(applyFacePreset(neutralFaceProfile(), 'face-outline', choice.id));
      if (withHair)
        check(
          runtime.surface.visibleHair!.root.matrix.equals(originalHair!) === (choice.id === 'neutral'),
          'Coiffure non ajustée pour ' + choice.id,
        );
      for (const angle of views) {
        view(angle.angle);
        await shot(
          `${angle.id}-${choice.id}`,
          choice.id === 'neutral' ? 'Origine · référence' : choice.label,
          angle.id,
        );
      }
    }
    if (cranialControl)
      for (const [value, label] of [
        [-1, 'Tête entière · largeur −100'],
        [0, 'Tête entière · origine'],
        [1, 'Tête entière · largeur +100'],
      ] as const) {
        studio.setFaceProfile(withFaceParameter(neutralFaceProfile(), 'headWidth', value));
        view(Math.PI);
        await shot('crane-' + (value + 1), label, 'crane');
      }
    for (const group of [...views.map(v => v.id), ...(cranialControl ? ['crane'] : [])]) {
      const frames = shots.filter(s => s.group === group),
        canvas = document.createElement('canvas');
      const tile = 400,
        captionHeight = 36,
        headingHeight = 52;
      canvas.width = tile * 3;
      canvas.height = headingHeight + Math.ceil(frames.length / 3) * (tile + captionHeight);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#e7e7e3';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#292b26';
      ctx.font = '23px system-ui';
      ctx.fillText(
        group === 'crane'
          ? `${avatarLabel} · largeur globale, vue de dos`
          : `${avatarLabel} · ${views.find(v => v.id === group)!.label}`,
        16,
        34,
      );
      frames.forEach((p, i) => {
        const x = (i % 3) * tile,
          y = headingHeight + Math.floor(i / 3) * (tile + captionHeight);
        ctx.drawImage(p.image, x, y + captionHeight, tile, tile);
        ctx.fillStyle = '#292b26';
        ctx.font = '18px system-ui';
        ctx.fillText(p.label, x + 12, y + 26);
      });
      await post(
        `comparatif-${group}.png`,
        await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png')),
      );
    }
    const sheet = document.createElement('canvas'),
      tile = 300,
      titleHeight = 60,
      labelsHeight = 36,
      rowLabelHeight = 32;
    sheet.width = choices.length * tile;
    sheet.height = titleHeight + labelsHeight + views.length * (tile + rowLabelHeight);
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#e7e7e3';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.fillStyle = '#292b26';
    ctx.font = 'bold 26px system-ui';
    ctx.fillText(`${avatarLabel} · Formes du visage et du crâne`, 16, 38);
    ctx.font = '20px system-ui';
    choices.forEach((choice, i) =>
      ctx.fillText(choice.id === 'neutral' ? 'Origine · référence' : choice.label, i * tile + 12, titleHeight + 26),
    );
    views.forEach((angle, row) => {
      const y = titleHeight + labelsHeight + row * (tile + rowLabelHeight);
      ctx.fillStyle = '#292b26';
      ctx.font = '18px system-ui';
      ctx.fillText(angle.label, 12, y + 23);
      shots
        .filter(s => s.group === angle.id)
        .forEach((s, col) => ctx.drawImage(s.image, col * tile, y + rowLabelHeight, tile, tile));
    });
    await post(
      'comparatif-trois-vues.png',
      await new Promise<Blob>(resolve => sheet.toBlob(blob => resolve(blob!), 'image/png')),
    );
    check(!errors.length, errors.join('\n'));
    studio.setFaceProfile(neutralFaceProfile());
    if (withHair)
      check(runtime.surface.visibleHair!.root.matrix.equals(originalHair!), 'Coiffure non restaurée au neutre.');
    const report = {
      passed: true,
      checkedAt: new Date().toISOString(),
      presetModel: FACE_PRESET_MODEL,
      avatar: studio.diagnostics().metahumanFace,
      backend: studio.diagnostics().backend,
      choices: choices.map(c => c.id),
      anglesDegrees: [0, -90, 180],
      fixedCameraDistance: camera.distanceTo(target),
      target: target.toArray(),
      lighting: 'softbox',
      hair: withHair ? 'bob' : 'none',
      hairAdjustedAndRestored: withHair,
      strokes: (await studio.captureProject()).look.strokes.length,
      captures: shots.length,
      globalWidthControl: cranialControl ? [-1, 0, 1] : [],
      errors,
    };
    check(report.strokes === 0, 'La capture doit rester sans maquillage.');
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}
