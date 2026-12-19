"""Réapplique les ajouts locaux de l'étude sur le code recalé. Idempotent, limité au worktree d'étude.
Les visages etude-sydney / etude-scarlett, les coupes et les teintes restent hors du dépôt principal.
"""
import re
from pathlib import Path
src = Path(__file__).resolve().parents[2] / 'apps/web-studio/src'


def patch(name, before, after, marker):
    path = src / name
    text = path.read_text()
    if marker in text:
        return
    if before not in text:
        raise SystemExit(f'{name} : ancre introuvable : {before[:60]}')
    path.write_text(text.replace(before, after, 1))
    print('patché', name)


patch('metahuman-faces.ts', "  { id: 'tuya', label: 'Tuya' },\n",
      "  { id: 'tuya', label: 'Tuya' },\n  { id: 'etude-sydney', label: 'Étude S' },\n  { id: 'etude-scarlett', label: 'Étude J' },\n", 'etude-sydney')
patch('avatar-hair.ts', "  { id: 'long-side-waves', label: 'Longues ondulations · raie de côté', group: 'long' },\n",
      "  { id: 'long-side-waves', label: 'Longues ondulations · raie de côté', group: 'long' },\n"
      "  { id: 'etude-sydney-waves', label: 'Étude · ondulations blondes', group: 'long' },\n"
      "  { id: 'etude-scarlett-curls', label: 'Étude · boucles rousses', group: 'long' },\n", 'etude-sydney-waves')
patch('hair-motion.ts', "  'long-side-waves': { amplitude: .0023, root: 'scalp' },\n",
      "  'long-side-waves': { amplitude: .0023, root: 'scalp' },\n"
      "  'etude-sydney-waves': { amplitude: .0023, root: 'scalp' },\n"
      "  'etude-scarlett-curls': { amplitude: .0023, root: 'scalp' },\n", 'etude-sydney-waves')
patch('hair-shading.ts', "  { id: 'beige-blond', label: 'Blond beige', eumelanin: .22, pheomelanin: .18 },\n",
      "  { id: 'beige-blond', label: 'Blond beige', eumelanin: .22, pheomelanin: .18 },\n"
      "  { id: 'etude-ombre', label: 'Étude · blond à racines', eumelanin: .30, pheomelanin: .05 },\n"
      "  { id: 'etude-roux', label: 'Étude · roux', eumelanin: .10, pheomelanin: 1.9 },\n", 'etude-ombre')
patch('hair-shading.ts', "'beige-blond': { eumelanin: .07, pheomelanin: .03 },",
      "'beige-blond': { eumelanin: .07, pheomelanin: .03 }, 'etude-ombre': { eumelanin: .15, pheomelanin: .16 }, 'etude-roux': { eumelanin: .012, pheomelanin: .95 },", 'etude-roux\': { eumelanin')
patch('eye-color.ts', "srgb: '#60686d'", "srgb: '#39403b'", '#39403b')

# Liens vers les assets courants du dépôt principal ; les coupes d'étude restent des fichiers réels locaux.
main = src.parents[5] / 'apps/web-studio/public/assets/avatars/makeup-neutral'
local = src.parent / 'public/assets/avatars/makeup-neutral'
for folder, origin in ((local, main), (local / 'hair', main / 'hair')):
    for item in origin.iterdir():
        link = folder / item.name
        if item.name == 'manifest.json' and folder == local / 'hair':
            continue
        if not link.exists() and not link.is_symlink():
            link.symlink_to(item)
            print('lien', item.name)

