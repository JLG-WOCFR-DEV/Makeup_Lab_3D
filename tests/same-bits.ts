/**
 * Bit-for-bit equality of two typed arrays of the same kind. Stricter than `toEqual` (it tells -0 from 0)
 * and about a thousand times faster on MetaHuman attributes, where `toEqual` took seconds under load.
 */
export const sameBits = (a: ArrayBufferView, b: ArrayBufferView) =>
  a.constructor === b.constructor &&
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
