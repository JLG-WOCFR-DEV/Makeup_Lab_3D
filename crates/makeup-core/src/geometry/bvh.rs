//! Hiérarchie de boîtes englobantes (BVH avec SAH binné + repli médiane) et lancer de rayon
//! triangle Möller–Trumbore compatible avec `HairPicker` et `THREE.Raycaster`.

/// Boîte englobante alignée aux axes en double précision.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Aabb {
    pub min: [f64; 3],
    pub max: [f64; 3],
}

impl Aabb {
    pub const fn empty() -> Self {
        Self {
            min: [f64::INFINITY; 3],
            max: [f64::NEG_INFINITY; 3],
        }
    }

    #[inline]
    pub fn expand_point(&mut self, p: [f64; 3]) {
        for (a, &v) in p.iter().enumerate() {
            if v < self.min[a] {
                self.min[a] = v;
            }
            if v > self.max[a] {
                self.max[a] = v;
            }
        }
    }

    #[inline]
    pub fn expand_aabb(&mut self, other: &Aabb) {
        for a in 0..3 {
            if other.min[a] < self.min[a] {
                self.min[a] = other.min[a];
            }
            if other.max[a] > self.max[a] {
                self.max[a] = other.max[a];
            }
        }
    }

    #[inline]
    pub fn expand_scalar(&mut self, margin: f64) {
        for a in 0..3 {
            self.min[a] -= margin;
            self.max[a] += margin;
        }
    }

    #[inline]
    pub fn is_empty(&self) -> bool {
        self.min[0] > self.max[0] || self.min[1] > self.max[1] || self.min[2] > self.max[2]
    }

    #[inline]
    pub fn surface_area(&self) -> f64 {
        if self.is_empty() {
            return 0.0;
        }
        let dx = self.max[0] - self.min[0];
        let dy = self.max[1] - self.min[1];
        let dz = self.max[2] - self.min[2];
        2.0 * (dx * dy + dy * dz + dz * dx)
    }

    #[inline]
    pub fn centroid(&self) -> [f64; 3] {
        [
            0.5 * (self.min[0] + self.max[0]),
            0.5 * (self.min[1] + self.max[1]),
            0.5 * (self.min[2] + self.max[2]),
        ]
    }

    #[inline]
    pub fn longest_axis(&self) -> usize {
        let dx = self.max[0] - self.min[0];
        let dy = self.max[1] - self.min[1];
        let dz = self.max[2] - self.min[2];
        if dx >= dy && dx >= dz {
            0
        } else if dy >= dz {
            1
        } else {
            2
        }
    }

    /// Test rayon–boîte (méthode des tranches) renvoyant la distance d’entrée si intersection
    /// dans `[ray.near, max_t]`. Gère les rayons d’origine interne et `direction[axis] == 0`.
    #[inline]
    pub fn intersect_ray(&self, ray: &Ray, inv_dir: [f64; 3], max_t: f64) -> Option<f64> {
        let mut lo = ray.near;
        let mut hi = max_t;
        for (axis, &inv) in inv_dir.iter().enumerate() {
            let d = ray.direction[axis];
            let o = ray.origin[axis];
            if d == 0.0 {
                if o < self.min[axis] || o > self.max[axis] {
                    return None;
                }
                continue;
            }
            let mut t0 = (self.min[axis] - o) * inv;
            let mut t1 = (self.max[axis] - o) * inv;
            if t0 > t1 {
                core::mem::swap(&mut t0, &mut t1);
            }
            if t0 > lo {
                lo = t0;
            }
            if t1 < hi {
                hi = t1;
            }
            if lo > hi {
                return None;
            }
        }
        Some(lo)
    }
}

/// Rayon en espace local (ou monde avant transformation).
#[derive(Clone, Copy, Debug)]
pub struct Ray {
    pub origin: [f64; 3],
    pub direction: [f64; 3],
    pub near: f64,
    pub far: f64,
}

