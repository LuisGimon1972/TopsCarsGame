import type { SpriteCoord, TestTrackConfig } from '../types/testTrack.types';
import type { TrackObstacleType, TrackSurfaceType } from '../types/game.types';

export const TRACK_ATLAS_COLS = 4;
export const TRACK_ATLAS_ROWS = 4;

/** Mapeamento das linhas 0 e 1 de AtlasPistas.png */
export const TRACK_SURFACE_SPRITES: Record<TrackSurfaceType, SpriteCoord> = {
  asphalt: { row: 0, col: 0 },
  'center-line': { row: 0, col: 1 },
  start: { row: 0, col: 2 },
  finish: { row: 0, col: 3 },
  curb: { row: 1, col: 0 },
  checkpoint: { row: 1, col: 1 },
  boost: { row: 1, col: 2 },
  'slow-gravel': { row: 1, col: 3 },
};

/** Mapeamento das linhas 2 e 3 de AtlasPistas.png */
export const TRACK_OBSTACLE_SPRITES: Record<TrackObstacleType, SpriteCoord> = {
  cone: { row: 2, col: 0 },
  barrier: { row: 2, col: 1 },
  tires: { row: 2, col: 2 },
  pylon: { row: 2, col: 3 },
  gate: { row: 3, col: 0 },
  drum: { row: 3, col: 1 },
};

export const TEST_TRACK_CONFIG: TestTrackConfig = {
  id: 'top-gear-qualification-01',
  title: 'Fase de Prova — Circuito de Qualificação',
  targetTimeMs: 45000, // 35s para concluir a prova
  maxCollisions: 5, // Máximo de 5 colisões antes de reprovar
  collisionPenaltyMs: 1500, // +1.5s de penalidade por batida
  worldWidth: 4800,
  worldHeight: 3200,
  spawn: {
    x: 320,
    y: 1600,
    angle: 0,
  },
  finishZone: {
    x: 4460,
    y: 1520,
    radius: 85,
  },
  checkpoints: [
    { id: 1, x: 1050, y: 1220, radius: 74 },
    { id: 2, x: 1750, y: 540, radius: 74 },
    { id: 3, x: 2350, y: 1580, radius: 74 },
    { id: 4, x: 2050, y: 2620, radius: 74 },
    { id: 5, x: 3080, y: 2680, radius: 74 },
    { id: 6, x: 3560, y: 1680, radius: 74 },
    { id: 7, x: 3320, y: 680, radius: 74 },
    { id: 8, x: 4120, y: 860, radius: 74 },
  ],
  obstacles: [],
};
