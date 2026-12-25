import type { CanonicalUV } from '../packages/domain/src';
import { PressIntake, type PressHost } from '../apps/web-studio/src/press-intake';
import type { StudioOptions } from '../apps/web-studio/src/studio-types';

/**
 * Réception des gestes sans navigateur : viser rend `u = x / 1000`, déposer écrit au journal. Un geste porte le numéro
 * de son appui et son produit.
 */
export function pressIntake(options: Partial<StudioOptions> = {}) {
  const log: string[] = [],
    strokes: { id: string; press: number; samples: { uv: CanonicalUV; at: number }[] }[] = [],
    notices: string[] = [],
    state = { ready: true, error: null as string | null, preparing: false, closed: false },
    flags = { posing: false, paints: true };
  let active: (typeof strokes)[number] | null = null;
  const host: PressHost = {
    options: { tool: 'deposit', productId: 'a', ...options } as StudioOptions,
    state: () => state,
    hit: (x, y) => ({ x, y }) as never,
    uvOf: hit => ({ u: (hit as unknown as { x: number }).x / 1000, v: 0.5 }),
    lastUV: () => active?.samples.at(-1)?.uv,
    openPress: () => active?.press,
    deposit(e, _hit, at, uv) {
      if (!uv) return host.finishStroke(false, true);
      if (!active) {
        // Le studio clôt toujours ce qui précède avant d'ouvrir un geste.
        host.finishStroke(false, true);
        active = { id: `g${intake.press}${host.options.productId}`, press: intake.press, samples: [] };
        strokes.push(active);
      }
      active.samples.push({ uv, at });
      log.push(`${active.id}:${e.clientX}@${Math.round(at - intake.strokeStart)}`);
    },
    finishStroke(_keep, keepTouch) {
      if (!keepTouch) intake.flush(false);
      if (active) log.push(`fin ${active.id}`);
      active = null;
    },
    zoneReady() {},
    strokeCount: () => strokes.length,
    openPose: (x, y) => host.hit(x, y),
    posing: () => flags.posing,
    leavePose: () => (flags.posing = false),
    pressBegan() {},
    pressEnded() {},
    capturePointer() {},
    contextKey: (o = host.options) => `${o.tool}|${o.productId}`,
    paints: () => flags.paints,
    announce: message => notices.push(message),
    refresh() {},
  };
  const intake = new PressIntake(host);
  return { intake, host, state, flags, log, strokes, notices };
}

export const pointer = (type: string, x: number, more: Partial<PointerEvent> = {}) =>
  ({ type, clientX: x, clientY: 100, pointerId: 1, pointerType: 'mouse', ...more }) as PointerEvent;