impl Ray {
    /// Transforme un rayon monde en espace local via la matrice inverse `inv_world` (column-major 4×4),
    /// avec mise à l’échelle exacte de `near`/`far` (identique à `HairPicker`).
    pub fn transform_to_local(&self, inv_world: &[f64; 16]) -> Self {
        let o = self.origin;
        let d = self.direction;
        let w = inv_world[3] * o[0] + inv_world[7] * o[1] + inv_world[11] * o[2] + inv_world[15];
        let inv_w = if w == 0.0 { 1.0 } else { 1.0 / w };
        let origin = [
            (inv_world[0] * o[0] + inv_world[4] * o[1] + inv_world[8] * o[2] + inv_world[12])
                * inv_w,
            (inv_world[1] * o[0] + inv_world[5] * o[1] + inv_world[9] * o[2] + inv_world[13])
                * inv_w,
            (inv_world[2] * o[0] + inv_world[6] * o[1] + inv_world[10] * o[2] + inv_world[14])
                * inv_w,
        ];
        let lx = inv_world[0] * d[0] + inv_world[4] * d[1] + inv_world[8] * d[2];
        let ly = inv_world[1] * d[0] + inv_world[5] * d[1] + inv_world[9] * d[2];
        let lz = inv_world[2] * d[0] + inv_world[6] * d[1] + inv_world[10] * d[2];
        let scale = (lx * lx + ly * ly + lz * lz).sqrt();
        let inv_scale = if scale == 0.0 { 1.0 } else { 1.0 / scale };
        Self {
            origin,
            direction: [lx * inv_scale, ly * inv_scale, lz * inv_scale],
            near: (self.near * scale - 1e-7).max(0.0),
            far: self.far * scale + 1e-7,
        }
    }
}

/// Face acceptée lors du test rayon–triangle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    Front = 0,
    Back = 1,
    Double = 2,
}

/// Intersection exacte rayon–triangle.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RayHit {
    pub triangle_index: u32,
    pub distance: f64,
    pub point: [f64; 3],
    /// Coordonnées barycentriques `[w0, w1, w2]` telles que `point = w0*v0 + w1*v1 + w2*v2`.
    pub barycentric: [f64; 3],
    pub back_face: bool,
}

#[inline]
fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

#[inline]
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Test d’intersection Möller–Trumbore en double précision.
/// Convention front-face identique à Three.js (triangle CCW, normale `(v1-v0)×(v2-v0)` face au rayon).
pub fn intersect_triangle(
    ray: &Ray,
    v0: [f64; 3],
    v1: [f64; 3],
    v2: [f64; 3],
    side: Side,
    max_t: f64,
) -> Option<(f64, [f64; 3], bool)> {
    let e1 = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]];
    let e2 = [v2[0] - v0[0], v2[1] - v0[1], v2[2] - v0[2]];
    let pvec = cross(ray.direction, e2);
    let det = dot(e1, pvec);
    if det.abs() <= 1e-12 {
        return None;
    }
    let back_face = det < 0.0;
    match side {
        Side::Front if back_face => return None,
        Side::Back if !back_face => return None,
        _ => {}
    }
    let inv_det = 1.0 / det;
    let tvec = [
        ray.origin[0] - v0[0],
        ray.origin[1] - v0[1],
        ray.origin[2] - v0[2],
    ];
    let u = dot(tvec, pvec) * inv_det;
    if !(0.0..=1.0).contains(&u) {
        return None;
    }
    let qvec = cross(tvec, e1);
    let v = dot(ray.direction, qvec) * inv_det;
    if v < 0.0 || u + v > 1.0 {
        return None;
    }
    let t = dot(e2, qvec) * inv_det;
    if t < ray.near || t > max_t {
        return None;
    }
    Some((t, [1.0 - u - v, u, v], back_face))
}

#[derive(Clone, Debug)]
struct BvhNode {
    bounds: Aabb,
    /// Feuille (`count > 0`) : décalage dans `tri_order`.
    /// Nœud interne (`count == 0`) : indice de l’enfant droit (l’enfant gauche est `idx + 1`).
    first_or_right: u32,
    count: u32,
}

/// BVH binaire aplatie (DFS pré-ordre) construite sur les triangles d’un maillage.
/// Ne modifie jamais l’ordre du tampon d’indices d’origine.
#[derive(Clone, Debug)]
pub struct Bvh {
    nodes: Vec<BvhNode>,
    tri_order: Vec<u32>,
    triangle_count: usize,
    min_vertex_count: usize,
}

