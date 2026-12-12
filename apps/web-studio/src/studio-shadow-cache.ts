import * as THREE from 'three/webgpu';

const up = new THREE.Quaternion();
/** La caméra d'ombre tourne entièrement avec le parent de la lumière, roulis compris : `lookAt` garde sinon la verticale du monde. */
export function lockShadowCamera(light: THREE.DirectionalLight) {
  light.shadow.camera.up.set(0, 1, 0);
  if (light.parent) light.shadow.camera.up.applyQuaternion(light.parent.getWorldQuaternion(up));
}
/** La carte de la tête est indépendante de la carte d'opacité animée des cheveux.
 * La conserver tant que les véritables objets projetants et la lumière ne changent pas. Les positions sont relatives au
 * parent de la lumière : quand la tête tourne avec elle, la carte reste exacte et seule sa matrice est déplacée. */
export class StudioShadowCache {
  private previous: number[] = [];
  private placed: number[] = [];
  private inverse = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  updates = 0;
  hits = 0;
  update(scene: THREE.Scene, light: THREE.DirectionalLight) {
    scene.updateMatrixWorld();
    light.target.updateMatrixWorld();
    light.shadow.camera.updateProjectionMatrix();
    lockShadowCamera(light);
    const shadow = light.shadow;
    const state = [
      Number(light.castShadow),
      light.layers.mask,
      shadow.camera.layers.mask,
      shadow.mapSize.x,
      shadow.mapSize.y,
      // Three r188 crée des cartes d'ombre en profondeur seule (aucune texture de couleur, `texture` indéfini) :
      // la carte s'identifie par sa profondeur, sa couleur éventuelle sinon.
      (shadow.map?.depthTexture ?? shadow.map?.textures[0])?.id ?? -1,
      ...shadow.camera.projectionMatrix.elements,
    ];
    const placed: number[] = [],
      slack: number[] = [];
    this.inverse.copy(light.parent?.matrixWorld ?? this.local.identity()).invert();
    const place = (object: THREE.Object3D, tolerance = 5e-4) => {
      this.local.multiplyMatrices(this.inverse, object.matrixWorld);
      for (const value of this.local.elements) {
        placed.push(value);
        slack.push(tolerance);
      }
    };
    place(light, 1e-9);
    place(light.target, 1e-9);
    let dynamic = false;
    scene.traverseVisible(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.castShadow) return;
      const g = mesh.geometry;
      // Un bijou qui oscille de moins de 0,6° garde son ombre : sous le texel, inutile de refaire la carte.
      place(mesh, mesh.userData.shadowSlack as number | undefined);
      // La micro-vie du visage ne doit pas refaire l'ombre à chaque frame : seule une pose franche compte.
      const step = mesh.userData.shadowMorphStep as number | undefined;
      state.push(
        mesh.id,
        mesh.layers.mask,
        g.id,
        g.drawRange.start,
        g.drawRange.count,
        g.index?.version ?? -1,
        ...(mesh.morphTargetInfluences ?? []).map(value => (step ? Math.round(value / step) : value)),
      );
      for (const a of Object.values(g.attributes)) state.push('version' in a ? a.version : a.data.version);
      for (const attributes of Object.values(g.morphAttributes))
        for (const a of attributes ?? []) state.push('version' in a ? a.version : a.data.version);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const m = material as THREE.MeshStandardNodeMaterial;
        state.push(
          (m as unknown as { id: number }).id,
          m.version,
          Number(m.visible),
          m.opacity,
          m.alphaTest,
          m.side,
          m.shadowSide ?? -1,
          m.map?.id ?? -1,
          m.map?.version ?? -1,
          m.alphaMap?.id ?? -1,
          m.alphaMap?.version ?? -1,
        );
        // Une déformation de shader peut dépendre d'un uniforme non observable ici.
        dynamic ||= !!m.positionNode || !!m.displacementMap || !!m.maskShadowNode;
      }
      dynamic ||= !!(mesh as THREE.SkinnedMesh).isSkinnedMesh || !!(mesh as THREE.InstancedMesh).isInstancedMesh;
    });
    const changed =
      dynamic ||
      state.length !== this.previous.length ||
      state.some((value, i) => value !== this.previous[i]) ||
      placed.length !== this.placed.length ||
      placed.some((value, i) => Math.abs(value - this.placed[i]!) > slack[i]!);
    shadow.autoUpdate = false;
    if (changed) {
      shadow.needsUpdate = true;
      this.previous = state;
      this.placed = placed;
      this.updates++;
    } else {
      shadow.updateMatrices(light);
      this.hits++;
    }
    return changed;
  }
}
