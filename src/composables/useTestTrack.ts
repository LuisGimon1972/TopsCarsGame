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

export function useTestTrack(config: TestTrackConfig = TEST_TRACK_CONFIG) {
  const { recordTestTrackResult } = useGameStorage();
  const soundFX = useSoundFX();

  const status = ref<TestTrackStatus>('idle');
  const failureReason = ref<FailureReason>(null);
  const elapsedTimeMs = ref(0);
  const collisions = ref(0);
  const lastResult = ref<TestTrackResult | null>(null);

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

  const checkpointsCompleted = computed(() => checkpoints.value.filter((cp) => cp.passed).length);

  const remainingTimeMs = computed(() => Math.max(0, config.targetTimeMs - elapsedTimeMs.value));

  const allCheckpointsPassed = computed(
    () => checkpoints.value.length === 0 || checkpoints.value.every((cp) => cp.passed),
  );

  const resetTrackState = () => {
    status.value = 'idle';
    failureReason.value = null;
    elapsedTimeMs.value = 0;
    collisions.value = 0;
    lastResult.value = null;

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

  const startTestTrack = () => {
    resetTrackState();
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
      checkpointsTotal: checkpoints.value.length,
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
    if (!allCheckpointsPassed.value) return;

    const dx = carX - config.finishZone.x;
    const dy = carY - config.finishZone.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= config.finishZone.radius && elapsedTimeMs.value <= config.targetTimeMs) {
      finishAttempt(carId, true, null);
    }
  };

  return {
    config,
    status,
    failureReason,
    elapsedTimeMs,
    remainingTimeMs,
    collisions,
    checkpoints,
    checkpointsCompleted,
    allCheckpointsPassed,
    obstacles,
    lastResult,
    startTestTrack,
    resetTrackState,
    tickTimer,
    checkCheckpointProgress,
    registerCollision,
    checkFinishLine,
  };
}
