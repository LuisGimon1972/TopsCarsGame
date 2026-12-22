import { CAR_VISUAL_STATES } from '../config/cars.config';
import type { CarDefinition, CarVisualState } from '../types/car.types';
import type { TestTrackConfig, TrackCheckpoint, TrackObstacle } from '../types/testTrack.types';
import type { LoadedAtlases } from './AtlasLoader';
import { buildExtendedLevel3Track, type CarPhysicsState } from './PhysicsStep';

const LEVEL3_CHECKPOINT_COUNT = 10;
const LEVEL3_REQUIRED_CHECKPOINTS = 10;
const FINISH_REVEAL_DISTANCE = 1850;
const VICTORY_CELEBRATION_DURATION_MS = 3200;

export interface AheadOnRoadPoint {
  screenX: number;
  screenY: number;
  scale: number;
  forward: number;
}

/** Projects a world point onto the rendered lane using the player camera's curve. */
export interface TrackViewProjector {
  projectAhead: (worldX: number, worldY: number, laneFactor: number) => AheadOnRoadPoint | null;
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  viewportWidth: number;
  viewportHeight: number;
  atlases: LoadedAtlases;
  config: TestTrackConfig;
  carPhysics: CarPhysicsState;
  carDef: CarDefinition;
  carVisualState: CarVisualState;
  checkpoints: TrackCheckpoint[];
  obstacles: TrackObstacle[];
  /** Draws world cars over the asphalt before rendering the hood. */
  beforeCockpit?: (projector: TrackViewProjector) => void;
}

interface ForwardTracker {
  lastX: number;
  lastY: number;
  lastAngle: number;
  lastTime: number;
  lastDt: number;
  accumulatedForward: number;
  smoothSteer: number;
  smoothSpeed: number;
  smoothLane: number;
  trail: Array<{ x: number; y: number }>;
}

interface ConfettiPiece {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  swayPhase: number;
  color: string;
}

interface VictorySpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface VictoryEffectState {
  active: boolean;
  startedAtMs: number;
  lastFrameMs: number;
  confetti: ConfettiPiece[];
  sparks: VictorySpark[];
}

interface HoodPalette {
  highlight: string;
  gloss: string;
  primary: string;
  secondary: string;
  stripe: string;
  headlight: string;
  wheelAccent: string;
}

const forwardTrackersLevel3 = new WeakMap<CanvasRenderingContext2D, ForwardTracker>();
const victoryEffectsLevel3 = new WeakMap<CanvasRenderingContext2D, VictoryEffectState>();
const MAX_TRAIL_POINTS = 1100;

const CONFETTI_COLORS = [
  '#facc15',
  '#22c55e',
  '#38bdf8',
  '#f43f5e',
  '#a855f7',
  '#fb923c',
  '#f8fafc',
];

export const getExtendedLevel3Track = buildExtendedLevel3Track;

function positiveMod(value: number, mod: number): number {
  return ((value % mod) + mod) % mod;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function interpolateRoutePoint(
  nodes: Array<{ x: number; y: number }>,
  ratio: number,
): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(1, ratio));
  if (nodes.length === 0) return { x: 0, y: 0 };
  if (nodes.length === 1) return { x: nodes[0]!.x, y: nodes[0]!.y };

  const segLengths: number[] = [];
  let totalLen = 0;

  for (let i = 0; i < nodes.length - 1; i++) {
    const len = Math.hypot(nodes[i + 1]!.x - nodes[i]!.x, nodes[i + 1]!.y - nodes[i]!.y);
    segLengths.push(len);
    totalLen += len;
  }

  if (totalLen <= 0) {
    const idx = Math.min(nodes.length - 1, Math.floor(clamped * (nodes.length - 1)));
    return { x: nodes[idx]!.x, y: nodes[idx]!.y };
  }

  const targetDist = totalLen * clamped;
  let acc = 0;

  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i]!;
    if (acc + segLen >= targetDist || i === segLengths.length - 1) {
      const localT = segLen > 0 ? Math.max(0, Math.min(1, (targetDist - acc) / segLen)) : 0;
      const a = nodes[i]!;
      const b = nodes[i + 1]!;
      return {
        x: a.x + (b.x - a.x) * localT,
        y: a.y + (b.y - a.y) * localT,
      };
    }
    acc += segLen;
  }

  return { x: nodes[nodes.length - 1]!.x, y: nodes[nodes.length - 1]!.y };
}

function resolveTwoLevel3Obstacles(
  spawn: { x: number; y: number },
  checkpoints: TrackCheckpoint[],
  finishZone: { x: number; y: number },
  existingObstacles: TrackObstacle[],
): TrackObstacle[] {
  const routeNodes: Array<{ x: number; y: number }> = [
    { x: spawn.x, y: spawn.y },
    ...checkpoints.map((cp) => ({ x: cp.x, y: cp.y })),
    { x: finishZone.x, y: finishZone.y },
  ];

  // First obstacle at midpoint (50%) and second near the end (88%)
  const midPoint = interpolateRoutePoint(routeNodes, 0.5);
  const nearEndPoint = interpolateRoutePoint(routeNodes, 0.88);

  const baseFirst = existingObstacles[0];
  const baseSecond = existingObstacles[1] ?? existingObstacles[0];

  const firstObstacle: TrackObstacle =
    baseFirst !== undefined
      ? {
          ...baseFirst,
          x: midPoint.x,
          y: midPoint.y,
          width: baseFirst.width || 48,
          height: baseFirst.height || 54,
        }
      : {
          id: 'obs-1',
          x: midPoint.x,
          y: midPoint.y,
          width: 48,
          height: 54,
          type: 'cone',
          sprite: { row: 2, col: 0 },
          hitCooldownMs: 0,
        };

  const secondObstacle: TrackObstacle =
    baseSecond !== undefined
      ? {
          ...baseSecond,
          x: nearEndPoint.x,
          y: nearEndPoint.y,
          width: baseSecond.width || 48,
          height: baseSecond.height || 54,
        }
      : {
          id: 'obs-2',
          x: nearEndPoint.x,
          y: nearEndPoint.y,
          width: 48,
          height: 54,
          type: 'cone',
          sprite: { row: 2, col: 0 },
          hitCooldownMs: 0,
        };

  return [firstObstacle, secondObstacle];
}

function playVictoryFanfareSound(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const notes = [
      { freq: 523.25, delay: 0, duration: 0.14, gain: 0.14 },
      { freq: 659.25, delay: 0.11, duration: 0.14, gain: 0.14 },
      { freq: 783.99, delay: 0.22, duration: 0.16, gain: 0.15 },
      { freq: 1046.5, delay: 0.34, duration: 0.45, gain: 0.18 },
    ];

    for (const note of notes) {
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.delay);

      gainNode.gain.setValueAtTime(0.0001, now + note.delay);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, now + note.delay + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + note.delay + note.duration);

      osc.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      osc.start(now + note.delay);
      osc.stop(now + note.delay + note.duration + 0.03);
    }

    window.setTimeout(() => {
      void audioCtx.close().catch(() => {});
    }, 1400);
  } catch {
    // Ignore audio errors if autoplay sound is blocked by the browser
  }
}

function createConfettiBurst(width: number, height: number): ConfettiPiece[] {
  const count = Math.min(130, Math.max(65, Math.floor((width * height) / 9500)));
  const pieces: ConfettiPiece[] = [];

  for (let i = 0; i < count; i++) {
    const fromTop = i % 3 !== 0;
    pieces.push({
      x: Math.random() * width,
      y: fromTop ? -20 - Math.random() * height * 0.65 : height * (0.15 + Math.random() * 0.4),
      w: 6 + Math.random() * 7,
      h: 4 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 140,
      vy: fromTop ? 85 + Math.random() * 140 : -90 - Math.random() * 90,
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 10,
      swayPhase: Math.random() * Math.PI * 2,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
    });
  }

  return pieces;
}

