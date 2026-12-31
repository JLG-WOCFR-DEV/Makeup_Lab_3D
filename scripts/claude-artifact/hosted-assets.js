// Page en ligne (Claude Artifacts) seulement : les modèles y sont des ressources à part (/_blob/…). Le studio demande ses fichiers
// à leur adresse habituelle ; ce relais les prend dans HOSTED (hosted.v2.json) et rend les octets d'origine, dont le studio
// contrôle l'empreinte comme d'habitude. build.vite.config.mjs réunit ce fichier et strands-gltf.mjs, avant le studio.
import { fromGltf, openGltf } from './strands-gltf.mjs';

const native = globalThis.fetch.bind(globalThis),
  /** `glb`, `image` : tel quel. `bin` : positions seules. `data` : données d'un visage, sans l'alignement. `strands` : mèches d'une coupe. */
  original = {
    glb: buffer => buffer,
    image: buffer => buffer,
    bin: buffer => openGltf(buffer).body,
    data: buffer => {
      const { head, body } = openGltf(buffer);
      return body.slice(0, head.buffers[0].byteLength);
    },
    strands: fromGltf,
  },
  /** Fiches d'un visage, réunies dans un seul fichier (BUNDLED, écrit par build.vite.config.mjs). Un échec se redemande. */
  bundles = new Map(),
  sheet = async (face, name) => {
    if (!bundles.has(face)) {
      const bundle = native(new URL(`assets/avatars/${face}/sheets.json`, document.baseURI)).then(response => {
        if (!response.ok) throw new TypeError(`Fiches du visage indisponibles (${response.status}).`);
        return response.json();
      });
      bundles.set(face, bundle);
      bundle.catch(() => bundles.delete(face));
    }
    const value = (await bundles.get(face))[name];
    // Une fiche facultative (paupières dépliées) manque comme un fichier absent.
    return value ? Response.json(value) : new Response(null, { status: 404 });
  };
globalThis.fetch = async (input, init) => {
  const address = new URL(input instanceof Request ? input.url : input, document.baseURI),
    at = address.pathname.indexOf('/assets/'),
    key = address.origin === location.origin && at >= 0 ? address.pathname.slice(at + 8) : '',
    entry = HOSTED[key],
    [, face, name] = /^avatars\/([\w-]+)\/(.+)\.json$/.exec(key) ?? [];
  if (BUNDLED.faces.includes(face) && BUNDLED.sheets.includes(name)) {
    const response = await sheet(face, name);
    init?.signal?.throwIfAborted();
    return response;
  }
  if (!entry) return native(input, init);
  if (entry.json) return Response.json(entry.json);
  const response = await native(entry.url, { signal: init?.signal });
  if (!response.ok) return response;
  return new Response(original[entry.kind](await response.arrayBuffer()), {
    headers: { 'content-type': 'application/octet-stream' },
  });
};
