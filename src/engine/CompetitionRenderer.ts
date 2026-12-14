import { CAR_VISUAL_STATES } from '../config/cars.config';
import type { CompetitionMatchConfig, CompetitionState } from '../types/competition.types';
import type { TrackCheckpoint } from '../types/testTrack.types';
import type { CarPhysicsState } from './PhysicsStep';

export interface ProjectedScreenPoint {
  x: number;
  y: number;
  scale?: number;
  angle?: number;
}

export interface RenderCompetitionParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  competition: CompetitionState;
  playerPhysics: CarPhysicsState;
  checkpoints?: TrackCheckpoint[];
  roadHalfWidth?: number;
  matchConfig?: CompetitionMatchConfig;
  /** Tempo restante da contagem regressiva (ex.: 5 a 0). Quando > 0, exibe 5-4-3-2-1 */
  countdownSeconds?: number;
  /** Escala opcional para adaptar o tamanho visual do rival à câmera/tela */
  worldScale?: number;
  /** Projeção opcional fornecida pelo renderer principal da pista */
  projectWorldToScreen?: (worldX: number, worldY: number) => ProjectedScreenPoint | null;
  /** Sprite/atlas opcional do carro rival (caso não seja passado, usa desenho vetorial) */
  rivalSpriteImage?: HTMLImageElement | HTMLCanvasElement | null;
  /** Callback opcional quando o rival toca/colide com o carro do jogador */
  onRivalTouchPlayer?: (distancePx: number) => void;
}

interface AiTrackMetrics {
  laneOffsetNorm: number;
  curveAngle: number;
  trackProgress: number;
  trackAngle: number;
}

function readOptionalNonEmptyString(obj: object | undefined, keys: string[]): string | undefined {
  if (!obj) return undefined;
  for (const key of keys) {
    if (key in obj) {
      const val = Reflect.get(obj, key);
      if (typeof val === 'string' && val.trim().length > 0) {
        return val;
      }
    }
  }
  return undefined;
}

function readOptionalNumber(obj: object | undefined, keys: string[]): number | undefined {
  if (!obj) return undefined;
  for (const key of keys) {
    if (key in obj) {
      const val = Reflect.get(obj, key);
      if (typeof val === 'number' && Number.isFinite(val)) {
        return val;
      }
    }
  }
  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function formatRaceTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

/**
 * Avalia a posição do rival na geometria da pista de forma independente do jogador.
 */
function evaluateRivalOnTrack(
  rivalX: number,
  rivalY: number,
  checkpoints: TrackCheckpoint[] | undefined,
  roadHalfWidth: number,
): AiTrackMetrics {
  if (!checkpoints || checkpoints.length < 2) {
    return {
      laneOffsetNorm: clamp(rivalX / Math.max(1, roadHalfWidth * 2), -0.35, 0.35),
      curveAngle: 0,
      trackProgress: 0.5,
      trackAngle: 0,
    };
  }

  let bestSegIdx = 0;
  let bestDistSq = Infinity;
  let bestT = 0;

  for (let i = 0; i < checkpoints.length - 1; i++) {
    const a = checkpoints[i]!;
    const b = checkpoints[i + 1]!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq < 0.0001) continue;

    const t = clamp(((rivalX - a.x) * abx + (rivalY - a.y) * aby) / abLenSq, 0, 1);
    const projX = a.x + abx * t;
    const projY = a.y + aby * t;
    const dSq = (rivalX - projX) ** 2 + (rivalY - projY) ** 2;

    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSegIdx = i;
      bestT = t;
    }
  }

  const segA = checkpoints[bestSegIdx]!;
  const segB = checkpoints[bestSegIdx + 1]!;
  const trackCenterX = lerp(segA.x, segB.x, bestT);
  const trackCenterY = lerp(segA.y, segB.y, bestT);

  const segAngle = Math.atan2(segB.y - segA.y, segB.x - segA.x);
  const normalX = -Math.sin(segAngle);
  const normalY = Math.cos(segAngle);

  const signedLateralPx = (rivalX - trackCenterX) * normalX + (rivalY - trackCenterY) * normalY;
  const laneOffsetNorm = clamp(signedLateralPx / Math.max(24, roadHalfWidth), -0.35, 0.35);

  const nextSeg = checkpoints[Math.min(checkpoints.length - 1, bestSegIdx + 2)] ?? segB;
  const nextAngle = Math.atan2(nextSeg.y - segB.y, nextSeg.x - segB.x);
  const curveAngle = clamp(normalizeAngle(nextAngle - segAngle), -0.45, 0.45);

  const totalSegments = Math.max(1, checkpoints.length - 1);
  const trackProgress = clamp((bestSegIdx + bestT) / totalSegments, 0, 1);

  return {
    laneOffsetNorm,
    curveAngle,
    trackProgress,
    trackAngle: segAngle,
  };
}