const LEAF_SIZE: usize = 4;
const SAH_BINS: usize = 8;

#[inline]
fn vertex_pos(positions: &[f32], index: usize) -> [f64; 3] {
    let p = index * 3;
    [
        positions[p] as f64,
        positions[p + 1] as f64,
        positions[p + 2] as f64,
    ]
}

#[inline]
fn triangle_vertices(
    positions: &[f32],
    indices: Option<&[u32]>,
    tri: usize,
) -> Option<([f64; 3], [f64; 3], [f64; 3])> {
    let vertex_count = positions.len() / 3;
    let (i0, i1, i2) = match indices {
        Some(idx) => (
            idx[tri * 3] as usize,
            idx[tri * 3 + 1] as usize,
            idx[tri * 3 + 2] as usize,
        ),
        None => (tri * 3, tri * 3 + 1, tri * 3 + 2),
    };
    if i0 >= vertex_count || i1 >= vertex_count || i2 >= vertex_count {
        return None;
    }
    Some((
        vertex_pos(positions, i0),
        vertex_pos(positions, i1),
        vertex_pos(positions, i2),
    ))
}

#[inline]
fn inv_direction(d: [f64; 3]) -> [f64; 3] {
    [
        if d[0] != 0.0 { 1.0 / d[0] } else { 0.0 },
        if d[1] != 0.0 { 1.0 / d[1] } else { 0.0 },
        if d[2] != 0.0 { 1.0 / d[2] } else { 0.0 },
    ]
}

#[inline]
fn make_hit(tri: u32, ray: &Ray, t: f64, bary: [f64; 3], back_face: bool) -> RayHit {
    RayHit {
        triangle_index: tri,
        distance: t,
        point: [
            ray.origin[0] + ray.direction[0] * t,
            ray.origin[1] + ray.direction[1] * t,
            ray.origin[2] + ray.direction[2] * t,
        ],
        barycentric: bary,
        back_face,
    }
}

