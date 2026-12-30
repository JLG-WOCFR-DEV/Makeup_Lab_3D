import * as THREE from 'three/webgpu';
import {
  Fn,
  cameraPosition,
  cos,
  cross,
  float,
  fract,
  fwidth,
  max,
  mix,
  normalWorld,
  normalize,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  sqrt,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { MAKEUP_SPARKLE, type SparkleModel } from '../../../packages/paint-engine/src/sparkle';

export { MAKEUP_SPARKLE, type SparkleModel };

/**
 * Lumière vue par les facettes de makeup-sparkle-v1 : direction et radiance de la lumière clé, en monde.
 * Les uniformes sont partagés par le matériau ; `update()` les recopie à chaque image, sans recompilation.
 */
export class SparkleLight {
  readonly direction = uniform(new THREE.Vector3(0, 0, 1));
  readonly radiance = uniform(new THREE.Color(0, 0, 0));
  /** glint-shadow-v1 : part de la lampe reçue ; `null` = aucune ombre portée, le shader d'origine. */
  shadow: THREE.Node<'float'> | null = null;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  update(light: THREE.DirectionalLight) {
    light.getWorldPosition(this.from);
    light.target.getWorldPosition(this.to);
    const direction = this.from.sub(this.to);
    if (direction.lengthSq() > 1e-12) this.direction.value.copy(direction.normalize());
    this.radiance.value.copy(light.color).multiplyScalar(light.visible ? light.intensity : 0);
  }
}

const hash = (cell: THREE.Node<'vec2'>, seed: number) =>
  fract(sin(cell.dot(vec2(127.1 + seed * 7.13, 311.7 - seed * 3.71))).mul(43758.5453));

/**
 * Reflets des particules sur la peau maquillée. `weights` : (paillettes, micro-nacre) composés comme le facteur
 * spéculaire ; `coordinates` : coordonnées de peinture (UV1 canonique) ; `film` : couleur composée, qui teinte le reflet.
 * Chaque cellule d'UV porte au plus une facette, au hasard déterministe : présence, position, inclinaison et azimut.
 * Une facette ne renvoie la lumière clé que lorsque sa normale s'aligne sur le demi-vecteur : le scintillement suit la
 * caméra et la lumière. Une facette plus petite qu'un pixel reste un point dont l'énergie suit son aire ; quand une
 * cellule devient plus petite qu'un pixel, les facettes se fondent dans leur moyenne pour éviter le crénelage. Le terme s'ajoute à la lumière sortante (émission) :
 * il ne suit l'ombre portée qu'avec glint-shadow-v1 (`light.shadow`), sinon seulement le côté éclairé de la peau.
 */
export function sparkleGlints(
  weights: THREE.Node<'vec2'>,
  coordinates: THREE.Node<'vec2'>,
  film: THREE.Node<'vec3'>,
  light: SparkleLight,
): THREE.Node<'vec3'> {
  return Fn(() => {
    const n = normalize(normalWorld).toVar(),
      l = normalize(light.direction).toVar();
    const v = normalize(cameraPosition.sub(positionWorld)).toVar(),
      h = normalize(l.add(v)).toVar();
    const lit = smoothstep(0, 0.15, n.dot(l)).toVar();
    // Repère tangent quelconque, stable : seule la distribution des facettes compte.
    const helper = select(n.y.abs().lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0));
    const t = normalize(cross(helper, n)).toVar(),
      b = cross(n, t).toVar();
    const layer = (cells: number, density: number, radius: number, tilt: number, sharpness: number, seed: number) => {
      const p = coordinates.mul(cells).toVar(),
        cell = p.floor().toVar(),
        f = p.sub(cell).toVar();
      const present = select(hash(cell, seed).lessThan(density), float(1), float(0));
      const centre = vec2(hash(cell, seed + 1), hash(cell, seed + 2))
        .mul(1 - 2 * radius)
        .add(radius);
      const distance = f.sub(centre).length().toVar();
      // Taille d'un pixel en cellules : au-dessous d'une cellule par pixel, chaque facette reste un point (énergie
      // conservée : aire du disque / aire du pixel) ; au-delà, plusieurs facettes par pixel se fondent dans leur moyenne.
      const footprint = max(fwidth(p.x), fwidth(p.y)).max(1e-5).toVar();
      const disc = float(1)
        .sub(smoothstep(float(radius).sub(footprint.mul(0.5)), float(radius).add(footprint.mul(0.5)), distance))
        .mul(
          float(2 * radius)
            .div(footprint)
            .pow(2)
            .min(1),
        );
      const azimuth = hash(cell, seed + 3).mul(Math.PI * 2),
        angle = sqrt(hash(cell, seed + 4)).mul(tilt);
      const facet = normalize(
        n.mul(cos(angle)).add(
          t
            .mul(cos(azimuth))
            .add(b.mul(sin(azimuth)))
            .mul(sin(angle)),
        ),
      );
      const flake = present.mul(disc).mul(pow(max(facet.dot(h), 0), sharpness));
      // Moyenne d'une cellule non résolue : couverture du disque × part du cône d'inclinaisons couverte par le lobe
      // (≈ 1 / ((s + 1)(1 − cos θ))), tant que le demi-vecteur reste dans ce cône.
      const average = density * Math.PI * radius * radius * Math.min(1, 1 / ((sharpness + 1) * (1 - Math.cos(tilt))));
      const mean = float(average).mul(smoothstep(Math.cos(tilt), Math.cos(tilt * 0.6), n.dot(h)));
      return mix(flake, mean, smoothstep(0.7, 1.5, footprint));
    };
    const glitter = layer(
      MAKEUP_SPARKLE.glitterCells,
      MAKEUP_SPARKLE.glitterDensity,
      MAKEUP_SPARKLE.glitterRadius,
      MAKEUP_SPARKLE.glitterTilt,
      MAKEUP_SPARKLE.glitterSharpness,
      0,
    );
    const pearl = layer(
      MAKEUP_SPARKLE.pearlCells,
      MAKEUP_SPARKLE.pearlDensity,
      MAKEUP_SPARKLE.pearlRadius,
      MAKEUP_SPARKLE.pearlTilt,
      MAKEUP_SPARKLE.pearlSharpness,
      11,
    );
    const peak = max(max(film.x, film.y), max(film.z, 1e-3));
    const tint = mix(vec3(1), film.div(peak), MAKEUP_SPARKLE.tint);
    const energy = glitter
      .mul(weights.x)
      .mul(MAKEUP_SPARKLE.glitterGain)
      .add(pearl.mul(weights.y).mul(MAKEUP_SPARKLE.pearlGain));
    const seen = light.shadow ? lit.mul(light.shadow) : lit;
    return tint.mul(light.radiance).mul(energy.mul(seen));
  })();
}
