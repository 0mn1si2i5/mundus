import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  DoubleSide,
  Frustum,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
  Sphere,
  Vector3,
  Vector4,
} from 'three';
import { ignoreRaycast } from '../globe/sceneUtils';
import { setCrimeSurfaceFailed } from './crimeSurfaceStatus';

const degree = Math.PI / 180;
const tileSize = 30;
const count = 72;
const coordinates = (id: number) =>
  [(id % 12) * tileSize - 180, Math.floor(id / 12) * tileSize - 90] as const;
function vector(lon: number, lat: number, radius = 1) {
  const phi = lat * degree,
    lambda = lon * degree;
  return new Vector3(
    radius * Math.cos(phi) * Math.sin(lambda),
    radius * Math.sin(phi),
    radius * Math.cos(phi) * Math.cos(lambda),
  );
}
const footprints = Array.from({ length: count }, (_, id) => {
  const [w, s] = coordinates(id);
  const center = vector(w + 15, s + 15);
  const radius = Math.max(
    ...[w, w + 30].flatMap((x) =>
      [s, s + 30].map((y) => center.angleTo(vector(x, y))),
    ),
  );
  return {
    id,
    center,
    radius,
    sphere: new Sphere(
      center.clone().multiplyScalar(1.005),
      2 * Math.sin(radius / 2) * 1.01 + 0.006,
    ),
  };
});

// All fills and strokes project the same longitude/latitude at the same radius.
// Only the depth comparison changes when reporting areas overlap the national base.
export const crimeSurfaceRadius = 1.006;
const depthBias = (offset: string) => `
  vec4 biased = projectionMatrix * vec4(0., 0., mvPosition.z + ${offset}, 1.);
  gl_Position.z = gl_Position.w * biased.z / biased.w;`;