function drawRivalCarShape(
  ctx: CanvasRenderingContext2D,
  scale: number,
  bodyColor: string,
  accentColor: string,
  isColliding: boolean,
): void {
  const carW = 68 * scale;
  const carH = 94 * scale;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, carH * 0.14, carW * 0.55, carH * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  const wheelW = 10 * scale;
  const wheelH = 20 * scale;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-carW * 0.54, -carH * 0.28, wheelW, wheelH);
  ctx.fillRect(carW * 0.54 - wheelW, -carH * 0.28, wheelW, wheelH);
  ctx.fillRect(-carW * 0.54, carH * 0.12, wheelW, wheelH);
  ctx.fillRect(carW * 0.54 - wheelW, carH * 0.12, wheelW, wheelH);

  ctx.fillStyle = isColliding ? '#f97316' : bodyColor;
  ctx.strokeStyle = isColliding ? '#fef08a' : '#f8fafc';
  ctx.lineWidth = Math.max(2, 2.4 * scale);

  ctx.beginPath();
  ctx.moveTo(-carW * 0.35, -carH * 0.45);
  ctx.quadraticCurveTo(0, -carH * 0.54, carW * 0.35, -carH * 0.45);
  ctx.lineTo(carW * 0.48, -carH * 0.12);
  ctx.lineTo(carW * 0.48, carH * 0.32);
  ctx.quadraticCurveTo(0, carH * 0.48, -carW * 0.48, carH * 0.32);
  ctx.lineTo(-carW * 0.48, -carH * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.fillRect(-carW * 0.11, -carH * 0.38, carW * 0.22, carH * 0.7);

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(-carW * 0.31, -carH * 0.14);
  ctx.lineTo(carW * 0.31, -carH * 0.14);
  ctx.lineTo(carW * 0.25, -carH * 0.01);
  ctx.lineTo(-carW * 0.25, -carH * 0.01);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = isColliding ? '#f97316' : bodyColor;
  ctx.fillRect(-carW * 0.27, -carH * 0.01, carW * 0.54, carH * 0.24);

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(-carW * 0.25, carH * 0.23);
  ctx.lineTo(carW * 0.25, carH * 0.23);
  ctx.lineTo(carW * 0.31, carH * 0.33);
  ctx.lineTo(-carW * 0.31, carH * 0.33);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.fillRect(-carW * 0.33, -carH * 0.43, 11 * scale, 6 * scale);
  ctx.fillRect(carW * 0.33 - 11 * scale, -carH * 0.43, 11 * scale, 6 * scale);

  ctx.fillStyle = '#fb7185';
  ctx.fillRect(-carW * 0.37, carH * 0.35, 12 * scale, 6 * scale);
  ctx.fillRect(carW * 0.37 - 12 * scale, carH * 0.35, 12 * scale, 6 * scale);
}

function drawRivalSpriteIfAvailable(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLImageElement | HTMLCanvasElement | null | undefined,
  scale: number,
  visualState: CompetitionState['rival']['visualState'],
  matchConfig: CompetitionMatchConfig | undefined,
  bodyColor: string,
  accentColor: string,
  isColliding: boolean,
): boolean {
  if (!sprite) return false;

  const spriteW = 'width' in sprite ? sprite.width : 0;
  const spriteH = 'height' in sprite ? sprite.height : 0;
  if (spriteW <= 0 || spriteH <= 0) return false;

  const cols =
    readOptionalNumber(matchConfig?.rivalCarDef, ['cols', 'atlasCols', 'framesPerRow']) ?? 1;
  const rows =
    readOptionalNumber(matchConfig?.rivalCarDef, ['rows', 'atlasRows', 'totalRows']) ?? 1;
  const rowIndex =
    readOptionalNumber(matchConfig?.rivalCarDef, ['rowIndex', 'atlasRow', 'row']) ?? 1;

  const safeCols = Math.max(1, cols);
  const safeRows = Math.max(1, rows);
  const safeRow = clamp(rowIndex, 0, safeRows - 1);

  const states = Object.values(CAR_VISUAL_STATES);
  const stateIdx = Math.max(0, states.indexOf(visualState));
  const colIndex = safeCols > 1 ? stateIdx % safeCols : 0;

  const frameW = spriteW / safeCols;
  const frameH = spriteH / safeRows;
  const drawW = 72 * scale;
  const drawH = 98 * scale;

  ctx.drawImage(
    sprite,
    colIndex * frameW,
    safeRow * frameH,
    frameW,
    frameH,
    -drawW * 0.5,
    -drawH * 0.5,
    drawW,
    drawH,
  );

  if (isColliding) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = Math.max(2, 2.5 * scale);
    ctx.strokeRect(-drawW * 0.5, -drawH * 0.5, drawW, drawH);
  }

  void bodyColor;
  void accentColor;
  return true;
}

