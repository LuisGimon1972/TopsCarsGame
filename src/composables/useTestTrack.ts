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

const LEVEL2_REQUIRED_CHECKPOINTS = 9;

export function useTestTrack(
  config: TestTrackConfig = TEST_TRACK_CONFIG,
  isLevel2Override?: boolean,
) {
  const { recordTestTrackResult } = useGameStorage();
  const soundFX = useSoundFX();

  const forcedLevel2 = ref<boolean | null>(null);

  const isLevel2 = computed(
    () =>
      forcedLevel2.value ??
      isLevel2Override ??
      (config.id.includes('02') || config.id.includes('level-2')),
  );

  const status = ref<TestTrackStatus>('idle');
  const failureReason = ref<FailureReason>(null);
  const elapsedTimeMs = ref(0);
  const collisions = ref(0);
  const lastResult = ref<TestTrackResult | null>(null);
  const level2ExtraPassed = ref(0);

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

  const checkpointsCompleted = computed(() => {
    const basePassed = checkpoints.value.filter((cp) => cp.passed).length;
    if (isLevel2.value) {
      return Math.min(LEVEL2_REQUIRED_CHECKPOINTS, Math.max(basePassed, level2ExtraPassed.value));
    }
    return basePassed;
  });

  const checkpointsTotal = computed(() =>
    isLevel2.value ? LEVEL2_REQUIRED_CHECKPOINTS : checkpoints.value.length,
  );

  const remainingTimeMs = computed(() => Math.max(0, config.targetTimeMs - elapsedTimeMs.value));

  const allCheckpointsPassed = computed(() =>
    isLevel2.value
      ? checkpointsCompleted.value >= LEVEL2_REQUIRED_CHECKPOINTS
      : checkpoints.value.length === 0 || checkpoints.value.every((cp) => cp.passed),
  );

  const resetTrackState = () => {
    status.value = 'idle';
    failureReason.value = null;
    elapsedTimeMs.value = 0;
    collisions.value = 0;
    lastResult.value = null;
    level2ExtraPassed.value = 0;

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

  const setLevel2Mode = (enabled: boolean) => {
    forcedLevel2.value = enabled;
  };

  const startTestTrack = () => {
    const keepLevel2 = forcedLevel2.value;
    resetTrackState();
    forcedLevel2.value = keepLevel2;
    status.value = 'running';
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

  const setLevel2CheckpointProgress = (count: number, playSound = true) => {
    if (!isLevel2.value || status.value !== 'running') return;
    const next = Math.min(LEVEL2_REQUIRED_CHECKPOINTS, Math.max(level2ExtraPassed.value, count));
    if (next > level2ExtraPassed.value) {
      level2ExtraPassed.value = next;
      if (playSound) {
        soundFX.playCheckpoint();
      }
    }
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

    if (isLevel2.value) {
      setLevel2CheckpointProgress(LEVEL2_REQUIRED_CHECKPOINTS, false);
      if (allCheckpointsPassed.value) {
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
    isLevel2,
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
    setLevel2Mode,
    tickTimer,
    checkCheckpointProgress,
    setLevel2CheckpointProgress,
    registerCollision,
    checkFinishLine,
  };
}
