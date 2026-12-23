<template>
  <q-page class="track-page bg-grey-9 text-white">
    <div class="track-container q-mx-auto">
      <div class="row items-start justify-between q-col-gutter-sm section-gap">
        <div class="col-12 col-sm">
          <div class="track-title text-weight-bold text-amber-4">
            Test Cars Evolution — {{ activeTrackConfig.title }}
          </div>
          <div class="track-subtitle text-grey-4">
            Level {{ currentLevel }} (Driver Test):
            <template v-if="currentLevel === 3">
              night environment with headlights: hit 10 checkpoints and cross the finish line within
            </template>
            <template v-else-if="currentLevel === 2">
              hit at least 9 checkpoints and cross the finish line within
            </template>
            <template v-else>
              pass through all checkpoints and cross the finish line within
            </template>
            {{ (activeTrackConfig.targetTimeMs / 1000).toFixed(0) }}s (max.
            {{ activeTrackConfig.maxCollisions }} collisions).
          </div>
        </div>

        <div
          v-if="stageProgress.bestTimeMs !== null"
          class="col-12 col-sm-auto row items-center record-badge-col"
        >
          <q-badge color="amber-9" text-color="amber-2" class="record-badge">
            Best: {{ (stageProgress.bestTimeMs / 1000).toFixed(1) }}s
          </q-badge>
        </div>
      </div>

      <div class="section-gap">
        <CarSelectorBar
          :selected-car-id="selectedCarId"
          :disabled="testTrack.status.value === 'running' || gamePix.isShowingAd.value"
          @select="handleSelectCar"
        />
      </div>

      <div class="section-gap">
        <TestTrackHud
          :level="currentLevel"
          :status="testTrack.status.value"
          :is-victory="isLevel3Victory"
          :elapsed-time-ms="testTrack.elapsedTimeMs.value"
          :target-time-ms="activeTrackConfig.targetTimeMs"
          :collisions="testTrack.collisions.value"
          :max-collisions="activeTrackConfig.maxCollisions"
          :checkpoints-completed="testTrack.checkpointsCompleted.value"
          :checkpoints-total="hudCheckpointsTotal"
          :muted="soundFX.muted.value"
          @start="handleStartTest"
          @restart="handleRestartTest"
          @restart-from-level-1="handleRestartFullGame"
          @toggle-mute="soundFX.toggleMute"
        />
      </div>

      <transition name="q-transition--fade">
        <q-banner
          v-if="isLevel3Victory"
          rounded
          class="bg-dark section-gap result-banner result-banner--victory"
        >
          <template #avatar>
            <q-icon name="emoji_events" color="amber-4" class="banner-icon" />
          </template>

          <div class="row items-center justify-between q-col-gutter-sm">
            <div class="col-12">
              <div class="text-subtitle2 text-weight-bold text-positive">
                Level 3 Completed — Victory Celebration!
              </div>
              <div class="text-caption text-grey-3">
                Time:
                <strong>
                  {{ ((testTrack.lastResult.value?.elapsedTimeMs ?? 0) / 1000).toFixed(1) }}s
                </strong>
                · Collisions: <strong>{{ testTrack.lastResult.value?.collisions ?? 0 }}</strong> ·
                Checkpoints:
                <strong>
                  {{ testTrack.lastResult.value?.checkpointsCompleted ?? 0 }}/{{
                    testTrack.lastResult.value?.checkpointsTotal ?? 10
                  }}
                </strong>
              </div>
            </div>
          </div>
        </q-banner>

        <q-banner
          v-else-if="isLevel3Failed"
          rounded
          class="bg-dark section-gap result-banner result-banner--failed"
        >
          <template #avatar>
            <q-icon name="warning_amber" color="red-4" class="banner-icon" />
          </template>

          <div class="row items-center justify-between q-col-gutter-sm">
            <div class="col-12 col-sm">
              <div class="text-subtitle2 text-weight-bold text-negative">
                Level 3 not completed — Try again!
              </div>
              <div class="text-caption text-grey-3">
                Time:
                <strong>
                  {{ ((testTrack.lastResult.value?.elapsedTimeMs ?? 0) / 1000).toFixed(1) }}s
                </strong>
                · Collisions: <strong>{{ testTrack.lastResult.value?.collisions ?? 0 }}</strong> ·
                Checkpoints:
                <strong>
                  {{ testTrack.lastResult.value?.checkpointsCompleted ?? 0 }}/{{
                    testTrack.lastResult.value?.checkpointsTotal ?? 10
                  }}
                </strong>
              </div>
            </div>

            <div class="col-12 col-sm-auto">
              <q-btn
                dense
                color="amber-5"
                text-color="dark"
                label="Try Again"
                class="action-btn retry-btn q-px-sm"
                :disable="gamePix.isShowingAd.value"
                @click="handleRestartTest"
              />
            </div>
          </div>
        </q-banner>
      </transition>

      <q-card flat bordered class="stage-card bg-black overflow-hidden">
        <q-banner v-if="loadError" class="bg-negative text-white">
          {{ loadError }}
        </q-banner>

        <div v-else class="canvas-wrapper relative-position flex flex-center">
          <canvas ref="canvasRef" width="960" height="540" class="track-canvas" />

          <q-inner-loading :showing="loadingAtlases">
            <q-spinner-gears size="48px" color="amber-5" />
          </q-inner-loading>
        </div>

        <div class="touch-controls-wrapper">
          <TouchControls @input-change="handleTouchInput" />
        </div>
      </q-card>

      <TestTrackResultModal
        v-if="currentLevel !== 3"
        v-model="resultModalOpen"
        :result="testTrack.lastResult.value"
        @retry="handleRestartTest"
        @go-to-race="handleGoToNextLevel"
        @back-to-garage="handleBackToGarage"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import CarSelectorBar from '../components/CarSelectorBar.vue';