function createSparkBurst(width: number, height: number): VictorySpark[] {
  const centers = [
    { cx: width * 0.25, cy: height * 0.28 },
    { cx: width * 0.5, cy: height * 0.22 },
    { cx: width * 0.75, cy: height * 0.28 },
  ];
  const sparks: VictorySpark[] = [];

  for (const center of centers) {
    for (let i = 0; i < 18; i++) {
      const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.15;
      const speed = 70 + Math.random() * 150;
      sparks.push({
        x: center.cx,
        y: center.cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        radius: 2.2 + Math.random() * 2.5,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.45,
        color: CONFETTI_COLORS[(i + Math.floor(Math.random() * 4)) % CONFETTI_COLORS.length]!,
      });
    }
  }

  return sparks;
}

export function triggerLevel3VictoryCelebration(
  ctx: CanvasRenderingContext2D,
  viewportWidth = 1024,
  viewportHeight = 600,
): void {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  victoryEffectsLevel3.set(ctx, {
    active: true,
    startedAtMs: now,
    lastFrameMs: now,
    confetti: createConfettiBurst(Math.max(1, viewportWidth), Math.max(1, viewportHeight)),
    sparks: createSparkBurst(Math.max(1, viewportWidth), Math.max(1, viewportHeight)),
  });
  playVictoryFanfareSound();
}

export function isLevel3VictoryCelebrationFinished(ctx: CanvasRenderingContext2D): boolean {
  const state = victoryEffectsLevel3.get(ctx);
  if (!state || !state.active) return true;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return now - state.startedAtMs >= VICTORY_CELEBRATION_DURATION_MS;
}

function drawVictoryCelebrationOverlay(
  ctx: CanvasRenderingContext2D,
  ctxKey: CanvasRenderingContext2D,
  w: number,
  h: number,
  horizonY: number,
): void {
  const state = victoryEffectsLevel3.get(ctxKey);
  if (!state || !state.active) return;

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsed = now - state.startedAtMs;
  if (elapsed >= VICTORY_CELEBRATION_DURATION_MS) {
    state.active = false;
    return;
  }

  const dt = Math.min(0.05, Math.max(0.001, (now - state.lastFrameMs) / 1000));
  state.lastFrameMs = now;

  const fadeOut =
    elapsed > VICTORY_CELEBRATION_DURATION_MS - 650
      ? Math.max(0, (VICTORY_CELEBRATION_DURATION_MS - elapsed) / 650)
      : 1;

  ctx.save();
  ctx.globalAlpha = fadeOut;

  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const sp = state.sparks[i]!;
    sp.life += dt;
    if (sp.life >= sp.maxLife) {
      state.sparks.splice(i, 1);
      continue;
    }
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 190 * dt;

    const sparkAlpha = Math.max(0, 1 - sp.life / sp.maxLife);
    ctx.save();
    ctx.globalAlpha = fadeOut * sparkAlpha;
    ctx.fillStyle = sp.color;
    ctx.shadowColor = sp.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const c of state.confetti) {
    c.swayPhase += dt * 5.2;
    c.x += (c.vx + Math.sin(c.swayPhase) * 42) * dt;
    c.y += c.vy * dt;
    c.vy = Math.min(240, c.vy + 110 * dt);
    c.rotation += c.vRot * dt;

    if (c.y > h + 20) {
      c.y = -16;
      c.x = Math.random() * w;
      c.vy = 85 + Math.random() * 120;
    }
    if (c.x < -20) c.x = w + 16;
    if (c.x > w + 20) c.x = -16;

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rotation);
    const scaleY = 0.45 + 0.55 * Math.abs(Math.cos(c.swayPhase));
    ctx.scale(1, scaleY);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
    ctx.restore();
  }

  const pulse = 1 + Math.sin(elapsed * 0.012) * 0.025;
  const badgeW = Math.min(410, w * 0.62);
  const badgeH = 44;
  const badgeX = (w - badgeW) * 0.5;
  const badgeY = Math.max(16, horizonY - 26);

  ctx.save();
  ctx.translate(w * 0.5, badgeY + badgeH * 0.5);
  ctx.scale(pulse, pulse);
  ctx.translate(-w * 0.5, -(badgeY + badgeH * 0.5));

  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#4ade80';
  ctx.font = '900 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LEVEL 3 COMPLETE! VICTORY!', w * 0.5, badgeY + badgeH * 0.5);
  ctx.restore();

  ctx.restore();
}

function updateTrackProgress(
  ctx: CanvasRenderingContext2D,
  carPhysics: CarPhysicsState,
  spawn: { x: number; y: number },
): ForwardTracker {
  const fx = Math.cos(carPhysics.angle);
  const fy = Math.sin(carPhysics.angle);
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

  let tracker = forwardTrackersLevel3.get(ctx);
  if (!tracker) {
    tracker = {
      lastX: carPhysics.x,
      lastY: carPhysics.y,
      lastAngle: carPhysics.angle,
      lastTime: now,
      lastDt: 1 / 60,
      accumulatedForward: Math.hypot(carPhysics.x - spawn.x, carPhysics.y - spawn.y),
      smoothSteer: 0,
      smoothSpeed: 0,
      smoothLane: 0,
      trail: [
        { x: spawn.x, y: spawn.y },
        { x: carPhysics.x, y: carPhysics.y },
      ],
    };
    forwardTrackersLevel3.set(ctx, tracker);
    return tracker;
  }

  const dx = carPhysics.x - tracker.lastX;
  const dy = carPhysics.y - tracker.lastY;
  const stepDist = Math.hypot(dx, dy);

  const distFromSpawn = Math.hypot(carPhysics.x - spawn.x, carPhysics.y - spawn.y);
  if (distFromSpawn < 24 && stepDist > 90) {
    tracker.lastX = carPhysics.x;
    tracker.lastY = carPhysics.y;
    tracker.lastAngle = carPhysics.angle;
    tracker.lastTime = now;
    tracker.lastDt = 1 / 60;
    tracker.accumulatedForward = 0;
    tracker.smoothSteer = 0;
    tracker.smoothSpeed = 0;
    tracker.smoothLane = 0;
    tracker.trail = [{ x: spawn.x, y: spawn.y }];
    return tracker;
  }

  const lastTrailPt = tracker.trail[tracker.trail.length - 1];
  if (!lastTrailPt || Math.hypot(carPhysics.x - lastTrailPt.x, carPhysics.y - lastTrailPt.y) >= 5) {
    tracker.trail.push({ x: carPhysics.x, y: carPhysics.y });
    if (tracker.trail.length > MAX_TRAIL_POINTS) {
      tracker.trail.shift();
    }
  }

  const dt = Math.max(0.004, Math.min(0.1, (now - tracker.lastTime) / 1000));
  const signedForward = dx * fx + dy * fy;
  const angleDelta = normalizeAngle(carPhysics.angle - tracker.lastAngle);

  const angularVel = angleDelta / dt;
  const linearSpeed = signedForward / dt;

  tracker.accumulatedForward += signedForward;
  tracker.smoothSteer += (angularVel - tracker.smoothSteer) * Math.min(1, dt * 14);
  tracker.smoothSpeed += (linearSpeed - tracker.smoothSpeed) * Math.min(1, dt * 10);
  tracker.lastDt = dt;
  tracker.lastTime = now;
  tracker.lastX = carPhysics.x;
  tracker.lastY = carPhysics.y;
  tracker.lastAngle = carPhysics.angle;

  return tracker;
}

