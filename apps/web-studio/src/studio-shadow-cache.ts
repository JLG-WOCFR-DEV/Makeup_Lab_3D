import * as THREE from 'three/webgpu';

/** La carte de la tête est indépendante de la carte d'opacité animée des cheveux.
 * La conserver tant que les véritables objets projetants et la lumière ne changent pas. */
export class StudioShadowCache {
  private previous: number[] = [];
  updates = 0;
  hits = 0;
  update(scene: THREE.Scene, light: THREE.DirectionalLight) {
    scene.updateMatrixWorld(); light.target.updateMatrixWorld(); light.shadow.camera.updateProjectionMatrix();
    const shadow = light.shadow;
    const state = [Number(light.castShadow), light.layers.mask, shadow.camera.layers.mask, shadow.mapSize.x, shadow.mapSize.y, shadow.map?.texture.id ?? -1,
      ...light.matrixWorld.elements, ...light.target.matrixWorld.elements, ...shadow.camera.projectionMatrix.elements];
    let dynamic = false;
    scene.traverseVisible(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.castShadow) return;
      const g = mesh.geometry;
      // La micro-vie du visage ne doit pas refaire l'ombre à chaque frame : seule une pose franche compte.
      const step = mesh.userData.shadowMorphStep as number | undefined;
      state.push(mesh.id, mesh.layers.mask, g.id, g.drawRange.start, g.drawRange.count, ...mesh.matrixWorld.elements,
        g.index?.version ?? -1, ...(mesh.morphTargetInfluences ?? []).map(value => step ? Math.round(value / step) : value));
      for (const a of Object.values(g.attributes)) state.push('version' in a ? a.version : a.data.version);
      for (const attributes of Object.values(g.morphAttributes)) for (const a of attributes ?? []) state.push('version' in a ? a.version : a.data.version);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const m = material as THREE.MeshStandardNodeMaterial;
        state.push((m as unknown as { id: number }).id, m.version, Number(m.visible), m.opacity, m.alphaTest, m.side, m.shadowSide ?? -1,
          m.map?.id ?? -1, m.map?.version ?? -1, m.alphaMap?.id ?? -1, m.alphaMap?.version ?? -1);
        // Une déformation de shader peut dépendre d'un uniforme non observable ici.
        dynamic ||= !!m.positionNode || !!m.displacementMap || !!m.maskShadowNode;
      }
      dynamic ||= !!(mesh as THREE.SkinnedMesh).isSkinnedMesh || !!(mesh as THREE.InstancedMesh).isInstancedMesh;
    });
    const changed = dynamic || state.length !== this.previous.length || state.some((value, i) => value !== this.previous[i]);
    shadow.autoUpdate = false;
    if (changed) { shadow.needsUpdate = true; this.previous = state; this.updates++; } else this.hits++;
    return changed;
  }
}
