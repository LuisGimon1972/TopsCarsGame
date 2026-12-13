import type { CarId } from './car.types';
import type { TrackObstacleType, TrackSurfaceType } from './game.types';

export type TestTrackStatus = 'idle' | 'running' | 'passed' | 'failed';

export type FailureReason = 'time-expired' | 'max-collisions' | null;

export interface SpriteCoord {
  row: 0 | 1 | 2 | 3;
  col: 0 | 1 | 2 | 3;
}

export interface TrackTile {
  col: number;
  row: number;
  surface: TrackSurfaceType;
  sprite: SpriteCoord;
}

export interface TrackObstacle {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: TrackObstacleType;
  sprite: SpriteCoord;
  /** Evita contar múltiplas batidas seguidas no mesmo obstáculo */
  hitCooldownMs: number;
}

export interface TrackCheckpoint {
  id: number;
  x: number;
  y: number;
  radius: number;
  passed: boolean;
}

export interface TestTrackConfig {
  id: string;
  title: string;
  /** Tempo máximo permitido na prova (ms) */
  targetTimeMs: number;
  /** Limite máximo de colisões antes de reprovar */
  maxCollisions: number;
  /** Penalidade de tempo adicionada por colisão (ms) */
  collisionPenaltyMs: number;
  /** Dimensões do circuito em pixels */
  worldWidth: number;
  worldHeight: number;
  spawn: {
    x: number;
    y: number;
    angle: number;
  };
  finishZone: {
    x: number;
    y: number;
    radius: number;
  };
  checkpoints: Array<{
    id: number;
    x: number;
    y: number;
    radius: number;
  }>;
  obstacles: Array<{
    id: string;
    x: number;
    y: number;
    size: number;
    type: TrackObstacleType;
  }>;
}

export interface TestTrackResult {
  carId: CarId;
  stageId: string;
  passed: boolean;
  reason: FailureReason;
  elapsedTimeMs: number;
  collisions: number;
  checkpointsCompleted: number;
  checkpointsTotal: number;
  /** Libera a competição oficial quando true */
  unlockedRace: boolean;
}
