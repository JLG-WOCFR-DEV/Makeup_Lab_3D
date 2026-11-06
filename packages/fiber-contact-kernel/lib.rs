// Projection numérique fiber-contact-dense-v1. Aucun état persistant entre deux poses.
// f64 strict : pas de fast-math, pas de fusion multiply-add. L'ordre des paires est canonique.
use std::alloc::{alloc, dealloc, Layout};
#[derive(Clone, Copy, Default)]
struct V {
    x: f64,
    y: f64,
    z: f64,
}
impl V {
    fn sub(self, b: V) -> V {
        V {
            x: self.x - b.x,
            y: self.y - b.y,
            z: self.z - b.z,
        }
    }
    fn sq(self) -> f64 {
        self.x * self.x + self.y * self.y + self.z * self.z
    }
    fn mul(self, s: f64) -> V {
        V {
            x: self.x * s,
            y: self.y * s,
            z: self.z * s,
        }
    }
    fn cross(self, b: V) -> V {
        V {
            x: self.y * b.z - self.z * b.y,
            y: self.z * b.x - self.x * b.z,
            z: self.x * b.y - self.y * b.x,
        }
    }
}
#[derive(Clone, Copy, Default)]
struct Box3 {
    lo: V,
    hi: V,
}
impl Box3 {
    fn empty() -> Self {
        Self {
            lo: V {
                x: f64::INFINITY,
                y: f64::INFINITY,
                z: f64::INFINITY,
            },
            hi: V {
                x: f64::NEG_INFINITY,
                y: f64::NEG_INFINITY,
                z: f64::NEG_INFINITY,
            },
        }
    }
    fn add(&mut self, b: Self) {
        self.lo.x = self.lo.x.min(b.lo.x);
        self.lo.y = self.lo.y.min(b.lo.y);
        self.lo.z = self.lo.z.min(b.lo.z);
        self.hi.x = self.hi.x.max(b.hi.x);
        self.hi.y = self.hi.y.max(b.hi.y);
        self.hi.z = self.hi.z.max(b.hi.z);
    }
    fn overlaps(self, b: Self) -> bool {
        self.lo.x <= b.hi.x
            && b.lo.x <= self.hi.x
            && self.lo.y <= b.hi.y
            && b.lo.y <= self.hi.y
            && self.lo.z <= b.hi.z
            && b.lo.z <= self.hi.z
    }
}
struct Capsule {
    fiber: usize,
    point: usize,
    radius: f64,
    bounds: Box3,
}
struct Branch {
    bounds: Box3,
    left: usize,
    right: usize,
    ids: Vec<usize>,
}
fn point(p: &[f64], i: usize) -> V {
    V {
        x: p[i * 4],
        y: p[i * 4 + 1],
        z: p[i * 4 + 2],
    }
}
fn set_point(p: &mut [f64], i: usize, v: V) {
    p[i * 4] = v.x;
    p[i * 4 + 1] = v.y;
    p[i * 4 + 2] = v.z;
}
fn update_bounds(c: &mut [Capsule], p: &[f64]) {
    for c in c {
        let a = point(p, c.point);
        let b = point(p, c.point + 1);
        let r = c.radius;
        c.bounds = Box3 {
            lo: V {
                x: a.x.min(b.x) - r,
                y: a.y.min(b.y) - r,
                z: a.z.min(b.z) - r,
            },
            hi: V {
                x: a.x.max(b.x) + r,
                y: a.y.max(b.y) + r,
                z: a.z.max(b.z) + r,
            },
        };
    }
}
fn build(ids: Vec<usize>, c: &[Capsule], tree: &mut Vec<Branch>) -> usize {
    let id = tree.len();
    let mut b = Box3::empty();
    for i in &ids {
        b.add(c[*i].bounds);
    }
    tree.push(Branch {
        bounds: b,
        left: usize::MAX,
        right: usize::MAX,
        ids: Vec::new(),
    });
    if ids.len() <= 8 {
        tree[id].ids = ids;
    } else {
        let mut ids = ids;
        let d = b.hi.sub(b.lo);
        let axis = if d.x >= d.y && d.x >= d.z {
            0
        } else if d.y >= d.z {
            1
        } else {
            2
        };
        let key = |b: Box3| -> (f64, f64) {
            match axis {
                0 => (b.lo.x, b.hi.x),
                1 => (b.lo.y, b.hi.y),
                _ => (b.lo.z, b.hi.z),
            }
        };
        ids.sort_by(|a, b| {
            let (al, ah) = key(c[*a].bounds);
            let (bl, bh) = key(c[*b].bounds);
            (al + ah - bl - bh)
                .partial_cmp(&0.0)
                .unwrap()
                .then(a.cmp(b))
        });
        let right = ids.split_off(ids.len() / 2);
        let l = build(ids, c, tree);
        let r = build(right, c, tree);
        tree[id].left = l;
        tree[id].right = r;
    }
    id
}
fn gather(
    c: &mut [Capsule],
    p: &[f64],
    tree: &mut Vec<Branch>,
    active: Option<&[bool]>,
    pairs: &mut Vec<usize>,
    stack: &mut Vec<usize>,
) {
    update_bounds(c, p);
    if tree.is_empty() {
        build((0..c.len()).collect(), c, tree);
    } else {
        for i in (0..tree.len()).rev() {
            let mut b = Box3::empty();
            if tree[i].left == usize::MAX {
                for id in &tree[i].ids {
                    b.add(c[*id].bounds);
                }
            } else {
                b.add(tree[tree[i].left].bounds);
                b.add(tree[tree[i].right].bounds);
            }
            tree[i].bounds = b;
        }
    }
    pairs.clear();
    for (id, a) in c.iter().enumerate() {
        if active.is_some_and(|m| !m[a.fiber]) {
            continue;
        }
        stack.push(0);
        while let Some(i) = stack.pop() {
            let branch = &tree[i];
            if !a.bounds.overlaps(branch.bounds) {
                continue;
            }
            if branch.left != usize::MAX {
                stack.push(branch.left);
                stack.push(branch.right);
                continue;
            }
            for other in &branch.ids {
                let b = &c[*other];
                if *other <= id && active.is_none_or(|m| m[b.fiber]) {
                    continue;
                }
                if a.fiber == b.fiber || !a.bounds.overlaps(b.bounds) {
                    continue;
                }
                pairs.push(id.min(*other) * c.len() + id.max(*other));
            }
        }
    }
    pairs.sort_unstable();
}
fn clamp(v: f64) -> f64 {
    0.0_f64.max(1.0_f64.min(v))
}
fn closest(a: V, b: V, c: V, d: V) -> (f64, f64, V, f64) {
    let u = b.sub(a);
    let v = d.sub(c);
    let w = a.sub(c);
    let aa = u.sq();
    let bb = u.x * v.x + u.y * v.y + u.z * v.z;
    let cc = v.sq();
    let dd = u.x * w.x + u.y * w.y + u.z * w.z;
    let ee = v.x * w.x + v.y * w.y + v.z * w.z;
    let (mut s, mut t) = (0.0, 0.0);
    if aa < 1e-30 {
        if cc > 1e-30 {
            t = clamp(ee / cc);
        }
    } else if cc < 1e-30 {
        s = clamp(-dd / aa);
    } else {
        let denominator = aa * cc - bb * bb;
        if denominator > aa * cc * 1e-12 {
            s = clamp((bb * ee - cc * dd) / denominator);
        }
        t = (bb * s + ee) / cc;
        if t < 0.0 {
            t = 0.0;
            s = clamp(-dd / aa);
        } else if t > 1.0 {
            t = 1.0;
            s = clamp((bb - dd) / aa);
        }
    }
    let n = V {
        x: w.x + s * u.x - t * v.x,
        y: w.y + s * u.y - t * v.y,
        z: w.z + s * u.z - t * v.z,
    };
    (s, t, n, n.sq().sqrt())
}
fn repel(a: &Capsule, b: &Capsule, p: &mut [f64]) -> bool {
    let aa = point(p, a.point);
    let ab = point(p, a.point + 1);
    let ba = point(p, b.point);
    let bb = point(p, b.point + 1);
    let reach = a.radius + b.radius;
    if aa.x.max(ab.x) + reach < ba.x.min(bb.x)
        || ba.x.max(bb.x) + reach < aa.x.min(ab.x)
        || aa.y.max(ab.y) + reach < ba.y.min(bb.y)
        || ba.y.max(bb.y) + reach < aa.y.min(ab.y)
        || aa.z.max(ab.z) + reach < ba.z.min(bb.z)
        || ba.z.max(bb.z) + reach < aa.z.min(ab.z)
    {
        return false;
    }
    let (s, t, mut n, hit) = closest(aa, ab, ba, bb);
    if hit >= reach * (1.0 - 0.00125) {
        return false;
    }
    let w = [1.0 - s, s, 1.0 - t, t];
    let denominator = w[0] * (1.0 - s) + w[1] * s + w[2] * (1.0 - t) + w[3] * t;
    if denominator < 1e-12 {
        return false;
    }
    let mut distance = hit;
    if distance < reach * 1e-9 {
        let u = ab.sub(aa);
        let v = bb.sub(ba);
        n = u.cross(v);
        if n.sq() < u.sq() * v.sq() * 1e-12 {
            n = V {
                x: -u.y,
                y: u.x,
                z: 0.0,
            };
        }
        if n.sq() < 1e-30 {
            n = V {
                x: 1.0,
                y: 0.0,
                z: 0.0,
            };
        }
        let len = n.sq().sqrt();
        n = n.mul(1.0 / if len == 0.0 { 1.0 } else { len });
        distance = 1.0;
    }
    let correction = ((reach - hit) * 1.25 / denominator)
        .min(reach * 0.5 / w.iter().copied().fold(f64::NEG_INFINITY, f64::max))
        / distance;
    for (j, (id, old, sign)) in [
        (a.point, aa, 1.0),
        (a.point + 1, ab, 1.0),
        (b.point, ba, -1.0),
        (b.point + 1, bb, -1.0),
    ]
    .iter()
    .enumerate()
    {
        let dx = n.x * correction * w[j];
        let dy = n.y * correction * w[j];
        let dz = n.z * correction * w[j];
        set_point(
            p,
            *id,
            if *sign > 0.0 {
                V {
                    x: old.x + dx,
                    y: old.y + dy,
                    z: old.z + dz,
                }
            } else {
                V {
                    x: old.x - dx,
                    y: old.y - dy,
                    z: old.z - dz,
                }
            },
        );
    }
    true
}
fn lengths(p: &mut [f64], spans: &[u32], rest: &[f64], active: Option<&[bool]>) {
    for i in 0..spans.len() - 1 {
        if active.is_some_and(|a| !a[i]) {
            continue;
        }
        for j in (spans[i] + 1) as usize..spans[i + 1] as usize {
            let previous = point(p, j - 1);
            let d = point(p, j).sub(previous);
            let distance = d.sq().sqrt();
            if distance > 1e-15 {
                let scale = rest[j] / distance;
                set_point(
                    p,
                    j,
                    V {
                        x: previous.x + d.x * scale,
                        y: previous.y + d.y * scale,
                        z: previous.z + d.z * scale,
                    },
                );
            }
        }
    }
}
fn inspect(c: &[Capsule], pairs: &[usize], p: &[f64]) -> (usize, f64, bool) {
    let (mut count, mut max, mut ok) = (0, 0.0_f64, true);
    for pair in pairs {
        let a = &c[*pair / c.len()];
        let b = &c[*pair % c.len()];
        let reach = a.radius + b.radius;
        let distance = closest(
            point(p, a.point),
            point(p, a.point + 1),
            point(p, b.point),
            point(p, b.point + 1),
        )
        .3;
        max = max.max(reach / 1.05 - distance);
        if distance < reach / 1.05 {
            count += 1;
        }
        if distance < reach * (1.0 - 0.045) {
            ok = false;
        }
    }
    (count, max, ok)
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn allocate(bytes: usize) -> *mut u8 {
    alloc(Layout::from_size_align(bytes.max(1), 8).unwrap())
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn release(ptr: *mut u8, bytes: usize) {
    dealloc(ptr, Layout::from_size_align(bytes.max(1), 8).unwrap());
}
// p : x/y/z/r par section ; rest : longueur du segment précédent ; spans : frontières des fibres.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn project(
    p: *mut f64,
    n: usize,
    spans: *const u32,
    fibers: usize,
    rest: *const f64,
    out: *mut f64,
) {
    let p = std::slice::from_raw_parts_mut(p, n * 4);
    let spans = std::slice::from_raw_parts(spans, fibers + 1);
    let rest = std::slice::from_raw_parts(rest, n);
    let mut c = Vec::new();
    for i in 0..fibers {
        for j in spans[i] as usize + 1..(spans[i + 1] as usize).saturating_sub(1) {
            c.push(Capsule {
                fiber: i,
                point: j,
                radius: p[j * 4 + 3].max(p[(j + 1) * 4 + 3]) * 1.05,
                bounds: Box3::default(),
            });
        }
    }
    let (mut tree, mut pairs, mut stack) = (Vec::new(), Vec::new(), Vec::new());
    let mut moved = vec![false; fibers];
    lengths(p, spans, rest, None);
    gather(&mut c, p, &mut tree, None, &mut pairs, &mut stack);
    let (mut candidates, mut contacts, mut iterations) = (0usize, 0usize, 0usize);
    let mut result = (0usize, 0.0, true);
    let mut verified = false;
    for iteration in 0..128 {
        candidates += pairs.len();
        moved.fill(false);
        for _ in 0..2 {
            for pair in &pairs {
                let a = &c[*pair / c.len()];
                let b = &c[*pair % c.len()];
                if repel(a, b, p) {
                    contacts += 1;
                    moved[a.fiber] = true;
                    moved[b.fiber] = true;
                }
            }
        }
        lengths(p, spans, rest, Some(&moved));
        iterations = iteration + 1;
        gather(&mut c, p, &mut tree, Some(&moved), &mut pairs, &mut stack);
        result = inspect(&c, &pairs, p);
        if iterations >= 8 && result.2 {
            gather(&mut c, p, &mut tree, None, &mut pairs, &mut stack);
            result = inspect(&c, &pairs, p);
            if result.2 {
                verified = true;
                break;
            }
        }
    }
    if !verified {
        gather(&mut c, p, &mut tree, None, &mut pairs, &mut stack);
        result = inspect(&c, &pairs, p);
    }
    std::slice::from_raw_parts_mut(out, 6).copy_from_slice(&[
        candidates as f64,
        contacts as f64,
        iterations as f64,
        result.0 as f64,
        result.1,
        if result.2 { 1.0 } else { 0.0 },
    ]);
}
