import { CAR_ATLAS_COLS, CAR_ATLAS_ROWS } from '../config/cars.config';
import { TRACK_ATLAS_COLS, TRACK_ATLAS_ROWS } from '../config/testTrack.config';
import type { SpriteCoord } from '../types/testTrack.types';

export interface SpriteRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface LoadedAtlases {
  carsImage: HTMLImageElement;
  trackImage: HTMLImageElement;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Falha ao carregar imagem do atlas: ${src}`));
    img.src = src;
  });
}

export async function loadGameAtlases(
  carsSrc = './images/AtlasCarros.png',
  trackSrc = './images/AtlasPistas.png',
): Promise<LoadedAtlases> {
  const [carsImage, trackImage] = await Promise.all([loadImage(carsSrc), loadImage(trackSrc)]);

  return { carsImage, trackImage };
}

export function getAtlasCellRect(
  image: HTMLImageElement,
  cols: number,
  rows: number,
  coord: SpriteCoord,
  paddingRatio = 0.02,
): SpriteRect {
  const cellW = image.naturalWidth / cols;
  const cellH = image.naturalHeight / rows;
  const padX = cellW * paddingRatio;
  const padY = cellH * paddingRatio;

  return {
    sx: coord.col * cellW + padX,
    sy: coord.row * cellH + padY,
    sw: Math.max(1, cellW - padX * 2),
    sh: Math.max(1, cellH - padY * 2),
  };
}

export function getCarSpriteRect(
  carsImage: HTMLImageElement,
  carRow: 0 | 1 | 2 | 3,
  stateCol: 0 | 1 | 2 | 3,
): SpriteRect {
  return getAtlasCellRect(carsImage, CAR_ATLAS_COLS, CAR_ATLAS_ROWS, {
    row: carRow,
    col: stateCol,
  });
}

export function getTrackSpriteRect(trackImage: HTMLImageElement, coord: SpriteCoord): SpriteRect {
  return getAtlasCellRect(trackImage, TRACK_ATLAS_COLS, TRACK_ATLAS_ROWS, coord);
}
