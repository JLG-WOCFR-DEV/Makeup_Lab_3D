// Trois faces visibles d'un tétraèdre. Le compute produit le tampon de sommets
// consommé directement par la passe de rendu.
const points = array<vec3f, 4>(
    vec3f(-0.9, -0.75, 0.6), vec3f(0.9, -0.75, 0.6),
    vec3f(0.0, 0.9, 0.6), vec3f(-0.1, -0.05, 0.1)
);
const faces = array<u32, 9>(0, 1, 3, 1, 2, 3, 2, 0, 3);
const tones = array<vec4f, 3>(
    vec4f(0.25, 0.05, 0.1, 1), vec4f(1, 0.4, 0.5, 1), vec4f(0.6, 0.15, 0.25, 1)
);
struct Vertex { position: vec4f, color: vec4f }
@group(0) @binding(0) var<storage, read_write> vertices: array<Vertex, 9>;

@compute @workgroup_size(9)
fn project(@builtin(local_invocation_index) i: u32) {
    let point = points[faces[i]];
    vertices[i] = Vertex(vec4f(point, 1.0 + point.z * 0.3), tones[i / 3u]);
}

struct Varyings { @builtin(position) position: vec4f, @location(0) color: vec4f }
@vertex fn vertex(@location(0) p: vec4f, @location(1) c: vec4f) -> Varyings {
    return Varyings(p, c);
}
@fragment fn fragment(in: Varyings) -> @location(0) vec4f { return in.color; }
