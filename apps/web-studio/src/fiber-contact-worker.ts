import { solveFiberContacts } from './fiber-contact';
import { unpackContacts, contactPositions, type ContactPacket } from './fiber-contact-data';

self.onmessage = ({ data }: MessageEvent<ContactPacket>) => {
  const fibers = unpackContacts(data),
    report = solveFiberContacts(fibers, data.groups),
    positions = contactPositions(fibers);
  self.postMessage({ positions, report }, { transfer: [positions.buffer] });
};
