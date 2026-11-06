// Reconstruction des sections : mêmes opérations Float64 que les Vector3 Three.js.
// Aucune simplification des matrices, aucun fast-math, aucun changement des centres de collision.
use std::alloc::{alloc, dealloc, Layout};

#[derive(Clone, Copy)]
struct V {
    x: f64,
    y: f64,
    z: f64,
}
impl V {
    fn read(a: &[f32], i: usize) -> Self {
        Self {
            x: a[i] as f64,
            y: a[i + 1] as f64,
            z: a[i + 2] as f64,
        }
    }
    fn write(self, a: &mut [f32], i: usize) {
        a[i] = self.x as f32;
        a[i + 1] = self.y as f32;
        a[i + 2] = self.z as f32;
    }
    fn matrix4(self, e: &[f64]) -> Self {
        let w = 1.0 / (e[3] * self.x + e[7] * self.y + e[11] * self.z + e[15]);
        Self {
            x: (e[0] * self.x + e[4] * self.y + e[8] * self.z + e[12]) * w,
            y: (e[1] * self.x + e[5] * self.y + e[9] * self.z + e[13]) * w,
            z: (e[2] * self.x + e[6] * self.y + e[10] * self.z + e[14]) * w,
        }
    }
    fn matrix3(self, e: &[f64]) -> Self {
        Self {
            x: e[0] * self.x + e[3] * self.y + e[6] * self.z,
            y: e[1] * self.x + e[4] * self.y + e[7] * self.z,
            z: e[2] * self.x + e[5] * self.y + e[8] * self.z,
        }
    }
    fn normalize(self) -> Self {
        let length = (self.x * self.x + self.y * self.y + self.z * self.z).sqrt();
        let s = 1.0 / if length == 0.0 { 1.0 } else { length };
        Self {
            x: self.x * s,
            y: self.y * s,
            z: self.z * s,
        }
    }
    fn direction(self, e: &[f64]) -> Self {
        Self {
            x: e[0] * self.x + e[4] * self.y + e[8] * self.z,
            y: e[1] * self.x + e[5] * self.y + e[9] * self.z,
            z: e[2] * self.x + e[6] * self.y + e[10] * self.z,
        }
        .normalize()
    }
    fn rotate(self, q: &[f64]) -> Self {
        let tx = 2.0 * (q[1] * self.z - q[2] * self.y);
        let ty = 2.0 * (q[2] * self.x - q[0] * self.z);
        let tz = 2.0 * (q[0] * self.y - q[1] * self.x);
        Self {
            x: self.x + q[3] * tx + q[1] * tz - q[2] * ty,
            y: self.y + q[3] * ty + q[2] * tx - q[0] * tz,
            z: self.z + q[3] * tz + q[0] * ty - q[1] * tx,
        }
    }
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn allocate(bytes: usize) -> *mut u8 {
    alloc(Layout::from_size_align(bytes.max(1), 8).unwrap())
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn release(ptr: *mut u8, bytes: usize) {
    dealloc(ptr, Layout::from_size_align(bytes.max(1), 8).unwrap());
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn reconstruct(
    source: *const f32,
    target: *mut f32,
    vertices: usize,
    tangents: usize,
    ids: *const u32,
    spans: *const u32,
    sections: usize,
    active: *const u8,
    frames: *const f64,
    matrices: *const f64,
    bounds: *mut f64,
) {
    let size = vertices * (6 + 4 * tangents);
    let source = std::slice::from_raw_parts(source, size);
    let target = std::slice::from_raw_parts_mut(target, size);
    let spans = std::slice::from_raw_parts(spans, sections + 1);
    let ids = std::slice::from_raw_parts(ids, spans[sections] as usize);
    let active = std::slice::from_raw_parts(active, sections);
    let frames = std::slice::from_raw_parts(frames, sections * 10);
    let matrices = std::slice::from_raw_parts(matrices, 50);
    for j in 0..sections {
        if active[j] == 0 {
            continue;
        }
        let f = &frames[j * 10..j * 10 + 10];
        for k in spans[j] as usize..spans[j + 1] as usize {
            let i = ids[k] as usize;
            let p = V::read(source, i * 3).matrix4(&matrices[0..16]);
            let p = V {
                x: p.x - f[0],
                y: p.y - f[1],
                z: p.z - f[2],
            }
            .rotate(&f[6..10]);
            V {
                x: p.x + f[3],
                y: p.y + f[4],
                z: p.z + f[5],
            }
            .matrix4(&matrices[16..32])
            .write(target, i * 3);
            V::read(source, vertices * 3 + i * 3)
                .matrix3(&matrices[32..41])
                .rotate(&f[6..10])
                .matrix3(&matrices[41..50])
                .normalize()
                .write(target, vertices * 3 + i * 3);
            if tangents != 0 {
                V::read(source, vertices * 6 + i * 4)
                    .direction(&matrices[0..16])
                    .rotate(&f[6..10])
                    .direction(&matrices[16..32])
                    .write(target, vertices * 6 + i * 4);
                target[vertices * 6 + i * 4 + 3] = source[vertices * 6 + i * 4 + 3];
            }
        }
    }
    let mut lo = V {
        x: f64::INFINITY,
        y: f64::INFINITY,
        z: f64::INFINITY,
    };
    let mut hi = V {
        x: f64::NEG_INFINITY,
        y: f64::NEG_INFINITY,
        z: f64::NEG_INFINITY,
    };
    for i in 0..vertices {
        let p = V::read(target, i * 3);
        lo.x = lo.x.min(p.x);
        lo.y = lo.y.min(p.y);
        lo.z = lo.z.min(p.z);
        hi.x = hi.x.max(p.x);
        hi.y = hi.y.max(p.y);
        hi.z = hi.z.max(p.z);
    }
    let center = if vertices == 0 {
        V {
            x: 0.0,
            y: 0.0,
            z: 0.0,
        }
    } else {
        V {
            x: (lo.x + hi.x) * 0.5,
            y: (lo.y + hi.y) * 0.5,
            z: (lo.z + hi.z) * 0.5,
        }
    };
    let mut radius: f64 = 0.0;
    for i in 0..vertices {
        let p = V::read(target, i * 3);
        let x = center.x - p.x;
        let y = center.y - p.y;
        let z = center.z - p.z;
        radius = radius.max(x * x + y * y + z * z);
    }
    std::slice::from_raw_parts_mut(bounds, 10).copy_from_slice(&[
        lo.x,
        lo.y,
        lo.z,
        hi.x,
        hi.y,
        hi.z,
        center.x,
        center.y,
        center.z,
        radius.sqrt(),
    ]);
}
