import { CAR_VISUAL_STATES } from '../config/cars.config';
import type { CarDefinition, CarVisualState } from '../types/car.types';
import type { TestTrackConfig, TrackCheckpoint, TrackObstacle } from '../types/testTrack.types';

export interface DrivingInput {
  accelerate: boolean;
  brake: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  boost: boolean;
}

export interface CarPhysicsState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  damageFlashMs: number;
  drifting: boolean;
  boosting: boolean;
}

export interface PhysicsStepCallbacks {
  onCollision: (obstacleId: string) => void;
  onBoostStart?: () => void;
  onDriftStart?: () => void;
}

export interface TrackBoundsContext {
  config: TestTrackConfig;
  checkpoints: TrackCheckpoint[];
  finishZone?: TestTrackConfig['finishZone'];
  roadHalfWidth?: number;
  extendForLevel2?: boolean;
  extendForLevel3?: boolean;
}

export interface ExtendedTrackResult {
  checkpoints: TrackCheckpoint[];
  finishZone: TestTrackConfig['finishZone'];
  worldWidth: number;
  worldHeight: number;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Extends checkpoints and finishZone for Level 2 from the final segment of the base track.
 * Preserves any extra checkpoints already present if `checkpoints` has more than 8 items.
 */
export function buildExtendedLevel2Track(
  config: TestTrackConfig,
  checkpoints: TrackCheckpoint[],
  extraBreakPointsCount = 1,
): ExtendedTrackResult {
  const safeExtraCount = Math.max(1, extraBreakPointsCount);
  const baseCheckpoints = checkpoints.slice(0, 8);
  const baseNodes: Array<{ x: number; y: number }> = [
    { x: config.spawn.x, y: config.spawn.y },
    ...baseCheckpoints.map((cp) => ({ x: cp.x, y: cp.y })),
    { x: config.finishZone.x, y: config.finishZone.y },
  ];

  const last = baseNodes[baseNodes.length - 1]!;
  const prev =
    baseNodes.length > 1 ? baseNodes[baseNodes.length - 2]! : { x: last.x - 240, y: last.y };
  const dx = last.x - prev.x;
  const dy = last.y - prev.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const extraNodes: Array<{ x: number; y: number }> = [];
  const stepDist = 280;

  for (let i = 1; i <= safeExtraCount + 1; i++) {
    const turnFactor = i * 0.35;
    const nx = last.x + ux * stepDist * i + turnFactor * 150;
    const ny = last.y + uy * stepDist * i + i * 160;
    extraNodes.push({ x: nx, y: ny });
  }

  const maxExistingId = baseCheckpoints.reduce((max, cp) => Math.max(max, cp.id), 0);
  const defaultRadius = baseCheckpoints[baseCheckpoints.length - 1]?.radius ?? 70;

  const addedCheckpoints: TrackCheckpoint[] = extraNodes.slice(0, -1).map((pt, idx) => {
    const existing = checkpoints[baseCheckpoints.length + idx];
    return {
      ...(existing ?? ({} as TrackCheckpoint)),
      id: existing?.id ?? maxExistingId + idx + 1,
      x: pt.x,
      y: pt.y,
      radius: existing?.radius ?? defaultRadius,
      passed: existing ? Boolean(existing.passed) : false,
    };
  });

  const mergedCheckpoints = [...baseCheckpoints, ...addedCheckpoints];
  const finalNode = extraNodes[extraNodes.length - 1]!;
  const extendedFinishZone: TestTrackConfig['finishZone'] = {
    ...config.finishZone,
    x: finalNode.x,
    y: finalNode.y,
  };

  return {
    checkpoints: mergedCheckpoints,
    finishZone: extendedFinishZone,
    worldWidth: Math.max(config.worldWidth, extendedFinishZone.x + 600),
    worldHeight: Math.max(config.worldHeight, extendedFinishZone.y + 600),
  };
}

/**
 * Extends the track for Level 3 to 10 checkpoints with a sharper curve along the route.
 */
export function buildExtendedLevel3Track(
  config: TestTrackConfig,
  checkpoints: TrackCheckpoint[],
  targetCheckpointCount = 10,
): ExtendedTrackResult {
  const cloned: TrackCheckpoint[] = checkpoints.map((cp, idx) => ({
    ...cp,
    id: cp.id ?? idx + 1,
    passed: Boolean(cp.passed),
    radius: cp.radius ?? 75,
  }));

  const startAngle = config.spawn.angle ?? 0;
  let lastX =
    cloned.length > 0 ? cloned[cloned.length - 1]!.x : config.spawn.x + Math.cos(startAngle) * 420;
  let lastY =
    cloned.length > 0 ? cloned[cloned.length - 1]!.y : config.spawn.y + Math.sin(startAngle) * 420;

  const prevX = cloned.length > 1 ? cloned[cloned.length - 2]!.x : config.spawn.x;
  const prevY = cloned.length > 1 ? cloned[cloned.length - 2]!.y : config.spawn.y;

  let heading =
    cloned.length > 0 || Math.hypot(lastX - prevX, lastY - prevY) > 1
      ? Math.atan2(lastY - prevY, lastX - prevX)
      : startAngle;

  const maxExistingId = cloned.reduce((max, cp) => Math.max(max, cp.id), 0);
  const defaultRadius = cloned[cloned.length - 1]?.radius ?? 75;

  while (cloned.length < targetCheckpointCount) {
    const stepIndex = cloned.length;
    const stepDist = 520;
    const curveTurn = stepIndex >= 6 ? 0.42 : stepIndex >= 3 ? 0.24 : 0.14;

    heading = normalizeAngle(heading + curveTurn);
    const nextX = lastX + Math.cos(heading) * stepDist;
    const nextY = lastY + Math.sin(heading) * stepDist;

    cloned.push({
      id: maxExistingId + cloned.length + 1,
      x: nextX,
      y: nextY,
      radius: defaultRadius,
      passed: false,
    });

    lastX = nextX;
    lastY = nextY;
  }

  const finalCheckpoints = cloned.slice(0, targetCheckpointCount);
  const lastCp = finalCheckpoints[finalCheckpoints.length - 1] ?? config.spawn;
  const finishHeading = normalizeAngle(heading + 0.28);
  const finishDist = 560;

  const extendedFinishZone: TestTrackConfig['finishZone'] = {
    ...config.finishZone,
    x: lastCp.x + Math.cos(finishHeading) * finishDist,
    y: lastCp.y + Math.sin(finishHeading) * finishDist,
  };

  let minX = config.spawn.x;
  let maxX = extendedFinishZone.x;
  let minY = config.spawn.y;
  let maxY = extendedFinishZone.y;

  for (const cp of finalCheckpoints) {
    if (cp.x < minX) minX = cp.x;
    if (cp.x > maxX) maxX = cp.x;
    if (cp.y < minY) minY = cp.y;
    if (cp.y > maxY) maxY = cp.y;
  }

  return {
    checkpoints: finalCheckpoints,
    finishZone: extendedFinishZone,
    worldWidth: Math.max(config.worldWidth, maxX - minX + 1200),
    worldHeight: Math.max(config.worldHeight, maxY - minY + 1200),
  };
}

function isLevel3Context(trackContext: TrackBoundsContext): boolean {
  const cfg = trackContext.config as TestTrackConfig & { level?: number };
  if (trackContext.extendForLevel2 === true || cfg.level === 2) return false;
  return (
    trackContext.extendForLevel3 === true ||
    cfg.level === 3 ||
    String(cfg.id ?? '').includes('03') ||
    String(cfg.id ?? '').includes('level-3')
  );
}

function isLevel2Context(trackContext: TrackBoundsContext): boolean {
  const cfg = trackContext.config as TestTrackConfig & { level?: number };
  return (
    trackContext.extendForLevel2 === true ||
    cfg.level === 2 ||
    String(cfg.id ?? '').includes('02') ||
    String(cfg.id ?? '').includes('level-2')
  );
}

function resolveTrackNodes(trackContext: TrackBoundsContext): Array<{ x: number; y: number }> {
  const { config, checkpoints, finishZone } = trackContext;

  if (isLevel3Context(trackContext)) {
    const extended = buildExtendedLevel3Track(config, checkpoints, 10);
    return [
      { x: config.spawn.x, y: config.spawn.y },
      ...extended.checkpoints.map((cp) => ({ x: cp.x, y: cp.y })),
      { x: extended.finishZone.x, y: extended.finishZone.y },
    ];
  }

  if (isLevel2Context(trackContext)) {
    const extended = buildExtendedLevel2Track(config, checkpoints, 2);
    return [
      { x: config.spawn.x, y: config.spawn.y },
      ...extended.checkpoints.map((cp) => ({ x: cp.x, y: cp.y })),
      { x: extended.finishZone.x, y: extended.finishZone.y },
    ];
  }

  const targetFinish = finishZone ?? config.finishZone;
  return [
    { x: config.spawn.x, y: config.spawn.y },
    ...checkpoints.map((cp) => ({ x: cp.x, y: cp.y })),
    { x: targetFinish.x, y: targetFinish.y },
  ];
}

function constrainCarInsideTrack(car: CarPhysicsState, trackContext: TrackBoundsContext): void {
  // Keep lateral clearance compatible with the car radius (22px) and visual scale (240px)
  const effectiveHalfWidth = Math.max(140, trackContext.roadHalfWidth ?? 165);
  const nodes = resolveTrackNodes(trackContext);
  if (nodes.length < 2) return;

  let bestDistSq = Infinity;
  let closestX = car.x;
  let closestY = car.y;
  let segUx = 1;
  let segUy = 0;

  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i]!;
    const b = nodes[i + 1]!;
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const lenSq = vx * vx + vy * vy;
    const t =
      lenSq > 0 ? Math.max(0, Math.min(1, ((car.x - a.x) * vx + (car.y - a.y) * vy) / lenSq)) : 0;

