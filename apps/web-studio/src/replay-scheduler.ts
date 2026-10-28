/** adaptive = timer while visible (the GPU queue drains between chunks), posted task while hidden (no timer throttling). */
export type ReplayScheduler = 'adaptive' | 'task' | 'timeout';

/**
 * Yields to input and rendering between bounded replay chunks. While visible, a timer leaves
 * the GPU time to drain: posted tasks saturated its queue and stretched frames to 83 ms.
 * While hidden there is no frame to protect, and a posted task avoids timer throttling.
 */
export function yieldForReplay(scheduler: ReplayScheduler) {
  const task = scheduler === 'task' || scheduler === 'adaptive' && document.visibilityState === 'hidden';
  if (!task) return new Promise<void>(resolve => setTimeout(resolve, 0));
  return new Promise<void>(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
    channel.port2.postMessage(null);
  });
}
