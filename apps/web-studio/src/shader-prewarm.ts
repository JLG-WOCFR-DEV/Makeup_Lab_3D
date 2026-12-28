/**
 * shader-prewarm-v1 : précompilation anticipée des pipelines WebGPU dès l'obtention du GPUDevice,
 * pendant que le maillage et les textures du visage téléchargent encore.
 *
 * Adapté de Cookiebubba/Overclock.js (`engine/src/render/shader-library.js`, licence MIT) :
 * - à la première visite d'un build, enregistre en local (IndexedDB `makeup-lab-shader-cache`, clé de build)
 *   les seuls pipelines réellement utilisés avant le premier visage (`setPipeline` observé) ;
 * - aux visites suivantes du même build (nouvel onglet, redémarrage, cache pilote purgé), lance
 *   `create*PipelineAsync` dès `renderer.init()` en parallèle du téléchargement des assets ;
 * - intercepte uniquement les méthodes d'instance du `GPUDevice` (jamais le prototype) ; en cas d'écart,
 *   de nouveau build ou d'échec, retombe silencieusement sur la compilation normale sans altérer l'image.
 */

export const SHADER_PREWARM = {
  model: 'shader-prewarm-v1',
  version: 1,
  /** Nombre maximal de pipelines compilés simultanément en tâche de fond. */
  abreast: 4,
  database: 'makeup-lab-shader-cache',
  store: 'manifests',
  recordId: 'startup',
} as const;

type StageName = 'vertex' | 'fragment' | 'compute';
type PipelineKind = 'Render' | 'Compute';
const STAGES: readonly StageName[] = ['vertex', 'fragment', 'compute'];
const KINDS: readonly PipelineKind[] = ['Render', 'Compute'];

export interface RecordedPipeline {
  key: string;
  kind: PipelineKind;
  label: string;
  first: boolean;
  work: number;
  layout: 'auto' | number;
  state: Record<string, unknown>;
}

export interface ShaderManifest {
  model: typeof SHADER_PREWARM.model;
  version: typeof SHADER_PREWARM.version;
  buildKey: string;
  texts: string[];
  layouts: unknown[];
  pipelines: RecordedPipeline[];
}

export interface PrewarmStats {
  ready: number;
  waited: number;
  late: number;
  missed: number;
  failed: number;
  asked: number;
  made: number;
  skipped: number;
  recorded: number;
  throughMs: number | null;
}

export interface ShaderPrewarmHandle {
  open(manifest: ShaderManifest): void;
  shown(): void;
  snapshot(buildKey: string): ShaderManifest;
  stats(): PrewarmStats;
  dispose(): void;
}

