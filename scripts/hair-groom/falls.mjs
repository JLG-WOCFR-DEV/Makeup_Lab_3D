// Cheveux qui tombent (carrés, et longueurs à venir) : chaque cheveu part de la raie, glisse sur la tête, la quitte là où
// elle se dérobe, tombe d'aplomb et s'arrête au trait de coupe. Aucune donnée de coiffure Epic.
import {
  CENTRE,
  above,
  add,
  angles,
  clamp,
  cross,
  direction,
  dot,
  hairline,
  length,
  lerp,
  mix,
  noise,
  random,
  scale,
  scalp,
  slerp,
  smooth,
  unit,
} from './kit.mjs';
import { NECK, neck } from './head.mjs';
import { layerOf, onBust } from '../../apps/web-studio/src/hair-drape.ts';
import { contour, cover, layer, pick, rad, spiral, tangent } from './layers.mjs';

const DOWN = [0, -1, 0],
  STEP = 0.0055,
  MOST = 78;

/** Garde au-dessus du cou : la pointe rentrée le frôle sans y entrer. */
const CLEAR = 0.004;
const offNeck = q => {
  const skin = neck(...q),
    [x, y, z] = [q[0], q[1], q[2] - NECK.z],
    r = Math.hypot(x, z);
  return skin && r < skin + CLEAR ? [(x / r) * (skin + CLEAR), y, NECK.z + (z / r) * (skin + CLEAR)] : q;
};

/** Au moins 0,7 mm au-dessus de la peau ; rien sous le buste modélisé. */
const clear = q => {
  const v = add(q, CENTRE, -1),
    d = unit(v),
    least = scalp(d) + 0.0007;
  return Number.isFinite(least) && length(v) < least ? add(CENTRE, d, least) : q;
};

/** Adoucit les coudes sans bouger la racine ni les premiers points ; la pointe coupée reste sur le trait. */
const relax = path => {
  for (let pass = 0; pass < 3; pass++)
    for (let k = 4; k < path.length - 1; k++) path[k] = clear(lerp(path[k], lerp(path[k - 1], path[k + 1], 0.5), 0.5));
  path[path.length - 1] = clear(path.at(-1));
};

/** Coude serré ou saut : le cheveu a buté sur le cou ou l'épaule. */
const broken = path =>
  path.some((q, k) => {
    if (!k || k > path.length - 2) return false;
    const a = add(q, path[k - 1], -1),
      b = add(path[k + 1], q, -1),
      [la, lb] = [length(a), length(b)];
    return la > 0.015 || (la > 0.002 && lb > 0.002 && dot(a, b) < -0.15 * la * lb);
  });

