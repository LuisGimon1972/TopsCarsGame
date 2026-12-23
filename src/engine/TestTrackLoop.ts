import { TRACK_OBSTACLE_SPRITES } from '../config/testTrack.config';
import type { EngineSoundTelemetry } from '../composables/useSoundFX';
import type { CarDefinition, CarVisualState } from '../types/car.types';
import type {
  TestTrackConfig,
  TestTrackStatus,
  TrackCheckpoint,
  TrackObstacle,
} from '../types/testTrack.types';
import type { LoadedAtlases } from './AtlasLoader';
import { renderTestTrackFrame } from './CanvasRenderer';
import { renderTestTrackLevel2Frame } from './CanvasRendererLevel2';
import { renderTestTrackLevel3Frame } from './CanvasRendererLevel3';
import {
  buildExtendedLevel2Track,
  buildExtendedLevel3Track,
  stepCarPhysics,
  type CarPhysicsState,
  type DrivingInput,
  type ExtendedTrackResult,
} from './PhysicsStep';

export type TrackLevel = 1 | 2 | 3;

const LEVEL2_EXTRA_BREAKPOINTS = 1; // 8 base + 1 extra = 9 checkpoints
const LEVEL2_REQUIRED_CHECKPOINTS = 9;
const LEVEL3_REQUIRED_CHECKPOINTS = 10;

export interface ExtendedFinishPayload {
  x: number;
  y: number;
  level: 2 | 3;
  passedCheckpoints: number;
  finishZone: TestTrackConfig['finishZone'];
}

export interface TestTrackLoopCallbacks {
  getStatus: () => TestTrackStatus;
  getInput: () => DrivingInput;
  getCarDef: () => CarDefinition;
  getCheckpoints: () => TrackCheckpoint[];
  getObstacles: () => TrackObstacle[];
  getLevel?: () => TrackLevel;
  onTickTimer: (deltaMs: number) => void;
  onCheckpointPass: (x: number, y: number) => void;
  onExtendedCheckpointCount?: (passedCount: number) => void;
  onCollision: (obstacleId: string) => void;
  onCheckFinish: (x: number, y: number) => void;
  onExtendedFinish?: (payload: ExtendedFinishPayload) => void;
  onBoostStart?: () => void;
  onDriftStart?: () => void;
  onEngineTelemetry?: (telemetry: EngineSoundTelemetry) => void;
}

