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
  targetTimeMs: 35000, // 35s para concluir a prova
  maxCollisions: 5, // Máximo de 5 colisões antes de reprovar
  collisionPenaltyMs: 1500, // +1.5s de penalidade por batida
  worldWidth: 1600,
  worldHeight: 1100,
  spawn: {
    x: 160,
    y: 550,
    angle: 0,
  },
  finishZone: {
    x: 1440,
    y: 550,
    radius: 75,
  },
  checkpoints: [
    { id: 1, x: 520, y: 340, radius: 68 },
    { id: 2, x: 920, y: 760, radius: 68 },
    { id: 3, x: 1220, y: 420, radius: 68 },
  ],
  // Obstáculos removidos temporariamente para teste livre da pista
  obstacles: [],
};