import TestTrackHud from '../components/TestTrackHud.vue';
import TestTrackResultModal from '../components/TestTrackResultModal.vue';
import TouchControls from '../components/TouchControls.vue';
import { useGamePix } from '../composables/useGamePix';
import { useGameStorage } from '../composables/useGameStorage';
import { useSoundFX } from '../composables/useSoundFX';
import { useTestTrack, type TrackLevel } from '../composables/useTestTrack';
import { CARS_CONFIG } from '../config/cars.config';
import { TEST_TRACK_CONFIG, TEST_TRACK_LEVELS } from '../config/testTrack.config';
import { loadGameAtlases, type LoadedAtlases } from '../engine/AtlasLoader';
import { triggerLevel3VictoryCelebration } from '../engine/CanvasRendererLevel3';
import type { DrivingInput } from '../engine/PhysicsStep';
import { TestTrackLoop } from '../engine/TestTrackLoop';
import type { CarId } from '../types/car.types';
import type { TestTrackConfig } from '../types/testTrack.types';

type LevelNumber = TrackLevel;

const KEY_TO_INPUT: Record<string, keyof DrivingInput> = {
  arrowup: 'accelerate',
  w: 'accelerate',
  arrowdown: 'brake',
  s: 'brake',
  arrowleft: 'turnLeft',
  a: 'turnLeft',
  arrowright: 'turnRight',
  d: 'turnRight',
  shift: 'boost',
  ' ': 'boost',
};

const allCars = Object.values(CARS_CONFIG);

function getDefaultPlayerCarId(): CarId {
  const firstCar = allCars[0];
  if (!firstCar) {
    throw new Error('CARS_CONFIG has no configured cars.');
  }
  return firstCar.id;
}

function getTrackConfigForLevel(lvl: LevelNumber): TestTrackConfig {
  const levelsMap = TEST_TRACK_LEVELS as Partial<Record<LevelNumber, TestTrackConfig>>;
  const baseConfig = levelsMap[1] ?? TEST_TRACK_CONFIG;
  const chosen = levelsMap[lvl] ?? baseConfig;

  if (lvl === 3 && !levelsMap[3]) {
    return {
      ...chosen,
      id: chosen.id.includes('level-3') ? chosen.id : `${chosen.id}-level-3`,
      title: chosen.title.includes('Level 3') ? chosen.title : 'Level 3: Night Technical Circuit',
    };
  }

  return chosen;
}

const currentLevel = ref<LevelNumber>(1);
const activeTrackConfig = computed(() => getTrackConfigForLevel(currentLevel.value));
const isLevel2 = computed(() => currentLevel.value === 2);

const canvasRef = ref<HTMLCanvasElement | null>(null);
const selectedCarId = ref<CarId>(getDefaultPlayerCarId());
const loadingAtlases = ref(true);
const loadError = ref<string | null>(null);
const resultModalOpen = ref(false);
const atlasesRef = ref<LoadedAtlases | null>(null);

