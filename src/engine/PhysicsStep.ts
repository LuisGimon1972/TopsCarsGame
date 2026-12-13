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
  roadHalfWidth?: number;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function constrainCarInsideTrack(
  car: CarPhysicsState,
  input: DrivingInput,
  maxSpeed: number,
  trackContext: TrackBoundsContext,
): void {
  const { config, checkpoints, roadHalfWidth = 38 } = trackContext;

  const nodes = [
    { x: config.spawn.x, y: config.spawn.y },
    ...checkpoints.map((cp) => ({ x: cp.x, y: cp.y })),
    { x: config.finishZone.x, y: config.finishZone.y },
  ];

  if (nodes.length < 2) return;

  let bestDistSq = Infinity;
  let closestX = car.x;
  let closestY = car.y;
  let segAngle = car.angle;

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
      segAngle = Math.atan2(vy, vx);
    }
  }

  const distFromCenter = Math.sqrt(bestDistSq);

  if (distFromCenter > roadHalfWidth && distFromCenter > 0.0001) {
    const nx = (car.x - closestX) / distFromCenter;
    const ny = (car.y - closestY) / distFromCenter;

    car.x = closestX + nx * roadHalfWidth;
    car.y = closestY + ny * roadHalfWidth;

    // Alinha o rumo do carro com o segmento da pista ao tocar na guia
    const diff = normalizeAngle(segAngle - car.angle);
    car.angle = normalizeAngle(car.angle + diff * 0.45);

    const bfx = Math.cos(car.angle);
    const bfy = Math.sin(car.angle);
    const keepSpeed = Math.max(car.speed * 0.9, input.accelerate ? maxSpeed * 0.48 : 85);
    car.vx = bfx * keepSpeed;
    car.vy = bfy * keepSpeed;
    car.speed = keepSpeed;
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

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;

  let vForward = car.vx * fx + car.vy * fy;
  let vLateral = car.vx * rx + car.vy * ry;

  const currentSpeed = Math.hypot(vForward, vLateral);
  const speedFactor = Math.min(1, Math.max(0.35, currentSpeed / 120));
  const steerDirection = vForward >= -15 ? 1 : -1;

  const steerInput = (input.turnRight ? 1 : 0) - (input.turnLeft ? 1 : 0);
  if (steerInput !== 0) {
    const turnRate = stats.turnSpeed * (0.65 + 0.35 * speedFactor) * steerDirection;
    car.angle = normalizeAngle(car.angle + steerInput * turnRate * dt);
  }

  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;

  const boostMultiplier = car.boosting ? 1.38 : 1;
  const effectiveMaxSpeed = stats.maxSpeed * (car.boosting ? 1.26 : 1);
  const lowSpeedLaunchBonus = vForward >= 0 && vForward < stats.maxSpeed * 0.5 ? 1.15 : 1;

  let thrust = 0;
  if (input.accelerate) {
    thrust = stats.acceleration * lowSpeedLaunchBonus * boostMultiplier;
  } else if (input.brake) {
    thrust = vForward > 20 ? -stats.acceleration * 1.55 : -stats.acceleration * 0.7;
  }

  vForward += thrust * dt;

  const lateralDamping = Math.exp(-10 * dt);
  vLateral *= lateralDamping;

  if (steerInput !== 0 && vForward > 20) {
    vForward *= Math.pow(0.996, dt * 60);
  }

  const drag = input.brake ? 0.965 : input.accelerate ? 0.994 : 0.978;
  vForward *= Math.pow(drag, dt * 60);

  if (!input.accelerate && !input.brake && Math.abs(vForward) < 1.5) {
    vForward = 0;
  }

  vForward = Math.max(-effectiveMaxSpeed * 0.4, Math.min(effectiveMaxSpeed, vForward));

  car.vx = nfx * vForward + nrx * vLateral;
  car.vy = nfy * vForward + nry * vLateral;
  car.speed = Math.hypot(car.vx, car.vy);

  car.drifting = Math.abs(vLateral) > 85 && car.speed > 150;
  if (car.drifting && !wasDrifting) {
    callbacks.onDriftStart?.();
  }

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  if (trackContext) {
    constrainCarInsideTrack(car, input, stats.maxSpeed, trackContext);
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
  const minPostHitForward = Math.max(stats.maxSpeed * 0.45, 130);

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

      const nextForward = Math.max(curForward * 0.86, minPostHitForward);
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
