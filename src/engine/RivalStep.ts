import { CAR_VISUAL_STATES } from '../config/cars.config';
import type {
  CompetitionMatchConfig,
  CompetitionState,
  RaceStanding,
  RivalCarState,
  UpdateRivalParams,
} from '../types/competition.types';
import type { TestTrackConfig, TrackCheckpoint, TrackObstacle } from '../types/testTrack.types';

function readOptionalNumber(obj: object, key: string): number | undefined {
  if (!(key in obj)) return undefined;
  const val = Reflect.get(obj, key);
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

function getVisualStateByPreference(
  preferredName: 'normal' | 'damage',
  fallbackState: RivalCarState['visualState'],
): RivalCarState['visualState'] {
  const states = Object.values(CAR_VISUAL_STATES);
  const firstState = states[0] ?? fallbackState;

  if (preferredName === 'damage') {
    for (const [key, val] of Object.entries(CAR_VISUAL_STATES)) {
      if (key.toLowerCase().includes('damage') || String(val).toLowerCase().includes('damage')) {
        return val;
      }
    }
    return fallbackState;
  }

  for (const [key, val] of Object.entries(CAR_VISUAL_STATES)) {
    if (key.toLowerCase() === 'normal' || String(val).toLowerCase() === 'normal') {
      return val;
    }
  }

  for (const val of states) {
    const lower = String(val).toLowerCase();
    if (!lower.includes('damage') && !lower.includes('boost')) {
      return val;
    }
  }

  return firstState;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function getActiveTarget(
  rival: RivalCarState,
  config: TestTrackConfig,
  checkpoints: TrackCheckpoint[],
): { x: number; y: number; isFinish: boolean; checkpointIndex: number } {
  const totalCheckpoints = checkpoints.length;
  const completedAllCheckpoints = rival.passedCheckpoints >= totalCheckpoints;

  if (!completedAllCheckpoints && totalCheckpoints > 0) {
    const safeIdx = Math.max(0, Math.min(totalCheckpoints - 1, rival.targetCheckpointIndex));
    for (let i = safeIdx; i < totalCheckpoints; i++) {
      const cp = checkpoints[i];
      if (cp) {
        return { x: cp.x, y: cp.y, isFinish: false, checkpointIndex: i };
      }
    }
  }

  return {
    x: config.finishZone.x,
    y: config.finishZone.y,
    isFinish: true,
    checkpointIndex: totalCheckpoints,
  };
}

function computeRivalProgressScore(
  x: number,
  y: number,
  passedCount: number,
  targetCheckpointIndex: number,
  config: TestTrackConfig,
  checkpoints: TrackCheckpoint[],
): number {
  const nextCp =
    passedCount < checkpoints.length
      ? checkpoints[Math.min(checkpoints.length - 1, Math.max(0, targetCheckpointIndex))]
      : undefined;

  const targetPoint = nextCp ?? {
    x: config.finishZone.x,
    y: config.finishZone.y,
  };

  const distToNext = Math.hypot(targetPoint.x - x, targetPoint.y - y);
  return passedCount * 100_000 - distToNext;
}

function computePlayerProgressScore(
  x: number,
  y: number,
  config: TestTrackConfig,
  checkpoints: TrackCheckpoint[],
): number {
  const passedCount = checkpoints.filter((cp) => cp.passed).length;
  const nextCp = checkpoints.find((cp) => !cp.passed) ?? {
    x: config.finishZone.x,
    y: config.finishZone.y,
  };
  const distToNext = Math.hypot(nextCp.x - x, nextCp.y - y);
  return passedCount * 100_000 - distToNext;
}

export function createInitialCompetitionState(
  config: TestTrackConfig,
  checkpoints: TrackCheckpoint[],
  matchConfig?: CompetitionMatchConfig,
  autoStartRacing = true,
): CompetitionState {
  const lateralOffset = matchConfig?.spawnLateralOffset ?? 28;
  const perpAngle = config.spawn.angle + Math.PI * 0.5;

  const rivalX = config.spawn.x + Math.cos(perpAngle) * lateralOffset;
  const rivalY = config.spawn.y + Math.sin(perpAngle) * lateralOffset;

  const defaultState = Object.values(CAR_VISUAL_STATES)[0];
  if (defaultState === undefined) {
    throw new Error('CAR_VISUAL_STATES não possui estados configurados.');
  }

  const rival: RivalCarState = {
    x: rivalX,
    y: rivalY,
    angle: config.spawn.angle,
    speed: 0,
    targetCheckpointIndex: 0,
    passedCheckpoints: 0,
    distanceTraveled: 0,
    progressScore: computeRivalProgressScore(rivalX, rivalY, 0, 0, config, checkpoints),
    finished: false,
    visualState: getVisualStateByPreference('normal', defaultState),
  };

  return {
    phase: autoStartRacing ? 'racing' : 'countdown',
    elapsedSeconds: 0,
    playerStanding: 1,
    winner: null,
    rival,
  };
}

function computeObstaclePenalty(
  rivalX: number,
  rivalY: number,
  obstacles: TrackObstacle[],
): { speedMultiplier: number; steerBias: number } {
  let speedMultiplier = 1;
  let steerBias = 0;

  for (const obs of obstacles) {
    const dx = obs.x - rivalX;
    const dy = obs.y - rivalY;
    const dist = Math.hypot(dx, dy);
    const avoidRadius = Math.max(obs.width, obs.height) * 0.95 + 36;

    if (dist < avoidRadius && dist > 0.001) {
      const factor = 1 - dist / avoidRadius;
      speedMultiplier = Math.min(speedMultiplier, 1 - factor * 0.28);
      steerBias += (dx * 0.01 - dy * 0.01) * factor;
    }
  }

  return { speedMultiplier, steerBias };
}

export function stepCompetitionRival(params: UpdateRivalParams): CompetitionState {
  const { dt, state, config, playerPhysics, checkpoints, obstacles, matchConfig } = params;
  const safeDt = Math.max(0, Math.min(0.05, dt));

  if (state.phase === 'countdown') {
    return {
      ...state,
      elapsedSeconds: state.elapsedSeconds + safeDt,
    };
  }

  const nextElapsed =
    state.phase === 'finished' ? state.elapsedSeconds : state.elapsedSeconds + safeDt;
  const rival = { ...state.rival };
  const totalCheckpoints = checkpoints.length;

  const target = getActiveTarget(rival, config, checkpoints);
  const toTargetX = target.x - rival.x;
  const toTargetY = target.y - rival.y;
  const distToTarget = Math.hypot(toTargetX, toTargetY);

  // Só avança checkpoint se ainda houver checkpoints pendentes e o rival alcançar o alvo atual
  const checkpointRadius = target.isFinish
    ? Math.max(48, config.finishZone.radius ?? 56)
    : Math.max(44, checkpoints[target.checkpointIndex]?.radius ?? 52);

  if (
    !target.isFinish &&
    rival.passedCheckpoints < totalCheckpoints &&
    distToTarget <= checkpointRadius
  ) {
    rival.passedCheckpoints = Math.min(totalCheckpoints, rival.passedCheckpoints + 1);
    rival.targetCheckpointIndex = rival.passedCheckpoints;
  }

  const nextTarget = getActiveTarget(rival, config, checkpoints);
  const desiredAngle = Math.atan2(nextTarget.y - rival.y, nextTarget.x - rival.x);
  const { speedMultiplier: obsSpeedMult, steerBias } = computeObstaclePenalty(
    rival.x,
    rival.y,
    obstacles,
  );
  const angleDiff = normalizeAngle(desiredAngle - rival.angle + steerBias);

  const turnRate = 3.4;
  const maxTurnStep = turnRate * safeDt;
  const clampedTurn = Math.max(-maxTurnStep, Math.min(maxTurnStep, angleDiff));
  rival.angle = normalizeAngle(rival.angle + clampedTurn);

  const fallbackMaxSpeed = readOptionalNumber(config, 'maxSpeed') ?? 360;
  const baseTargetSpeed =
    matchConfig?.baseSpeed ?? Math.max(180, fallbackMaxSpeed * (matchConfig?.speedFactor ?? 0.92));
  const curveFactor = 1 - Math.min(0.25, Math.abs(angleDiff) * 0.22);
  const desiredSpeed = rival.finished
    ? baseTargetSpeed * 0.65
    : baseTargetSpeed * curveFactor * obsSpeedMult;

  const accelRate = 280;
  if (rival.speed < desiredSpeed) {
    rival.speed = Math.min(desiredSpeed, rival.speed + accelRate * safeDt);
  } else {
    rival.speed = Math.max(desiredSpeed, rival.speed - accelRate * safeDt);
  }

  const prevX = rival.x;
  const prevY = rival.y;
  rival.x += Math.cos(rival.angle) * rival.speed * safeDt;
  rival.y += Math.sin(rival.angle) * rival.speed * safeDt;
  rival.distanceTraveled += Math.hypot(rival.x - prevX, rival.y - prevY);

  const distToPlayer = Math.hypot(rival.x - playerPhysics.x, rival.y - playerPhysics.y);
  const normalState = getVisualStateByPreference('normal', rival.visualState);
  const damageState = getVisualStateByPreference('damage', normalState);
  rival.visualState = distToPlayer < 34 ? damageState : normalState;

  rival.progressScore = computeRivalProgressScore(
    rival.x,
    rival.y,
    rival.passedCheckpoints,
    rival.targetCheckpointIndex,
    config,
    checkpoints,
  );

  const playerScore = computePlayerProgressScore(
    playerPhysics.x,
    playerPhysics.y,
    config,
    checkpoints,
  );

  const playerStanding: RaceStanding = playerScore >= rival.progressScore ? 1 : 2;

  // Exige ter completado TODOS os checkpoints antes de validar chegada na meta
  const rivalCompletedAllCheckpoints = rival.passedCheckpoints >= totalCheckpoints;
  const finishRadius = Math.max(48, config.finishZone.radius ?? 56);
  const distRivalToFinish = Math.hypot(
    config.finishZone.x - rival.x,
    config.finishZone.y - rival.y,
  );
  const rivalReachedFinish = rivalCompletedAllCheckpoints && distRivalToFinish <= finishRadius;

  const playerCompletedAllCheckpoints = checkpoints.every((cp) => cp.passed);
  const distPlayerToFinish = Math.hypot(
    config.finishZone.x - playerPhysics.x,
    config.finishZone.y - playerPhysics.y,
  );
  const playerReachedFinish = playerCompletedAllCheckpoints && distPlayerToFinish <= finishRadius;

  let phase = state.phase;
  let winner = state.winner;

  if (phase === 'racing') {
    if (!rival.finished && rivalReachedFinish) {
      rival.finished = true;
      phase = 'finished';
      winner = 'rival';
    } else if (playerReachedFinish) {
      phase = 'finished';
      winner = 'player';
    }
  }

  return {
    phase,
    elapsedSeconds: nextElapsed,
    playerStanding,
    winner,
    rival,
  };
}