    const projX = a.x + vx * t;
    const projY = a.y + vy * t;
    const dx = car.x - projX;
    const dy = car.y - projY;
    const distSq = dx * dx + dy * dy;

    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      closestX = projX;
      closestY = projY;
      const segLen = Math.sqrt(lenSq) || 1;
      segUx = vx / segLen;
      segUy = vy / segLen;
    }
  }

  const distFromCenter = Math.sqrt(bestDistSq);
  if (distFromCenter > effectiveHalfWidth && distFromCenter > 0.0001) {
    const nx = (car.x - closestX) / distFromCenter;
    const ny = (car.y - closestY) / distFromCenter;

    car.x = closestX + nx * effectiveHalfWidth;
    car.y = closestY + ny * effectiveHalfWidth;

    // Remove only the outward normal component so the car slides smoothly along the barrier
    const outwardSpeed = car.vx * nx + car.vy * ny;
    if (outwardSpeed > 0) {
      car.vx -= nx * outwardSpeed;
      car.vy -= ny * outwardSpeed;
      car.vx *= 0.96;
      car.vy *= 0.96;

      // Gently align the nose with the track heading when pushing forward against the wall
      const headingDotTrack = Math.cos(car.angle) * segUx + Math.sin(car.angle) * segUy;
      if (headingDotTrack >= 0) {
        const trackAngle = Math.atan2(segUy, segUx);
        const angleDiff = normalizeAngle(trackAngle - car.angle);
        car.angle = normalizeAngle(car.angle + angleDiff * 0.14);
      }
    }

    car.speed = Math.hypot(car.vx, car.vy);
  }
}

