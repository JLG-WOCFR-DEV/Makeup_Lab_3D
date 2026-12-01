// Lecteur DNA Epic (génération 2, big-endian), limité aux couches utiles au bake
// hors ligne : descripteur, définition, comportement et géométrie.
// Format d’après RigLogicLib/Private/dna/DNA.h (UE 5.8).
import { readFileSync } from 'node:fs';

class Stream {
  constructor(buffer, offset = 0) {
    this.view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    this.bytes = buffer;
    this.at = offset;
  }
  u8() {
    const v = this.view.getUint8(this.at);
    this.at += 1;
    return v;
  }
  u16() {
    const v = this.view.getUint16(this.at);
    this.at += 2;
    return v;
  }
  u32() {
    const v = this.view.getUint32(this.at);
    this.at += 4;
    return v;
  }
  f32() {
    const v = this.view.getFloat32(this.at);
    this.at += 4;
    return v;
  }
  string() {
    const n = this.u32(),
      v = this.bytes.toString('utf8', this.at, this.at + n);
    this.at += n;
    return v;
  }
  list(read) {
    const n = this.u32(),
      out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = read();
    return out;
  }
  u16s() {
    const n = this.u32(),
      out = new Uint16Array(n);
    for (let i = 0; i < n; i++) out[i] = this.view.getUint16(this.at + i * 2);
    this.at += n * 2;
    return out;
  }
  u32s() {
    const n = this.u32(),
      out = new Uint32Array(n);
    for (let i = 0; i < n; i++) out[i] = this.view.getUint32(this.at + i * 4);
    this.at += n * 4;
    return out;
  }
  f32s() {
    const n = this.u32(),
      out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = this.view.getFloat32(this.at + i * 4);
    this.at += n * 4;
    return out;
  }
  vec3s() {
    return { x: this.f32s(), y: this.f32s(), z: this.f32s() };
  }
}

function indexTable(buffer) {
  const s = new Stream(buffer);
  const signature = buffer.toString('latin1', 0, 3);
  s.at = 3;
  if (signature !== 'DNA') throw new Error('Signature DNA absente.');
  const generation = s.u16(),
    version = s.u16();
  if (generation !== 2) throw new Error(`Génération DNA non prise en charge : ${generation}`);
  const entries = s.list(() => {
    const id = buffer.toString('latin1', s.at, s.at + 4);
    s.at += 4;
    return { id, generation: s.u16(), version: s.u16(), offset: s.u32(), size: s.u32() };
  });
  return { generation, version, entries };
}

function lodMapping(s) {
  return { lods: s.u16s(), indices: s.list(() => s.u16s()) };
}

function readDescriptor(s) {
  const out = {
    name: s.string(),
    archetype: s.u16(),
    gender: s.u16(),
    age: s.u16(),
    metadata: s.list(() => [s.string(), s.string()]),
  };
  out.translationUnit = s.u16();
  out.rotationUnit = s.u16();
  out.coordinateSystem = [s.u16(), s.u16(), s.u16()];
  out.lodCount = s.u16();
  out.maxLOD = s.u16();
  out.complexity = s.string();
  out.dbName = s.string();
  return out;
}

function readDefinition(s) {
  const lodJoint = lodMapping(s),
    lodBlend = lodMapping(s),
    lodAnimated = lodMapping(s),
    lodMesh = lodMapping(s);
  const names = () => s.list(() => s.string());
  const gui = names(),
    raw = names(),
    joints = names(),
    blend = names(),
    animated = names(),
    meshes = names();
  const meshBlend = { from: s.u16s(), to: s.u16s() };
  const hierarchy = s.u16s(),
    translations = s.vec3s(),
    rotations = s.vec3s();
  return {
    lodJoint,
    lodBlend,
    lodAnimated,
    lodMesh,
    gui,
    raw,
    joints,
    blend,
    animated,
    meshes,
    meshBlend,
    hierarchy,
    translations,
    rotations,
  };
}

function readConditionals(s) {
  return { input: s.u16s(), output: s.u16s(), from: s.f32s(), to: s.f32s(), slope: s.f32s(), cut: s.f32s() };
}

function readBehavior(s) {
  const psdCount = s.u16(),
    conditionals = readConditionals(s);
  const psds = { rows: s.u16s(), columns: s.u16s(), values: s.f32s() };
  const rowCount = s.u16(),
    colCount = s.u16();
  const groups = s.list(() => ({
    lods: s.u16s(),
    inputs: s.u16s(),
    outputs: s.u16s(),
    values: s.f32s(),
    joints: s.u16s(),
  }));
  return { psdCount, conditionals, psds, rowCount, colCount, groups };
}

function readMesh(s) {
  const size = s.u32(),
    start = s.at;
  const positions = s.vec3s();
  const uv = { u: s.f32s(), v: s.f32s() };
  const normals = s.vec3s();
  const layouts = { positions: s.u32s(), uvs: s.u32s(), normals: s.u32s() };
  const faces = s.list(() => s.u32s());
  const maxInfluence = s.u16();
  const skin = s.list(() => ({ weights: s.f32s(), joints: s.u16s() }));
  s.at = start + size;
  return { positions, uv, normals, layouts, faces, maxInfluence, skin };
}

export function readDNA(path) {
  const buffer = readFileSync(path),
    table = indexTable(buffer);
  const layer = id => {
    const entry = table.entries.find(e => e.id === id);
    if (!entry) throw new Error(`Couche ${id} absente.`);
    return new Stream(buffer, entry.offset);
  };
  const descriptor = readDescriptor(layer('desc')),
    definition = readDefinition(layer('defn')),
    behavior = readBehavior(layer('bhvr'));
  const geom = layer('geom');
  const meshes = geom.list(() => readMesh(geom));
  return { table, descriptor, definition, behavior, meshes };
}
