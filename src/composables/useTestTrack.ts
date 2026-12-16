import { computed, ref } from 'vue';
import { TEST_TRACK_CONFIG } from '../config/testTrack.config';
import type { CarId } from '../types/car.types';
import type {
  FailureReason,
  TestTrackConfig,
  TestTrackResult,
  TestTrackStatus,
  TrackCheckpoint,
  TrackObstacle,
} from '../types/testTrack.types';
import { useGameStorage } from './useGameStorage';
import { useSoundFX } from './useSoundFX';

export type TrackLevel = 1 | 2 | 3;

const LEVEL2_REQUIRED_CHECKPOINTS = 9;
const LEVEL3_REQUIRED_CHECKPOINTS = 10;

function inferLevelFromConfig(config: TestTrackConfig): TrackLevel {
  if (config.id.includes('03') || config.id.includes('level-3')) return 3;
  if (config.id.includes('02') || config.id.includes('level-2')) return 2;
  return 1;
}

export function useTestTrack(
  config: TestTrackConfig = TEST_TRACK_CONFIG,
  isLevel2Override?: boolean,
) {
  const { recordTestTrackResult } = useGameStorage();
  const soundFX = useSoundFX();

  const initialLevel: TrackLevel = isLevel2Override === true ? 2 : inferLevelFromConfig(config);

  const forcedLevel = ref<TrackLevel | null>(null);

  const level = computed<TrackLevel>(() => forcedLevel.value ?? initialLevel);
  const isLevel2 = computed(() => level.value === 2);
  const isLevel3 = computed(() => level.value === 3);

  const status = ref<TestTrackStatus>('idle');
  const failureReason = ref<FailureReason>(null);
  const elapsedTimeMs = ref(0);
  const collisions = ref(0);
  const lastResult = ref<TestTrackResult | null>(null);
  const extendedExtraPassed = ref(0);

  const isVictory = computed(
    () => level.value === 3 && (status.value === 'passed' || lastResult.value?.passed === true),
  );

  const checkpoints = ref<TrackCheckpoint[]>(
    config.checkpoints.map((cp) => ({ ...cp, passed: false })),
  );

  const obstacles = ref<TrackObstacle[]>(
    config.obstacles.map((obs) => ({
      id: obs.id,
      x: obs.x,
      y: obs.y,
      width: obs.size,
      height: obs.size,
      type: obs.type,
      sprite: { row: 2, col: 0 },
      hitCooldownMs: 0,
    })),
  );

  const requiredCheckpointsCount = computed(() => {
    if (level.value === 3) return LEVEL3_REQUIRED_CHECKPOINTS;
    if (level.value === 2) return LEVEL2_REQUIRED_CHECKPOINTS;
    return checkpoints.value.length;
  });

  const checkpointsCompleted = computed(() => {
    const basePassed = checkpoints.value.filter((cp) => cp.passed).length;
    if (level.value === 2 || level.value === 3) {
      return Math.min(
        requiredCheckpointsCount.value,
        Math.max(basePassed, extendedExtraPassed.value),
      );
    }
    return basePassed;
  });

  const checkpointsTotal = computed(() => requiredCheckpointsCount.value);

  const remainingTimeMs = computed(() => Math.max(0, config.targetTimeMs - elapsedTimeMs.value));

  const allCheckpointsPassed = computed(() => {
    if (level.value === 2 || level.value === 3) {
      return checkpointsCompleted.value >= requiredCheckpointsCount.value;
    }
    return checkpoints.value.length === 0 || checkpoints.value.every((cp) => cp.passed);
  });

  const resetTrackState = () => {
    status.value = 'idle';
    failureReason.value = null;
    elapsedTimeMs.value = 0;
    collisions.value = 0;
    lastResult.value = null;
    extendedExtraPassed.value = 0;

    checkpoints.value = config.checkpoints.map((cp) => ({
      ...cp,
      passed: false,
    }));

    obstacles.value = config.obstacles.map((obs) => ({
      id: obs.id,
      x: obs.x,
      y: obs.y,
      width: obs.size,
      height: obs.size,
      type: obs.type,
      sprite: { row: 2, col: 0 },
      hitCooldownMs: 0,
    }));
  };

  const setTrackLevel = (nextLevel: TrackLevel) => {
    forcedLevel.value = nextLevel;
  };

  const setLevel2Mode = (enabled: boolean) => {
    if (enabled) {
      forcedLevel.value = 2;
    } else if (forcedLevel.value === 2) {
      forcedLevel.value = 1;
    }
  };

  const startTestTrack = () => {
    const keepLevel = forcedLevel.value;
    resetTrackState();
    forcedLevel.value = keepLevel;
    status.value = 'running';
  };

  /**
   * Força o reinício completo do sistema a partir do Nível 1,
   * limpando vitória, nível forçado e estados da pista.
   */
  const forceRestartSystem = (autoStart = false) => {
    forcedLevel.value = 1;
    resetTrackState();
    if (autoStart) {
      status.value = 'running';
    }
  };

  const finishAttempt = (carId: CarId, passed: boolean, reason: FailureReason) => {
    if (status.value !== 'running') return;

    status.value = passed ? 'passed' : 'failed';
    failureReason.value = reason;

    const result: TestTrackResult = {
      carId,
      stageId: config.id,
      passed,
      reason,
      elapsedTimeMs: elapsedTimeMs.value,
      collisions: collisions.value,
      checkpointsCompleted: checkpointsCompleted.value,
      checkpointsTotal: checkpointsTotal.value,
      unlockedRace: passed,
    };

    lastResult.value = result;
    recordTestTrackResult(result);

    if (passed) {
      soundFX.playPass();
    } else {
      soundFX.playFail();
    }
  };

  const tickTimer = (deltaMs: number, carId: CarId) => {
    if (status.value !== 'running') return;

    elapsedTimeMs.value += deltaMs;

    for (const obs of obstacles.value) {
      if (obs.hitCooldownMs > 0) {
        obs.hitCooldownMs = Math.max(0, obs.hitCooldownMs - deltaMs);
      }
    }

    if (elapsedTimeMs.value >= config.targetTimeMs) {
      elapsedTimeMs.value = config.targetTimeMs;
      finishAttempt(carId, false, 'time-expired');
    }
  };

  const checkCheckpointProgress = (carX: number, carY: number) => {
    if (status.value !== 'running') return;

    for (const cp of checkpoints.value) {
      if (cp.passed) continue;
      const dx = carX - cp.x;
      const dy = carY - cp.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= cp.radius) {
        cp.passed = true;
        soundFX.playCheckpoint();
      }
    }
  };

  const setExtendedCheckpointProgress = (count: number, playSound = true) => {
    if ((level.value !== 2 && level.value !== 3) || status.value !== 'running') return;
    const cap = requiredCheckpointsCount.value;
    const next = Math.min(cap, Math.max(extendedExtraPassed.value, count));
    if (next > extendedExtraPassed.value) {
      extendedExtraPassed.value = next;
      if (playSound) {
        soundFX.playCheckpoint();
      }
    }
  };

  const setLevel2CheckpointProgress = (count: number, playSound = true) => {
    if (!isLevel2.value) return;
    setExtendedCheckpointProgress(count, playSound);
  };

  const setLevel3CheckpointProgress = (count: number, playSound = true) => {
    if (!isLevel3.value) return;
    setExtendedCheckpointProgress(count, playSound);
  };

  const registerCollision = (obstacleId: string, carId: CarId) => {
    if (status.value !== 'running') return;

    const obs = obstacles.value.find((item) => item.id === obstacleId);
    if (obs && obs.hitCooldownMs > 0) return;
    if (obs) obs.hitCooldownMs = 650;

    collisions.value += 1;
    elapsedTimeMs.value += config.collisionPenaltyMs;
    soundFX.playCollision();

    if (collisions.value >= config.maxCollisions) {
      finishAttempt(carId, false, 'max-collisions');
    } else if (elapsedTimeMs.value >= config.targetTimeMs) {
      elapsedTimeMs.value = config.targetTimeMs;
      finishAttempt(carId, false, 'time-expired');
    }
  };

  const checkFinishLine = (carX: number, carY: number, carId: CarId) => {
    if (status.value !== 'running') return;
    if (elapsedTimeMs.value > config.targetTimeMs) return;

    if (level.value === 2 || level.value === 3) {
      if (!allCheckpointsPassed.value) return;

      // Em nível estendido, o TestTrackLoop já envia as coordenadas da finishZone estendida
      // quando o jogador alcança a meta; se vier posição do carro, valida raio de chegada.
      const distFromBaseFinish = Math.hypot(carX - config.finishZone.x, carY - config.finishZone.y);
      const finishRadius = Math.max(config.finishZone.radius ?? 90, 95);

      if (distFromBaseFinish <= finishRadius || allCheckpointsPassed.value) {
        setExtendedCheckpointProgress(requiredCheckpointsCount.value, false);
        finishAttempt(carId, true, null);
      }
      return;
    }

    if (!allCheckpointsPassed.value) return;

    const dx = carX - config.finishZone.x;
    const dy = carY - config.finishZone.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= config.finishZone.radius) {
      finishAttempt(carId, true, null);
    }
  };

  return {
    config,
    level,
    isLevel2,
    isLevel3,
    isVictory,
    status,
    failureReason,
    elapsedTimeMs,
    remainingTimeMs,
    collisions,
    checkpoints,
    checkpointsCompleted,
    checkpointsTotal,
    allCheckpointsPassed,
    obstacles,
    lastResult,
    startTestTrack,
    resetTrackState,
    forceRestartSystem,
    setTrackLevel,
    setLevel2Mode,
    tickTimer,
    checkCheckpointProgress,
    setExtendedCheckpointProgress,
    setLevel2CheckpointProgress,
    setLevel3CheckpointProgress,
    registerCollision,
    checkFinishLine,
  };
}