function getHoodPalette(carDef: CarDefinition, visualState: CarVisualState): HoodPalette {
  if (visualState === CAR_VISUAL_STATES.damage) {
    return {
      highlight: '#fecaca',
      gloss: 'rgba(255, 255, 255, 0.5)',
      primary: '#dc2626',
      secondary: '#7f1d1d',
      stripe: 'rgba(254, 226, 226, 0.35)',
      headlight: '#ffedd5',
      wheelAccent: '#f87171',
    };
  }

  switch (carDef.atlasRow) {
    case 0:
    case 2:
      return {
        highlight: '#fef9c3',
        gloss: 'rgba(255, 255, 255, 0.62)',
        primary: '#eab308',
        secondary: '#713f12',
        stripe: 'rgba(15, 23, 42, 0.28)',
        headlight: '#fefce8',
        wheelAccent: '#facc15',
      };
    case 1:
      return {
        highlight: '#bae6fd',
        gloss: 'rgba(255, 255, 255, 0.58)',
        primary: '#2563eb',
        secondary: '#172554',
        stripe: 'rgba(250, 204, 21, 0.36)',
        headlight: '#e0f2fe',
        wheelAccent: '#38bdf8',
      };
    case 3:
      return {
        highlight: '#bbf7d0',
        gloss: 'rgba(255, 255, 255, 0.5)',
        primary: '#16a34a',
        secondary: '#052e16',
        stripe: 'rgba(255, 255, 255, 0.25)',
        headlight: '#fef9c3',
        wheelAccent: '#4ade80',
      };
    default:
      return {
        highlight: '#fef08a',
        gloss: 'rgba(255, 255, 255, 0.55)',
        primary: '#e5a93c',
        secondary: '#78350f',
        stripe: 'rgba(255, 255, 255, 0.25)',
        headlight: '#fef9c3',
        wheelAccent: '#e5a93c',
      };
  }
}