impl Bvh {
    /// Construit la BVH d’un maillage statique avec une marge scalaire sur chaque boîte (ex. `1e-7`).
    pub fn build(
        positions: &[f32],
        indices: Option<&[u32]>,
        margin: f64,
    ) -> Result<Self, &'static str> {
        let (triangle_count, min_vertex_count) = Self::check_build_inputs(positions, indices)?;
        if triangle_count == 0 {
            return Ok(Self::empty());
        }
        let eff_margin = margin.max(0.0);
        let mut tri_bounds = Vec::with_capacity(triangle_count);
        let mut tri_centroids = Vec::with_capacity(triangle_count);
        let mut tri_order = Vec::with_capacity(triangle_count);
        for t in 0..triangle_count {
            let (v0, v1, v2) = triangle_vertices(positions, indices, t).unwrap();
            let mut b = Aabb::empty();
            b.expand_point(v0);
            b.expand_point(v1);
            b.expand_point(v2);
            if eff_margin > 0.0 {
                b.expand_scalar(eff_margin);
            }
            tri_centroids.push(b.centroid());
            tri_bounds.push(b);
            tri_order.push(t as u32);
        }
        Ok(Self::finish_build(
            tri_bounds,
            tri_centroids,
            tri_order,
            triangle_count,
            min_vertex_count,
        ))
    }

    /// Construit la BVH en élargissant chaque sommet par l’amplitude maximale des morph targets
    /// (compatible avec les bornes élargies de `HairPicker`).
    pub fn build_with_morphs(
        positions: &[f32],
        indices: Option<&[u32]>,
        morphs: &[&[f32]],
        relative_morphs: bool,
        ceiling: f64,
        margin: f64,
    ) -> Result<Self, &'static str> {
        for m in morphs {
            if m.len() != positions.len() {
                return Err("Taille d’un morph target incompatible avec positions.");
            }
        }
        let (triangle_count, min_vertex_count) = Self::check_build_inputs(positions, indices)?;
        if triangle_count == 0 {
            return Ok(Self::empty());
        }
        let eff_margin = margin.max(0.0);
        let mut tri_bounds = Vec::with_capacity(triangle_count);
        let mut tri_centroids = Vec::with_capacity(triangle_count);
        let mut tri_order = Vec::with_capacity(triangle_count);

        for t in 0..triangle_count {
            let (i0, i1, i2) = match indices {
                Some(idx) => (
                    idx[t * 3] as usize,
                    idx[t * 3 + 1] as usize,
                    idx[t * 3 + 2] as usize,
                ),
                None => (t * 3, t * 3 + 1, t * 3 + 2),
            };
            let mut b = Aabb::empty();
            for vi in [i0, i1, i2] {
                let p = vertex_pos(positions, vi);
                let mut dx = 0.0;
                let mut dy = 0.0;
                let mut dz = 0.0;
                for m in morphs {
                    let mp = vertex_pos(m, vi);
                    dx += (mp[0] - if relative_morphs { 0.0 } else { p[0] }).abs() * ceiling;
                    dy += (mp[1] - if relative_morphs { 0.0 } else { p[1] }).abs() * ceiling;
                    dz += (mp[2] - if relative_morphs { 0.0 } else { p[2] }).abs() * ceiling;
                }
                b.expand_point([p[0] - dx, p[1] - dy, p[2] - dz]);
                b.expand_point([p[0] + dx, p[1] + dy, p[2] + dz]);
            }
            if eff_margin > 0.0 {
                b.expand_scalar(eff_margin);
            }
            tri_centroids.push(b.centroid());
            tri_bounds.push(b);
            tri_order.push(t as u32);
        }

        Ok(Self::finish_build(
            tri_bounds,
            tri_centroids,
            tri_order,
            triangle_count,
            min_vertex_count,
        ))
    }

    fn empty() -> Self {
        Self {
            nodes: Vec::new(),
            tri_order: Vec::new(),
            triangle_count: 0,
            min_vertex_count: 0,
        }
    }

    fn check_build_inputs(
        positions: &[f32],
        indices: Option<&[u32]>,
    ) -> Result<(usize, usize), &'static str> {
        if !positions.len().is_multiple_of(3) {
            return Err("Tampon positions non multiple de 3.");
        }
        let vertex_count = positions.len() / 3;
        let mut min_vertex_count = 0usize;
        let triangle_count = match indices {
            Some(idx) => {
                if !idx.len().is_multiple_of(3) {
                    return Err("Tampon indices non multiple de 3.");
                }
                for &v in idx {
                    let vu = v as usize;
                    if vu >= vertex_count {
                        return Err("Indice de triangle hors limites.");
                    }
                    if vu + 1 > min_vertex_count {
                        min_vertex_count = vu + 1;
                    }
                }
                idx.len() / 3
            }
            None => {
                let tris = vertex_count / 3;
                min_vertex_count = tris * 3;
                tris
            }
        };
        Ok((triangle_count, min_vertex_count))
    }

    fn finish_build(
        tri_bounds: Vec<Aabb>,
        tri_centroids: Vec<[f64; 3]>,
        mut tri_order: Vec<u32>,
        triangle_count: usize,
        min_vertex_count: usize,
    ) -> Self {
        let mut nodes = Vec::with_capacity(triangle_count * 2);
        build_recursive(
            &mut nodes,
            &mut tri_order,
            &tri_bounds,
            &tri_centroids,
            0,
            triangle_count,
        );
        Self {
            nodes,
            tri_order,
            triangle_count,
            min_vertex_count,
        }
    }

    pub fn bounds(&self) -> Option<Aabb> {
        self.nodes.first().map(|n| n.bounds)
    }

    pub fn node_count(&self) -> usize {
        self.nodes.len()
    }

    pub fn triangle_count(&self) -> usize {
        self.triangle_count
    }

    fn validate_mesh(
        &self,
        positions: &[f32],
        indices: Option<&[u32]>,
    ) -> Result<(), &'static str> {
        if !positions.len().is_multiple_of(3) {
            return Err("Tampon positions non multiple de 3.");
        }
        let vertex_count = positions.len() / 3;
        if vertex_count < self.min_vertex_count {
            return Err("Tampon positions trop court pour cette BVH.");
        }
        match indices {
            Some(idx) => {
                if idx.len() < self.triangle_count * 3 {
                    return Err("Tampon indices trop court pour cette BVH.");
                }
            }
            None => {
                if vertex_count < self.triangle_count * 3 {
                    return Err("Tampon positions trop court pour cette BVH.");
                }
            }
        }
        Ok(())
    }

    /// Renvoie l’intersection la plus proche dans `[ray.near, ray.far]`.
    pub fn raycast_closest(
        &self,
        positions: &[f32],
        indices: Option<&[u32]>,
        ray: Ray,
        side: Side,
    ) -> Result<Option<RayHit>, &'static str> {
        self.validate_mesh(positions, indices)?;
        if self.nodes.is_empty() || ray.near > ray.far {
            return Ok(None);
        }
        let inv_dir = inv_direction(ray.direction);

        let mut best_t = ray.far;
        let mut best_hit: Option<RayHit> = None;
        if self.nodes[0]
            .bounds
            .intersect_ray(&ray, inv_dir, best_t)
            .is_none()
        {
            return Ok(None);
        }

        let mut stack = Vec::with_capacity(64);
        stack.push(0usize);

        while let Some(idx) = stack.pop() {
            let node = &self.nodes[idx];
            if node.count > 0 {
                let start = node.first_or_right as usize;
                let end = start + node.count as usize;
                for &tri_u32 in &self.tri_order[start..end] {
                    let Some((v0, v1, v2)) =
                        triangle_vertices(positions, indices, tri_u32 as usize)
                    else {
                        return Err("Indice de triangle hors limites.");
                    };
                    if let Some((t, bary, back_face)) =
                        intersect_triangle(&ray, v0, v1, v2, side, best_t)
                    {
                        best_t = t;
                        best_hit = Some(make_hit(tri_u32, &ray, t, bary, back_face));
                    }
                }
            } else {
                let left = idx + 1;
                let right = node.first_or_right as usize;
                let hit_l = self.nodes[left].bounds.intersect_ray(&ray, inv_dir, best_t);
                let hit_r = self.nodes[right]
                    .bounds
                    .intersect_ray(&ray, inv_dir, best_t);
                match (hit_l, hit_r) {
                    (Some(tl), Some(tr)) => {
                        if tl <= tr {
                            stack.push(right);
                            stack.push(left);
                        } else {
                            stack.push(left);
                            stack.push(right);
                        }
                    }
                    (Some(_), None) => stack.push(left),
                    (None, Some(_)) => stack.push(right),
                    (None, None) => {}
                }
            }
        }

        Ok(best_hit)
    }

    /// Renvoie toutes les intersections dans `[ray.near, ray.far]`, triées par distance croissante.
    pub fn raycast_all(
        &self,
        positions: &[f32],
        indices: Option<&[u32]>,
        ray: Ray,
        side: Side,
    ) -> Result<Vec<RayHit>, &'static str> {
        self.validate_mesh(positions, indices)?;
        let mut hits = Vec::new();
        if self.nodes.is_empty() || ray.near > ray.far {
            return Ok(hits);
        }
        let inv_dir = inv_direction(ray.direction);

        let mut stack = Vec::with_capacity(64);
        stack.push(0usize);

        while let Some(idx) = stack.pop() {
            let node = &self.nodes[idx];
            if node.bounds.intersect_ray(&ray, inv_dir, ray.far).is_none() {
                continue;
            }
            if node.count > 0 {
                let start = node.first_or_right as usize;
                let end = start + node.count as usize;
                for &tri_u32 in &self.tri_order[start..end] {
                    let Some((v0, v1, v2)) =
                        triangle_vertices(positions, indices, tri_u32 as usize)
                    else {
                        return Err("Indice de triangle hors limites.");
                    };
                    if let Some((t, bary, back_face)) =
                        intersect_triangle(&ray, v0, v1, v2, side, ray.far)
                    {
                        hits.push(make_hit(tri_u32, &ray, t, bary, back_face));
                    }
                }
            } else {
                stack.push(node.first_or_right as usize);
                stack.push(idx + 1);
            }
        }

        // Tri par insertion (peu d'intersections par rayon ; évite le coût binaire de driftsort en WASM).
        for i in 1..hits.len() {
            let mut j = i;
            while j > 0 {
                let ord = hits[j]
                    .distance
                    .total_cmp(&hits[j - 1].distance)
                    .then_with(|| hits[j].triangle_index.cmp(&hits[j - 1].triangle_index));
                if ord.is_lt() {
                    hits.swap(j - 1, j);
                    j -= 1;
                } else {
                    break;
                }
            }
        }
        Ok(hits)
    }
}