let loopInstance: TestTrackLoop | null = null;
let level3CelebrationTriggered = false;
let happyMomentSentForRun = false;
let isUnmounted = false;
let isTransitioningLevel = false;

const { getStageProgress } = useGameStorage();
const soundFX = useSoundFX();
const testTrack = useTestTrack(activeTrackConfig.value, isLevel2.value);

const hudCheckpointsTotal = computed(() => {
  if (currentLevel.value === 3) return 10;
  if (currentLevel.value === 2) return 9;
  return testTrack.checkpointsTotal.value;
});

const selectedCarDef = computed(() => CARS_CONFIG[selectedCarId.value] ?? allCars[0]!);
const stageProgress = computed(() => getStageProgress(activeTrackConfig.value.id));

const drivingInput = reactive<DrivingInput>({
  accelerate: false,
  brake: false,
  turnLeft: false,
  turnRight: false,
  boost: false,
});

function canInteractWithTrack(): boolean {
  return !isUnmounted && !isTransitioningLevel && !gamePix.isShowingAd.value;
}

function canRunTrackLoop(): boolean {
  return canInteractWithTrack() && !document.hidden;
}

function resetDrivingInput(): void {
  drivingInput.accelerate = false;
  drivingInput.brake = false;
  drivingInput.turnLeft = false;
  drivingInput.turnRight = false;
  drivingInput.boost = false;
}

function prepareRunReset(resetSdkSession: boolean): void {
  level3CelebrationTriggered = false;
  happyMomentSentForRun = false;
  resultModalOpen.value = false;
  resetDrivingInput();
  soundFX.stopEngineSound();
  if (resetSdkSession) {
    gamePix.resetSession();
  }
  loopInstance?.resetCar();
}

function pauseGameplayForAd(): void {
  resetDrivingInput();
  soundFX.suspendForAd();
  loopInstance?.stop();
}

function resumeGameplayAfterAd(): void {
  if (!canRunTrackLoop() || !loopInstance) return;
  soundFX.resumeAfterAd();
  loopInstance.start();
}

const gamePix = useGamePix({
  onPauseForAd: pauseGameplayForAd,
  onResumeAfterAd: resumeGameplayAfterAd,
  onAdMute: (muted) => {
    soundFX.setAdMuted(muted);
  },
  interstitialCooldownMs: 45_000,
});

async function showLevelStartAdIfAllowed(): Promise<void> {
  if (gamePix.isShowingAd.value) return;
  try {
    await gamePix.showInterstitial();
  } catch {
    // Fallback silencioso fora do portal
  }
}

function startLevel3VictoryCelebrationFlow(): void {
  const canvas = canvasRef.value;
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;

  level3CelebrationTriggered = true;
  triggerLevel3VictoryCelebration(ctx, canvas.width, canvas.height);
}

