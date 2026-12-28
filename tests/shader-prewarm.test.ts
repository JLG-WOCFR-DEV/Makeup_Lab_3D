import { describe, expect, it } from 'vitest';
import {
  SHADER_PREWARM,
  installShaderPrewarm,
  isShaderManifest,
  textDigest,
  wgslWorkLength,
  type ShaderManifest,
} from '../apps/web-studio/src/shader-prewarm';

function fakeDevice(failOn?: string) {
  const calls = {
    shaderModule: 0,
    bgl: 0,
    pl: 0,
    renderAsync: 0,
    renderSync: 0,
    computeAsync: 0,
    computeSync: 0,
  };
  const proto = {
    createShaderModule(d: { code: string; label?: string }) {
      calls.shaderModule++;
      return { code: d.code, label: d.label ?? '', getCompilationInfo: async () => ({ messages: [] }) };
    },
    createBindGroupLayout(d: Record<string, unknown>) {
      calls.bgl++;
      return { entries: d.entries };
    },
    createPipelineLayout(d: Record<string, unknown>) {
      calls.pl++;
      return { bindGroupLayouts: d.bindGroupLayouts };
    },
    async createRenderPipelineAsync(d: { label?: string }) {
      calls.renderAsync++;
      if (failOn && d.label === failOn) throw new Error('validation');
      return { kind: 'render', label: d.label ?? '' };
    },
    createRenderPipeline(d: { label?: string }) {
      calls.renderSync++;
      return { kind: 'render-sync', label: d.label ?? '' };
    },
    async createComputePipelineAsync(d: { label?: string }) {
      calls.computeAsync++;
      return { kind: 'compute', label: d.label ?? '' };
    },
    createComputePipeline(d: { label?: string }) {
      calls.computeSync++;
      return { kind: 'compute-sync', label: d.label ?? '' };
    },
    createCommandEncoder() {
      return {
        beginRenderPass: () => ({ setPipeline() {} }),
        beginComputePass: () => ({ setPipeline() {} }),
      };
    },
    pushErrorScope() {},
    async popErrorScope() {
      return null;
    },
  };
  const device = Object.create(proto) as GPUDevice;
  return { device, calls };
}

function sampleManifest(first = true): { manifest: ShaderManifest; codeV: string; codeF: string } {
  const codeV = '@vertex fn main() -> @builtin(position) vec4f { return vec4f(0.0); }',
    codeF = '@fragment fn main() -> @location(0) vec4f { return vec4f(1.0); }';
  const bgl = JSON.stringify({ entries: [{ binding: 0, visibility: 2, buffer: { type: 'uniform' } }] });
  const layoutKey = JSON.stringify([bgl]);
  const stateObj = {
    vertex: { entryPoint: 'main', module: textDigest(codeV) },
    fragment: { entryPoint: 'main', module: textDigest(codeF), targets: [{ format: 'bgra8unorm' }] },
  };
  const key = textDigest(`Render|${layoutKey}|${JSON.stringify(stateObj)}`);
  const manifest: ShaderManifest = {
    model: SHADER_PREWARM.model,
    version: SHADER_PREWARM.version,
    buildKey: 'build-1',
    texts: [codeV, codeF],
    layouts: [[bgl]],
    pipelines: [
      {
        key,
        kind: 'Render',
        label: 'skin-pass',
        first,
        work: 120,
        layout: 0,
        state: {
          vertex: { entryPoint: 'main', module: 0 },
          fragment: { entryPoint: 'main', module: 1, targets: [{ format: 'bgra8unorm' }] },
        },
      },
    ],
  };
  return { manifest, codeV, codeF };
}

