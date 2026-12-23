import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  NearestFilter,
  RGBAFormat,
  SRGBColorSpace,
  Sphere,
  Vector3,
  UnsignedByteType,
} from 'three';
import { COUNTRY_TEXTURE_STYLE } from './countryData';

export interface VectorCountry {
  countryId: string;
  name: string;
  countryIndex: number;
}

export interface VectorStreamDescriptor {
  name: string;
  mode: 'ATTRIBUTES' | 'TRIANGLES' | 'INDICES';
  count: number;
  stride: number;
  byteLength: number;
}

export interface DecodedVectorGlobe {
  countries: VectorCountry[];
  descriptors: VectorStreamDescriptor[];
  streams: Record<string, Uint8Array>;
}

export interface VectorGlobeResources {
  countries: readonly VectorCountry[];
  surface: BufferGeometry;
  coastline: BufferGeometry;
  borders: BufferGeometry;
  palette: DataTexture;
  dispose: () => void;
}

const PALETTE_WIDTH = 905;
const BASE_LAND = new Color(COUNTRY_TEXTURE_STYLE.landColor).getHex(
  SRGBColorSpace,
);
const HOVER = new Color('#779c91').getHex(SRGBColorSpace);
const SELECTED = new Color('#c98755').getHex(SRGBColorSpace);

export function createVectorGlobeResources(
  decoded: DecodedVectorGlobe,
): VectorGlobeResources {
  const descriptors = new Map(
    decoded.descriptors.map((descriptor) => [descriptor.name, descriptor]),
  );
  let surface: BufferGeometry | undefined;
  let coastline: BufferGeometry | undefined;
  let borders: BufferGeometry | undefined;
  let palette: DataTexture | undefined;
  try {
    surface = createGeometry(decoded, descriptors, 'surface');
    coastline = createGeometry(decoded, descriptors, 'coast');
    borders = createGeometry(decoded, descriptors, 'border');
    palette = new DataTexture(
      new Uint8Array(PALETTE_WIDTH * 4),
      PALETTE_WIDTH,
      1,
      RGBAFormat,
      UnsignedByteType,
    );
  } catch (error) {
    surface?.dispose();
    coastline?.dispose();
    borders?.dispose();
    palette?.dispose();
    throw error;
  }
  palette.minFilter = NearestFilter;
  palette.magFilter = NearestFilter;
  palette.generateMipmaps = false;
  palette.colorSpace = SRGBColorSpace;

  const resources: VectorGlobeResources = {
    countries: decoded.countries,
    surface,
    coastline,
    borders,
    palette,
    dispose() {
      surface.dispose();
      coastline.dispose();
      borders.dispose();
      palette.dispose();
    },
  };
  updateVectorPalette(resources, null, null);
  return resources;
}

export function updateVectorPalette(
  resources: VectorGlobeResources,
  hoveredCountryId: string | null,
  selectedCountryId: string | null,
  countryColors: ReadonlyMap<string, string> | null = null,
) {
  const bytes = resources.palette.image.data as Uint8Array;
  const custom = countryColors ? new Color() : null;
  for (const country of resources.countries) {
    const override = countryColors?.get(country.countryId);
    const rgb =
      country.countryId === selectedCountryId
        ? SELECTED
        : country.countryId === hoveredCountryId
          ? HOVER
          : override && custom
            ? custom.set(override).getHex(SRGBColorSpace)
            : BASE_LAND;
    const offset = country.countryIndex * 4;
    bytes[offset] = rgb >>> 16;
    bytes[offset + 1] = (rgb >>> 8) & 255;
    bytes[offset + 2] = rgb & 255;
    bytes[offset + 3] = 255;
  }
  resources.palette.needsUpdate = true;
}

function createGeometry(
  decoded: DecodedVectorGlobe,
  descriptors: ReadonlyMap<string, VectorStreamDescriptor>,
  prefix: 'surface' | 'coast' | 'border',
) {
  const vertexName = `${prefix}Vertex`;
  const indexName = `${prefix}Index`;
  const vertexDescriptor = required(descriptors, vertexName);
  const indexDescriptor = required(descriptors, indexName);
  const vertexBytes = decoded.streams[vertexName];
  const indexBytes = decoded.streams[indexName];
  if (!vertexBytes || !indexBytes)
    throw new Error(`Missing vector stream ${prefix}`);

  // The source already has signed 16-bit normalised positions. Upload the
  // exact integers and let vertex fetching perform the division by 32767.
  const positions = new Int16Array(vertexDescriptor.count * 3);
  const countryIndices =
    prefix === 'surface' ? new Uint16Array(vertexDescriptor.count) : null;
  let maxRadiusSquared = 0;
  const view = new DataView(
    vertexBytes.buffer,
    vertexBytes.byteOffset,
    vertexBytes.byteLength,
  );
  for (let index = 0; index < vertexDescriptor.count; index += 1) {
    const byteOffset = index * vertexDescriptor.stride;
    const sourceX = view.getInt16(byteOffset, true);
    const sourceY = view.getInt16(byteOffset + 2, true);
    const sourceZ = view.getInt16(byteOffset + 4, true);
    // Converter uses X=east at 0 longitude, Y=east at 90, Z=north.
    positions[index * 3] = sourceY;
    positions[index * 3 + 1] = sourceZ;
    positions[index * 3 + 2] = sourceX;
    maxRadiusSquared = Math.max(
      maxRadiusSquared,
      sourceX * sourceX + sourceY * sourceY + sourceZ * sourceZ,
    );
    if (countryIndices) {
      const countryIndex = view.getUint16(byteOffset + 6, true);
      if (countryIndex >= PALETTE_WIDTH)
        throw new Error(`Invalid vector country index ${countryIndex}`);
      countryIndices[index] = countryIndex;
    }
  }

  const IndexArray = indexDescriptor.stride === 2 ? Uint16Array : Uint32Array;
  // Meshopt yields one aligned, immutable buffer per stream. Preserve exact
  // view bounds for callers supplying a subarray instead.
  if (
    indexBytes.byteLength !==
    indexDescriptor.count * IndexArray.BYTES_PER_ELEMENT
  )
    throw new Error(`Invalid vector ${prefix} index length`);
  const indices =
    indexBytes.buffer instanceof ArrayBuffer &&
    indexBytes.byteOffset % IndexArray.BYTES_PER_ELEMENT === 0
      ? new IndexArray(
          indexBytes.buffer,
          indexBytes.byteOffset,
          indexDescriptor.count,
        )
      : new IndexArray(new Uint8Array(indexBytes).buffer);
  for (let i = 0; i < indices.length; i++) {
    if (indices[i]! >= vertexDescriptor.count) {
      throw new Error(`Invalid vector ${prefix} index ${indices[i]}`);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3, true));
  if (countryIndices)
    geometry.setAttribute(
      'countryIndex',
      new BufferAttribute(countryIndices, 1),
    );
  geometry.setIndex(new BufferAttribute(indices, 1));
  // A world-centred globe needs no second vertex scan for an AABB centre.
  // Include one unit of quantization for normalized GPU rounding.
  geometry.boundingSphere = new Sphere(
    new Vector3(),
    (Math.sqrt(maxRadiusSquared) + 1) / 32767,
  );
  return geometry;
}

function required(
  descriptors: ReadonlyMap<string, VectorStreamDescriptor>,
  name: string,
) {
  const descriptor = descriptors.get(name);
  if (!descriptor) throw new Error(`Missing vector descriptor ${name}`);
  return descriptor;
}