export const crimeLineDepth: LineBasicMaterial['onBeforeCompile'] = (
  shader,
) => {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <project_vertex>',
    '#include <project_vertex>' + depthBias('0.0035'),
  );
};
function stroke(opacity: number) {
  const material = new LineBasicMaterial({
    color: 0x51463f,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  material.onBeforeCompile = crimeLineDepth;
  return material;
}
const vertexShader = `attribute vec4 classes;
uniform vec4 selector;varying float category;varying vec3 direction;
void main(){
  float local=step(8.5,classes.x), disputed=1.-step(.5,abs(classes.x-8.));
  category=dot(classes-vec4(local*8.,0.,0.,0.),selector);
  direction=position;
  vec4 mvPosition=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mvPosition;
  ${depthBias('(.002 * local + .0045 * disputed)')}
}`;
const fragmentShader = `uniform vec3 colors[9];varying float category;varying vec3 direction;
void main(){
  int i=int(category+.5);vec3 c=colors[i];
  if(i==8){float hatch=step(.5,fract((gl_FragCoord.x+gl_FragCoord.y)/8.));c*=1.-.24*hatch;}
  else if(i>1){c*=.84+.16*max(0.,dot(normalize(direction),normalize(vec3(-3.,2.,4.))));}
  gl_FragColor=vec4(c,1.);
}`;
const color = (hex: string) =>
  new Vector3(
    ...([1, 3, 5].map(
      (start) => parseInt(hex.slice(start, start + 2), 16) / 255,
    ) as [number, number, number]),
  );
const palette = [
  '#ffffff',
  '#ffffff',
  '#f5e6b7',
  '#edc486',
  '#df9a62',
  '#c26750',
  '#984757',
  '#603449',
  '#b6b7aa',
];

async function fetchMesh(file: string, signal: AbortSignal) {
  const response = await fetch(
    import.meta.env.BASE_URL + 'data/crime/' + file,
    { signal },
  );
  if (!response.ok || !response.body) throw new Error('Unable to load ' + file);
  return new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer();
}

function arrayView(
  bytes: Uint8Array,
  from: number,
  length: number,
  words: 2 | 4,
) {
  const out = words === 2 ? new Uint16Array(length) : new Uint32Array(length);
  let prior = 0;
  for (let i = 0; i < length; i++) {
    let delta = 0;
    for (let plane = 0; plane < words; plane++)
      delta |= bytes[from + plane * length + i]! << (8 * plane);
    out[i] = prior + delta;
    prior = out[i]!;
  }
  return out;
}

function decodeTile(
  id: number,
  bytes: Uint8Array,
  fill: ShaderMaterial,
  border: LineBasicMaterial,
  localBorder: LineBasicMaterial,
) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = dv.getUint32(0, true),
    faceCount = dv.getUint32(4, true),
    edges = dv.getUint32(8, true),
    localEdges = dv.getUint32(12, true);
  const words = n <= 65536 ? 2 : 4;
  if (
    !n ||
    16 + 6 * n + (faceCount + edges + localEdges) * words !== bytes.length
  )
    throw new Error('Invalid crime surface tile');
  const [w, s] = coordinates(id),
    xyz = new Float32Array(3 * n),
    categories = new Uint8Array(4 * n);
  const x = arrayView(bytes, 16, n, 2),
    y = arrayView(bytes, 16 + 2 * n, n, 2),
    codes = arrayView(bytes, 16 + 4 * n, n, 2);
  for (let i = 0; i < n; i++) {
    const lon = (w + (x[i]! * tileSize) / 65535) * degree,
      lat = (s + (y[i]! * tileSize) / 65535) * degree;
    const packed = codes[i]!;
    xyz[i * 3] = crimeSurfaceRadius * Math.cos(lat) * Math.sin(lon);
    xyz[i * 3 + 1] = crimeSurfaceRadius * Math.sin(lat);
    xyz[i * 3 + 2] = crimeSurfaceRadius * Math.cos(lat) * Math.cos(lon);
    for (let j = 0; j < 4; j++)
      categories[i * 4 + j] = (packed >> (j * 4)) & 15;
  }
  const position = new BufferAttribute(xyz, 3);
  const indices = arrayView(
    bytes,
    16 + 6 * n,
    faceCount + edges + localEdges,
    words,
  );
  const group = new Group();
  const geometries: BufferGeometry[] = [];
  function geo(from: number, length: number) {
    const g = new BufferGeometry();
    g.setAttribute('position', position);
    g.setIndex(new BufferAttribute(indices.subarray(from, from + length), 1));
    g.boundingSphere = footprints[id]!.sphere;
    geometries.push(g);
    return g;
  }
  const sheet = geo(0, faceCount);
  sheet.setAttribute('classes', new BufferAttribute(categories, 4));
  const mesh = new Mesh(sheet, fill);
  mesh.renderOrder = 3;
  mesh.raycast = ignoreRaycast;
  group.add(mesh);
  for (const [start, length, material] of [
    [faceCount, edges, border],
    [faceCount + edges, localEdges, localBorder],
  ] as const) {
    if (!length) continue;
    const line = new LineSegments(geo(start, length), material);
    line.renderOrder = 4;
    line.raycast = ignoreRaycast;
    group.add(line);
  }
  return {
    group,
    dispose: () => {
      group.removeFromParent();
      for (const g of geometries) g.dispose();
    },
  };
}
type Tile = ReturnType<typeof decodeTile>;

/** The broad mesh keeps the entire globe coloured while finer visible sheets stream in. */
export class CrimeSurface {
  private readonly fill = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: DoubleSide,
    depthWrite: true,
    uniforms: {
      selector: { value: new Vector4(1, 0, 0, 0) },
      colors: { value: palette.map(color) },
    },
    toneMapped: false,
  });
  private readonly border = stroke(0.4);
  private readonly localBorder = stroke(0.22);
  private readonly coarse = new Map<number, Tile>();
  private readonly fine = new Map<number, Tile>();
  private readonly pending = new Map<number, AbortController>();
  private readonly errors = new Set<number>();
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly eye = new Vector3();
  private readonly controller = new AbortController();
  private overviewFailed = false;
  private coarseReady = false;
  private wanted: number[] = [];

  constructor(
    private root: Group,
    private invalidate: () => void,
    private diagnostics?: HTMLElement,
  ) {}

  async start() {
    this.overviewFailed = false;
    try {
      const data = await fetchMesh('surface.bin', this.controller.signal);
      if (this.controller.signal.aborted) return;
      const view = new DataView(data);
      let offset = 4 * count;
      for (let id = 0; id < count; id++) {
        const length = view.getUint32(id * 4, true);
        if (length) {
          const tile = decodeTile(
            id,
            new Uint8Array(data, offset, length),
            this.fill,
            this.border,
            this.localBorder,
          );
          this.coarse.set(id, tile);
          this.root.add(tile.group);
        }
        offset += length;
      }
      if (offset !== data.byteLength)
        throw new Error('Incomplete crime surface');
      this.coarseReady = true;
    } catch {
      if (this.controller.signal.aborted) return;
      this.overviewFailed = true;
      for (const tile of this.coarse.values()) tile.dispose();
      this.coarse.clear();
    }
    this.updateStatus();
    this.invalidate();
  }
  setMeasure(domestic: boolean, historic: boolean) {
    const selector = this.fill.uniforms.selector!.value as Vector4;
    selector
      .set(0, 0, 0, 0)
      .setComponent((domestic ? 2 : 0) + (historic ? 1 : 0), 1);
    this.invalidate();
  }
  retry() {
    this.errors.clear();
    if (this.overviewFailed) void this.start();
    else this.pump();
    this.updateStatus();
  }
  private updateStatus() {
    const failed =
      this.overviewFailed || this.wanted.some((id) => this.errors.has(id));
    setCrimeSurfaceFailed(failed);
    if (this.diagnostics) {
      this.diagnostics.dataset.crimeSurface = failed
        ? 'error'
        : this.coarseReady
          ? 'vector'
          : 'loading';
      this.diagnostics.dataset.crimeVisibleTiles = this.wanted
        .filter((id) => this.fine.has(id))
        .join(',');
    }
  }
  private trim() {
    for (const [id, tile] of this.fine) {
      if (this.fine.size <= Math.max(14, this.wanted.length)) break;
      if (!this.wanted.includes(id)) {
        tile.dispose();
        this.fine.delete(id);
      }
    }
  }
  private pump() {
    if (this.controller.signal.aborted) return;
    for (const id of this.wanted) {
      if (this.pending.size >= 4) break;
      if (this.fine.has(id) || this.pending.has(id) || this.errors.has(id))
        continue;
      const controller = new AbortController();
      this.pending.set(id, controller);
      void fetchMesh('surface-' + id + '.bin', controller.signal)
        .then((data) => {
          if (controller.signal.aborted || this.controller.signal.aborted)
            return;
          const tile = decodeTile(
            id,
            new Uint8Array(data),
            this.fill,
            this.border,
            this.localBorder,
          );
          // Show the coarse geometry until the complete fine sheet is available.
          tile.group.visible = this.wanted.includes(id);
          if (tile.group.visible) this.coarse.get(id)!.group.visible = false;
          this.fine.set(id, tile);
          this.root.add(tile.group);
          this.trim();
        })
        .catch(() => {
          if (!controller.signal.aborted && !this.controller.signal.aborted)
            this.errors.add(id);
        })
        .finally(() => {
          if (this.pending.get(id) === controller) this.pending.delete(id);
          if (!this.controller.signal.aborted) {
            this.updateStatus();
            this.invalidate();
            this.pump();
          }
        });
    }
  }
  update(camera: Camera, height: number) {
    if (!this.coarseReady || !(camera instanceof PerspectiveCamera)) return;
    this.root.updateWorldMatrix(true, false);
    this.root.worldToLocal(camera.getWorldPosition(this.eye));
    const distance = this.eye.length();
    this.eye.normalize();
    this.matrix
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.root.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.matrix);
    const horizon = Math.acos(Math.min(1, 1 / distance));
    const detail =
      (degree * height) /
        (2 *
          Math.tan((camera.fov * degree) / 2) *
          Math.max(0.1, distance - 1)) >=
      22;
    const near: number[] = [];
    for (const f of footprints) {
      const broad = this.coarse.get(f.id);
      if (!broad) continue;
      const visible =
        this.eye.dot(f.center) >= Math.cos(horizon + f.radius) &&
        this.frustum.intersectsSphere(f.sphere);
      const high = this.fine.get(f.id);
      if (visible && detail) near.push(f.id);
      broad.group.visible = visible && !(detail && high);
      if (high) high.group.visible = visible && detail;
    }
    near.sort(
      (a, b) =>
        this.eye.dot(footprints[b]!.center) -
        this.eye.dot(footprints[a]!.center),
    );
    if (
      near.length === this.wanted.length &&
      near.every((id, i) => this.wanted[i] === id)
    )
      return;
    this.wanted = near;
    for (const [id, flight] of this.pending)
      if (!near.includes(id)) {
        flight.abort();
        this.pending.delete(id);
      }
    this.trim();
    this.pump();
    this.updateStatus();
  }
  dispose() {
    this.controller.abort();
    for (const flight of this.pending.values()) flight.abort();
    for (const tile of [...this.coarse.values(), ...this.fine.values()])
      tile.dispose();
    this.fill.dispose();
    this.border.dispose();
    this.localBorder.dispose();
    if (this.diagnostics) {
      delete this.diagnostics.dataset.crimeSurface;
      delete this.diagnostics.dataset.crimeVisibleTiles;
    }
    setCrimeSurfaceFailed(false);
  }
}