export class TestTrackLoop {
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private carState: CarPhysicsState;
  private visualState: CarVisualState = 0;
  private extendedCheckpointsCache: TrackCheckpoint[] | null = null;
  private cachedLevel: TrackLevel | null = null;
  private lastNotifiedExtendedCount = 0;
  private finishTriggeredInExtendedLevel = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly atlases: LoadedAtlases,
    private readonly config: TestTrackConfig,
    private readonly callbacks: TestTrackLoopCallbacks,
  ) {
    this.carState = this.createInitialCarState();
  }

  private createInitialCarState(): CarPhysicsState {
    return {
      x: this.config.spawn.x,
      y: this.config.spawn.y,
      vx: 0,
      vy: 0,
      angle: this.config.spawn.angle,
      speed: 0,
      damageFlashMs: 0,
      drifting: false,
      boosting: false,
    };
  }

  private resolveCurrentLevel(): TrackLevel {
    if (this.callbacks.getLevel) {
      return this.callbacks.getLevel();
    }
    if (this.config.id.includes('03') || this.config.id.includes('level-3')) {
      return 3;
    }
    if (this.config.id.includes('02') || this.config.id.includes('level-2')) {
      return 2;
    }
    return 1;
  }

  private emitNeutralTelemetry(): void {
    const carDef = this.callbacks.getCarDef();
    this.callbacks.onEngineTelemetry?.({
      speed: 0,
      maxSpeed: carDef.stats.maxSpeed,
      accelerating: false,
      braking: false,
      boosting: false,
      drifting: false,
      active: false,
    });
  }

  private syncExtendedCheckpoints(
    level: 2 | 3,
    rawCheckpoints: TrackCheckpoint[],
  ): ExtendedTrackResult {
    const extended =
      level === 3
        ? buildExtendedLevel3Track(this.config, rawCheckpoints, LEVEL3_REQUIRED_CHECKPOINTS)
        : buildExtendedLevel2Track(this.config, rawCheckpoints, LEVEL2_EXTRA_BREAKPOINTS);

    if (
      !this.extendedCheckpointsCache ||
      this.cachedLevel !== level ||
      this.extendedCheckpointsCache.length !== extended.checkpoints.length
    ) {
      this.extendedCheckpointsCache = extended.checkpoints.map((cp) => ({ ...cp }));
      this.cachedLevel = level;
      this.lastNotifiedExtendedCount = 0;
    } else {
      for (let i = 0; i < extended.checkpoints.length; i++) {
        const externalCp = rawCheckpoints[i];
        const cachedCp = this.extendedCheckpointsCache[i];
        if (externalCp?.passed && cachedCp) {
          cachedCp.passed = true;
        }
      }
    }

    for (const cp of this.extendedCheckpointsCache) {
      if (!cp.passed) {
        const dist = Math.hypot(this.carState.x - cp.x, this.carState.y - cp.y);
        if (dist <= (cp.radius ?? 75) * 1.15) {
          cp.passed = true;
        }
      }
    }

    const requiredCount = level === 3 ? LEVEL3_REQUIRED_CHECKPOINTS : LEVEL2_REQUIRED_CHECKPOINTS;
    const passedCount = Math.min(
      requiredCount,
      this.extendedCheckpointsCache.filter((cp) => cp.passed).length,
    );

    if (passedCount > this.lastNotifiedExtendedCount) {
      this.lastNotifiedExtendedCount = passedCount;
      this.callbacks.onExtendedCheckpointCount?.(passedCount);
    }

    return {
      checkpoints: this.extendedCheckpointsCache,
      finishZone: extended.finishZone,
      worldWidth: extended.worldWidth,
      worldHeight: extended.worldHeight,
    };
  }

  private getActiveTrackData(level: TrackLevel): ExtendedTrackResult {
    const rawCheckpoints = this.callbacks.getCheckpoints();
    if (level === 1) {
      this.cachedLevel = 1;
      return {
        checkpoints: rawCheckpoints,
        finishZone: this.config.finishZone,
        worldWidth: this.config.worldWidth,
        worldHeight: this.config.worldHeight,
      };
    }
    return this.syncExtendedCheckpoints(level, rawCheckpoints);
  }

  private hasCrossedOrPassedFinish(
    checkpoints: TrackCheckpoint[],
    finishZone: { x: number; y: number; radius?: number },
  ): boolean {
    const distToFinish = Math.hypot(this.carState.x - finishZone.x, this.carState.y - finishZone.y);
    const finishRadius = Math.max(finishZone.radius ?? 90, 145);
    if (distToFinish <= finishRadius) {
      return true;
    }

    const lastCp = checkpoints[checkpoints.length - 1] ?? this.config.spawn;
    const segX = finishZone.x - lastCp.x;
    const segY = finishZone.y - lastCp.y;
    const segLen = Math.hypot(segX, segY);
    if (segLen < 1) return false;

    const dirX = segX / segLen;
    const dirY = segY / segLen;
    const relX = this.carState.x - finishZone.x;
    const relY = this.carState.y - finishZone.y;
    const forwardPastFinish = relX * dirX + relY * dirY;
    const lateralFromFinish = Math.abs(relX * -dirY + relY * dirX);

    return forwardPastFinish >= -20 && forwardPastFinish <= 360 && lateralFromFinish <= 260;
  }

  public resetCar(): void {
    this.carState = this.createInitialCarState();
    this.visualState = 0;
    this.extendedCheckpointsCache = null;
    this.cachedLevel = null;
    this.lastNotifiedExtendedCount = 0;
    this.finishTriggeredInExtendedLevel = false;
    this.emitNeutralTelemetry();
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();

    const frame = (now: number) => {
      const rawDeltaMs = now - this.lastTimestamp;
      this.lastTimestamp = now;
      const clampedDeltaMs = Math.min(50, Math.max(0, rawDeltaMs));
      const deltaSec = clampedDeltaMs / 1000;

      this.update(clampedDeltaMs, deltaSec);
      this.render();

      this.rafId = window.requestAnimationFrame(frame);
    };

    this.rafId = window.requestAnimationFrame(frame);
  }

  public stop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.emitNeutralTelemetry();
  }

  private update(deltaMs: number, deltaSec: number): void {
    const status = this.callbacks.getStatus();
    const carDef = this.callbacks.getCarDef();
    const obstacles = this.callbacks.getObstacles();
    const level = this.resolveCurrentLevel();

    if (this.cachedLevel !== level) {
      this.extendedCheckpointsCache = null;
      this.finishTriggeredInExtendedLevel = false;
    }

    for (const obs of obstacles) {
      obs.sprite = TRACK_OBSTACLE_SPRITES[obs.type];
    }

    if (status !== 'running') {
      this.carState.vx = 0;
      this.carState.vy = 0;
      this.carState.speed = 0;
      this.visualState = 0;
      this.emitNeutralTelemetry();
      return;
    }

    const initialTrack = this.getActiveTrackData(level);
    const input = this.callbacks.getInput();

    this.visualState = stepCarPhysics(
      this.carState,
      carDef,
      input,
      obstacles,
      initialTrack.worldWidth,
      initialTrack.worldHeight,
      deltaSec,
      {
        onCollision: (obstacleId: string) => {
          this.callbacks.onCollision(obstacleId);
        },
        ...(this.callbacks.onBoostStart ? { onBoostStart: this.callbacks.onBoostStart } : {}),
        ...(this.callbacks.onDriftStart ? { onDriftStart: this.callbacks.onDriftStart } : {}),
      },
      {
        config: this.config,
        checkpoints: initialTrack.checkpoints,
        finishZone: initialTrack.finishZone,
        roadHalfWidth: 165,
        extendForLevel2: level === 2,
        extendForLevel3: level === 3,
      },
    );

    this.callbacks.onEngineTelemetry?.({
      speed: this.carState.speed,
      maxSpeed: carDef.stats.maxSpeed,
      accelerating: input.accelerate,
      braking: input.brake,
      boosting: this.carState.boosting,
      drifting: this.carState.drifting,
      active: true,
    });

    this.callbacks.onCheckpointPass(this.carState.x, this.carState.y);

    let finishedThisFrame = false;

    if (level === 2 || level === 3) {
      const requiredCheckpoints =
        level === 3 ? LEVEL3_REQUIRED_CHECKPOINTS : LEVEL2_REQUIRED_CHECKPOINTS;
      const synced = this.syncExtendedCheckpoints(level, this.callbacks.getCheckpoints());
      const passedCount = synced.checkpoints.filter((cp) => cp.passed).length;
      const reachedCheckpointGoal = passedCount >= requiredCheckpoints;

      if (
        reachedCheckpointGoal &&
        this.hasCrossedOrPassedFinish(synced.checkpoints, synced.finishZone) &&
        !this.finishTriggeredInExtendedLevel
      ) {
        this.callbacks.onExtendedCheckpointCount?.(requiredCheckpoints);
        this.callbacks.onExtendedFinish?.({
          x: synced.finishZone.x,
          y: synced.finishZone.y,
          level,
          passedCheckpoints: passedCount,
          finishZone: synced.finishZone,
        });
        this.callbacks.onCheckFinish(synced.finishZone.x, synced.finishZone.y);

        if (this.callbacks.getStatus() !== 'running') {
          this.finishTriggeredInExtendedLevel = true;
          finishedThisFrame = true;
        }
      }
    } else {
      this.callbacks.onCheckFinish(this.carState.x, this.carState.y);
      if (this.callbacks.getStatus() !== 'running') {
        finishedThisFrame = true;
      }
    }

    if (!finishedThisFrame && this.callbacks.getStatus() === 'running') {
      this.callbacks.onTickTimer(deltaMs);
    }
  }

  private render(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    const obstacles = this.callbacks.getObstacles();
    const level = this.resolveCurrentLevel();
    const activeTrack = this.getActiveTrackData(level);

    if (level === 3) {
      renderTestTrackLevel3Frame({
        ctx,
        viewportWidth: this.canvas.width,
        viewportHeight: this.canvas.height,
        atlases: this.atlases,
        config: this.config,
        carPhysics: this.carState,
        carDef: this.callbacks.getCarDef(),
        carVisualState: this.visualState,
        checkpoints: activeTrack.checkpoints,
        obstacles,
      });
    } else if (level === 2) {
      renderTestTrackLevel2Frame({
        ctx,
        viewportWidth: this.canvas.width,
        viewportHeight: this.canvas.height,
        atlases: this.atlases,
        config: this.config,
        carPhysics: this.carState,
        carDef: this.callbacks.getCarDef(),
        carVisualState: this.visualState,
        checkpoints: activeTrack.checkpoints,
        obstacles,
      });
    } else {
      renderTestTrackFrame({
        ctx,
        viewportWidth: this.canvas.width,
        viewportHeight: this.canvas.height,
        atlases: this.atlases,
        config: this.config,
        carPhysics: this.carState,
        carDef: this.callbacks.getCarDef(),
        carVisualState: this.visualState,
        checkpoints: activeTrack.checkpoints,
        obstacles,
      });
    }
  }
}