function syncTrackLevel(lvl: LevelNumber): void {
  testTrack.setTrackLevel(lvl, activeTrackConfig.value);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function handleKeyChange(e: KeyboardEvent, pressed: boolean): void {
  if (!canInteractWithTrack() || isEditableTarget(e.target)) return;

  const inputKey = KEY_TO_INPUT[e.key.toLowerCase()];
  if (!inputKey) return;

  drivingInput[inputKey] = pressed;
  if (testTrack.status.value === 'running') {
    e.preventDefault();
  }
}

const onKeyDown = (e: KeyboardEvent) => handleKeyChange(e, true);
const onKeyUp = (e: KeyboardEvent) => handleKeyChange(e, false);
const onWindowBlur = () => resetDrivingInput();

const onVisibilityChange = (): void => {
  if (document.hidden) {
    resetDrivingInput();
    soundFX.stopEngineSound();
    gamePix.setGameplayActive(false);
    loopInstance?.stop();
    return;
  }

  if (!canInteractWithTrack()) return;
  loopInstance?.start();
  if (testTrack.status.value === 'running') {
    gamePix.setGameplayActive(true);
  }
};

function handleTouchInput(patch: Partial<DrivingInput>): void {
  if (!canInteractWithTrack()) return;
  Object.assign(drivingInput, patch);
}

function getResultScore(): number {
  const res = testTrack.lastResult.value as { score?: number } | null;
  return res?.score ?? 0;
}

function applyFinishCheckpointFloor(): void {
  if (currentLevel.value === 2 && testTrack.checkpointsCompleted.value < 9) {
    testTrack.setLevel2CheckpointProgress(9);
  } else if (currentLevel.value === 3 && testTrack.checkpointsCompleted.value < 10) {
    testTrack.setLevel3CheckpointProgress(10);
  }
}

function mountTrackLoop(): void {
  const canvas = canvasRef.value;
  const atlases = atlasesRef.value;
  if (!canvas || !atlases || isUnmounted) return;

  loopInstance?.stop();
  loopInstance = null;

  const loop = new TestTrackLoop(canvas, atlases, activeTrackConfig.value, {
    getStatus: () => testTrack.status.value,
    getInput: () => drivingInput,
    getCarDef: () => selectedCarDef.value,
    getCheckpoints: () => testTrack.checkpoints.value,
    getObstacles: () => testTrack.obstacles.value,
    getLevel: () => currentLevel.value,
    onTickTimer: (deltaMs) => {
      if (!canRunTrackLoop() || testTrack.status.value !== 'running') return;
      testTrack.tickTimer(deltaMs, selectedCarId.value);
      gamePix.syncProgress(currentLevel.value, getResultScore());
      openResultIfFinished();
    },
    onCheckpointPass: (x, y) => {
      testTrack.checkCheckpointProgress(x, y);
    },
    onExtendedCheckpointCount: (passedCount) => {
      if (currentLevel.value === 2 || currentLevel.value === 3) {
        testTrack.setExtendedCheckpointProgress(passedCount);
      }
    },
    onCollision: (obstacleId) => {
      testTrack.registerCollision(obstacleId, selectedCarId.value);
      openResultIfFinished();
    },
    onExtendedFinish: (payload) => {
      applyFinishCheckpointFloor();
      testTrack.checkFinishLine(
        payload.x,
        payload.y,
        selectedCarId.value,
        payload.finishZone,
        true,
      );
      openResultIfFinished();
    },
    onCheckFinish: (x, y) => {
      applyFinishCheckpointFloor();
      const forceExtended = currentLevel.value === 2 || currentLevel.value === 3;
      testTrack.checkFinishLine(x, y, selectedCarId.value, undefined, forceExtended);
      openResultIfFinished();
    },
    onBoostStart: () => soundFX.playBoost(),
    onDriftStart: () => soundFX.playDrift(),
    onEngineTelemetry: (telemetry) => soundFX.updateEngineSound(telemetry),
  });

  loopInstance = loop;
  if (canRunTrackLoop()) {
    loop.start();
  }
}

async function applyLevel(level: LevelNumber, showAdBeforeStart = true): Promise<void> {
  if (!canInteractWithTrack()) return;
  isTransitioningLevel = true;

  try {
    currentLevel.value = level;
    syncTrackLevel(level);
    prepareRunReset(true);
    testTrack.resetTrackState(activeTrackConfig.value);
    mountTrackLoop();

    if (showAdBeforeStart) {
      await showLevelStartAdIfAllowed();
    }
  } finally {
    isTransitioningLevel = false;
    if (canRunTrackLoop()) {
      loopInstance?.start();
    }
  }
}

async function handleRestartFullGame(): Promise<void> {
  if (gamePix.isShowingAd.value) return;
  await applyLevel(1, true);
}

function handleStartTest(): void {
  if (!canInteractWithTrack()) return;

  syncTrackLevel(currentLevel.value);
  prepareRunReset(true);
  testTrack.startTestTrack(activeTrackConfig.value);
  gamePix.setGameplayActive(true);
}

function handleRestartTest(): void {
  handleStartTest();
}

function handleSelectCar(carId: CarId): void {
  if (testTrack.status.value === 'running' || gamePix.isShowingAd.value) return;
  selectedCarId.value = carId;
  prepareRunReset(false);
  testTrack.resetTrackState(activeTrackConfig.value);
}

async function handleGoToNextLevel(): Promise<void> {
  if (gamePix.isShowingAd.value) return;
  const nextLevel: LevelNumber = currentLevel.value === 1 ? 2 : currentLevel.value === 2 ? 3 : 1;
  await applyLevel(nextLevel, true);
}

function handleBackToGarage(): void {
  prepareRunReset(false);
  gamePix.setGameplayActive(false);
  testTrack.resetTrackState(activeTrackConfig.value);
}

function openResultIfFinished(): void {
  const status = testTrack.status.value;
  if ((status !== 'passed' && status !== 'failed') || !testTrack.lastResult.value) return;

  resetDrivingInput();
  soundFX.stopEngineSound();
  gamePix.setGameplayActive(false);
  gamePix.syncProgress(currentLevel.value, getResultScore());

  if (status === 'passed' && !happyMomentSentForRun) {
    happyMomentSentForRun = true;
    gamePix.happyMoment('level_complete');
  }

  if (currentLevel.value === 3) {
    resultModalOpen.value = false;
    if (status === 'passed' && !level3CelebrationTriggered) {
      startLevel3VictoryCelebrationFlow();
    }
    return;
  }

  resultModalOpen.value = true;
}

watch([() => testTrack.status.value, () => testTrack.lastResult.value], ([status, res]) => {
  if (currentLevel.value !== 3 && (status === 'passed' || status === 'failed') && res) {
    resultModalOpen.value = true;
  }
});

watch(
  () => allCars.length,
  (len) => {
    if (len === 0) {
      loadError.value = 'CARS_CONFIG has no configured cars.';
    }
  },
  { immediate: true },
);

const isLevel3Victory = computed(() => {
  if (currentLevel.value !== 3 || testTrack.status.value !== 'passed') return false;
  const res = testTrack.lastResult.value;
  if (!res || res.passed !== true) return false;
  const total = res.checkpointsTotal || 10;
  return res.checkpointsCompleted >= total;
});

const isLevel3Failed = computed(() => {
  return (
    currentLevel.value === 3 &&
    testTrack.status.value === 'failed' &&
    Boolean(testTrack.lastResult.value)
  );
});

watch(currentLevel, (lvl) => {
  syncTrackLevel(lvl);
  if (lvl === 3) {
    resultModalOpen.value = false;
  }
});

onMounted(async () => {
  syncTrackLevel(currentLevel.value);
  testTrack.resetTrackState(activeTrackConfig.value);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);

  try {
    const atlases = await loadGameAtlases('./images/AtlasCarros.png', './images/AtlasPistas.png');
    if (isUnmounted) return;
    atlasesRef.value = atlases;
    mountTrackLoop();
    gamePix.init(100);
  } catch (err) {
    if (!isUnmounted) {
      loadError.value = err instanceof Error ? err.message : 'Failed to load game atlases.';
      gamePix.init(0);
    }
  } finally {
    if (!isUnmounted) {
      loadingAtlases.value = false;
    }
  }
});