export function stepCarPhysics(
  car: CarPhysicsState,
  carDef: CarDefinition,
  input: DrivingInput,
  obstacles: TrackObstacle[],
  worldWidth: number,
  worldHeight: number,
  deltaSec: number,
  callbacks: PhysicsStepCallbacks,
  trackContext?: TrackBoundsContext,
): CarVisualState {
  const { stats } = carDef;
  const dt = Math.min(Math.max(deltaSec, 0), 0.05);

  if (car.damageFlashMs > 0) {
    car.damageFlashMs = Math.max(0, car.damageFlashMs - dt * 1000);
  }

  const wasBoosting = car.boosting;
  const wasDrifting = car.drifting;

  car.boosting = Boolean(input.boost && input.accelerate);
  if (car.boosting && !wasBoosting) {
    callbacks.onBoostStart?.();
  }

  const preFx = Math.cos(car.angle);
  const preFy = Math.sin(car.angle);
  const preForward = car.vx * preFx + car.vy * preFy;
  const currentSpeed = Math.hypot(car.vx, car.vy);

  const speedFactor = Math.min(1, Math.max(0.45, currentSpeed / 110));
  const steerDirection = preForward >= -15 ? 1 : -1;

  const steerInput = (input.turnRight ? 1 : 0) - (input.turnLeft ? 1 : 0);
  if (steerInput !== 0) {
    const turnRate = stats.turnSpeed * (0.72 + 0.28 * speedFactor) * steerDirection;
    car.angle = normalizeAngle(car.angle + steerInput * turnRate * dt);
  }

  // Project velocity onto the new heading for lateral grip and slip/drift transfer
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;

  let vForward = car.vx * nfx + car.vy * nfy;
  let vLateral = car.vx * nrx + car.vy * nry;

  const boostMultiplier = car.boosting ? 1.38 : 1;
  const effectiveMaxSpeed = stats.maxSpeed * (car.boosting ? 1.26 : 1);
  const lowSpeedLaunchBonus = vForward >= 0 && vForward < stats.maxSpeed * 0.5 ? 1.2 : 1;

  let thrust = 0;
  if (input.accelerate) {
    thrust = stats.acceleration * lowSpeedLaunchBonus * boostMultiplier;
  } else if (input.brake) {
    thrust = vForward > 20 ? -stats.acceleration * 1.55 : -stats.acceleration * 0.75;
  }

  vForward += thrust * dt;

  const lateralDamping = Math.exp(-10.5 * dt);
  vLateral *= lateralDamping;

  if (steerInput !== 0 && vForward > 20) {
    vForward *= Math.pow(0.997, dt * 60);
  }

  const drag = input.brake ? 0.968 : input.accelerate ? 0.995 : 0.98;
  vForward *= Math.pow(drag, dt * 60);

  if (!input.accelerate && !input.brake && Math.abs(vForward) < 1.5) {
    vForward = 0;
  }

  vForward = Math.max(-effectiveMaxSpeed * 0.42, Math.min(effectiveMaxSpeed, vForward));

  car.vx = nfx * vForward + nrx * vLateral;
  car.vy = nfy * vForward + nry * vLateral;
  car.speed = Math.hypot(car.vx, car.vy);

  car.drifting = Math.abs(vLateral) > 65 && car.speed > 140;
  if (car.drifting && !wasDrifting) {
    callbacks.onDriftStart?.();
  }

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  if (trackContext) {
    constrainCarInsideTrack(car, trackContext);
  } else {
    const margin = 42;
    let hitBoundary = false;

    if (car.x < margin) {
      car.x = margin;
      hitBoundary = true;
    } else if (car.x > worldWidth - margin) {
      car.x = worldWidth - margin;
      hitBoundary = true;
    }

    if (car.y < margin) {
      car.y = margin;
      hitBoundary = true;
    } else if (car.y > worldHeight - margin) {
      car.y = worldHeight - margin;
      hitBoundary = true;
    }

    if (hitBoundary) {
      const toCenterAngle = Math.atan2(worldHeight * 0.5 - car.y, worldWidth * 0.5 - car.x);
      const diff = normalizeAngle(toCenterAngle - car.angle);
      car.angle = normalizeAngle(car.angle + diff * 0.35);

      const bfx = Math.cos(car.angle);
      const bfy = Math.sin(car.angle);
      const keepSpeed = Math.max(car.speed * 0.75, input.accelerate ? stats.maxSpeed * 0.4 : 80);
      car.vx = bfx * keepSpeed;
      car.vy = bfy * keepSpeed;
      car.speed = keepSpeed;
    }
  }

  const carRadius = 22;

  for (const obs of obstacles) {
    if (obs.hitCooldownMs > 0) continue;

    const obsRadius = Math.min(obs.width, obs.height) * 0.42;
    const dx = car.x - obs.x;
    const dy = car.y - obs.y;
    const dist = Math.hypot(dx, dy);
    const minDist = carRadius + obsRadius;

    if (dist < minDist && dist > 0.0001) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;

      car.x += nx * overlap;
      car.y += ny * overlap;

      const curForward = car.vx * nfx + car.vy * nfy;
      const curLateral = car.vx * nrx + car.vy * nry;

      const nextForward = curForward * 0.72;
      const lateralPush = nx * nrx + ny * nry;
      const nextLateral = curLateral * 0.55 + lateralPush * 75;

      car.vx = nfx * nextForward + nrx * nextLateral;
      car.vy = nfy * nextForward + nry * nextLateral;
      car.speed = Math.hypot(car.vx, car.vy);
      car.damageFlashMs = 450;

      callbacks.onCollision(obs.id);
    }
  }

  if (car.damageFlashMs > 0) return CAR_VISUAL_STATES.damage;
  if (car.drifting) return CAR_VISUAL_STATES.drift;
  if (car.boosting) return CAR_VISUAL_STATES.boost;
  return CAR_VISUAL_STATES.idle;
}