function drawMoon(
  ctx: CanvasRenderingContext2D,
  moonX: number,
  moonY: number,
  radius: number,
): void {
  ctx.save();
  const halo = ctx.createRadialGradient(moonX, moonY, radius * 0.2, moonX, moonY, radius * 4.5);
  halo.addColorStop(0, 'rgba(226, 232, 240, 0.45)');
  halo.addColorStop(0.35, 'rgba(125, 211, 252, 0.14)');
  halo.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, radius * 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(moonX, moonY, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawNightCloudCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = `rgba(148, 163, 184, ${alpha})`;
  ctx.beginPath();
  ctx.arc(-22, 4, 14, 0, Math.PI * 2);
  ctx.arc(-6, -4, 19, 0, Math.PI * 2);
  ctx.arc(14, -2, 16, 0, Math.PI * 2);
  ctx.arc(28, 5, 11, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPineTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  scale: number,
  variant: number,
): void {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2d1a12';
  ctx.fillRect(-3, -12, 6, 12);

  const canopyColors =
    Math.abs(variant) % 2 === 0
      ? ['#0b2e1d', '#0f3a24', '#13462c']
      : ['#09241a', '#0c2e21', '#103b2a'];

  const tiers = [
    { yTop: -46, yBot: -24, halfW: 15, color: canopyColors[0] },
    { yTop: -35, yBot: -15, halfW: 19, color: canopyColors[1] },
    { yTop: -24, yBot: -8, halfW: 23, color: canopyColors[2] },
  ];

  for (const tier of tiers) {
    ctx.fillStyle = tier.color ?? '#0f3a24';
    ctx.beginPath();
    ctx.moveTo(0, tier.yTop);
    ctx.lineTo(-tier.halfW, tier.yBot);
    ctx.lineTo(tier.halfW, tier.yBot);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawFinishWarningSign(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  scale: number,
  label: string,
): void {
  ctx.save();
  ctx.translate(screenX, screenY);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-24, -56, 4, 56);
  ctx.fillRect(20, -56, 4, 56);

  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-34, -76, 68, 30, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH', 0, -65);
  ctx.font = '800 9px sans-serif';
  ctx.fillText(label, 0, -54);

  ctx.restore();
}

function drawFinishGantry(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  groundY: number,
  roadHalfWidth: number,
  scale: number,
): void {
  ctx.save();

  const stripW = roadHalfWidth * 1.92;
  const stripH = Math.max(8, 22 * scale);
  const cols = 12;
  const rows = 2;
  const cellW = stripW / cols;
  const cellH = stripH / rows;
  const startX = centerX - stripW / 2;
  const startY = groundY - stripH;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(startX + c * cellW, startY + r * cellH, cellW + 0.5, cellH + 0.5);
    }
  }

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = Math.max(1.5, 2.5 * scale);
  ctx.strokeRect(startX, startY, stripW, stripH);

  const postOffset = roadHalfWidth * 1.03;
  const postW = Math.max(4, 11 * scale);
  const gantryHeight = Math.max(36, 112 * scale);
  const topY = groundY - gantryHeight;

  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = Math.max(1, 2 * scale);

  for (const side of [-1, 1]) {
    const px = centerX + side * postOffset - postW / 2;
    ctx.fillRect(px, topY, postW, gantryHeight);
    ctx.strokeRect(px, topY, postW, gantryHeight);
  }

  const bannerW = postOffset * 2 + postW;
  const bannerH = Math.max(14, 34 * scale);
  const bannerX = centerX - bannerW / 2;

  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = Math.max(1.5, 3 * scale);
  ctx.beginPath();
  ctx.roundRect(bannerX, topY, bannerW, bannerH, Math.max(3, 6 * scale));
  ctx.fill();
  ctx.stroke();

  const checkerBoxW = Math.max(10, 26 * scale);
  for (const bx of [bannerX + 3, bannerX + bannerW - checkerBoxW - 3]) {
    const subCols = 3;
    const subRows = 3;
    const cw = checkerBoxW / subCols;
    const ch = (bannerH - 6) / subRows;
    for (let r = 0; r < subRows; r++) {
      for (let c = 0; c < subCols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#1e293b';
        ctx.fillRect(bx + c * cw, topY + 3 + r * ch, cw, ch);
      }
    }
  }

  const fontSize = Math.max(8, Math.round(16 * scale));
  ctx.fillStyle = '#facc15';
  ctx.font = `900 ${fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH', centerX, topY + bannerH * 0.52);

  const lightR = Math.max(2, 4.5 * scale);
  const lightPositions = [-bannerW * 0.34, 0, bannerW * 0.34];
  for (const lx of lightPositions) {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(centerX + lx, topY - lightR * 1.1, lightR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawFinishApproachBanner(
  ctx: CanvasRenderingContext2D,
  viewportWidth: number,
  horizonY: number,
  passedCount: number,
): void {
  const bannerW = Math.min(380, viewportWidth * 0.5);
  const bannerH = 38;
  const bannerX = (viewportWidth - bannerW) * 0.5;
  const bannerY = horizonY + 18;

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bannerX, bannerY, bannerW, bannerH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.font = '900 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `TARGET MET (${passedCount} CHECKPOINTS) — FINISH AHEAD!`,
    viewportWidth * 0.5,
    bannerY + bannerH * 0.5,
  );
  ctx.restore();
}

function drawHeadlightBeams(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  horizonY: number,
  smoothSteer: number,
  isBoost: boolean,
  beamColor: string,
): void {
  const hoodTopY = h - Math.min(122, h * 0.23);
  const steerShift = Math.max(-0.28, Math.min(0.28, smoothSteer * 0.16)) * (w * 0.35);
  const topSpread = isBoost ? w * 0.16 : w * 0.12;
  const beamTopY = horizonY + (h - horizonY) * 0.18;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const sources = [
    { startX: w * 0.34, endCenterX: w * 0.38 + steerShift - topSpread * 0.45 },
    { startX: w * 0.66, endCenterX: w * 0.62 + steerShift + topSpread * 0.45 },
  ];

  for (const src of sources) {
    const grad = ctx.createLinearGradient(0, hoodTopY, 0, beamTopY);
    grad.addColorStop(0, isBoost ? 'rgba(186, 230, 253, 0.28)' : 'rgba(254, 249, 195, 0.22)');
    grad.addColorStop(0.55, 'rgba(254, 240, 138, 0.09)');
    grad.addColorStop(1, 'rgba(254, 240, 138, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(src.startX - 18, hoodTopY);
    ctx.lineTo(src.startX + 18, hoodTopY);
    ctx.lineTo(src.endCenterX + topSpread * 0.65, beamTopY);
    ctx.lineTo(src.endCenterX - topSpread * 0.65, beamTopY);
    ctx.closePath();
    ctx.fill();
  }

  const roadGlowGrad = ctx.createRadialGradient(
    w * 0.5 + steerShift * 0.5,
    hoodTopY - 24,
    12,
    w * 0.5 + steerShift * 0.5,
    hoodTopY - 24,
    w * 0.34,
  );
  roadGlowGrad.addColorStop(0, isBoost ? 'rgba(125, 211, 252, 0.24)' : 'rgba(254, 249, 195, 0.17)');
  roadGlowGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
  ctx.fillStyle = roadGlowGrad;
  ctx.beginPath();
  ctx.ellipse(w * 0.5 + steerShift * 0.5, hoodTopY - 24, w * 0.34, 56, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = beamColor;
  ctx.shadowColor = isBoost ? '#38bdf8' : '#fef08a';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(w * 0.31, hoodTopY - 6, 4.5, 0, Math.PI * 2);
  ctx.arc(w * 0.69, hoodTopY - 6, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawModernSteeringWheel(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  radius: number,
  wheelAngle: number,
  accentColor: string,
): void {
  ctx.save();
  ctx.translate(centerX, centerY);

  const colGrad = ctx.createLinearGradient(-radius * 0.32, 0, radius * 0.32, 0);
  colGrad.addColorStop(0, '#090d16');
  colGrad.addColorStop(0.5, '#1e293b');
  colGrad.addColorStop(1, '#090d16');
  ctx.fillStyle = colGrad;
  ctx.beginPath();
  ctx.roundRect(-radius * 0.3, -radius * 0.22, radius * 0.6, radius * 1.15, 8);
  ctx.fill();

  ctx.rotate(wheelAngle);

  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-radius * 0.84, -radius * 0.44, radius * 0.22, radius * 0.56, 4);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(radius * 0.62, -radius * 0.44, radius * 0.22, radius * 0.56, 4);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.translate(0, 4);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = Math.max(8, radius * 0.23);
  ctx.beginPath();
  ctx.arc(0, 0, radius, Math.PI * 0.72, Math.PI * 2.28);
  ctx.lineTo(-radius * Math.cos(Math.PI * 0.28), radius * Math.sin(Math.PI * 0.28));
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  const rimWidth = Math.max(8, radius * 0.22);
  const flatAngle = Math.PI * 0.27;
  const flatY = radius * Math.sin(flatAngle);
  const flatHalfX = radius * Math.cos(flatAngle);

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = rimWidth;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius, Math.PI * 0.5 + flatAngle, Math.PI * 2.5 - flatAngle);
  ctx.quadraticCurveTo(0, flatY + radius * 0.04, -flatHalfX, flatY);
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = rimWidth * 0.34;
  ctx.beginPath();
  ctx.arc(0, 0, radius - rimWidth * 0.14, -Math.PI * 0.88, -Math.PI * 0.12);
  ctx.stroke();

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = rimWidth * 1.24;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius, Math.PI * 0.86, Math.PI * 1.14);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI * 0.14, Math.PI * 0.14);
  ctx.stroke();

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([2.5, 2.5]);
  ctx.beginPath();
  ctx.arc(0, 0, radius - rimWidth * 0.26, Math.PI * 0.88, Math.PI * 1.12);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius - rimWidth * 0.26, -Math.PI * 0.12, Math.PI * 0.12);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = rimWidth * 0.92;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI * 0.55, -Math.PI * 0.45);
  ctx.stroke();

  const spokeGrad = ctx.createLinearGradient(-radius, -8, radius, 12);
  spokeGrad.addColorStop(0, '#475569');
  spokeGrad.addColorStop(0.5, '#cbd5e1');
  spokeGrad.addColorStop(1, '#475569');

  ctx.fillStyle = spokeGrad;

  ctx.beginPath();
  ctx.moveTo(-radius + rimWidth * 0.35, -radius * 0.11);
  ctx.lineTo(-radius * 0.26, -radius * 0.16);
  ctx.lineTo(-radius * 0.26, radius * 0.12);
  ctx.lineTo(-radius + rimWidth * 0.35, radius * 0.08);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(radius - rimWidth * 0.35, -radius * 0.11);
  ctx.lineTo(radius * 0.26, -radius * 0.16);
  ctx.lineTo(radius * 0.26, radius * 0.12);
  ctx.lineTo(radius - rimWidth * 0.35, radius * 0.08);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-radius * 0.14, radius * 0.24);
  ctx.lineTo(radius * 0.14, radius * 0.24);
  ctx.lineTo(radius * 0.1, flatY - rimWidth * 0.25);
  ctx.lineTo(-radius * 0.1, flatY - rimWidth * 0.25);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(-radius * 0.05, radius * 0.36);
  ctx.lineTo(radius * 0.05, radius * 0.36);
  ctx.lineTo(radius * 0.035, flatY - rimWidth * 0.36);
  ctx.lineTo(-radius * 0.035, flatY - rimWidth * 0.36);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-radius * 0.66, -radius * 0.07, radius * 0.24, radius * 0.13, 3);
  ctx.roundRect(radius * 0.42, -radius * 0.07, radius * 0.24, radius * 0.13, 3);
  ctx.fill();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(-radius * 0.54, -radius * 0.005, 2, 0, Math.PI * 2);
  ctx.arc(radius * 0.54, -radius * 0.005, 2, 0, Math.PI * 2);
  ctx.fill();

  const hubR = radius * 0.34;
  const hubGrad = ctx.createRadialGradient(-hubR * 0.25, -hubR * 0.25, 2, 0, 0, hubR);
  hubGrad.addColorStop(0, '#334155');
  hubGrad.addColorStop(0.65, '#1e293b');
  hubGrad.addColorStop(1, '#090d16');

  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(0, -hubR * 0.36);
  ctx.lineTo(hubR * 0.34, 0);
  ctx.lineTo(0, hubR * 0.36);
  ctx.lineTo(-hubR * 0.34, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawGpsMiniMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  spawn: { x: number; y: number },
  finishZone: { x: number; y: number },
  carPhysics: CarPhysicsState,
  checkpoints: TrackCheckpoint[],
  obstacles: TrackObstacle[],
  trail: Array<{ x: number; y: number }>,
  accentColor: string,
): void {
  const mapW = Math.max(154, Math.min(212, w * 0.27));
  const mapH = Math.max(114, Math.min(152, h * 0.24));
  const padOuter = 12;
  const mapX = w - mapW - padOuter;
  const mapY = padOuter;
  const innerPad = 14;

  const routeNodes: Array<{ x: number; y: number }> = [
    { x: spawn.x, y: spawn.y },
    ...checkpoints.map((cp) => ({ x: cp.x, y: cp.y })),
    { x: finishZone.x, y: finishZone.y },
  ];

  const firstNode = routeNodes[0] ?? { x: spawn.x, y: spawn.y };
  let minX = firstNode.x;
  let maxX = firstNode.x;
  let minY = firstNode.y;
  let maxY = firstNode.y;

  for (const pt of routeNodes) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const worldW = Math.max(200, maxX - minX);
  const worldH = Math.max(200, maxY - minY);
  const drawW = mapW - innerPad * 2;
  const drawH = mapH - innerPad * 2 - 10;
  const scale = Math.min(drawW / worldW, drawH / worldH);

  const centerWorldX = (minX + maxX) * 0.5;
  const centerWorldY = (minY + maxY) * 0.5;
  const centerMapX = mapX + mapW * 0.5;
  const centerMapY = mapY + mapH * 0.5 + 5;

  const toMap = (wx: number, wy: number) => ({
    x: centerMapX + (wx - centerWorldX) * scale,
    y: centerMapY + (wy - centerWorldY) * scale,
  });

  ctx.save();

  ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(mapX, mapY, mapW, mapH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.font = '700 9px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TRACK GPS', mapX + 9, mapY + 12);

  const passedCount = checkpoints.filter((cp) => cp.passed).length;
  ctx.fillStyle = accentColor;
  ctx.textAlign = 'right';
  ctx.fillText(`${passedCount}/${checkpoints.length}`, mapX + mapW - 9, mapY + 12);

  ctx.beginPath();
  ctx.roundRect(mapX + 4, mapY + 16, mapW - 8, mapH - 20, 7);
  ctx.clip();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = mapX + 20; gx < mapX + mapW; gx += 22) {
    ctx.beginPath();
    ctx.moveTo(gx, mapY + 16);
    ctx.lineTo(gx, mapY + mapH - 4);
    ctx.stroke();
  }
  for (let gy = mapY + 26; gy < mapY + mapH; gy += 22) {
    ctx.beginPath();
    ctx.moveTo(mapX + 4, gy);
    ctx.lineTo(mapX + mapW - 4, gy);
    ctx.stroke();
  }

  if (routeNodes.length >= 2) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 12;
    ctx.beginPath();
    routeNodes.forEach((node, idx) => {
      const p = toMap(node.x, node.y);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    ctx.strokeStyle = '#273244';
    ctx.lineWidth = 9;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (trail.length >= 2) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    trail.forEach((pt, idx) => {
      const p = toMap(pt.x, pt.y);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }

  for (const obs of obstacles) {
    const p = toMap(obs.x, obs.y);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const spawnPt = toMap(spawn.x, spawn.y);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(spawnPt.x, spawnPt.y, 2.8, 0, Math.PI * 2);
  ctx.fill();

  const nextCheckpointIndex = checkpoints.findIndex((cp) => !cp.passed);
  checkpoints.forEach((cp, idx) => {
    const p = toMap(cp.x, cp.y);
    const isNext = idx === nextCheckpointIndex;

    ctx.fillStyle = cp.passed ? '#22c55e' : isNext ? '#38bdf8' : 'rgba(56, 189, 248, 0.55)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, isNext ? 3.2 : 2.2, 0, Math.PI * 2);
    ctx.fill();

    if (isNext) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  const finishPt = toMap(finishZone.x, finishZone.y);
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.fillRect(finishPt.x - 3.5, finishPt.y - 3.5, 7, 7);
  ctx.strokeRect(finishPt.x - 3.5, finishPt.y - 3.5, 7, 7);

  const carPt = toMap(carPhysics.x, carPhysics.y);
  ctx.save();
  ctx.translate(carPt.x, carPt.y);
  ctx.rotate(carPhysics.angle);

  ctx.fillStyle = accentColor;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -3.8);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, 3.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

function computeRoadCurveMetrics(
  w: number,
  maxViewDist: number,
  carPhysics: CarPhysicsState,
  checkpoints: TrackCheckpoint[],
  nextCheckpointIndex: number,
  finishZone: { x: number; y: number },
): {
  immediateCurve: number;
  upcomingCurve: number;
  totalCurveOffset: number;
} {
  const upcomingPoints: Array<{ x: number; y: number }> = [];
  if (nextCheckpointIndex >= 0) {
    for (
      let i = nextCheckpointIndex;
      i < Math.min(checkpoints.length, nextCheckpointIndex + 3);
      i++
    ) {
      const cp = checkpoints[i];
      if (cp) upcomingPoints.push({ x: cp.x, y: cp.y });
    }
  }
  upcomingPoints.push({ x: finishZone.x, y: finishZone.y });

  const firstTarget = upcomingPoints[0] ?? finishZone;
  const angleToNext = Math.atan2(firstTarget.y - carPhysics.y, firstTarget.x - carPhysics.x);
  const steerDelta = normalizeAngle(angleToNext - carPhysics.angle);

  let futureCurveDelta = 0;
  if (upcomingPoints.length >= 2) {
    const p1 = upcomingPoints[0]!;
    const p2 = upcomingPoints[1]!;
    const distToP1 = Math.hypot(p1.x - carPhysics.x, p1.y - carPhysics.y);
    const segmentAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const bendAngle = normalizeAngle(segmentAngle - carPhysics.angle);
    const proximityWeight = Math.max(0.25, Math.min(1, 1 - distToP1 / maxViewDist));
    futureCurveDelta = bendAngle * proximityWeight;
  }

  if (upcomingPoints.length >= 3) {
    const p2 = upcomingPoints[1]!;
    const p3 = upcomingPoints[2]!;
    const distToP2 = Math.hypot(p2.x - carPhysics.x, p2.y - carPhysics.y);
    if (distToP2 < maxViewDist * 1.35) {
      const seg2Angle = Math.atan2(p3.y - p2.y, p3.x - p2.x);
      const bend2Angle = normalizeAngle(seg2Angle - carPhysics.angle);
      const weight2 = Math.max(0.15, Math.min(0.65, 1 - distToP2 / (maxViewDist * 1.35)));
      futureCurveDelta += bend2Angle * weight2 * 0.55;
    }
  }

  const immediateCurve = Math.max(-1, Math.min(1, steerDelta / 1.4)) * (w * 0.24);
  const upcomingCurve = Math.max(-1, Math.min(1, futureCurveDelta / 1.2)) * (w * 0.34);

  return {
    immediateCurve,
    upcomingCurve,
    totalCurveOffset: immediateCurve + upcomingCurve,
  };
}

function drawNightSkyAndHorizon(
  ctx: CanvasRenderingContext2D,
  w: number,
  horizonY: number,
  carAngle: number,
  monotonicForward: number,
  curveOffset: number,
): void {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0, '#030712');
  skyGrad.addColorStop(0.55, '#091428');
  skyGrad.addColorStop(1, '#11223d');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizonY);

  ctx.save();
  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  const starCount = 26;
  for (let i = 0; i < starCount; i++) {
    const rawX = positiveMod(i * 97 - carAngle * 45, w + 40) - 20;
    const rawY = horizonY * (0.08 + ((i * 37) % 52) * 0.01);
    const starSize = i % 5 === 0 ? 1.8 : 1.1;
    ctx.fillRect(rawX, rawY, starSize, starSize);
  }
  ctx.restore();

  const moonParallax = -carAngle * 75 - curveOffset * 0.2;
  const moonX = positiveMod(w * 0.74 + moonParallax, w + 200) - 100;
  const moonY = horizonY * 0.25;
  drawMoon(ctx, moonX, moonY, Math.max(16, Math.min(28, w * 0.028)));

  const cloudScroll = positiveMod(carAngle * 85 + monotonicForward * 0.03, w + 320);
  const cloudSeeds = [
    { baseX: -120, yRatio: 0.22, scale: 0.85, alpha: 0.1 },
    { baseX: 160, yRatio: 0.38, scale: 1.05, alpha: 0.12 },
    { baseX: 430, yRatio: 0.18, scale: 0.72, alpha: 0.09 },
    { baseX: 710, yRatio: 0.44, scale: 0.95, alpha: 0.11 },
  ];
  for (const c of cloudSeeds) {
    const rawX = positiveMod(c.baseX - cloudScroll, w + 320) - 160;
    drawNightCloudCluster(ctx, rawX, horizonY * c.yRatio, c.scale, c.alpha);
  }

  const mountainShift = -carAngle * 160 - curveOffset * 0.45;
  const spanW = Math.max(420, w * 0.65);
  const startSpan = Math.floor((mountainShift - spanW) / spanW) - 1;
  const endSpan = Math.ceil((mountainShift + w + spanW) / spanW) + 1;

  for (let s = startSpan; s <= endSpan; s++) {
    const ox = s * spanW + mountainShift;
    const biomePhase = Math.abs(s) % 3;

    ctx.fillStyle = biomePhase === 0 ? '#091120' : biomePhase === 1 ? '#0c1629' : '#070e1a';
    ctx.beginPath();
    ctx.moveTo(ox, horizonY);
    ctx.lineTo(ox + spanW * 0.18, horizonY - 26);
    ctx.lineTo(ox + spanW * 0.36, horizonY - 12);
    ctx.lineTo(ox + spanW * 0.58, horizonY - 34);
    ctx.lineTo(ox + spanW * 0.82, horizonY - 16);
    ctx.lineTo(ox + spanW, horizonY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#050a14';
    ctx.beginPath();
    ctx.moveTo(ox + spanW * 0.08, horizonY);
    ctx.lineTo(ox + spanW * 0.28, horizonY - 18);
    ctx.lineTo(ox + spanW * 0.48, horizonY - 6);
    ctx.lineTo(ox + spanW * 0.72, horizonY - 22);
    ctx.lineTo(ox + spanW * 0.94, horizonY);
    ctx.closePath();
    ctx.fill();
  }
}

function drawCockpitAndHood(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  palette: HoodPalette,
  carVisualState: CarVisualState,
  smoothSteer: number,
  smoothSpeed: number,
  nowMs: number,
): void {
  const hoodTilt = Math.max(-0.045, Math.min(0.045, -smoothSteer * 0.018));
  const speedRatio = Math.min(1, Math.abs(smoothSpeed) / 450);
  const engineBob = Math.sin(nowMs * 0.032) * (0.4 + speedRatio * 1.8);
  const hoodTopY = -Math.min(122, h * 0.23);
  const hw = w * 0.72;

  ctx.save();
  ctx.translate(w * 0.5, h + engineBob);
  ctx.rotate(hoodTilt);

  const hoodGrad = ctx.createLinearGradient(-hw * 0.45, hoodTopY - 10, hw * 0.45, 10);
  hoodGrad.addColorStop(0, palette.secondary);
  hoodGrad.addColorStop(0.18, palette.primary);
  hoodGrad.addColorStop(0.5, palette.highlight);
  hoodGrad.addColorStop(0.82, palette.primary);
  hoodGrad.addColorStop(1, palette.secondary);

  ctx.fillStyle = hoodGrad;
  ctx.beginPath();
  ctx.moveTo(-hw * 0.14, hoodTopY);
  ctx.quadraticCurveTo(0, hoodTopY - 12, hw * 0.14, hoodTopY);
  ctx.bezierCurveTo(hw * 0.34, hoodTopY + 18, hw * 0.48, hoodTopY + 65, hw * 0.52, 12);
  ctx.lineTo(-hw * 0.52, 12);
  ctx.bezierCurveTo(-hw * 0.48, hoodTopY + 65, -hw * 0.34, hoodTopY + 18, -hw * 0.14, hoodTopY);
  ctx.closePath();
  ctx.fill();

  const glossGrad = ctx.createLinearGradient(0, hoodTopY - 10, 0, 8);
  glossGrad.addColorStop(0, palette.gloss);
  glossGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.14)');
  glossGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glossGrad;
  ctx.beginPath();
  ctx.moveTo(-hw * 0.09, hoodTopY + 2);
  ctx.quadraticCurveTo(0, hoodTopY - 6, hw * 0.09, hoodTopY + 2);
  ctx.lineTo(hw * 0.16, 10);
  ctx.lineTo(-hw * 0.16, 10);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = palette.stripe;
  ctx.beginPath();
  ctx.moveTo(-20, hoodTopY + 4);
  ctx.lineTo(-8, hoodTopY + 4);
  ctx.lineTo(-12, 12);
  ctx.lineTo(-26, 12);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(8, hoodTopY + 4);
  ctx.lineTo(20, hoodTopY + 4);
  ctx.lineTo(26, 12);
  ctx.lineTo(12, 12);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.beginPath();
  ctx.ellipse(-hw * 0.24, hoodTopY + 34, 12, 4.5, -0.25, 0, Math.PI * 2);
  ctx.ellipse(hw * 0.24, hoodTopY + 34, 12, 4.5, 0.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-hw * 0.13, hoodTopY + 2);
  ctx.quadraticCurveTo(-hw * 0.26, hoodTopY + 45, -hw * 0.34, -26);
  ctx.moveTo(hw * 0.13, hoodTopY + 2);
  ctx.quadraticCurveTo(hw * 0.26, hoodTopY + 45, hw * 0.34, -26);
  ctx.stroke();

  ctx.strokeStyle = palette.secondary;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-hw * 0.14, hoodTopY);
  ctx.quadraticCurveTo(0, hoodTopY - 12, hw * 0.14, hoodTopY);
  ctx.stroke();

  if (carVisualState === CAR_VISUAL_STATES.boost) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  const dashGrad = ctx.createLinearGradient(0, -48, 0, 14);
  dashGrad.addColorStop(0, '#1e293b');
  dashGrad.addColorStop(1, '#090d16');
  ctx.fillStyle = dashGrad;
  ctx.beginPath();
  ctx.moveTo(-hw * 0.54, -36);
  ctx.quadraticCurveTo(0, -46, hw * 0.54, -36);
  ctx.lineTo(hw * 0.56, 14);
  ctx.lineTo(-hw * 0.56, 14);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-hw * 0.52, -35);
  ctx.quadraticCurveTo(0, -45, hw * 0.52, -35);
  ctx.stroke();

  const wheelRadius = Math.max(32, Math.min(50, hw * 0.072));
  const wheelCenterX = -hw * 0.22;
  const wheelCenterY = -36;
  const wheelAngle = Math.max(-1.05, Math.min(1.05, smoothSteer * 0.45));

  drawModernSteeringWheel(
    ctx,
    wheelCenterX,
    wheelCenterY,
    wheelRadius,
    wheelAngle,
    palette.wheelAccent,
  );

  ctx.restore();
}

export function renderTestTrackLevel3Frame(params: RenderFrameParams): void {
  const {
    ctx,
    viewportWidth,
    viewportHeight,
    config,
    carPhysics,
    carDef,
    carVisualState,
    checkpoints,
    obstacles,
    beforeCockpit,
  } = params;

  const w = Math.max(1, viewportWidth);
  const h = Math.max(1, viewportHeight);
  const horizonY = h * 0.42;
  const roadHeight = Math.max(1, h - horizonY);
  const maxViewDist = 3200;

  ctx.clearRect(0, 0, w, h);

  const { checkpoints: extendedCheckpoints, finishZone: extendedFinishZone } =
    buildExtendedLevel3Track(config, checkpoints, LEVEL3_CHECKPOINT_COUNT);

  const level3Obstacles = resolveTwoLevel3Obstacles(
    config.spawn,
    extendedCheckpoints,
    extendedFinishZone,
    obstacles,
  );

  for (const cp of extendedCheckpoints) {
    if (!cp.passed) {
      const distToCp = Math.hypot(carPhysics.x - cp.x, carPhysics.y - cp.y);
      if (distToCp <= (cp.radius ?? 75) * 1.15) {
        cp.passed = true;
      }
    }
  }

  const nextCheckpointIndex = extendedCheckpoints.findIndex((cp) => !cp.passed);
  const tracker = updateTrackProgress(ctx, carPhysics, config.spawn);
  const monotonicForward = tracker.accumulatedForward;
  const palette = getHoodPalette(carDef, carVisualState);

  const prevNode =
    nextCheckpointIndex > 0
      ? (extendedCheckpoints[nextCheckpointIndex - 1] ?? config.spawn)
      : config.spawn;
  const nextNode =
    nextCheckpointIndex >= 0
      ? (extendedCheckpoints[nextCheckpointIndex] ?? extendedFinishZone)
      : extendedFinishZone;

  const segDx = nextNode.x - prevNode.x;
  const segDy = nextNode.y - prevNode.y;
  const segLen = Math.hypot(segDx, segDy) || 1;
  const segUx = segDx / segLen;
  const segUy = segDy / segLen;
  const lateralFromTrack =
    (carPhysics.x - prevNode.x) * -segUy + (carPhysics.y - prevNode.y) * segUx;
  const targetLane = Math.max(-0.92, Math.min(0.92, lateralFromTrack / 240));
  tracker.smoothLane += (targetLane - tracker.smoothLane) * Math.min(1, tracker.lastDt * 10);
  const carLane = tracker.smoothLane;

  const { immediateCurve, upcomingCurve, totalCurveOffset } = computeRoadCurveMetrics(
    w,
    maxViewDist,
    carPhysics,
    extendedCheckpoints,
    nextCheckpointIndex,
    extendedFinishZone,
  );

  drawNightSkyAndHorizon(ctx, w, horizonY, carPhysics.angle, monotonicForward, totalCurveOffset);

  const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  groundGrad.addColorStop(0, '#07111a');
  groundGrad.addColorStop(1, '#0d1b26');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, w, roadHeight);

  const horizonTreeSpacing = 44;
  const horizonScroll = positiveMod(
    monotonicForward * 0.16 + totalCurveOffset * 0.35,
    horizonTreeSpacing,
  );
  const horizonTreeCols = Math.ceil(w / horizonTreeSpacing) + 4;
  const horizonCycle = Math.floor(monotonicForward * 0.16);
  for (let c = -2; c < horizonTreeCols; c++) {
    const tx = c * horizonTreeSpacing - horizonScroll;
    const altOffset = (Math.abs(c + horizonCycle) % 3) * 3.5;
    drawPineTree(ctx, tx, horizonY + 4 + altOffset, 0.34, c + horizonCycle);
  }

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(w, horizonY);
  ctx.stroke();

  const getRoadHalfWidthAtDepth = (depth: number) => {
    const t = Math.max(0, Math.min(1, depth));
    const topHalf = w * 0.045;
    const bottomHalf = w * 0.46;
    return topHalf + (bottomHalf - topHalf) * Math.pow(t, 1.38);
  };

  const getRoadCenterAtDepth = (depth: number) => {
    const t = Math.max(0, Math.min(1, depth));
    const farFactor = 1 - t;
    const halfW = getRoadHalfWidthAtDepth(t);
    return (
      w * 0.5 -
      carLane * halfW * Math.pow(t, 0.85) +
      immediateCurve * Math.pow(farFactor, 1.35) +
      upcomingCurve * Math.pow(farFactor, 1.85)
    );
  };

  const treeCount = 10;
  const treePhase = positiveMod(monotonicForward * 0.0024, 1);
  const treeCycleIndex = Math.floor(monotonicForward * 0.0024);

  const sideTrees: Array<{
    screenX: number;
    screenY: number;
    scale: number;
    variant: number;
  }> = [];

  for (let i = 0; i < treeCount; i++) {
    const rawDepth = (i / treeCount + treePhase) % 1;
    const depth = Math.pow(rawDepth, 1.35);
    const y = horizonY + depth * roadHeight;
    const cx = getRoadCenterAtDepth(rawDepth);
    const hw = getRoadHalfWidthAtDepth(rawDepth);
    const scale = 0.24 + depth * 1.05;
    const marginOffset = (18 + depth * 52) * (w / 900);
    const seed = treeCycleIndex + i;

    sideTrees.push(
      { screenX: cx - hw - marginOffset, screenY: y, scale, variant: seed },
      { screenX: cx + hw + marginOffset, screenY: y, scale, variant: seed + 1 },
    );

    const outerOffset = marginOffset + (46 + depth * 95) * (w / 900);
    sideTrees.push(
      {
        screenX: cx - hw - outerOffset,
        screenY: y - 4 * scale,
        scale: scale * 0.92,
        variant: seed + 2,
      },
      {
        screenX: cx + hw + outerOffset,
        screenY: y - 4 * scale,
        scale: scale * 0.92,
        variant: seed + 3,
      },
    );
  }

  sideTrees.sort((a, b) => a.scale - b.scale);
  for (const t of sideTrees) {
    drawPineTree(ctx, t.screenX, t.screenY, t.scale, t.variant);
  }

  const roadSlices = 28;
  ctx.save();
  ctx.beginPath();
  for (let s = 0; s <= roadSlices; s++) {
    const d = s / roadSlices;
    const y = horizonY + Math.pow(d, 1.35) * roadHeight;
    const xLeft = getRoadCenterAtDepth(d) - getRoadHalfWidthAtDepth(d);
    if (s === 0) ctx.moveTo(xLeft, y);
    else ctx.lineTo(xLeft, y);
  }
  for (let s = roadSlices; s >= 0; s--) {
    const d = s / roadSlices;
    const y = horizonY + Math.pow(d, 1.35) * roadHeight;
    const xRight = getRoadCenterAtDepth(d) + getRoadHalfWidthAtDepth(d);
    ctx.lineTo(xRight, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#1b2230';
  ctx.fill();

  const stripePhase = positiveMod(monotonicForward * 0.012, 1);
  const stripeCount = 12;
  for (let i = -1; i < stripeCount; i++) {
    const d0 = Math.max(0, Math.min(1, (i + stripePhase) / stripeCount));
    const d1 = Math.max(0, Math.min(1, (i + 0.5 + stripePhase) / stripeCount));
    if (d1 <= d0) continue;

    const y0 = horizonY + Math.pow(d0, 1.35) * roadHeight;
    const y1 = horizonY + Math.pow(d1, 1.35) * roadHeight;
    const c0 = getRoadCenterAtDepth(d0);
    const c1 = getRoadCenterAtDepth(d1);
    const hw0 = getRoadHalfWidthAtDepth(d0);
    const hw1 = getRoadHalfWidthAtDepth(d1);

    ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
    ctx.beginPath();
    ctx.moveTo(c0 - hw0, y0);
    ctx.lineTo(c0 + hw0, y0);
    ctx.lineTo(c1 + hw1, y1);
    ctx.lineTo(c1 - hw1, y1);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let s = 0; s <= roadSlices; s++) {
      const d = s / roadSlices;
      const y = horizonY + Math.pow(d, 1.35) * roadHeight;
      const x = getRoadCenterAtDepth(d) + side * getRoadHalfWidthAtDepth(d);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const travelPhase = positiveMod(monotonicForward * 0.004, 1);
  const markerCount = 6;
  for (let i = 0; i < markerCount; i++) {
    const rawDepth = (i / markerCount + travelPhase) % 1;
    const depth = Math.pow(rawDepth, 1.35);
    const y = horizonY + depth * roadHeight;
    const cx = getRoadCenterAtDepth(rawDepth);
    const hw = getRoadHalfWidthAtDepth(rawDepth);
    const postW = 4 + depth * 10;
    const postH = 2 + depth * 6;

    ctx.fillStyle = i % 2 === 0 ? 'rgba(250, 204, 21, 0.8)' : 'rgba(226, 232, 240, 0.6)';
    ctx.fillRect(cx - hw - postW - 2, y - postH * 0.5, postW, postH);
    ctx.fillRect(cx + hw + 2, y - postH * 0.5, postW, postH);
  }

  const dashCycle = 30;
  const dashOffset = -positiveMod(monotonicForward * 0.28, dashCycle);
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 14]);
  ctx.lineDashOffset = dashOffset;
  ctx.beginPath();
  for (let s = 0; s <= roadSlices; s++) {
    const d = s / roadSlices;
    const y = horizonY + Math.pow(d, 1.35) * roadHeight;
    const x = getRoadCenterAtDepth(d);
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  const fx = Math.cos(carPhysics.angle);
  const fy = Math.sin(carPhysics.angle);
  const rx = -fy;
  const ry = fx;

  const projectAlignedOnRoad = (wx: number, wy: number, laneFactor: number) => {
    const dx = wx - carPhysics.x;
    const dy = wy - carPhysics.y;
    const dist = Math.hypot(dx, dy);
    const relAngle = normalizeAngle(Math.atan2(dy, dx) - carPhysics.angle);

    if (dist < 12 || dist > maxViewDist || Math.abs(relAngle) > 1.35) {
      return null;
    }

    const depth = Math.max(0, Math.min(1, 1 - dist / maxViewDist));
    const perspectiveY = Math.pow(depth, 1.55);
    const screenY = horizonY + perspectiveY * (roadHeight - 40);
    const scale = 0.22 + perspectiveY * 1.15;

    const roadCenterX = getRoadCenterAtDepth(depth);
    const roadHalfWidth = getRoadHalfWidthAtDepth(depth);
    const clampedLane = Math.max(-0.78, Math.min(0.78, laneFactor));
    const screenX = roadCenterX + clampedLane * roadHalfWidth;

    return { screenX, screenY, scale, dist, roadCenterX, roadHalfWidth };
  };

  const projectAhead = (wx: number, wy: number, laneFactor = 0): AheadOnRoadPoint | null => {
    const dx = wx - carPhysics.x;
    const dy = wy - carPhysics.y;

    const forward = dx * fx + dy * fy;
    const lateral = dx * rx + dy * ry;

    if (forward < 12 || forward > maxViewDist) {
      return null;
    }

    const depth = Math.max(0.05, Math.min(0.96, 1 - forward / maxViewDist));
    const perspectiveY = Math.pow(depth, 1.55);

    const hoodClearanceY = Math.max(horizonY + 24, h - Math.min(130, h * 0.24));
    const rawScreenY = horizonY + perspectiveY * (roadHeight - 40);
    const screenY = Math.min(rawScreenY, hoodClearanceY);

    const scale = 0.22 + perspectiveY * 1.15;

    const roadCenterX = getRoadCenterAtDepth(depth);
    const halfWidth = getRoadHalfWidthAtDepth(depth);

    const worldLane = lateral / 240;
    const carVisualLane = carLane * Math.pow(depth, 0.85);
    const finalLane = Math.max(-0.78, Math.min(0.78, carVisualLane + worldLane + laneFactor));

    return {
      screenX: roadCenterX + finalLane * halfWidth,
      screenY,
      scale,
      forward,
    };
  };

  for (let i = 0; i < extendedCheckpoints.length; i++) {
    const cp = extendedCheckpoints[i];
    if (!cp || cp.passed) continue;
    const p = projectAlignedOnRoad(cp.x, cp.y, 0);
    if (!p) continue;

    const isActiveTarget = i === nextCheckpointIndex;

    ctx.save();
    ctx.strokeStyle = isActiveTarget ? '#38bdf8' : 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = Math.max(2, (isActiveTarget ? 4.5 : 3) * p.scale);
    ctx.beginPath();
    ctx.arc(p.screenX, p.screenY - 24 * p.scale, 26 * p.scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isActiveTarget ? 'rgba(56, 189, 248, 0.22)' : 'rgba(56, 189, 248, 0.1)';
    ctx.fill();
    ctx.restore();
  }

  const passedCount = extendedCheckpoints.filter((cp) => cp.passed).length;
  const reachedCheckpointGoal = passedCount >= LEVEL3_REQUIRED_CHECKPOINTS;
  const distToFinishWorld = Math.hypot(
    extendedFinishZone.x - carPhysics.x,
    extendedFinishZone.y - carPhysics.y,
  );

  if (reachedCheckpointGoal && distToFinishWorld <= FINISH_REVEAL_DISTANCE) {
    const lastCp = extendedCheckpoints[extendedCheckpoints.length - 1] ?? config.spawn;
    const fdx = extendedFinishZone.x - lastCp.x;
    const fdy = extendedFinishZone.y - lastCp.y;
    const flen = Math.hypot(fdx, fdy) || 1;
    const fux = fdx / flen;
    const fuy = fdy / flen;

    const warningMarkers = [
      { backDist: 750, label: '300m' },
      { backDist: 380, label: '150m' },
    ];

    for (const wm of warningMarkers) {
      if (flen <= wm.backDist + 40) continue;
      const wx = extendedFinishZone.x - fux * wm.backDist;
      const wy = extendedFinishZone.y - fuy * wm.backDist;
      const projWarn = projectAlignedOnRoad(wx, wy, 0);
      if (!projWarn) continue;

      const signOffset = projWarn.roadHalfWidth + 28 * projWarn.scale;
      drawFinishWarningSign(
        ctx,
        projWarn.roadCenterX - signOffset,
        projWarn.screenY,
        projWarn.scale,
        wm.label,
      );
      drawFinishWarningSign(
        ctx,
        projWarn.roadCenterX + signOffset,
        projWarn.screenY,
        projWarn.scale,
        wm.label,
      );
    }

    const finishProj = projectAlignedOnRoad(extendedFinishZone.x, extendedFinishZone.y, 0);
    if (finishProj) {
      drawFinishGantry(
        ctx,
        finishProj.roadCenterX,
        finishProj.screenY,
        finishProj.roadHalfWidth,
        finishProj.scale,
      );
    }

    drawFinishApproachBanner(ctx, w, horizonY, passedCount);
  }

  const visibleObstacles = level3Obstacles
    .map((obs) => {
      const dx = obs.x - carPhysics.x;
      const dy = obs.y - carPhysics.y;
      const lateralWorld = dx * rx + dy * ry;
      const obsLaneOnRoad = carLane + lateralWorld / 240;

      const proj = projectAlignedOnRoad(obs.x, obs.y, obsLaneOnRoad);
      return proj ? { obs, proj } : null;
    })
    .filter(
      (
        item,
      ): item is {
        obs: TrackObstacle;
        proj: NonNullable<ReturnType<typeof projectAlignedOnRoad>>;
      } => item !== null,
    )
    .sort((a, b) => b.proj.dist - a.proj.dist);

  for (const { obs, proj: p } of visibleObstacles) {
    const baseWidth = obs.width || 48;
    const baseHeight = obs.height || 54;
    const ow = Math.max(12, baseWidth * 0.45 * p.scale);
    const oh = Math.max(14, baseHeight * 0.56 * p.scale);

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(p.screenX, p.screenY, ow * 0.65, oh * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(p.screenX - ow * 0.45, p.screenY);
    ctx.lineTo(p.screenX - ow * 0.18, p.screenY - oh);
    ctx.lineTo(p.screenX + ow * 0.18, p.screenY - oh);
    ctx.lineTo(p.screenX + ow * 0.45, p.screenY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.5, 2.5 * p.scale);
    ctx.beginPath();
    ctx.moveTo(p.screenX - ow * 0.28, p.screenY - oh * 0.45);
    ctx.lineTo(p.screenX + ow * 0.28, p.screenY - oh * 0.45);
    ctx.stroke();
    ctx.restore();
  }

  beforeCockpit?.({ projectAhead });

  drawHeadlightBeams(
    ctx,
    w,
    h,
    horizonY,
    tracker.smoothSteer,
    carVisualState === CAR_VISUAL_STATES.boost,
    palette.headlight,
  );

  drawCockpitAndHood(
    ctx,
    w,
    h,
    palette,
    carVisualState,
    tracker.smoothSteer,
    tracker.smoothSpeed,
    tracker.lastTime,
  );

  drawGpsMiniMap(
    ctx,
    w,
    h,
    config.spawn,
    extendedFinishZone,
    carPhysics,
    extendedCheckpoints,
    level3Obstacles,
    tracker.trail,
    palette.wheelAccent,
  );

  drawVictoryCelebrationOverlay(ctx, ctx, w, h, horizonY);
}