onBeforeUnmount(() => {
  isUnmounted = true;
  level3CelebrationTriggered = false;
  resetDrivingInput();
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('blur', onWindowBlur);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  loopInstance?.stop();
  loopInstance = null;
  soundFX.stopEngineSound();
  soundFX.dispose();
  gamePix.dispose();
});
</script>

<style scoped>
.track-page {
  height: 100%;
  max-height: 100dvh;
  padding: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.track-container {
  width: 100%;
  max-width: 1120px;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.section-gap {
  margin-bottom: 0;
  flex-shrink: 0;
}

.track-title {
  font-size: clamp(0.95rem, 2.2vw, 1.4rem);
  line-height: 1.2;
  word-break: break-word;
}

.track-subtitle {
  font-size: clamp(0.7rem, 1.5vw, 0.85rem);
  line-height: 1.3;
  margin-top: 2px;
}

.record-badge {
  padding: 4px 8px;
  font-size: 0.78rem;
}

.result-banner {
  padding: 6px 10px;
  flex-shrink: 0;
}

.result-banner--victory {
  border: 1px solid rgba(74, 222, 128, 0.5);
}

.result-banner--failed {
  border: 1px solid rgba(248, 113, 113, 0.5);
}

.banner-icon {
  font-size: 24px;
}

.action-btn {
  border-radius: 10px;
}

.stage-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
}

.canvas-wrapper {
  flex: 1;
  min-height: 0;
  width: 100%;
  background: #000;
  overflow: hidden;
}

.track-canvas {
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  aspect-ratio: 16 / 9;
  display: block;
  object-fit: contain;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.touch-controls-wrapper {
  flex-shrink: 0;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

@media (max-height: 460px) {
  .track-page {
    padding: 4px 6px;
  }

  .track-container {
    gap: 4px;
  }

  .track-subtitle,
  .record-badge-col {
    display: none;
  }

  .track-title {
    font-size: 0.9rem;
  }

  .stage-card {
    border-radius: 6px;
  }
}

@media (max-width: 599.98px) {
  .track-page {
    padding: 6px;
  }

  .track-container {
    gap: 6px;
  }

  .retry-btn {
    width: 100%;
  }
}
</style>
