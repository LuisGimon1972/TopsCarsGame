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
import { stepCarPhysics, type CarPhysicsState, type DrivingInput } from './PhysicsStep';

export interface TestTrackLoopCallbacks {
  getStatus: () => TestTrackStatus;
  getInput: () => DrivingInput;
  getCarDef: () => CarDefinition;
  getCheckpoints: () => TrackCheckpoint[];
  getObstacles: () => TrackObstacle[];
  onTickTimer: (deltaMs: number) => void;
  onCheckpointPass: (x: number, y: number) => void;
  onCollision: (obstacleId: string) => void;
  onCheckFinish: (x: number, y: number) => void;
  onBoostStart?: () => void;
  onDriftStart?: () => void;
  onEngineTelemetry?: (telemetry: EngineSoundTelemetry) => void;
}

export class TestTrackLoop {
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private carState: CarPhysicsState;
  private visualState: CarVisualState = 0;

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

  public resetCar(): void {
    this.carState = this.createInitialCarState();
    this.visualState = 0;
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

  private update(deltaMs: number, deltaSec: number): void {
    const status = this.callbacks.getStatus();
    const carDef = this.callbacks.getCarDef();
    const obstacles = this.callbacks.getObstacles();
    const checkpoints = this.callbacks.getCheckpoints();

    for (const obs of obstacles) {
      obs.sprite = TRACK_OBSTACLE_SPRITES[obs.type];
    }

    if (status === 'running') {
      const input = this.callbacks.getInput();
      this.callbacks.onTickTimer(deltaMs);

      this.visualState = stepCarPhysics(
        this.carState,
        carDef,
        input,
        obstacles,
        this.config.worldWidth,
        this.config.worldHeight,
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
          checkpoints,
          roadHalfWidth: 68,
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
      this.callbacks.onCheckFinish(this.carState.x, this.carState.y);
    } else {
      // Fora do estado 'running', mantém o carro estático em estado neutro
      this.carState.vx = 0;
      this.carState.vy = 0;
      this.carState.speed = 0;
      this.visualState = 0;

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
  }

  private render(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    renderTestTrackFrame({
      ctx,
      viewportWidth: this.canvas.width,
      viewportHeight: this.canvas.height,
      atlases: this.atlases,
      config: this.config,
      carPhysics: this.carState,
      carDef: this.callbacks.getCarDef(),
      carVisualState: this.visualState,
      checkpoints: this.callbacks.getCheckpoints(),
      obstacles: this.callbacks.getObstacles(),
    });
  }
}