/**
 * `P.part` : raie, de l'avant (azimut, angle polaire) au sommet arrière ; `wander` (facultatif) : raie en zigzag, qui ne
 * creuse pas le sommet (`size` en radians, `every` en 72es de raie). `P.hem` : hauteur du trait de coupe en mètres
 * selon l'azimut. `P.shell` : épaisseur au sommet, sur les côtés et à l'arrière. `P.under` : pointes rentrées vers le cou.
 * `P.steady` (facultatif) : repère de mèche transporté le long du trajet, pour les longueurs qui touchent le cou ou
 * les épaules ; les carrés courts gardent leur repère d'origine, donc leurs fichiers.
 * `P.forward` (facultatif) : les côtés tombent vers l'avant et couvrent l'oreille ; `P.ahead` : azimuts entre
 * lesquels cet élan s'éteint, de l'arrière vers l'avant (rapprochés, un creux s'ouvre derrière l'oreille).
 * `P.layers` (facultatif) : étages. `top`, `side` : longueur en mètres au sommet et sur les côtés, au-delà de quoi seul le
 * trait de coupe compte ; `free` : angles polaires entre lesquels la longueur se libère (rapprochés, l'étage
 * décroche) ; `taper` : part d'effilé ; `flick` : pointes rebiquées vers l'extérieur, `span` : sur quelle longueur ;
 * `above` : hauteurs entre lesquelles elles rebiquent de plus en plus (plus bas, la pose sur le buste les redresserait).
 * `P.fringe.open` (facultatif) : la frange s'ouvre au milieu et file vers les tempes.
 * `P.fringe.whole` (facultatif) : ouverte ou non, la frange reste d'un seul tenant, sans séparation au milieu.
 * `P.fringe.knot` (facultatif) : cheveux courts qui couvrent la jonction de la raie et de la frange.
 * `P.fringe.turn` (facultatif) : frange longue en mèches de visage, qui reviennent vers la joue sur `span` mètres et
 * laissent les yeux dégagés.
 * `P.fringe.flick` (facultatif) : pointes des mèches de visage rejetées en arrière et vers l'extérieur (`turn`) sur leurs
 * `span` derniers mètres.
 * `P.wave.sheet` (facultatif) : accord des ondulations entre mèches voisines, 0 à 1.
 * `P.wave.crest` (facultatif) : crans en phase dans l'espace et non mèche par mèche, donc en lignes continues autour de la
 * tête. `high` : hauteurs entre lesquelles ils naissent ; `lean` : tours de phase par tour de tête (entier ; 1 : les deux
 * côtés du visage se répondent en miroir) ; `depth` : relief vers l'extérieur ; `fill` : part de ce relief
 * gardée par les cheveux du dessous ; `stray` : désaccord d'une mèche.
 * `P.crown` (facultatif) : cheveux en plus (`extra`) au sommet, jusqu'à l'angle `polar`, et hauteur (`most`)
 * au-delà de laquelle un cheveu isolé est écarté : un dessus gonflé reste plein et net.
 * `P.ears` (facultatif) : cheveux en plus (`extra`) au-dessus de l'oreille, autour de `azimuth` ± `half` degrés et sous
 * l'angle `polar` : quand les côtés s'arrêtent à l'oreille, la mèche s'y ouvre et laisse voir le crâne.
 * `P.drape` (facultatif) : longueurs posées sur le buste (hair-drape.ts). `field` : distance à la peau ; `front` : azimut
 * en degrés en deçà duquel une mèche passe devant l'épaule, les autres derrière (deux valeurs : côté x < 0 de la raie, puis x > 0) ; `steer` : force de ce partage ;
 * `most` : nombre de pas d'un cheveu ; `span` : pas entre deux points gardés sous la mâchoire ; `thin` : longueur de
 * l'effilé, en mètres ; `width` : largeur relative.
 * `P.sides` (facultatif) : mèches latérales coupées net, à part de la frange et des longueurs : de la frange à l'azimut `to`
 * (degrés), au-delà de l'angle polaire `polar`, jusqu'à la hauteur `y` ; `ahead` : élan vers l'avant, contre la frange ;
 * `clear` : distance au milieu du visage, en mètres, sous laquelle aucune ne tombe devant l'œil.
 * `P.clear` (facultatif) : même distance pour les longueurs, 0,056 m par défaut.
 * `P.fringe` (facultatif) : demi-largeur en degrés, profondeur en radians, trait de coupe selon l'azimut.
 */
