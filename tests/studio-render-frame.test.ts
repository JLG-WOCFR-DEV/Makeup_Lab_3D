import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { StudioLighting } from '../apps/web-studio/src/studio-lighting';

it('deux présentations dans le même tick navigateur évaluent chacune leurs passes FRAME', () => {
  const frame = new THREE.NodeFrame(),
    node = new THREE.Node('vec4');
  let input = 'animé',
    output = '',
    renders = 0;
  node.updateBeforeType = THREE.NodeUpdateType.FRAME;
  node.updateBefore = () => {
    output = input;
    renders++;
  };
  const lighting = Object.assign(Object.create(StudioLighting.prototype), {
    renderer: { _nodes: { nodeFrame: frame } },
    scene: {},
    keyLight: {},
    shadowCache: { update() {} },
    hairTemporal: false,
    applied: { ambientOcclusion: true },
    // Une chaîne sans AO et une avec : la présentation doit passer par celle de la configuration.
    pipelines: [0, 1].map(() => ({
      outputNode: null,
      render() {
        frame.updateBeforeNode(node);
      },
    })),
    basePasses: [],
    hairPasses: [],
    outputFor: (_: unknown, ao: boolean) => (ao ? 'avec AO' : 'sans AO'),
  }) as StudioLighting;
  frame.update();
  lighting.render();
  expect(output).toBe('animé');
  input = 'pause';
  lighting.render();
  expect(output).toBe('pause');
  input = 'autre caméra';
  lighting.render();
  expect(output).toBe('autre caméra');
  expect(renders).toBe(3);
  const [without, withAO] = (lighting as unknown as { pipelines: { outputNode: unknown }[] }).pipelines;
  expect(withAO!.outputNode).toBe('avec AO');
  expect(without!.outputNode).toBe(null);
  lighting.render(false);
  expect(without!.outputNode).toBe('sans AO');
  expect(renders).toBe(4);
});