describe('shader-prewarm-v1', () => {
  it('estime la charge WGSL en comptant les appels répétés et valide la clé de build', () => {
    const helper = 'fn helper(x: f32) -> f32 { return x * 2.0 + 1.0; }';
    const one = `${helper}\n@fragment fn main() -> @location(0) vec4f { return vec4f(helper(1.0)); }`;
    const three = `${helper}\n@fragment fn main() -> @location(0) vec4f { return vec4f(helper(1.0) + helper(2.0) + helper(3.0)); }`;
    expect(wgslWorkLength(three, 'main')).toBeGreaterThan(wgslWorkLength(one, 'main') + 30);
    const { manifest } = sampleManifest();
    expect(isShaderManifest(manifest, 'build-1')).toBe(true);
    expect(isShaderManifest(manifest, 'build-2')).toBe(false);
    expect(isShaderManifest({ model: 'autre', version: 1 })).toBe(false);
  });

  it('enregistre uniquement les pipelines utilisés avant shown(), puis les rejoue sans double compilation', async () => {
    const first = fakeDevice(),
      codeV = '@vertex fn main() -> @builtin(position) vec4f { return vec4f(0.0); }',
      codeF = '@fragment fn main() -> @location(0) vec4f { return vec4f(0.5); }',
      codeUnused = '@fragment fn main() -> @location(0) vec4f { return vec4f(0.2); }';
    let recorded: ShaderManifest | null = null;
    const rec = installShaderPrewarm(first.device, {
      buildKey: 'build-abc',
      record: true,
      onRecorded: m => {
        recorded = m;
      },
    });
    const bgl = first.device.createBindGroupLayout({
        entries: [{ binding: 0, visibility: 2, buffer: { type: 'uniform' } }],
      }),
      pl = first.device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      v = first.device.createShaderModule({ code: codeV }),
      f = first.device.createShaderModule({ code: codeF }),
      fu = first.device.createShaderModule({ code: codeUnused });
    const usedPipe = await first.device.createRenderPipelineAsync({
      label: 'used-pass',
      layout: pl,
      vertex: { entryPoint: 'main', module: v },
      fragment: { entryPoint: 'main', module: f, targets: [{ format: 'bgra8unorm' }] },
    });
    await first.device.createRenderPipelineAsync({
      label: 'unused-pass',
      layout: pl,
      vertex: { entryPoint: 'main', module: v },
      fragment: { entryPoint: 'main', module: fu, targets: [{ format: 'bgra8unorm' }] },
    });
    const enc = first.device.createCommandEncoder(),
      pass = enc.beginRenderPass({ colorAttachments: [] } as GPURenderPassDescriptor);
    pass.setPipeline(usedPipe);
    rec.shown();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(recorded).not.toBeNull();
    expect(recorded!.buildKey).toBe('build-abc');
    expect(recorded!.pipelines).toHaveLength(1);
    expect(recorded!.pipelines[0]!.label).toBe('used-pass');
    rec.dispose();

    // Visite suivante : le pipeline enregistré est déjà prêt avant que Three.js le demande.
    const second = fakeDevice(),
      replay = installShaderPrewarm(second.device, { buildKey: 'build-abc' });
    replay.open(recorded!);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(second.calls.renderAsync).toBe(1);
    const bgl2 = second.device.createBindGroupLayout({
        label: 'different-label',
        entries: [{ binding: 0, visibility: 2, buffer: { type: 'uniform' } }],
      }),
      pl2 = second.device.createPipelineLayout({ bindGroupLayouts: [bgl2] }),
      v2 = second.device.createShaderModule({ code: codeV }),
      f2 = second.device.createShaderModule({ code: codeF });
    const got = await second.device.createRenderPipelineAsync({
      label: 'three-skin',
      layout: pl2,
      vertex: { entryPoint: 'main', module: v2 },
      fragment: { entryPoint: 'main', module: f2, targets: [{ format: 'bgra8unorm' }] },
    });
    expect(got).toBeTruthy();
    expect(second.calls.renderAsync).toBe(1);
    expect(replay.stats().ready).toBe(1);
    expect(second.calls.shaderModule).toBe(2);
    replay.dispose();
  });

  it('retombe proprement sur la compilation normale si un pipeline échoue ou diffère', async () => {
    const { device, calls } = fakeDevice('skin-pass'),
      { manifest, codeV, codeF } = sampleManifest(true),
      prewarm = installShaderPrewarm(device);
    prewarm.open(manifest);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(prewarm.stats().failed).toBe(1);

    const bgl = device.createBindGroupLayout({
        entries: [{ binding: 0, visibility: 2, buffer: { type: 'uniform' } }],
      }),
      pl = device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      v = device.createShaderModule({ code: codeV }),
      f = device.createShaderModule({ code: codeF });
    const recovered = await device.createRenderPipelineAsync({
      label: 'fallback-ok',
      layout: pl,
      vertex: { entryPoint: 'main', module: v },
      fragment: { entryPoint: 'main', module: f, targets: [{ format: 'bgra8unorm' }] },
    });
    expect(recovered).toEqual({ kind: 'render', label: 'fallback-ok' });
    expect(calls.shaderModule).toBe(4);
    expect(calls.renderAsync).toBe(2);
    prewarm.dispose();
    expect(Object.hasOwn(device, 'createRenderPipelineAsync')).toBe(false);
  });

  it('ignore un pipeline déjà créé avant l’ouverture du cache et attend shown() pour first = false', async () => {
    const { device, calls } = fakeDevice(),
      { manifest } = sampleManifest(false),
      prewarm = installShaderPrewarm(device);
    prewarm.open(manifest);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(calls.renderAsync).toBe(0);
    prewarm.shown();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(calls.renderAsync).toBe(1);
    prewarm.dispose();
  });
});
