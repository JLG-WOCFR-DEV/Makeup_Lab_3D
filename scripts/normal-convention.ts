import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Geometry + local height-field integrability test, not a visual preference vote. */
export async function qualifyNormalConvention() {
  const directory = '/assets/avatars/makeup-neutral/';
  const manifest = await (await fetch(directory + 'manifest.json')).json();
  const { scene } = await new GLTFLoader().loadAsync(directory + manifest.geometry);
  let skin: THREE.Mesh | undefined;
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && !Array.isArray(mesh.material) && mesh.material.userData.makeupSurface === 'skin') skin = mesh;
  });
  if (!skin) throw new Error('Peau absente.');
  const geometry = skin.geometry,
    positions = geometry.getAttribute('position'),
    normals = geometry.getAttribute('normal');
  const tangents = geometry.getAttribute('tangent'),
    native = geometry.getAttribute('uv'),
    canonical = geometry.getAttribute('uv1'),
    index = geometry.index!;
  if (!tangents) throw new Error('Tangentes explicites requises.');
  const source =
    '/@fs/Volumes/Dev/Code/Makeup_Lab_3D/assets-source/metahuman/dcc-20261023_234843/MakeupNeutral/Maps/Head_Normal.png';
  const blob = await (await fetch(source)).blob(),
    bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  bitmap.close();
  const sites = [
    ['joue gauche', 0.73, 0.48],
    ['joue droite', 0.27, 0.48],
    ['lèvre supérieure', 0.5, 0.335],
    ['lèvre inférieure', 0.5, 0.28],
    ['front', 0.5, 0.7],
  ] as const;
  const samples = [];
  try {
    for (const [name, u, v] of sites) {
      for (let tri = 0; tri < index.count; tri += 3) {
        const ids = [index.getX(tri), index.getX(tri + 1), index.getX(tri + 2)];
        const c = ids.map(i => new THREE.Vector2(canonical.getX(i), 1 - canonical.getY(i)));
        if (c.some(p => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) continue;
        const [a, b, d] = c as [THREE.Vector2, THREE.Vector2, THREE.Vector2];
        const den = (b.y - d.y) * (a.x - d.x) + (d.x - b.x) * (a.y - d.y);
        if (Math.abs(den) < 1e-10) continue;
        const w0 = ((b.y - d.y) * (u - d.x) + (d.x - b.x) * (v - d.y)) / den;
        const w1 = ((d.y - a.y) * (u - d.x) + (a.x - d.x) * (v - d.y)) / den,
          weights = [w0, w1, 1 - w0 - w1];
        if (Math.min(...weights) < -1e-6) continue;
        const tex = new THREE.Vector2(),
          n = new THREE.Vector3(),
          t = new THREE.Vector3();
        let handedness = 0;
        for (let k = 0; k < 3; k++) {
          const i = ids[k]!,
            weight = weights[k]!;
          tex.addScaledVector(new THREE.Vector2(native.getX(i), native.getY(i)), weight);
          n.addScaledVector(new THREE.Vector3().fromBufferAttribute(normals, i), weight);
          t.addScaledVector(new THREE.Vector3().fromBufferAttribute(tangents, i), weight);
          handedness += tangents.getW(i) * weight;
        }
        n.normalize();
        t.addScaledVector(n, -n.dot(t)).normalize();
        const bitangent = n.clone().cross(t).multiplyScalar(Math.sign(handedness));
        const p = ids.map(i => new THREE.Vector3().fromBufferAttribute(positions, i)),
          uv0 = ids.map(i => new THREE.Vector2(native.getX(i), native.getY(i)));
        const e1 = p[1]!.clone().sub(p[0]!),
          e2 = p[2]!.clone().sub(p[0]!),
          duv1 = uv0[1]!.clone().sub(uv0[0]!),
          duv2 = uv0[2]!.clone().sub(uv0[0]!);
        const det = duv1.x * duv2.y - duv1.y * duv2.x;
        const pu = e1.clone().multiplyScalar(duv2.y).addScaledVector(e2, -duv1.y).divideScalar(det);
        const pv = e2.clone().multiplyScalar(duv1.x).addScaledVector(e1, -duv2.x).divideScalar(det);
        const cx = Math.round(tex.x * canvas.width),
          cy = Math.round(tex.y * canvas.height),
          radius = 20;
        const scores = [];
        for (const sign of [1, -1]) {
          let curl = 0,
            energy = 0,
            pairs = 0;
          const slope = (x: number, y: number) => {
            const at = (y * canvas.width + x) * 4;
            const xNormal = data[at]! / 127.5 - 1,
              yNormal = (data[at + 1]! / 127.5 - 1) * sign,
              z = data[at + 2]! / 127.5 - 1;
            if (z < 0.5) return null;
            return {
              u: -(xNormal * t.dot(pu) + yNormal * bitangent.dot(pu)) / z,
              v: -(xNormal * t.dot(pv) + yNormal * bitangent.dot(pv)) / z,
            };
          };
          for (let y = cy - radius; y <= cy + radius; y++)
            for (let x = cx - radius; x <= cx + radius; x++) {
              if (x < 1 || y < 1 || x >= canvas.width - 1 || y >= canvas.height - 1) continue;
              const up = slope(x, y - 1),
                down = slope(x, y + 1),
                left = slope(x - 1, y),
                right = slope(x + 1, y);
              if (!up || !down || !left || !right) continue;
              const dpdv = (down.u - up.u) * canvas.height,
                dqdu = (right.v - left.v) * canvas.width;
              curl += (dpdv - dqdu) ** 2;
              energy += dpdv ** 2 + dqdu ** 2;
              pairs++;
            }
          scores.push({ normalScaleY: sign, normalizedCurlEnergy: curl / Math.max(energy, 1e-20), pairs });
        }
        samples.push({
          name,
          uv0: tex.toArray(),
          handedness: Math.sign(handedness),
          bitangentAlongV: bitangent.dot(pv.clone().normalize()),
          scores,
        });
        break;
      }
    }
    return {
      checkedAt: new Date().toISOString(),
      source,
      geometry: manifest.geometry,
      dimensions: [canvas.width, canvas.height],
      samples,
      method:
        'Mixed derivatives of a small height field in the actual GLB tangent/UV0 frame. Lower normalized curl is better; curved regions and quantization limit this local diagnostic.',
    };
  } finally {
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
      }
    });
  }
}
