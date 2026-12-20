import type { CarDefinition, CarVisualState } from './car.types';
import type { TestTrackConfig, TrackCheckpoint, TrackObstacle } from './testTrack.types';
import type { CarPhysicsState } from '../engine/PhysicsStep';

export type CompetitionPhase = 'countdown' | 'racing' | 'finished';

export type RaceStanding = 1 | 2;

export type RaceWinner = 'player' | 'rival' | null;

export interface RivalCarState {
  x: number;
  y: number;
  angle: number;
  speed: number;
  targetCheckpointIndex: number;
  passedCheckpoints: number;
  distanceTraveled: number;
  progressScore: number;
  finished: boolean;
  visualState: CarVisualState;
}

export interface CompetitionMatchConfig {
  rivalCarDef: CarDefinition;
  /** Rival base speed in px/s (fine-tuning for difficulty) */
  baseSpeed?: number;
  /** Multiplier relative to the player car's top speed */
  speedFactor?: number;
  /** Initial lateral/spawn offset so the rival doesn't spawn directly on top of the player */
  spawnLateralOffset?: number;
}

export interface CompetitionState {
  phase: CompetitionPhase;
  elapsedSeconds: number;
  playerStanding: RaceStanding;
  winner: RaceWinner;
  rival: RivalCarState;
}

export interface UpdateRivalParams {
  dt: number;
  state: CompetitionState;
  config: TestTrackConfig;
  playerPhysics: CarPhysicsState;
  checkpoints: TrackCheckpoint[];
  obstacles: TrackObstacle[];
  matchConfig?: CompetitionMatchConfig;
}