# Dégradé racines → pointes des teintes d'étude, porté par les matériaux volumétriques. Local, non versionné.
patch('hair-shading.ts', "export function setHairTint(id: HairTint) {\n  const tint = hairTint(id), v10 = HAIR_TINTS_V10[id];\n",
      "const tipEumelanin = uniform(HAIR_TINTS[0].eumelanin), tipPheomelanin = uniform(HAIR_TINTS[0].pheomelanin), streakAmount = uniform(0), tintExtra = uniform(new THREE.Vector3());\n"
      "const HAIR_OMBRE: Partial<Record<HairTint, { tipEumelanin: number; tipPheomelanin: number; streak: number; extra: [number, number, number] }>> = { 'etude-ombre': { tipEumelanin: .03, tipPheomelanin: .17, streak: .08, extra: [0, 0, 0] }, 'etude-roux': { tipEumelanin: .007, tipPheomelanin: .8, streak: .06, extra: [0, .22, .42] } };\n"
      "export function setHairTint(id: HairTint) {\n  const tint = hairTint(id), v10 = HAIR_TINTS_V10[id];\n"
      "  const ombre = HAIR_OMBRE[id]; tipEumelanin.value = ombre?.tipEumelanin ?? v10.eumelanin; tipPheomelanin.value = ombre?.tipPheomelanin ?? v10.pheomelanin; streakAmount.value = ombre?.streak ?? 0; tintExtra.value.set(...(ombre?.extra ?? [0, 0, 0]));\n", 'HAIR_OMBRE')
patch('hair-shading.ts', "  const sigma = asVec3(vector3(HAIR_SHADING.eumelaninSigma).mul(volumetric ? eumelaninV10.mul(locks.eumelanin) : eumelanin).add(vector3(HAIR_SHADING.pheomelaninSigma).mul(volumetric ? pheomelaninV10.mul(locks.pheomelanin) : pheomelanin)).mul(melanin));\n",
      "  const lengthwise = smoothstep(4, -16, asFloat(positionWorld.y));\n"
      "  const strand = geometric ? float(1) : float(1).add(geometryAttribute('hairCoverageSeed', 'float').sub(.5).mul(2).mul(streakAmount));\n"
      "  const sigma = asVec3(vector3(HAIR_SHADING.eumelaninSigma).mul(volumetric ? mix(eumelaninV10, tipEumelanin, lengthwise).mul(locks.eumelanin) : eumelanin).add(vector3(HAIR_SHADING.pheomelaninSigma).mul(volumetric ? mix(pheomelaninV10, tipPheomelanin, lengthwise).mul(locks.pheomelanin) : pheomelanin)).mul(melanin).mul(volumetric ? strand : float(1)).add(volumetric ? tintExtra : vec3(0)));\n", 'lengthwise = smoothstep(4')

# Canal d'étude broadSmile : ajouté en fin de liste, accepté en plus des seize canaux publiés.
patch('face-motion.ts', "'softSmile', 'breath', 'softSquint', 'jawRelax'] as const;", "'softSmile', 'breath', 'softSquint', 'jawRelax', 'broadSmile'] as const;", "'broadSmile'] as const")
patch('face-motion-rig.ts', "|| JSON.stringify(meta.channels) !== JSON.stringify(FACE_MOTION_CHANNELS)) throw", "|| JSON.stringify(meta.channels) !== JSON.stringify(FACE_MOTION_CHANNELS.slice(0, meta.channels.length)) || meta.channels.length < 16) throw", 'FACE_MOTION_CHANNELS.slice(0, meta.channels.length)')

# Essai local : http://localhost:3019/?sourire fige la pose souriante d'étude dans le vrai studio.
patch('App.tsx', "    if (import.meta.env.DEV) window.__makeupLab = instance;\n",
      "    if (import.meta.env.DEV) window.__makeupLab = instance;\n"
      "    if (new URLSearchParams(location.search).has('sourire')) {\n"
      "      const smile = new Float32Array(FACE_MOTION_CHANNELS.length); smile[FACE_MOTION_CHANNELS.indexOf('broadSmile')] = 1; smile[FACE_MOTION_CHANNELS.indexOf('softSquint')] = .25;\n"
      "      const pinning = setInterval(() => { if (studio.current !== instance) clearInterval(pinning); else instance.pinFaceMotion(smile); }, 1000);\n"
      "    }\n", "has('sourire')")
patch('App.tsx', "declare global { interface Window { __makeupLab?: Studio } }", "import { FACE_MOTION_CHANNELS } from './face-motion';\ndeclare global { interface Window { __makeupLab?: Studio } }", "import { FACE_MOTION_CHANNELS } from './face-motion';")

