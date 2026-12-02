import type { MakeupOverlay, PhotoLight } from './photo-tryon';

const vertexSource = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragmentSource = `#version 300 es
precision highp float;
uniform highp sampler2D camera;
uniform highp sampler2D faceUV;
uniform highp sampler2D gain;
uniform highp sampler2D pigment;
uniform highp sampler2D transmit;
uniform int height;
uniform bool lit;
uniform bool km;
uniform vec3 white;
out vec4 color;

vec3 atlas(sampler2D source, vec2 uv) {
  ivec2 size = textureSize(source, 0);
  vec2 cell = clamp(uv * vec2(size) - 0.5, vec2(0), vec2(size - 1));
  ivec2 a = ivec2(cell), b = min(a + 1, size - 1);
  vec2 f = fract(cell);
  return mix(
    mix(texelFetch(source, a, 0).rgb, texelFetch(source, ivec2(b.x,a.y), 0).rgb, f.x),
    mix(texelFetch(source, ivec2(a.x,b.y), 0).rgb, texelFetch(source, b, 0).rgb, f.x),
    f.y
  );
}
vec3 linearRGB(vec3 rgb) {
  return mix(pow((rgb + 0.055) / 1.055, vec3(2.4)), rgb / 12.92, lessThanEqual(rgb, vec3(0.04045)));
}
vec3 srgb(vec3 linear) {
  linear = clamp(linear, 0.0, 1.0);
  return mix(1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055, linear * 12.92, lessThanEqual(linear, vec3(0.0031308)));
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.x, float(height) - gl_FragCoord.y);
  vec4 raw = texelFetch(camera, p, 0);
  vec2 uv = texelFetch(faceUV, p, 0).rg;
  color = raw;
  if (uv.x < 0.0) return;
  uv.y = 1.0 - uv.y;
  vec3 skin = linearRGB(raw.rgb);
  vec3 tint = atlas(pigment, uv);
  vec3 trans = atlas(transmit, uv);
  vec3 e = lit ? texelFetch(gain, p, 0).r * white : vec3(1.0);
  vec3 albedo = lit ? min(vec3(1.0), skin / e) : skin;
  vec3 denominator = km ? max(vec3(0.000001), 1.0 - tint * albedo) : vec3(1.0);
  vec3 full = floor(srgb(e * tint + trans * skin / denominator) * 255.0 + 0.5);
  color.rgb = full / 255.0;
}`;

type FrameLight = { gain: Float32Array; light: PhotoLight } | null;

function link(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!;
  const shaders: WebGLShader[] = [];
  try {
    for (const [kind, code] of [
      [gl.VERTEX_SHADER, vertexSource],
      [gl.FRAGMENT_SHADER, fragmentSource],
    ] as const) {
      const shader = gl.createShader(kind)!;
      shaders.push(shader);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error([gl.getProgramInfoLog(program), ...shaders.map(shader => gl.getShaderInfoLog(shader))].join(' '));
    }
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

/** Conserve les textures d'un seul flux. Les lectures synchrones sont réservées au gel et aux diagnostics. */
export function createCameraWebGL(overlay: MakeupOverlay) {
  const canvas = document.createElement('canvas');
  canvas.className = 'camera-tryon-webgl';
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: false });
  if (!gl) return null;
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  try {
    const program = link(gl);
    gl.useProgram(program);
    gl.disable(gl.DITHER);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

    const specs = [
      ['camera', gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
      ['faceUV', gl.RG32F, gl.RG, gl.FLOAT],
      ['gain', gl.R32F, gl.RED, gl.FLOAT],
      ['pigment', gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
      ['transmit', gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
    ] as const;
    const textures = specs.map(([name, internal, format, type], unit) => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.uniform1i(gl.getUniformLocation(program, name), unit);
      return {
        allocate(width: number, height: number, data: Uint8Array | null = null) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, data);
        },
        upload(width: number, height: number, data: Float32Array) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, format, type, data);
        },
        dispose: () => gl.deleteTexture(texture),
      };
    });
    const camera = textures[0]!,
      uv = textures[1]!,
      gain = textures[2]!,
      pigment = textures[3]!,
      transmit = textures[4]!;
    const { size } = overlay;
    pigment.allocate(size, size, overlay.color);
    transmit.allocate(size, size, overlay.transmit);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Textures de maquillage indisponibles.');
    const heightUniform = gl.getUniformLocation(program, 'height'),
      litUniform = gl.getUniformLocation(program, 'lit'),
      whiteUniform = gl.getUniformLocation(program, 'white');
    gl.uniform1i(gl.getUniformLocation(program, 'km'), Number(overlay.model === 'pigment-km-v1'));
    let width = 0,
      height = 0;
    const draw = () => {
      if (gl.isContextLost()) return false;
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return !gl.isContextLost();
    };
    return {
      canvas,
      render(source: HTMLCanvasElement, uvAt: Float32Array, light: FrameLight) {
        if (gl.isContextLost()) return false;
        if (source.width !== width || source.height !== height) {
          canvas.width = width = source.width;
          canvas.height = height = source.height;
          camera.allocate(width, height);
          uv.allocate(width, height);
          // La texture reste complète aussi en éclairage désactivé.
          gain.allocate(width, height);
          if (gl.getError() !== gl.NO_ERROR) return false;
          gl.uniform1i(heightUniform, height);
          gl.viewport(0, 0, width, height);
        }
        // TEXTURE0 est réservé à la trame brute. Le canvas d'entrée fournit ses octets sRGB.
        gl.activeTexture(gl.TEXTURE0);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
        uv.upload(width, height, uvAt);
        if (light) {
          gain.upload(width, height, light.gain);
          gl.uniform3fv(whiteUniform, light.light.white);
        }
        gl.uniform1i(litUniform, Number(!!light));
        return draw();
      },
      draw,
      dispose() {
        for (const texture of textures) texture.dispose();
        gl.deleteProgram(program);
        release();
      },
    };
  } catch {
    release();
    return null;
  }
}