fn build_recursive(
    nodes: &mut Vec<BvhNode>,
    tri_order: &mut [u32],
    tri_bounds: &[Aabb],
    tri_centroids: &[[f64; 3]],
    start: usize,
    count: usize,
) {
    let mut bounds = Aabb::empty();
    let mut centroid_bounds = Aabb::empty();
    for &t in &tri_order[start..start + count] {
        let ti = t as usize;
        bounds.expand_aabb(&tri_bounds[ti]);
        centroid_bounds.expand_point(tri_centroids[ti]);
    }

    let node_idx = nodes.len();
    nodes.push(BvhNode {
        bounds,
        first_or_right: start as u32,
        count: count as u32,
    });

    if count <= LEAF_SIZE {
        return;
    }

    let axis = centroid_bounds.longest_axis();
    let extent = centroid_bounds.max[axis] - centroid_bounds.min[axis];

    let mid = if extent > 1e-12 {
        // Partition SAH binnée sur l’axe d’étendue maximale des centroïdes.
        let mut bin_bounds = [Aabb::empty(); SAH_BINS];
        let mut bin_counts = [0usize; SAH_BINS];
        let scale = SAH_BINS as f64 / extent;
        let cmin = centroid_bounds.min[axis];
        for &t in &tri_order[start..start + count] {
            let ti = t as usize;
            let b = (((tri_centroids[ti][axis] - cmin) * scale) as usize).min(SAH_BINS - 1);
            bin_counts[b] += 1;
            bin_bounds[b].expand_aabb(&tri_bounds[ti]);
        }

        let mut left_area = [0.0f64; SAH_BINS - 1];
        let mut left_count = [0usize; SAH_BINS - 1];
        let mut acc = Aabb::empty();
        let mut cnt = 0usize;
        for i in 0..SAH_BINS - 1 {
            acc.expand_aabb(&bin_bounds[i]);
            cnt += bin_counts[i];
            left_area[i] = acc.surface_area();
            left_count[i] = cnt;
        }

        let mut best_cost = f64::INFINITY;
        let mut best_split = 0usize;
        acc = Aabb::empty();
        cnt = 0;
        for i in (0..SAH_BINS - 1).rev() {
            acc.expand_aabb(&bin_bounds[i + 1]);
            cnt += bin_counts[i + 1];
            if left_count[i] > 0 && cnt > 0 {
                let cost = left_count[i] as f64 * left_area[i] + cnt as f64 * acc.surface_area();
                if cost < best_cost {
                    best_cost = cost;
                    best_split = i + 1;
                }
            }
        }

        let split_pos = if best_split > 0 {
            cmin + (best_split as f64) * (extent / SAH_BINS as f64)
        } else {
            cmin + 0.5 * extent
        };
        let slice = &mut tri_order[start..start + count];
        let mut i = 0usize;
        let mut j = count;
        while i < j {
            let c = tri_centroids[slice[i] as usize][axis];
            if c < split_pos {
                i += 1;
            } else {
                j -= 1;
                slice.swap(i, j);
            }
        }
        if i == 0 || i == count { count / 2 } else { i }
    } else {
        count / 2
    };

    // Enfant gauche immédiatement à `node_idx + 1`.
    build_recursive(nodes, tri_order, tri_bounds, tri_centroids, start, mid);
    let right_idx = nodes.len() as u32;
    build_recursive(
        nodes,
        tri_order,
        tri_bounds,
        tri_centroids,
        start + mid,
        count - mid,
    );

    nodes[node_idx].first_or_right = right_idx;
    nodes[node_idx].count = 0;
}
