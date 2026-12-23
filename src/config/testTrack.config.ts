import type { SpriteCoord, TestTrackConfig } from '../types/testTrack.types';
import type { TrackObstacleType, TrackSurfaceType } from '../types/game.types';

export const TRACK_ATLAS_COLS = 4;
export const TRACK_ATLAS_ROWS = 4;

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
  title: 'Level 1: Daytime Qualification Circuit',
  targetTimeMs: 35000, // 35s to complete the test
  maxCollisions: 5, // Maximum of 5 collisions before failing
  collisionPenaltyMs: 1500, // +1.5s penalty per hit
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
    { id: 1, x: 1050, y: 1220, radius: 120 },
    { id: 2, x: 1750, y: 540, radius: 120 },
    { id: 3, x: 2350, y: 1580, radius: 120 },
    { id: 4, x: 2050, y: 2620, radius: 120 },
    { id: 5, x: 3080, y: 2680, radius: 120 },
    { id: 6, x: 3560, y: 1680, radius: 120 },
    { id: 7, x: 3320, y: 680, radius: 120 },
    { id: 8, x: 4120, y: 860, radius: 120 },
  ],
  obstacles: [],
};

export const TEST_TRACK_LEVEL_2_CONFIG: TestTrackConfig = {
  id: 'test-cars-evolution-level-02',
  title: 'Level 2: Evening Technical Circuit',
  targetTimeMs: 52000,
  maxCollisions: 3,
  collisionPenaltyMs: 2500,
  worldWidth: 5400,
  worldHeight: 3600,
  spawn: {
    x: 320,
    y: 1800,
    angle: 0,
  },
  finishZone: {
    x: 5040,
    y: 1760,
    radius: 115,
  },
  checkpoints: [
    { id: 1, x: 980, y: 1420, radius: 105 },
    { id: 2, x: 1520, y: 640, radius: 105 },
    { id: 3, x: 2240, y: 920, radius: 105 },
    { id: 4, x: 1960, y: 2080, radius: 105 },
    { id: 5, x: 1460, y: 2960, radius: 105 },
    { id: 6, x: 2580, y: 3120, radius: 105 },
    { id: 7, x: 3220, y: 2140, radius: 105 },
    { id: 8, x: 3040, y: 860, radius: 105 },
    { id: 9, x: 4060, y: 740, radius: 105 },
  ],
  obstacles: [
    { id: 'l2-obs-1', type: 'cone', x: 720, y: 1560, size: 34 },
    { id: 'l2-obs-2', type: 'barrier', x: 1320, y: 940, size: 52 },
    { id: 'l2-obs-3', type: 'tires', x: 1940, y: 760, size: 44 },
    { id: 'l2-obs-4', type: 'pylon', x: 2110, y: 1540, size: 36 },
    { id: 'l2-obs-5', type: 'drum', x: 1680, y: 2560, size: 40 },
    { id: 'l2-obs-6', type: 'barrier', x: 2120, y: 3060, size: 52 },
    { id: 'l2-obs-7', type: 'cone', x: 2940, y: 2620, size: 34 },
    { id: 'l2-obs-8', type: 'tires', x: 3140, y: 1460, size: 44 },
    { id: 'l2-obs-9', type: 'barrier', x: 3640, y: 780, size: 52 },
  ],
};

export const TEST_TRACK_LEVEL_3_CONFIG: TestTrackConfig = {
  ...TEST_TRACK_LEVEL_2_CONFIG,
  id: 'test-cars-evolution-level-03',
  title: 'Level 3: Night Championship Circuit',
  checkpoints: [
    ...TEST_TRACK_LEVEL_2_CONFIG.checkpoints,
    { id: 10, x: 4520, y: 2280, radius: 105 },
  ],
  obstacles: [
    ...TEST_TRACK_LEVEL_2_CONFIG.obstacles,
    { id: 'l3-obs-10', type: 'drum', x: 4320, y: 1580, size: 40 },
  ],
};

export const TEST_TRACK_LEVELS: Record<1 | 2 | 3, TestTrackConfig> = {
  1: TEST_TRACK_CONFIG,
  2: TEST_TRACK_LEVEL_2_CONFIG,
  3: TEST_TRACK_LEVEL_3_CONFIG,
};
