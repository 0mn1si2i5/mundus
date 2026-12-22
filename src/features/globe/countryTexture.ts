import { geoEquirectangular, geoPath } from 'd3-geo';
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { COUNTRY_TEXTURE_STYLE, type CountryDataset } from './countryData';

export interface CountryTextureStyle {
  oceanColor: string;
  landColor: string;
  borderColor: string;
  borderWidth: number;
}

export interface CountryHighlightTexture {
  texture: CanvasTexture;
  update: (
    hoveredCountryId: string | null,
    selectedCountryId: string | null,
  ) => void;
}

export function createCountryTexture(
  dataset: CountryDataset,
  textureWidth: number,
  maxAnisotropy = 1,
): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = textureWidth;
  canvas.height = textureWidth / 2;
  const context = canvas.getContext('2d');
  if (!context)
    throw new Error('Canvas 2D is required to render country texture');

  const style = getCountryTextureStyle(textureWidth);
  context.fillStyle = style.oceanColor;
  context.fillRect(0, 0, canvas.width, canvas.height);

  const projection = geoEquirectangular()
    .fitSize([canvas.width, canvas.height], { type: 'Sphere' })
    .precision(0.2);
  const path = geoPath(projection, context);

  context.beginPath();
  path(dataset.countries);
  context.fillStyle = style.landColor;
  context.fill();

  context.beginPath();
  path(dataset.countries);
  context.strokeStyle = style.borderColor;
  context.lineWidth = style.borderWidth;
  context.stroke();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.offset.x = 0.25;
  texture.anisotropy = getBoundedTextureAnisotropy(maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

export function createCountryHighlightTexture(
  dataset: CountryDataset,
  baseTextureWidth: number,
  maxAnisotropy = 1,
): CountryHighlightTexture {
  const textureWidth = getCountryHighlightTextureWidth(baseTextureWidth);
  const canvas = document.createElement('canvas');
  canvas.width = textureWidth;
  canvas.height = textureWidth / 2;
  const context = canvas.getContext('2d');
  if (!context)
    throw new Error('Canvas 2D is required to render country highlights');

  const projection = geoEquirectangular()
    .fitSize([canvas.width, canvas.height], { type: 'Sphere' })
    .precision(0.2);
  const path = geoPath(projection, context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.offset.x = 0.25;
  texture.anisotropy = getBoundedTextureAnisotropy(maxAnisotropy);

  return {
    texture,
    update(hoveredCountryId, selectedCountryId) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      drawCountry(context, path, dataset, selectedCountryId, '#c98755', 0.82);
      drawCountry(context, path, dataset, hoveredCountryId, '#779c91', 0.68);
      texture.needsUpdate = true;
    },
  };
}

export function getCountryTextureStyle(
  textureWidth: number,
): CountryTextureStyle {
  return {
    ...COUNTRY_TEXTURE_STYLE,
    borderWidth: Math.max(1, textureWidth / 2048),
  };
}

export function getBoundedTextureAnisotropy(maxAnisotropy: number): number {
  return Math.max(1, Math.min(8, maxAnisotropy));
}

export function getCountryHighlightTextureWidth(
  baseTextureWidth: number,
): number {
  return Math.min(1024, baseTextureWidth);
}

function drawCountry(
  context: CanvasRenderingContext2D,
  path: ReturnType<typeof geoPath>,
  dataset: CountryDataset,
  countryId: string | null,
  color: string,
  alpha: number,
) {
  if (!countryId) return;
  const country = dataset.countries.features.find(
    (feature) => feature.properties.countryId === countryId,
  );
  if (!country) return;

  context.save();
  context.globalAlpha = alpha;
  context.beginPath();
  path(country);
  context.fillStyle = color;
  context.fill();
  context.restore();
}