export function falls(P) {
  const rand = random(P.seed),
    line = hairline(P.line),
    hem = contour(P.hem),
    front = direction(rad(P.part.front[0]), P.part.front[1]),
    crown = direction(rad(P.part.crown[0]), P.part.crown[1]),
    normal = unit(cross(front, crown)),
    across = Math.sign(normal[0]),
    wander = P.part.wander,
    arc = wander
      ? Array.from({ length: 73 }, (_, i) => {
          const zigzag =
            wander.size * ((i / wander.every) % 2 < 1 ? 1 : -1) * (0.6 + 0.8 * Math.abs(noise(i * 0.37, 5)));
          return unit(add(slerp(front, crown, i / 72), normal, zigzag * smooth(0, 6, i)));
        })
      : Array.from({ length: 25 }, (_, i) => slerp(front, crown, i / 24)),
    D = P.drape,
    // Sous la mâchoire, une longue mèche suit le buste entier, plus seulement le cou.
    onNeck = D ? (q, root) => onBust(D.field, q, layerOf(above(root, 0.0008))) : offNeck,
    F = P.fringe && { ...P.fringe, cut: contour(P.fringe.hem) },
    S = P.sides,
    W = P.wave.crest,
    // Mèches : 0 et 1 de part et d'autre de la raie, 2 et 3 la frange, 4 et 5 les mèches latérales.
    isBang = kind => kind === 2 || kind === 3,
    strands = [];
  const inside = d => {
    const [azimuth, polar] = angles(d);
    return line(azimuth) - polar;
  };
  /**
   * Rayon de peau à dégager dans la direction `d` ; rien sous le buste modélisé. Hors de la lisière, la mèche passe à
   * quelques millimètres du visage et du cou : posée dessus, elle les teinterait comme un cuir chevelu.
   */
  const skinAt = (d, polar, blend) => {
    const r = scalp(d);
    if (!Number.isFinite(r) || polar >= (D ? 2.25 : 2.72)) return 0;
    const azimuth = Math.atan2(d[0], d[2]);
    return mix(r, cover(d) + 0.0045 * smooth(0, 0.12, polar - line(azimuth)), blend);
  };
  const nearestPart = d => {
    let best = arc[0],
      near = -2;
    for (const q of arc) {
      const v = dot(q, d);
      if (v > near) {
        best = q;
        near = v;
      }
    }
    return [best, Math.acos(clamp(near, -1, 1))];
  };
  /** Côté de la raie. */
  const beside = d => dot(normal, d) - (wander ? dot(normal, nearestPart(d)[0]) : 0);
  /** Sens de pousse : on s'éloigne de la raie, un peu vers l'arrière devant l'oreille pour dégager le visage. */
  const flow = d => {
    const [from] = nearestPart(d),
      away = tangent(d, scale(from, -1)),
      // Sur le front, la mèche file de côté et vers l'arrière ; elle ne descend qu'une fois la tempe passée.
      ahead = smooth(0.05, 0.75, d[2]) * smooth(1.15, 0.7, Math.abs(angles(d)[0]) * 0.9);
    const field = unit(
      add(
        add(away, tangent(d, DOWN), 0.25 * (1 - ahead * P.back)),
        tangent(d, [Math.sign(beside(d)) * across, 0, -1]),
        P.back * ahead,
      ),
    );
    if (!P.forward) return field;
    const [azimuth, polar] = angles(d),
      a = Math.abs(azimuth),
      around = smooth(0.5, 1, a) * smooth(...(P.ahead ?? [2.5, 1.7]), a) * smooth(0.6, 1.1, polar);
    return unit(add(field, tangent(d, [0, -0.3, 1]), P.forward * around));
  };
  const inFringe = d => {
    if (!F) return false;
    const [azimuth, polar] = angles(d),
      a = Math.abs((azimuth * 180) / Math.PI);
    // Triangle : profond au milieu, nul aux tempes.
    // Ouverte, la frange se fond dans les côtés : sa limite est irrégulière, aucune raie n'en fait le tour.
    const loose = F.open
      ? 0.13 * noise(d[0] * 9 + 5, d[1] * 9, d[2] * 9) + 0.06 * noise(d[0] * 30, d[1] * 30, d[2] * 30)
      : 0;
    return polar > line(azimuth) - F.depth * (1 - smooth(F.half * 0.45, F.half, a)) + loose && a < F.half;
  };
  const inSides = d => {
    if (!S) return false;
    const [azimuth, polar] = angles(d);
    return polar > S.polar && Math.abs(azimuth) < rad(S.to);
  };
  const shell = d => {
    const [azimuth, polar] = angles(d),
      behind = smooth(1.7, 2.6, Math.abs(azimuth));
    return mix(P.shell.top, mix(P.shell.side, P.shell.behind, behind), smooth(0.55, 1.45, polar));
  };

  /** Longueur d'étage d'une racine : courte au sommet, de plus en plus longue en descendant, puis libre. */
  const tier = d => {
    const [azimuth, polar] = angles(d),
      { top, side, front = 1, free = [1.15, 1.6] } = P.layers,
      down = smooth(0.15, 1.05, polar);
    // Devant, les étages encadrent le visage.
    return (
      mix(top, side, down) * mix(1, front, smooth(1.3, 0.5, Math.abs(azimuth)) * down) + 0.35 * smooth(...free, polar)
    );
  };
  /** Trajet d'un cheveu ; `lock` porte ce que partage sa mèche, `long` sa longueur s'il y a des étages. */
  const walk = (root, lock, own, bang, long = Infinity) => {
    const out = root[0] < 0 ? -1 : 1,
      path = [above(root, -0.0004)],
      [, fromPart] = nearestPart(root),
      grow =
        lock.side >= 4
          ? d => unit(add(flow(d), tangent(d, [0, -0.5, 1]), S.ahead * smooth(0.25, 0.6, angles(d)[1])))
          : flow,
      // Ce qui naît haut recouvre ce qui naît bas.
      rise = bang ? 1 : mix(P.inner, 1, smooth(1.5, 0.35, fromPart));
    let p = above(root, 0.0008),
      dir = bang ? tangent(root, F.turn ? [F.open * out, -0.35, 0.2] : [(F.open ?? 0) * out, -1, 0.6]) : grow(root);
    dir = unit(add(dir, cross(root, dir), lock.veer + own.veer));
    // Racine soulevée : le cheveu sort du crâne avant de se coucher.
    dir = unit(add(dir, root, (bang ? 0.12 : P.lift) * own.grain));
    let y0 = p[1],
      end = long;
    for (let k = 1; k <= (D?.most ?? MOST); k++) {
      const s = k * STEP;
      let v = add(p, CENTRE, -1),
        r = length(v),
        d = scale(v, 1 / r),
        [azimuth, polar] = angles(d);
      const skin = skinAt(d, polar, smooth(0.005, 0.05, s)),
        want = skin
          ? skin +
            0.0007 +
            (bang ? F.shell : shell(d)) * lock.lift * mix(1, own.grain, 0.4) * rise * (1 - Math.exp(-s / P.layerAt))
          : 0,
        touch = skin ? smooth(want + 0.012, want + 0.002, r) : 0;
      if (touch > 0 && polar < 1.9 && !bang) {
        const field = grow(d);
        dir = add(dir, unit(add(field, cross(d, field), lock.veer)), 0.32 * touch * smooth(1.9, 1.3, polar));
      }
      // Sur le front, la racine tient la mèche : la pesanteur n'agit qu'une fois la tempe atteinte.
      const held = bang ? 0 : touch * smooth(0.45, 0.75, d[2]) * smooth(1.75, 1.5, polar);
      dir = add(dir, DOWN, (STEP / P.supple) * (bang ? 1.6 : 1 - 0.9 * held));
      // Devant ou derrière l'épaule, jamais à cheval dessus.
      if (D && p[1] < 1.57) {
        const way = bang || lock.ahead ? 1 : -1,
          far = way > 0 ? smooth(0.05, 0.02, p[2]) : smooth(-0.07, -0.03, p[2]);
        dir = add(dir, [0, 0, way], D.steer * far * smooth(1.57, 1.49, p[1]) * (STEP / 0.01));
      }
      const stop = bang ? F.cut(azimuth) : lock.side >= 4 ? S.y : hem(Math.atan2(v[0], v[2])),
        left = p[1] - stop;
      if (P.under && !bang && left < P.under.span && polar > 1.6) {
        const inward = unit([-v[0], 0, -v[2]]);
        dir = add(dir, inward, P.under.turn * (1 - smooth(0, P.under.span, left)) * (STEP / 0.01) * lock.turn);
      }
      // Frange ouverte : du milieu du front vers les tempes.
      if (bang && F.open)
        dir = add(
          dir,
          tangent(d, [out, 0, -0.35]),
          0.16 *
            F.open *
            smooth(0.02, 0.07, s) *
            (F.turn ? smooth(0.75 + 0.3 * lock.sway, 0.3 + 0.3 * lock.sway, Math.abs(azimuth)) : 1),
        );
      // Mèches du visage : la pointe revient vers la joue.
      if (bang && F.turn)
        dir = add(
          dir,
          tangent(d, [-out, 0, 0.5]),
          F.turn * (F.flick ? smooth(0.06, 0.12, s) : 1) * smooth(F.span, 0, left) * lock.turn * (STEP / 0.01),
        );
      // Ailes : arrivée près de sa pointe, la mèche du visage repart en arrière et vers l'extérieur.
      if (bang && F.flick && left < F.flick.span) end = Math.min(end, s + F.flick.span);
      if (bang && F.flick)
        dir = add(
          dir,
          [0.75 * out, 0.35, -0.6],
          F.flick.turn *
            smooth(0.06, 0.12, s) *
            smooth(F.flick.span, 0, Math.min(end - s, left)) *
            (0.65 + 0.35 * lock.turn) *
            (STEP / 0.01),
        );
      if (P.layers && !bang && left < P.layers.span) end = Math.min(end, s + P.layers.span);
      if (P.layers?.flick && !bang) {
        const near = smooth(P.layers.span, 0, Math.min(end - s, left));
        const { above: high } = P.layers,
          even = high ? (0.65 + 0.35 * lock.turn) * smooth(...high, p[1]) : lock.turn;
        if (near) dir = add(dir, unit([v[0], 0.25 * r, v[2]]), P.layers.flick * near * even * (STEP / 0.01));
      }
      dir = unit(dir);
      let q = add(p, dir, STEP);
      v = add(q, CENTRE, -1);
      r = length(v);
      d = scale(v, 1 / r);
      polar = angles(d)[1];
      const floor = skinAt(d, polar, smooth(0.005, 0.05, s));
      if (floor && r < want) {
        // Repoussé par la masse, sans saut : au plus un demi-pas.
        const push = Math.min(want - r, Math.max(STEP * 0.55, floor + 0.0007 - r));
        q = add(q, d, push);
        dir = unit(add(dir, d, Math.max(0, -dot(dir, d))));
      }
      // Le crâne et la mâchoire sont déjà dégagés ; plus bas, c'est le cou.
      p = polar > (D ? 2.1 : 2.3) ? onNeck(q, root) : q;
      // Posée sur l'épaule, elle la suit au lieu de la refouler.
      if (D && p !== q) dir = unit(add(dir, unit(add(p, q, -1)), Math.max(0, -dot(dir, unit(add(p, q, -1))))));
      path.push(p);
      if (s > end || p[1] < stop - 0.02 || (k > 12 && p[1] > y0 + 0.03)) break;
    }
    return path;
  };

  const roots = spiral(60_000, 0.012, rand).filter(d => {
    const margin = inside(d) + 0.022 * noise(d[0] * 34, d[1] * 34, d[2] * 34);
    return margin > 0 && rand() < 0.4 + 0.6 * smooth(0, 0.07, margin);
  });
  // Mèches : centres espacés, guide commun. La raie et la frange séparent les mèches.
  const side = d =>
      inFringe(d) ? (F.open && !F.whole && d[0] < 0 ? 3 : 2) : (inSides(d) ? 4 : 0) + (beside(d) > 0 ? 1 : 0),
    centres = [];
  for (let i = 0; i < P.locks; i++) {
    let best = null,
      gap = -1;
    for (let k = 0; k < 10; k++) {
      const d = roots[Math.floor(rand() * roots.length)];
      let near = 9;
      for (const c of centres) near = Math.min(near, 1 - dot(c.root, d));
      if (near > gap) [best, gap] = [d, near];
    }
    const lock = {
      root: best,
      side: side(best),
      veer: 0.22 * P.split * (rand() * 2 - 1) + 0.2 * P.split * noise(best[0] * 6 + 3, best[1] * 6, best[2] * 6),
      lift: 1 + 0.3 * P.split * (rand() * 2 - 1),
      turn: 0.55 + 0.9 * rand(),
      trim: P.ragged * (rand() * 2 - 1),
      hold: P.group * (0.7 + 0.4 * rand()),
      phase: rand() * 6.283,
      turns: 6.283 / (P.wave.length * (0.75 + 0.5 * rand())),
      sway: 0.6 + 0.8 * rand(),
      parts: Array.from({ length: 4 }, () => [rand() * 6.283, rand()]),
    };
    // Mèches voisines presque en phase : la chevelure ondule en nappes au lieu de friser mèche par mèche.
    if (P.wave.sheet) {
      const azimuth = angles(best)[0];
      lock.phase = mix(lock.phase, 2.6 * noise(azimuth * 1.7 + 11, lock.side * 7) + 0.9 * best[1], P.wave.sheet);
      lock.turns = mix(lock.turns, 6.283 / P.wave.length, P.wave.sheet);
    }
    if (D) {
      const front = Array.isArray(D.front) ? D.front[beside(best) * across > 0 ? 1 : 0] : D.front;
      lock.ahead = Math.abs(angles(best)[0]) < rad(front) * (1 + 0.2 * (rand() * 2 - 1));
    }
    if (P.layers) lock.long = tier(best) * (1 + 0.16 * (rand() * 2 - 1));
    lock.guide = walk(best, lock, { veer: 0, grain: 0.8 }, isBang(lock.side), lock.long);
    centres.push(lock);
  }
  const owner = d => {
    const kind = side(d);
    let best = null,
      near = -2;
    for (const c of centres) {
      const v = dot(c.root, d);
      if (v > near && c.side === kind) {
        best = c;
        near = v;
      }
    }
    return best;
  };
  const short = [],
    picked = pick(roots, P.count - (F?.extra ?? 0), rand);
  // Une frange est plus fournie que sa part de crâne.
  if (F) picked.push(...pick(roots.filter(inFringe), F.extra, rand));
  if (P.crown)
    picked.push(
      ...pick(
        roots.filter(d => !inFringe(d) && angles(d)[1] < P.crown.polar),
        P.crown.extra,
        rand,
      ),
    );
  if (P.ears)
    picked.push(
      ...pick(
        roots.filter(d => {
          const [azimuth, polar] = angles(d);
          return Math.abs(Math.abs(azimuth) - rad(P.ears.azimuth)) < rad(P.ears.half) && polar > P.ears.polar;
        }),
        P.ears.extra,
        rand,
      ),
    );
  for (const [n, root] of picked.entries()) {
    const lock = owner(root),
      bang = isBang(lock?.side),
      apart = lock?.side >= 4,
      azimuth = angles(root)[0];
    // Sous le trait de coupe : nuque rase, posée plus bas.
    if (!lock || above(root, 0)[1] < (bang ? F.cut(azimuth) : apart ? S.y : hem(azimuth)) + 0.006) {
      short.push(root);
      continue;
    }
    const stray = rand() < P.loose,
      own = {
        // Un cheveu fou reste hors du visage.
        veer: (rand() - 0.5) * (stray ? 0.6 * smooth(0.6, 0, root[2]) + 0.1 : 0.1),
        grain: 0.35 + 0.7 * rand(),
      },
      // L'effilé : dans la mèche, des cheveux s'arrêtent avant les autres.
      long = lock.long && mix(tier(root), lock.long, 0.75) * (1 - P.layers.taper * rand() ** 1.6),
      self = walk(root, lock, own, bang, bang ? undefined : long),
      part = lock.parts[Math.floor(rand() * 4)],
      turn = rand() * 6.283,
      spread = 0.0013 * Math.sqrt(rand()),
      hold = stray ? 0.12 : clamp(lock.hold),
      trim =
        lock.trim * (bang && F.turn ? 2.5 : 1) +
        P.ragged * 1.4 * (rand() - 0.5) +
        (rand() < (D && bang && F.turn ? 0.75 : P.thin) ? (D?.thin ?? 0.05) * rand() ** 1.5 : 0),
      path = [self[0]];
    let frame = null;
    // Cheveu et mèche partis de part et d'autre de la raie : le mélange des deux barrerait la tête.
    if (P.steady && self.some((q, k) => length(add(q, lock.guide[k] ?? q, -1)) > 0.06)) continue;
    // Une pointe qui rebique s'arrête avec sa mèche : au-delà, elle tournerait en rond autour du bout du guide.
    const steps = F?.flick ? Math.min(self.length, lock.guide.length + 1) : self.length;
    for (let k = 1; k < steps; k++) {
      const s = k * STEP,
        // Même hauteur sur le guide, pour que la mèche garde un bout franc.
        j = Math.min(k, lock.guide.length - 1),
        g = lock.guide[j],
        before = lock.guide[j - 1],
        along = unit(add(g, before, -1)),
        away = unit(add(g, CENTRE, -1)),
        // Repoussé par le cou, le guide tourne d'un coup : sans transport, la mèche passerait de l'autre côté.
        across = P.steady && frame ? unit(add(frame, along, -dot(frame, along))) : unit(cross(away, along)),
        out = P.steady ? unit(cross(along, across)) : away,
        body = P.width * (0.45 + part[1]) * smooth(0.01, 0.05, s);
      frame = across;
      let goal = add(g, across, body * Math.cos(part[0]) + spread * Math.cos(turn));
      goal = add(goal, out, 0.45 * body * Math.sin(part[0]) + spread * Math.sin(turn));
      let q = lerp(self[k], goal, hold * smooth(0.012, 0.11, s));
      if (W) {
        // Le cran se lit sur l'axe lisse du cheveu : à la même hauteur, tous tournent ensemble.
        const flat = unit([q[0] - CENTRE[0], 0, q[2] - CENTRE[2]]),
          grow = smooth(...W.high, q[1]) * smooth(P.wave.from, P.wave.from + 0.07, s),
          angle =
            (6.283 * q[1]) / P.wave.length + W.lean * Math.atan2(flat[0], flat[2]) + W.phase + W.stray * lock.sway,
          aside = unit(add([flat[2], 0, -flat[0]], along, -dot([flat[2], 0, -flat[0]], along))),
          rise = unit(add(flat, along, -dot(flat, along)));
        q = add(q, aside, P.wave.size * grow * Math.sin(angle));
        // Les cheveux du dessous s'écartent moins : un cran est plein, pas creux.
        q = add(
          q,
          rise,
          W.depth * grow * (0.5 + 0.5 * Math.cos(angle)) * mix(W.fill, 1, smooth(0.35, 0.85, own.grain)),
        );
      }
      const sway = W ? 0 : P.wave.size * lock.sway * smooth(P.wave.from, P.wave.from + 0.07, s);
      if (sway && (!bang || F.open)) {
        q = add(q, across, sway * Math.sin(lock.phase + s * lock.turns));
        q = add(q, out, 0.7 * sway * Math.cos(lock.phase + s * lock.turns));
      }
      const v = add(q, CENTRE, -1),
        m = unit(v),
        [azimuth, polar] = angles(m),
        skin = skinAt(m, polar, smooth(0.005, 0.05, s)) + 0.0007;
      if (length(v) < skin) q = add(CENTRE, m, skin);
      if (polar > (D ? 2.1 : 2.3)) q = onNeck(q, root);
      const stop = (bang ? F.cut(azimuth) : apart ? S.y : hem(Math.atan2(v[0], v[2]))) + trim;
      if (q[1] < stop) {
        // Coupe nette : le dernier point est sur le trait.
        const last = path.at(-1),
          end = lerp(last, q, clamp((last[1] - stop) / (last[1] - q[1] || 1e-9))),
          from = add(end, CENTRE, -1),
          least = scalp(unit(from)) + 0.0007;
        path.push(polar < 2.3 && length(from) < least ? add(CENTRE, unit(from), least) : end);
        break;
      }
      path.push(q);
    }
    if (path.length < 4) continue;
    if (P.steady) relax(path);
    if (P.steady && broken(path)) continue;
    if (
      P.crown &&
      path.some(
        q =>
          above(unit(add(q, CENTRE, -1)), P.crown.most)[1] < q[1] &&
          angles(unit(add(q, CENTRE, -1)))[1] < P.crown.polar,
      )
    )
      continue;
    // Hors frange, rien ne tombe devant les yeux.
    if (
      (!bang || F.turn) &&
      path.some(
        ([x, y, z]) => y < 1.655 && z > CENTRE[2] + 0.06 && Math.abs(x) < (apart ? S.clear : (P.clear ?? 0.056)),
      )
    )
      continue;
    strands.push({
      path,
      card: n % 8 === 0 && path.length > 9,
      fine: true,
      tolerance: P.tolerance,
      ...(D && { span: D.span }),
      width: stray ? 0.55 : (D?.width ?? 0.9),
    });
  }

  const lay = layer({
    rand,
    flow: d => (inFringe(d) ? tangent(d, F.turn ? [F.open * Math.sign(d[0]), -0.35, 0.2] : [0, -1, 0.3]) : flow(d)),
    strands,
  });
  for (const root of pick(roots, P.fill, rand)) {
    const edge = smooth(0, 0.35, inside(root));
    // Près de la raie, un cheveu court se verrait debout.
    const flat = smooth(0.02, 0.2, nearestPart(root)[1]);
    lay(root, mix(0.011, mix(0.013, 0.024, flat), edge) * (0.7 + 0.5 * rand()), {
      rise: 0.0004 + 0.0018 * edge * flat * rand(),
      kink: 0.06 + 0.12 * flat,
      veer: (rand() - 0.5) * 0.6,
      width: 0.75,
      steps: 7,
    });
  }
  // Jonction de la raie et de la frange : tout s'en éloigne, des cheveux de tous sens la couvrent au ras.
  if (F?.knot) {
    const middle = direction(rad(P.part.front[0]), F.knot.polar),
      near = roots.filter(d => dot(d, middle) > Math.cos(F.knot.radius));
    for (const root of pick(near, F.knot.count, rand))
      lay(root, 0.018 + 0.016 * rand(), {
        rise: 0.0006 + 0.002 * rand(),
        kink: 0.15,
        veer: (rand() - 0.5) * 4,
        width: 0.8,
        steps: 8,
      });
  }
  // Nuque rase sous un trait de coupe haut.
  for (const root of short)
    lay(root, 0.005 + 0.007 * rand(), {
      rise: 0.001 * rand(),
      kink: 0.1,
      veer: (rand() - 0.5) * 0.3,
      width: 0.7,
      steps: 5,
    });
  for (let i = 0; i < P.baby; i++) {
    const a = (rand() * 2 - 1) * 1.45,
      root = direction(a, line(a) + 0.03 * rand() ** 2 - 0.045 * rand());
    lay(root, 0.005 + 0.012 * rand() ** 1.6, {
      rise: 0.0008 + 0.001 * rand(),
      kink: 0.6,
      veer: (rand() - 0.5) * 1.1 + 0.6 * noise(a * 12, 3),
      width: 0.4 + 0.2 * rand(),
      steps: 7,
    });
  }
  return strands;
}
