import { solveFiberContacts } from './fiber-contact';
import { provideContactKernel } from './fiber-contact-kernel';
import { FIBER_CONTACT_WASM } from './fiber-contact-kernel.generated';
import { unpackContacts, contactPositions, type ContactPacket } from './fiber-contact-data';

// Le worker embarque le noyau : la première réponse passe déjà par WebAssembly.
provideContactKernel(FIBER_CONTACT_WASM);

self.onmessage = ({ data }: MessageEvent<ContactPacket>) => {
  const fibers = unpackContacts(data),
    report = solveFiberContacts(fibers, data.groups),
    positions = contactPositions(fibers);
  self.postMessage({ positions, report }, { transfer: [positions.buffer] });
};