# Ombre allégée des coupes d'étude : une copie de cartes sur cinq, opacité compensée, une image sur deux en mouvement.
patch('avatar-hair.ts', "  beginShadow(full = false) {\n    const entries = this.strands.filter(",
      "  /** Coupes d'étude : leurs cartes sont rangées par copie, la première suffit à l'ombre. */\n"
      "  get shadowStride() { return this.style.startsWith('etude-') ? ETUDE_SHADOW_STRIDE : 1; }\n"
      "  beginShadow(full = false) {\n"
      "    const fibres = this.beginFibreShadow(full), stride = this.shadowStride;\n"
      "    if (stride === 1) return { ...fibres, cardWeight: 1 };\n"
      "    const saved = this.meshes.map(mesh => ({ geometry: mesh.geometry, range: { ...mesh.geometry.drawRange } }));\n"
      "    for (const { geometry } of saved) geometry.setDrawRange(0, Math.floor((geometry.index?.count ?? 0) / stride / 3) * 3);\n"
      "    return { weight: fibres.weight, cardWeight: stride, restore() { fibres.restore(); for (const { geometry, range } of saved) geometry.setDrawRange(range.start, range.count); } };\n"
      "  }\n"
      "  private beginFibreShadow(full = false) {\n    const entries = this.strands.filter(", 'beginFibreShadow')
patch('avatar-hair.ts', "export function hairStyleLabel(", "const ETUDE_SHADOW_STRIDE = 5;\nexport function hairStyleLabel(", 'ETUDE_SHADOW_STRIDE = 5')
patch('hair-shading.ts', "enabled: uniform(0), strandWeight: uniform(1),", "enabled: uniform(0), strandWeight: uniform(1), cardWeight: uniform(1),", 'cardWeight: uniform(1)')
patch('hair-shading.ts', ".select(deep.strandWeight, deep.coverage.r), s = deepCoordinates", ".select(deep.strandWeight, deep.coverage.r.mul(deep.cardWeight)), s = deepCoordinates", 'deep.coverage.r.mul(deep.cardWeight)')
patch('hair-shading.ts', "const sample = hair.beginShadow?.(this.fullFibres); deep.strandWeight.value = sample?.weight ?? 1;",
      "const sample = hair.beginShadow?.(this.fullFibres) as { weight: number; cardWeight?: number; restore(): void } | undefined; deep.strandWeight.value = sample?.weight ?? 1; deep.cardWeight.value = sample?.cardWeight ?? 1;", 'deep.cardWeight.value = sample')
patch('hair-shading.ts', "sample?.restore(); deep.strandWeight.value = 1;", "sample?.restore(); deep.strandWeight.value = 1; deep.cardWeight.value = 1;", 'deep.cardWeight.value = 1;')
patch('hair-shading.ts', "    if (!this.forceUpdate && hair.shadowRevision !== undefined && this.cache.matches(hair, state)) { this.cacheHits++; return; }\n",
      "    if (!this.forceUpdate && hair.shadowRevision !== undefined && this.cache.matches(hair, state)) { this.cacheHits++; return; }\n"
      "    if (((hair as { shadowStride?: number }).shadowStride ?? 1) > 1 && this.renderedPasses > 0 && !this.forceUpdate && (this.skipFrame = !this.skipFrame)) return;\n", 'this.skipFrame = !this.skipFrame')
patch('hair-shading.ts', "  /** Proof harnesses only: render as if the map were empty, to measure what it changes. */\n", "  private skipFrame = false;\n  /** Proof harnesses only: render as if the map were empty, to measure what it changes. */\n", 'private skipFrame')

# Coupes d'étude : moitié moins de fibres, les cartes plus nombreuses portent déjà la masse.
patch('avatar-hair.ts', "    this.strandAmount = fibreAmount(amount);\n    this.fibreMode = mode;\n", "    this.strandAmount = fibreAmount(amount) * (this.style.startsWith('etude-') ? .5 : 1);\n    this.fibreMode = mode;\n", "startsWith('etude-') ? .5 : 1")
patch('avatar-hair.ts', "    if (stableShadow && (fibreAmount(amount) !== this.strandAmount || mode !== this.fibreMode)) this.shadowRevision++;\n", "    if (stableShadow && (fibreAmount(amount) * (this.style.startsWith('etude-') ? .5 : 1) !== this.strandAmount || mode !== this.fibreMode)) this.shadowRevision++;\n", "amount) * (this.style.startsWith('etude-') ? .5 : 1) !== this.strandAmount")