export function renderCompetitionOverlay(params: RenderCompetitionParams): void {
  const {
    ctx,
    width,
    height,
    competition,
    playerPhysics,
    checkpoints,
    roadHalfWidth = 68,
    matchConfig,
    countdownSeconds = 0,
    worldScale = 1,
    rivalSpriteImage,
    onRivalTouchPlayer,
  } = params;

  const { rival, playerStanding, phase, winner, elapsedSeconds } = competition;

  const secondRowIndex =
    readOptionalNumber(matchConfig?.rivalCarDef, ['rowIndex', 'atlasRow', 'row']) ?? 1;
  const fallbackSecondRowColor = secondRowIndex >= 1 ? '#38bdf8' : '#a855f7';
  const rivalColor =
    readOptionalNonEmptyString(matchConfig?.rivalCarDef, [
      'rivalColor',
      'secondaryColor',
      'accentColor',
      'color',
    ]) ?? fallbackSecondRowColor;

  const rivalLabel =
    readOptionalNonEmptyString(matchConfig?.rivalCarDef, ['name', 'label', 'id']) ??
    'RIVAL (2ª FILA)';

  const isCountingDown = countdownSeconds > 0;
  const countdownDigit = Math.max(1, Math.min(5, Math.ceil(countdownSeconds)));

  const dx = rival.x - playerPhysics.x;
  const dy = rival.y - playerPhysics.y;
  const distancePx = Math.hypot(dx, dy);

  const touchThresholdPx = 48;
  const isTouchingPlayer = !isCountingDown && distancePx <= touchThresholdPx;
  if (isTouchingPlayer) {
    onRivalTouchPlayer?.(distancePx);
  }

  // Avaliação geométrica da pista e da IA independente do carro do jogador
  const aiTrack = evaluateRivalOnTrack(rival.x, rival.y, checkpoints, roadHalfWidth);

  let screenX: number;
  let screenY: number;
  let visualScale: number;
  let turnAngle: number;

  // Faixa vertical onde a pista é visível (abaixo do horizonte e acima do capô)
  const horizonY = height * 0.49;
  const hoodTopY = height * 0.76;

  if (isCountingDown) {
    const startingDepth = 0.55;
    screenY = lerp(horizonY + 8, hoodTopY - 24, startingDepth);
    const roadHalfScreenWidth = lerp(24, width * 0.22, startingDepth);
    const roadCenterX = width * 0.5;
    screenX = clamp(
      roadCenterX + roadHalfScreenWidth * 0.25,
      roadCenterX - roadHalfScreenWidth * 0.72,
      roadCenterX + roadHalfScreenWidth * 0.72,
    );
    visualScale = Math.max(0.62, lerp(0.62, 0.96, startingDepth) * worldScale);
    turnAngle = clamp(-aiTrack.curveAngle * 0.25, -0.18, 0.18);
  } else {
    // Profundidade própria do rival ao longo da pista (independente do jogador)
    const rivalHeadingWave = Math.sin(rival.angle) * 0.5 + 0.5;
    const depth = clamp(0.25 + aiTrack.trackProgress * 0.25 + rivalHeadingWave * 0.12, 0.22, 0.62);

    screenY = clamp(lerp(horizonY + 6, hoodTopY - 22, depth), horizonY + 6, hoodTopY - 22);

    // Estimativa da largura do asfalto na altura screenY e deslocamento suave na curva
    const roadHalfScreenWidth = lerp(22, width * 0.24, depth);
    const curveCenterOffset = -Math.sin(aiTrack.curveAngle) * roadHalfScreenWidth * 0.25;
    const roadCenterX = width * 0.5 + curveCenterOffset;

    // Mantém o rival sempre dentro da faixa do asfalto (nunca no gramado)
    const maxSafeLaneOffset = roadHalfScreenWidth * 0.65;
    const desiredLaneX = aiTrack.laneOffsetNorm * roadHalfScreenWidth * 0.65;
    screenX = clamp(
      roadCenterX + desiredLaneX,
      roadCenterX - maxSafeLaneOffset,
      roadCenterX + maxSafeLaneOffset,
    );

    visualScale = Math.max(0.55, lerp(0.55, 0.98, depth) * worldScale);

    // Inclinação acompanhando a curva do asfalto
    turnAngle = clamp(-aiTrack.curveAngle * 0.35 + aiTrack.laneOffsetNorm * 0.12, -0.24, 0.24);
  }

  ctx.save();
  ctx.translate(screenX, screenY);

  ctx.save();
  ctx.rotate(turnAngle);
  const drewSprite = drawRivalSpriteIfAvailable(
    ctx,
    rivalSpriteImage,
    visualScale,
    rival.visualState,
    matchConfig,
    rivalColor,
    '#e0f2fe',
    isTouchingPlayer,
  );
  if (!drewSprite) {
    drawRivalCarShape(ctx, visualScale, rivalColor, '#e0f2fe', isTouchingPlayer);
  }
  ctx.restore();

  const fontSize = Math.max(11, Math.round(12 * clamp(visualScale, 0.85, 1.1)));
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  const labelW = ctx.measureText(rivalLabel).width + 14;
  const labelY = -56 * visualScale;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(-labelW * 0.5, labelY - 13 * visualScale, labelW, 18 * visualScale);

  ctx.fillStyle = isTouchingPlayer ? '#fde047' : '#7dd3fc';
  ctx.fillText(isTouchingPlayer ? `${rivalLabel} • COLISÃO!` : rivalLabel, 0, labelY);

  ctx.restore();

  // Contagem regressiva 5 - 4 - 3 - 2 - 1 na largada
  if (isCountingDown) {
    ctx.save();
    const boxW = 148;
    const boxH = 88;
    const boxX = (width - boxW) * 0.5;
    const boxY = Math.max(24, height * 0.14);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText(String(countdownDigit), width * 0.5, boxY + 58);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('LARGADA EM...', width * 0.5, boxY + 78);
    ctx.restore();
  }

  // HUD superior esquerdo
  ctx.save();
  const hudX = 16;
  const hudY = 16;
  const hudW = 204;
  const hudH = 74;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.strokeStyle = playerStanding === 1 ? 'rgba(34, 197, 94, 0.7)' : 'rgba(248, 113, 113, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(hudX, hudY, hudW, hudH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = playerStanding === 1 ? '#4ade80' : '#f87171';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`${playerStanding}º LUGAR`, hudX + 12, hudY + 27);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '12px sans-serif';
  const diffMeters = Math.max(0, Math.round(distancePx / 10));
  const statusLine =
    playerStanding === 1 ? `Rival atrás: ~${diffMeters}m` : `Rival à frente: ~${diffMeters}m`;
  ctx.fillText(statusLine, hudX + 12, hudY + 47);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px monospace';
  ctx.fillText(`TEMPO ${formatRaceTime(elapsedSeconds)}`, hudX + 12, hudY + 65);

  if (phase === 'finished') {
    const bannerW = Math.min(340, width - 32);
    const bannerH = 88;
    const bannerX = (width - bannerW) * 0.5;
    const bannerY = Math.max(24, height * 0.22);

    const playerWon = winner === 'player';

    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = playerWon ? '#22c55e' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bannerX, bannerY, bannerW, bannerH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = playerWon ? '#4ade80' : '#f87171';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(playerWon ? 'VITÓRIA NO DUELO!' : 'RIVAL VENCEU!', width * 0.5, bannerY + 36);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '14px sans-serif';
    ctx.fillText(`Tempo total: ${formatRaceTime(elapsedSeconds)}`, width * 0.5, bannerY + 64);
  }

  ctx.restore();
}
