import type * as THREE from 'three/webgpu';
import { ContactVec3, type ContactFiber, type ContactReport } from './fiber-contact';

export interface ContactPacket {
  values: Float64Array;
  sizes: number[];
  names: string[];
  groups: number[][];
}
export interface ContactResult {
  positions: Float64Array;
  report: ContactReport;
}
export function packContacts(fibers: ContactFiber[], groups: number[][]): ContactPacket {
  const values = new Float64Array(fibers.reduce((s, f) => s + f.points.length * 6, 0));
  let cursor = 0;
  for (const f of fibers)
    for (let j = 0; j < f.points.length; j++) {
      const p = f.points[j]!;
      values[cursor++] = p.x;
      values[cursor++] = p.y;
      values[cursor++] = p.z;
      values[cursor++] = f.radii[j]!;
      values[cursor++] = f.mascara[j]!;
      values[cursor++] = f.dry[j]!;
    }
  return { values, sizes: fibers.map(f => f.points.length), names: fibers.map(f => f.group), groups };
}
export function unpackContacts(packet: ContactPacket): ContactFiber[] {
  let cursor = 0;
  return packet.sizes.map((size, i) => {
    const fiber: ContactFiber = { points: [], radii: [], mascara: [], dry: [], group: packet.names[i]! };
    for (let j = 0; j < size; j++) {
      fiber.points.push(
        new ContactVec3(
          packet.values[cursor]!,
          packet.values[cursor + 1]!,
          packet.values[cursor + 2]!,
        ) as unknown as THREE.Vector3,
      );
      fiber.radii.push(packet.values[cursor + 3]!);
      fiber.mascara.push(packet.values[cursor + 4]!);
      fiber.dry.push(packet.values[cursor + 5]!);
      cursor += 6;
    }
    return fiber;
  });
}
export function contactPositions(fibers: ContactFiber[]) {
  const positions = new Float64Array(fibers.reduce((s, f) => s + f.points.length * 3, 0));
  let cursor = 0;
  for (const f of fibers)
    for (const p of f.points) {
      p.toArray(positions, cursor);
      cursor += 3;
    }
  return positions;
}