/** Hachage FNV-1a 64 bits (deux mots 32 bits en hexadécimal) déterministe et sans allocation. */
export function textDigest(text: string): string {
  let h1 = 0x811c9dc5,
    h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}:${text.length}`;
}

/**
 * Estime la charge de compilation d'un point d'entrée WGSL en comptant chaque fonction appelée
 * autant de fois qu'elle l'est (adapté de `lengthOf` d'Overclock.js, MIT).
 */
export function wgslWorkLength(code: string, entryPoint?: string | null): number {
  const fns = new Map<string, { text: string; work: number | null }>(),
    head = /\bfn\s+(\w+)\s*\(/g;
  for (let m: RegExpExecArray | null; (m = head.exec(code));) {
    let i = code.indexOf('{', head.lastIndex),
      depth = 0;
    const from = i;
    for (; i >= 0 && i < code.length; i++) {
      const ch = code.charCodeAt(i);
      if (ch === 123) depth++;
      else if (ch === 125 && !--depth) break;
    }
    if (from < 0) break;
    fns.set(m[1]!, { text: code.slice(from, i + 1), work: null });
    head.lastIndex = i;
  }
  const visiting = new Set<string>();
  const measure = (name: string): number => {
    const entry = fns.get(name);
    if (!entry) return 0;
    if (entry.work !== null) return entry.work;
    if (visiting.has(name)) return 0;
    visiting.add(name);
    let total = entry.text.replace(/\s+/g, '').length;
    for (const [, called] of entry.text.matchAll(/\b(\w+)\s*\(/g)) {
      if (called && called !== name && fns.has(called)) total += measure(called);
    }
    visiting.delete(name);
    entry.work = total;
    return total;
  };
  const target = entryPoint ?? /@(?:vertex|fragment|compute)\b[^{]*?\bfn\s+(\w+)/.exec(code)?.[1];
  return target && fns.has(target) ? measure(target) : code.length;
}

const stripLabel = <T extends Record<string, unknown>>(obj: T): Omit<T, 'label'> => {
  const { label: _ignored, ...rest } = obj;
  return rest;
};

const finiteReplacer = (_key: string, value: unknown) => {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError('Nombre non fini.');
  return value;
};

type DeviceRecord = Record<string, (...args: unknown[]) => unknown>;

function nativeMethod(device: GPUDevice, name: string): (...args: unknown[]) => unknown {
  const proto = Object.getPrototypeOf(device) as DeviceRecord | null;
  const fn = proto?.[name] ?? (device as unknown as DeviceRecord)[name];
  return fn!.bind(device);
}

interface WatchedModule {
  code: string;
  sum: string | null;
  real: (() => GPUShaderModule) | null;
  made?: GPUShaderModule;
}

interface DescribedPipeline {
  key: string;
  layout: string;
  state: string;
  codes: Partial<Record<StageName, string>>;
}

function watchDevice(device: GPUDevice, deferHash?: (sum: string) => boolean) {
  const modules = new WeakMap<object, WatchedModule>(),
    groups = new WeakMap<object, string>(),
    layouts = new WeakMap<object, string>(),
    undo: (() => void)[] = [];
  const raw = device as unknown as DeviceRecord;

  function wrap(name: string, change: (orig: (...args: unknown[]) => unknown) => (...args: unknown[]) => unknown) {
    const prev = raw[name];
    if (typeof prev !== 'function') return;
    const own = Object.hasOwn(device, name),
      next = change(prev.bind(device));
    raw[name] = next;
    undo.push(() => {
      if (raw[name] === next) {
        if (own) raw[name] = prev;
        else delete raw[name];
      }
    });
  }

  wrap('createShaderModule', make => arg => {
    const d = arg as GPUShaderModuleDescriptor | undefined;
    if (typeof d?.code !== 'string') return make(arg);
    const info: WatchedModule = { code: d.code, sum: deferHash ? textDigest(d.code) : null, real: null };
    let mod: GPUShaderModule;
    if (deferHash && info.sum && deferHash(info.sum)) {
      const copy = { ...d };
      info.real = () => (info.made ??= make(copy) as GPUShaderModule);
      mod = {
        label: d.label ?? '',
        getCompilationInfo: () =>
          info.made ? info.made.getCompilationInfo() : Promise.resolve({ messages: [] } as GPUCompilationInfo),
      } as unknown as GPUShaderModule;
    } else {
      mod = make(arg) as GPUShaderModule;
    }
    modules.set(mod, info);
    return mod;
  });

  wrap('createBindGroupLayout', make => arg => {
    const g = make(arg) as GPUBindGroupLayout;
    try {
      groups.set(g, JSON.stringify(stripLabel((arg ?? {}) as Record<string, unknown>), finiteReplacer));
    } catch {
      // Layout non sérialisable : ignoré proprement.
    }
    return g;
  });

  wrap('createPipelineLayout', make => arg => {
    const l = make(arg) as GPUPipelineLayout;
    const d = arg as GPUPipelineLayoutDescriptor | undefined;
    const list = Array.from(d?.bindGroupLayouts ?? [], g => (g ? groups.get(g) : null));
    if (list.every(entry => entry !== undefined)) {
      layouts.set(l, JSON.stringify(list));
    }
    return l;
  });

  function realDescriptor<T extends Record<string, unknown>>(d: T): T {
    let out: Record<string, unknown> = d;
    for (const s of STAGES) {
      const stage = d[s] as { module?: GPUShaderModule } | undefined;
      const known = stage?.module ? modules.get(stage.module) : undefined;
      if (known?.real) out = { ...out, [s]: { ...stage, module: known.real() } };
    }
    return out as T;
  }

  function describe(kind: PipelineKind, d: Record<string, unknown>): DescribedPipeline | null {
    const layoutKey = d.layout === 'auto' ? 'auto' : layouts.get(d.layout as object);
    if (!layoutKey) return null;
    const rest = stripLabel(d) as Record<string, unknown>;
    delete rest.layout;
    const codes: Partial<Record<StageName, string>> = {};
    for (const s of STAGES) {
      const stage = rest[s] as Record<string, unknown> | undefined;
      if (!stage) continue;
      const known = stage.module ? modules.get(stage.module as object) : undefined;
      if (!known) return null;
      codes[s] = known.code;
      rest[s] = { ...stage, module: (known.sum ??= textDigest(known.code)) };
    }
    try {
      const state = JSON.stringify(rest, finiteReplacer);
      return { key: textDigest(`${kind}|${layoutKey}|${state}`), layout: layoutKey, state, codes };
    } catch {
      return null;
    }
  }

  return {
    wrap,
    describe,
    real: realDescriptor,
    dispose() {
      for (const restore of undo.splice(0).reverse()) restore();
    },
  };
}

interface QueuedEntry {
  kind: PipelineKind;
  label: string;
  first: boolean;
  layout: 'auto' | number;
  state: Record<string, unknown> | null;
  parts: {
    module: (index: number) => GPUShaderModule;
    layout: (index: number) => GPUPipelineLayout;
  } | null;
  job: Promise<GPURenderPipeline | GPUComputePipeline | null> | null;
  pipeline: GPURenderPipeline | GPUComputePipeline | null;
}

interface CapturedRow {
  key: string;
  kind: PipelineKind;
  label: string;
  first: boolean;
  layout: string;
  state: string;
  codes: Partial<Record<StageName, string>>;
  used: boolean;
}

function cloneStageDescriptor(d: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...d };
  for (const s of STAGES) {
    if (out[s] && typeof out[s] === 'object') out[s] = { ...(out[s] as Record<string, unknown>) };
  }
  return out;
}

/** Vérifie la structure d'un manifeste lu depuis IndexedDB. */
export function isShaderManifest(value: unknown, expectedBuildKey?: string): value is ShaderManifest {
  if (!value || typeof value !== 'object') return false;
  const m = value as Partial<ShaderManifest>;
  return (
    m.model === SHADER_PREWARM.model &&
    m.version === SHADER_PREWARM.version &&
    typeof m.buildKey === 'string' &&
    (!expectedBuildKey || m.buildKey === expectedBuildKey) &&
    Array.isArray(m.texts) &&
    Array.isArray(m.layouts) &&
    Array.isArray(m.pipelines)
  );
}

/**
 * Installe la précompilation anticipée (et l'enregistrement léger en l'absence de cache) sur un `GPUDevice`.
 * Appeler `open(manifest)` si un cache valide existe, `shown()` dès le premier visage, et `dispose()` à la fermeture.
 */
export function installShaderPrewarm(
  device: GPUDevice,
  {
    abreast = SHADER_PREWARM.abreast,
    record = true,
    onRecorded,
    buildKey = 'default',
    now = () => performance.now(),
  }: {
    abreast?: number;
    record?: boolean;
    onRecorded?: (manifest: ShaderManifest) => void;
    buildKey?: string;
    now?: () => number;
  } = {},
): ShaderPrewarmHandle {
  const given = new Set<string>(),
    seen = watchDevice(device, sum => given.has(sum)),
    known = new Map<string, QueuedEntry>(),
    created = new Set<string>(),
    captured = new Map<string, CapturedRow>(),
    pipeToRow = new WeakMap<object, CapturedRow>(),
    queue: QueuedEntry[] = [];
  const stats: PrewarmStats = {
    ready: 0,
    waited: 0,
    late: 0,
    missed: 0,
    failed: 0,
    asked: 0,
    made: 0,
    skipped: 0,
    recorded: 0,
    throughMs: null,
  };
  let running = 0,
    resting = false,
    shut = false,
    recording = record,
    saved = false,
    pendingFirst = 0;

  if (recording) {
    seen.wrap('createCommandEncoder', make => arg => {
      const encoder = make(arg) as GPUCommandEncoder;
      if (!recording || !encoder) return encoder;
      for (const passName of ['beginRenderPass', 'beginComputePass'] as const) {
        const origBegin = (encoder as unknown as DeviceRecord)[passName];
        if (typeof origBegin !== 'function') continue;
        (encoder as unknown as DeviceRecord)[passName] = (...args: unknown[]) => {
          const pass = origBegin.apply(encoder, args) as Record<string, (...a: unknown[]) => unknown> | undefined;
          if (recording && pass && typeof pass.setPipeline === 'function') {
            const origSet = pass.setPipeline.bind(pass);
            pass.setPipeline = (p: unknown) => {
              const row = p && typeof p === 'object' ? pipeToRow.get(p) : undefined;
              if (row) row.used = true;
              return origSet(p);
            };
          }
          return pass;
        };
      }
      return encoder;
    });
  }

  const begin = (entry: QueuedEntry): Promise<GPURenderPipeline | GPUComputePipeline | null> => {
    if (entry.job) return entry.job;
    stats.asked++;
    const { kind, state, layout, label, parts } = entry;
    if (!state || !parts) {
      stats.failed++;
      entry.job = Promise.resolve(null);
      return entry.job;
    }
    device.pushErrorScope?.('validation');
    try {
      const desc: Record<string, unknown> = {
        ...state,
        label,
        layout: layout === 'auto' ? 'auto' : parts.layout(layout),
      };
      for (const s of STAGES) {
        const stage = desc[s] as Record<string, unknown> | undefined;
        if (stage && typeof stage.module === 'number') {
          desc[s] = { ...stage, module: parts.module(stage.module) };
        }
      }
      const createAsync = nativeMethod(device, `create${kind}PipelineAsync`);
      entry.job = (createAsync(desc) as Promise<GPURenderPipeline | GPUComputePipeline>).then(
        pipeline => {
          entry.pipeline = pipeline;
          stats.made++;
          return pipeline;
        },
        () => {
          stats.failed++;
          return null;
        },
      );
    } catch {
      stats.failed++;
      entry.job = Promise.resolve(null);
    }
    device.popErrorScope?.().catch(() => {});
    entry.state = entry.parts = null;
    if (entry.first) {
      void entry.job.then(() => {
        if (!--pendingFirst) stats.throughMs = Math.round(now());
      });
    }
    return entry.job;
  };

  const pump = () => {
    while (running < abreast && queue.length && !shut) {
      const next = queue[0]!;
      if (!next.first && !resting) return;
      queue.shift();
      if (next.job) continue;
      running++;
      void begin(next).then(() => {
        running--;
        pump();
      });
    }
  };

  const track = (kind: PipelineKind, d: Record<string, unknown>, described: DescribedPipeline | null) => {
    if (!recording || resting || !described) return null;
    const label = typeof d.label === 'string' ? d.label : '';
    if (/totaux-matiere/.test(label)) return null;
    let row = captured.get(described.key);
    if (!row) {
      row = {
        key: described.key,
        kind,
        label,
        first: true,
        layout: described.layout,
        state: described.state,
        codes: described.codes,
        used: false,
      };
      captured.set(described.key, row);
    }
    return row;
  };

  const lookup = (kind: PipelineKind, d: Record<string, unknown>) => {
    const described = seen.describe(kind, d);
    if (described) created.add(described.key);
    const row = track(kind, d, described);
    if (!known.size) return { found: null, row };
    const found = described ? (known.get(described.key) ?? null) : null;
    if (!found) stats.missed++;
    return { found, row };
  };

  for (const kind of KINDS) {
    seen.wrap(`create${kind}PipelineAsync`, make => arg => {
      const d = (arg ?? {}) as Record<string, unknown>,
        { found, row } = lookup(kind, d);
      if (!found) {
        const res = make(seen.real(d)) as Promise<object>;
        if (row)
          void res.then(
            p => p && pipeToRow.set(p, row),
            () => {},
          );
        return res;
      }
      if (found.pipeline) stats.ready++;
      else if (found.job) stats.waited++;
      else stats.late++;
      const backup = found.pipeline ? null : cloneStageDescriptor(d);
      return begin(found).then(p => p ?? make(seen.real(backup ?? d)));
    });
    seen.wrap(`create${kind}Pipeline`, make => arg => {
      const d = (arg ?? {}) as Record<string, unknown>,
        { found, row } = lookup(kind, d);
      if (!found?.pipeline) {
        if (found) stats.late++;
        const res = make(seen.real(d)) as object;
        if (row && res) pipeToRow.set(res, row);
        return res;
      }
      stats.ready++;
      return found.pipeline;
    });
  }

  const snapshot = (key: string): ShaderManifest => {
    const texts: string[] = [],
      textIndex = new Map<string, number>(),
      layouts: unknown[] = [],
      layoutIndex = new Map<string, number>(),
      pipelines: RecordedPipeline[] = [];
    const putText = (code: string) => {
      let i = textIndex.get(code);
      if (i === undefined) {
        i = texts.length;
        texts.push(code);
        textIndex.set(code, i);
      }
      return i;
    };
    const putLayout = (raw: string) => {
      let i = layoutIndex.get(raw);
      if (i === undefined) {
        i = layouts.length;
        layouts.push(JSON.parse(raw));
        layoutIndex.set(raw, i);
      }
      return i;
    };
    for (const row of captured.values()) {
      if (!row.used) continue;
      // Reconstruire depuis le JSON figé au moment de la création : Three.js réutilise et mute ses descripteurs.
      const packedState = JSON.parse(row.state) as Record<string, unknown>;
      let work = 0;
      for (const s of STAGES) {
        const code = row.codes[s],
          stage = packedState[s] as Record<string, unknown> | undefined;
        if (!code || !stage) continue;
        work += wgslWorkLength(code, typeof stage.entryPoint === 'string' ? stage.entryPoint : null);
        packedState[s] = { ...stage, module: putText(code) };
      }
      pipelines.push({
        key: row.key,
        kind: row.kind,
        label: row.label,
        first: row.first,
        work,
        layout: row.layout === 'auto' ? 'auto' : putLayout(row.layout),
        state: packedState,
      });
    }
    pipelines.sort((a, b) => Number(b.first) - Number(a.first) || b.work - a.work);
    return {
      model: SHADER_PREWARM.model,
      version: SHADER_PREWARM.version,
      buildKey: key,
      texts,
      layouts,
      pipelines,
    };
  };

  return {
    open(manifest: ShaderManifest) {
      if (shut || !isShaderManifest(manifest)) return;
      recording = false;
      captured.clear();
      const madeModules = new Array<GPUShaderModule | undefined>(manifest.texts.length),
        madeLayouts = new Array<GPUPipelineLayout | undefined>(manifest.layouts.length),
        madeGroups = new Map<string, GPUBindGroupLayout>();
      for (const code of manifest.texts) given.add(textDigest(code));
      const createMod = nativeMethod(device, 'createShaderModule'),
        createBgl = nativeMethod(device, 'createBindGroupLayout'),
        createPl = nativeMethod(device, 'createPipelineLayout');
      const parts = {
        module: (i: number) => (madeModules[i] ??= createMod({ code: manifest.texts[i]! }) as GPUShaderModule),
        layout: (i: number) =>
          (madeLayouts[i] ??= createPl({
            bindGroupLayouts: (manifest.layouts[i] as (string | null)[]).map(raw => {
              if (raw === null) return null;
              let bgl = madeGroups.get(raw);
              if (!bgl) {
                bgl = createBgl(JSON.parse(raw)) as GPUBindGroupLayout;
                madeGroups.set(raw, bgl);
              }
              return bgl;
            }),
          }) as GPUPipelineLayout),
      };
      for (const row of manifest.pipelines) {
        if (known.has(row.key)) continue;
        if (created.has(row.key)) {
          stats.skipped++;
          continue;
        }
        const entry: QueuedEntry = {
          kind: row.kind,
          label: row.label,
          first: row.first,
          layout: row.layout,
          state: row.state,
          parts,
          job: null,
          pipeline: null,
        };
        known.set(row.key, entry);
        queue.push(entry);
        if (entry.first) pendingFirst++;
      }
      pump();
    },
    shown() {
      resting = true;
      pump();
      if (recording && !saved) {
        saved = true;
        // Attendre une image pour que les appels `setPipeline` du premier visage soient tous marqués.
        const finish = () => {
          if (shut || !recording) return;
          recording = false;
          const manifest = snapshot(buildKey);
          stats.recorded = manifest.pipelines.length;
          captured.clear();
          if (manifest.pipelines.length > 0) onRecorded?.(manifest);
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(finish, 0));
        else setTimeout(finish, 0);
      }
    },
    snapshot,
    stats: () => ({ ...stats }),
    dispose() {
      shut = true;
      recording = false;
      queue.length = 0;
      known.clear();
      given.clear();
      captured.clear();
      seen.dispose();
    },
  };
}

/** Clé de build courante : hash du bundle principal + format WebGPU + DPR. Un nouveau build invalide le cache seul. */
export function currentShaderBuildKey(): string {
  const entry =
    typeof document !== 'undefined'
      ? (document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src') ?? 'inline')
      : 'node';
  const format = typeof navigator !== 'undefined' && navigator.gpu ? navigator.gpu.getPreferredCanvasFormat() : 'bgra8';
  const dpr = typeof devicePixelRatio === 'number' ? Math.min(1.5, devicePixelRatio).toFixed(2) : '1.00';
  return `${SHADER_PREWARM.model}|${entry}|${format}|${dpr}`;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHADER_PREWARM.database, SHADER_PREWARM.version);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SHADER_PREWARM.store)) {
        req.result.createObjectStore(SHADER_PREWARM.store);
      }
    };
    req.onerror = () => reject(req.error ?? new Error('Cache de shaders indisponible.'));
    req.onblocked = () => reject(new Error('Cache de shaders verrouillé.'));
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}

export async function loadShaderCache(buildKey: string): Promise<ShaderManifest | null> {
  if (typeof indexedDB === 'undefined') return null;
  let db: IDBDatabase | null = null;
  try {
    db = await openCacheDb();
    const entry = await new Promise<unknown>((resolve, reject) => {
      const tx = db!.transaction(SHADER_PREWARM.store, 'readonly'),
        req = tx.objectStore(SHADER_PREWARM.store).get(SHADER_PREWARM.recordId);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return isShaderManifest(entry, buildKey) ? entry : null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function saveShaderCache(manifest: ShaderManifest): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  let db: IDBDatabase | null = null;
  try {
    db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(SHADER_PREWARM.store, 'readwrite');
      tx.objectStore(SHADER_PREWARM.store).put(manifest, SHADER_PREWARM.recordId);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Stockage plein ou bloqué : sans effet sur le studio.
  } finally {
    db?.close();
  }
}

/** Démarre le cache auto-apprenant sur `device` : lit IndexedDB puis précompile ou enregistre le premier visage. */
export function startShaderPrewarm(device: GPUDevice, buildKey = currentShaderBuildKey()): ShaderPrewarmHandle {
  const handle = installShaderPrewarm(device, {
    buildKey,
    record: true,
    onRecorded: manifest => {
      void saveShaderCache(manifest);
    },
  });
  void loadShaderCache(buildKey).then(manifest => {
    if (manifest) handle.open(manifest);
  });
  return handle;
}
