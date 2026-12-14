import { TRACK_OBSTACLE_SPRITES } from '../config/testTrack.config';
import type { EngineSoundTelemetry } from '../composables/useSoundFX';
import type { CarDefinition, CarVisualState } from '../types/car.types';
import type { CompetitionMatchConfig, CompetitionState } from '../types/competition.types';
import type {
  TestTrackConfig,
  TestTrackStatus,
  TrackCheckpoint,
  TrackObstacle,
} from '../types/testTrack.types';
import type { LoadedAtlases } from './AtlasLoader';
import { renderTestTrackFrame } from './CanvasRenderer';
import { renderCompetitionOverlay } from './CompetitionRenderer';
import { stepCarPhysics, type CarPhysicsState, type DrivingInput } from './PhysicsStep';
import { createInitialCompetitionState, stepCompetitionRival } from './RivalStep';

export interface TestTrackLoopCallbacks {
  getStatus: () => TestTrackStatus;
  getInput: () => DrivingInput;
  getCarDef: () => CarDefinition;
  getCheckpoints: () => TrackCheckpoint[];
  getObstacles: () => TrackObstacle[];
  getCompetitionMatchConfig?: () => CompetitionMatchConfig | undefined;
  onTickTimer: (deltaMs: number) => void;
  onCheckpointPass: (x: number, y: number) => void;
  onCollision: (obstacleId: string) => void;
  onCheckFinish: (x: number, y: number) => void;
  onCompetitionStateChange?: (state: CompetitionState) => void;
  onBoostStart?: () => void;
  onDriftStart?: () => void;
  onEngineTelemetry?: (telemetry: EngineSoundTelemetry) => void;
}

export class TestTrackLoop {
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private lastRivalCollisionAt = 0;
  private countdownRemainingSec = 0;
  private carState: CarPhysicsState;
  private visualState: CarVisualState = 0;
  private competitionState: CompetitionState;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly atlases: LoadedAtlases,
    private readonly config: TestTrackConfig,
    private readonly callbacks: TestTrackLoopCallbacks,
  ) {
    this.carState = this.createInitialCarState();
    this.competitionState = this.createInitialRivalState();
    this.resetCountdownIfNeeded();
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

  private createInitialRivalState(): CompetitionState {
    const matchConfig = this.callbacks.getCompetitionMatchConfig?.();
    const checkpoints = this.callbacks.getCheckpoints();
    return createInitialCompetitionState(
      this.config,
      checkpoints,
      matchConfig,
      Boolean(matchConfig),
    );
  }

  private resetCountdownIfNeeded(): void {
    const matchConfig = this.callbacks.getCompetitionMatchConfig?.();
    this.countdownRemainingSec = matchConfig ? 5 : 0;
  }

  public getCompetitionState(): CompetitionState {
    return this.competitionState;
  }

  public startCountdown(seconds = 5): void {
    this.carState = this.createInitialCarState();
    this.visualState = 0;
    this.lastRivalCollisionAt = 0;
    this.countdownRemainingSec = Math.max(0, seconds);
    this.competitionState = this.createInitialRivalState();
    this.callbacks.onCompetitionStateChange?.(this.competitionState);
  }

  public resetCar(): void {
    this.carState = this.createInitialCarState();
    this.visualState = 0;
    this.lastRivalCollisionAt = 0;
    this.resetCountdownIfNeeded();
    this.competitionState = this.createInitialRivalState();
    this.callbacks.onCompetitionStateChange?.(this.competitionState);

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
    const matchConfig = this.callbacks.getCompetitionMatchConfig?.();

    for (const obs of obstacles) {
      obs.sprite = TRACK_OBSTACLE_SPRITES[obs.type];
    }

    if (status === 'running') {
      if (matchConfig && this.countdownRemainingSec > 0) {
        this.countdownRemainingSec = Math.max(0, this.countdownRemainingSec - deltaSec);
        this.callbacks.onTickTimer(deltaMs);

        // Mantém ambos alinhados e parados durante a contagem 5-4-3-2-1
        this.carState.vx = 0;
        this.carState.vy = 0;
        this.carState.speed = 0;
        this.visualState = 0;

        this.competitionState = {
          ...this.competitionState,
          rival: {
            ...this.competitionState.rival,
            speed: 0,
            visualState: 0,
          },
        };

        this.callbacks.onEngineTelemetry?.({
          speed: 0,
          maxSpeed: carDef.stats.maxSpeed,
          accelerating: false,
          braking: false,
          boosting: false,
          drifting: false,
          active: false,
        });
        return;
      }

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

      if (matchConfig) {
        const prevPhase = this.competitionState.phase;
        const prevStanding = this.competitionState.playerStanding;

        this.competitionState = stepCompetitionRival({
          dt: deltaSec,
          state: this.competitionState,
          config: this.config,
          playerPhysics: this.carState,
          checkpoints,
          obstacles,
          matchConfig,
        });

        if (
          prevPhase !== this.competitionState.phase ||
          prevStanding !== this.competitionState.playerStanding
        ) {
          this.callbacks.onCompetitionStateChange?.(this.competitionState);
        }
      }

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

    const checkpoints = this.callbacks.getCheckpoints();
    const obstacles = this.callbacks.getObstacles();
    const matchConfig = this.callbacks.getCompetitionMatchConfig?.();

    renderTestTrackFrame({
      ctx,
      viewportWidth: this.canvas.width,
      viewportHeight: this.canvas.height,
      atlases: this.atlases,
      config: this.config,
      carPhysics: this.carState,
      carDef: this.callbacks.getCarDef(),
      carVisualState: this.visualState,
      checkpoints,
      obstacles,
    });

    if (matchConfig) {
      const overlayParams = {
        ctx,
        width: this.canvas.width,
        height: this.canvas.height,
        competition: this.competitionState,
        playerPhysics: this.carState,
        checkpoints,
        roadHalfWidth: 68,
        matchConfig,
        countdownSeconds: this.countdownRemainingSec,
        onRivalTouchPlayer: () => {
          if (this.callbacks.getStatus() !== 'running' || this.countdownRemainingSec > 0) return;
          const now = performance.now();
          if (now - this.lastRivalCollisionAt < 400) return;
          this.lastRivalCollisionAt = now;

          this.carState.damageFlashMs = 220;
          this.carState.speed = Math.max(0, this.carState.speed * 0.72);
          this.callbacks.onCollision('rival-car-collision');
        },
      } as Parameters<typeof renderCompetitionOverlay>[0];

      renderCompetitionOverlay(overlayParams);
    }
  }
}
