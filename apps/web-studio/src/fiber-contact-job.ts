import { solveFiberContacts, type ContactFiber } from './fiber-contact';
import {
  contactPositions,
  packContacts,
  unpackContacts,
  type ContactPacket,
  type ContactResult,
} from './fiber-contact-data';

type Job = { packet: ContactPacket; resolve: (result: ContactResult | null) => void };
/** Un calcul en vol, une seule pose suivante. Les réponses périmées ne changent jamais la géométrie. */
export class FiberContactJob {
  private worker: Worker | null = null;
  private running: Job | null = null;
  private next: Job | null = null;
  private disposed = false;
  error: string | null = null;
  constructor() {
    if (typeof Worker !== 'undefined') {
      this.worker = new Worker(new URL('./fiber-contact-worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<ContactResult>) => {
        const job = this.running;
        this.running = null;
        job?.resolve(data);
        this.startNext();
      };
      this.worker.onerror = event => {
        this.error = event.message || 'Worker de collisions indisponible.';
        this.worker?.terminate();
        this.worker = null;
        const job = this.running;
        this.running = null;
        if (job) this.solveSync(job);
        this.startNext();
      };
    }
  }
  get asynchronous() {
    return this.worker !== null;
  }
  run(
    fibers: ContactFiber[],
    groups: number[][],
    packet: ContactPacket = packContacts(fibers, groups),
  ): Promise<ContactResult | null> {
    return new Promise(resolve => {
      if (this.disposed) {
        resolve(null);
        return;
      }
      this.next?.resolve(null);
      this.next = { packet, resolve };
      this.startNext();
    });
  }
  private solveSync(job: Job) {
    const fibers = unpackContacts(job.packet),
      report = solveFiberContacts(fibers, job.packet.groups);
    job.resolve({ report, positions: contactPositions(fibers) });
  }
  private startNext() {
    if (this.running || !this.next) return;
    const job = this.next;
    this.next = null;
    if (!this.worker) {
      this.solveSync(job);
      return;
    }
    this.running = job;
    // La copie transférée ne détache ni le cache de pose ni le paquet nécessaire au repli.
    const packet = { ...job.packet, values: job.packet.values.slice() };
    this.worker.postMessage(packet, [packet.values.buffer]);
  }
  dispose() {
    this.disposed = true;
    this.worker?.terminate();
    this.worker = null;
    this.running?.resolve(null);
    this.next?.resolve(null);
    this.running = null;
    this.next = null;
  }
}
