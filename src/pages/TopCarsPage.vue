<template>
  <q-page class="bg-grey-9 text-white q-pa-md">
    <div class="q-mx-auto" style="max-width: 1120px">
      <div class="row items-center justify-between q-mb-md q-gutter-sm">
        <div>
          <div class="text-h5 text-weight-bold text-amber-4">
            Test Cars Evolution — {{ activeTrackConfig.title }}
          </div>
          <div class="text-caption text-grey-4">
            Nível {{ currentLevel }} (Teste Driver):
            <template v-if="currentLevel === 3">
              ambiente noturno com faróis: bata 10 checkpoints e cruze a chegada dentro de
            </template>
            <template v-else-if="currentLevel === 2">
              bata pelo menos 9 checkpoints e cruze a chegada dentro de
            </template>
            <template v-else> passe por todos os checkpoints e cruze a chegada dentro de </template>
            {{ (activeTrackConfig.targetTimeMs / 1000).toFixed(0) }}s (máx.
            {{ activeTrackConfig.maxCollisions }} colisões).
          </div>
        </div>

        <div class="row items-center q-gutter-sm">
          <q-badge
            v-if="stageProgress.bestTimeMs !== null"
            color="amber-9"
            text-color="amber-2"
            class="q-pa-sm"
          >
            Recorde: {{ (stageProgress.bestTimeMs / 1000).toFixed(1) }}s
          </q-badge>
        </div>
      </div>

      <div class="q-mb-md">
        <CarSelectorBar
          :selected-car-id="selectedCarId"
          :disabled="testTrack.status.value === 'running'"
          @select="handleSelectCar"
        />
      </div>

      <div class="q-mb-md">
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

      <!-- Banner de resultado do Nível 3 logo abaixo do TestTrackHud -->
      <transition name="q-transition--fade">
        <q-banner
          v-if="isLevel3Victory"
          rounded
          class="bg-dark q-mb-md q-pa-sm"
          style="border: 1px solid rgba(74, 222, 128, 0.5)"
        >
          <template #avatar>
            <q-icon name="emoji_events" color="amber-4" size="30px" />
          </template>

          <div class="row items-center justify-between q-gutter-sm">
            <div>
              <div class="text-subtitle2 text-weight-bold text-positive">
                Nível 3 Concluído — Celebração de Vitória!
              </div>
              <div class="text-caption text-grey-3">
                Tempo:
                <strong>
                  {{ ((testTrack.lastResult.value?.elapsedTimeMs ?? 0) / 1000).toFixed(1) }}s
                </strong>
                · Colisões: <strong>{{ testTrack.lastResult.value?.collisions ?? 0 }}</strong> ·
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
          class="bg-dark q-mb-md q-pa-sm"
          style="border: 1px solid rgba(248, 113, 113, 0.5)"
        >
          <template #avatar>
            <q-icon name="warning_amber" color="red-4" size="28px" />
          </template>

          <div class="row items-center justify-between q-gutter-sm">
            <div>
              <div class="text-subtitle2 text-weight-bold text-negative">
                Nível 3 não concluído — Tente novamente!
              </div>
              <div class="text-caption text-grey-3">
                Tempo:
                <strong>
                  {{ ((testTrack.lastResult.value?.elapsedTimeMs ?? 0) / 1000).toFixed(1) }}s
                </strong>
                · Colisões: <strong>{{ testTrack.lastResult.value?.collisions ?? 0 }}</strong> ·
                Checkpoints:
                <strong>
                  {{ testTrack.lastResult.value?.checkpointsCompleted ?? 0 }}/{{
                    testTrack.lastResult.value?.checkpointsTotal ?? 10
                  }}
                </strong>
              </div>
            </div>

            <q-btn
              dense
              color="amber-5"
              text-color="dark"
              label="Tentar Novamente"
              class="action-btn q-px-sm"
              @click="handleRestartTest"
            />
          </div>
        </q-banner>
      </transition>

      <q-card flat bordered class="bg-black overflow-hidden">
        <q-banner v-if="loadError" class="bg-negative text-white">
          {{ loadError }}
        </q-banner>

        <div v-else class="relative-position flex flex-center">
          <canvas
            ref="canvasRef"
            width="960"
            height="540"
            style="width: 100%; max-width: 960px; height: auto; display: block; touch-action: none"
          />

          <q-inner-loading :showing="loadingAtlases">
            <q-spinner-gears size="48px" color="amber-5" />
          </q-inner-loading>
        </div>

        <TouchControls @input-change="handleTouchInput" />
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

const allCars = Object.values(CARS_CONFIG);

function getDefaultPlayerCarId(): CarId {
  const firstCar = allCars[0];
  if (!firstCar) {
    throw new Error('CARS_CONFIG não possui carros configurados.');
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
      title: chosen.title.includes('Nível 3') ? chosen.title : 'Nível 3: Circuito Técnico Noturno',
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
let isUnmounted = false;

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

function resetDrivingInput(): void {
  drivingInput.accelerate = false;
  drivingInput.brake = false;
  drivingInput.turnLeft = false;
  drivingInput.turnRight = false;
  drivingInput.boost = false;
}

function clearVictoryEffects(): void {
  level3CelebrationTriggered = false;
}

function startLevel3VictoryCelebrationFlow(): void {
  const canvas = canvasRef.value;
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;

  clearVictoryEffects();
  level3CelebrationTriggered = true;
  triggerLevel3VictoryCelebration(ctx, canvas.width, canvas.height);
}

function syncTrackLevel(lvl: LevelNumber): void {
  testTrack.setTrackLevel(lvl);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function handleKeyChange(e: KeyboardEvent, pressed: boolean): void {
  if (isEditableTarget(e.target)) return;

  const key = e.key.toLowerCase();
  let matchedGameKey = true;

  if (key === 'arrowup' || key === 'w') {
    drivingInput.accelerate = pressed;
  } else if (key === 'arrowdown' || key === 's') {
    drivingInput.brake = pressed;
  } else if (key === 'arrowleft' || key === 'a') {
    drivingInput.turnLeft = pressed;
  } else if (key === 'arrowright' || key === 'd') {
    drivingInput.turnRight = pressed;
  } else if (key === 'shift' || key === ' ') {
    drivingInput.boost = pressed;
  } else {
    matchedGameKey = false;
  }

  if (matchedGameKey && testTrack.status.value === 'running') {
    e.preventDefault();
  }
}

const onKeyDown = (e: KeyboardEvent) => handleKeyChange(e, true);
const onKeyUp = (e: KeyboardEvent) => handleKeyChange(e, false);
const onWindowBlur = () => resetDrivingInput();

function handleTouchInput(patch: Partial<DrivingInput>): void {
  Object.assign(drivingInput, patch);
}

function mountTrackLoop(): void {
  const canvas = canvasRef.value;
  const atlases = atlasesRef.value;
  if (!canvas || !atlases || isUnmounted) return;

  loopInstance?.stop();
  loopInstance = null;

  const trackCfg = activeTrackConfig.value;
  const loop = new TestTrackLoop(canvas, atlases, trackCfg, {
    getStatus: () => testTrack.status.value,
    getInput: () => drivingInput,
    getCarDef: () => selectedCarDef.value,
    getCheckpoints: () => testTrack.checkpoints.value,
    getObstacles: () => testTrack.obstacles.value,
    getLevel: () => currentLevel.value,
    onTickTimer: (deltaMs) => {
      testTrack.tickTimer(deltaMs, selectedCarId.value);
      openResultIfFinished();
    },
    onCheckpointPass: (x, y) => {
      const prevCompleted = testTrack.checkpointsCompleted.value;
      testTrack.checkCheckpointProgress(x, y);
      if (testTrack.checkpointsCompleted.value > prevCompleted) {
        soundFX.playCheckpoint();
      }
    },
    onExtendedCheckpointCount: (passedCount) => {
      if (currentLevel.value === 2 || currentLevel.value === 3) {
        const prevCompleted = testTrack.checkpointsCompleted.value;
        testTrack.setExtendedCheckpointProgress(passedCount);
        if (passedCount > prevCompleted) {
          soundFX.playCheckpoint();
        }
      }
    },
    onCollision: (obstacleId) => {
      testTrack.registerCollision(obstacleId, selectedCarId.value);
      soundFX.playCollision();
      openResultIfFinished();
    },
    onCheckFinish: (x, y) => {
      if (currentLevel.value === 2 && testTrack.checkpointsCompleted.value < 9) {
        testTrack.setLevel2CheckpointProgress(9);
      } else if (currentLevel.value === 3 && testTrack.checkpointsCompleted.value < 10) {
        testTrack.setLevel3CheckpointProgress(10);
      }
      testTrack.checkFinishLine(x, y, selectedCarId.value);
      openResultIfFinished();
    },
    onBoostStart: () => soundFX.playBoost(),
    onDriftStart: () => soundFX.playDrift(),
    onEngineTelemetry: (telemetry) => soundFX.updateEngineSound(telemetry),
  });

  loopInstance = loop;
  loop.start();
}

function applyLevel(level: LevelNumber): void {
  clearVictoryEffects();
  resetDrivingInput();
  currentLevel.value = level;
  syncTrackLevel(level);
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  testTrack.resetTrackState();
  mountTrackLoop();
  loopInstance?.resetCar();
}

function handleRestartFullGame(): void {
  applyLevel(1);
}

function handleStartTest(): void {
  clearVictoryEffects();
  resetDrivingInput();
  syncTrackLevel(currentLevel.value);
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.startTestTrack();
}

function handleRestartTest(): void {
  handleStartTest();
}

function handleSelectCar(carId: CarId): void {
  if (testTrack.status.value === 'running') return;
  clearVictoryEffects();
  resetDrivingInput();
  selectedCarId.value = carId;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.resetTrackState();
}

function handleGoToNextLevel(): void {
  clearVictoryEffects();
  resetDrivingInput();
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  const nextLevel: LevelNumber = currentLevel.value === 1 ? 2 : currentLevel.value === 2 ? 3 : 1;
  applyLevel(nextLevel);
}

function handleBackToGarage(): void {
  clearVictoryEffects();
  resetDrivingInput();
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.resetTrackState();
}

function openResultIfFinished(): void {
  if (
    (testTrack.status.value === 'passed' || testTrack.status.value === 'failed') &&
    testTrack.lastResult.value
  ) {
    resetDrivingInput();
    soundFX.stopEngineSound();

    // No Nível 3 o modal nunca é aberto; vitória dispara apenas efeitos visuais e sonoros
    if (currentLevel.value === 3) {
      resultModalOpen.value = false;
      if (testTrack.status.value === 'passed' && !level3CelebrationTriggered) {
        startLevel3VictoryCelebrationFlow();
      }
      return;
    }

    resultModalOpen.value = true;
  }
}

watch(
  () => allCars.length,
  (len) => {
    if (len === 0) {
      loadError.value = 'CARS_CONFIG não possui carros configurados.';
    }
  },
  { immediate: true },
);

const isLevel3Victory = computed(() => {
  if (currentLevel.value !== 3) return false;
  if (testTrack.status.value !== 'passed') return false;
  const res = testTrack.lastResult.value;
  if (!res || res.passed !== true) return false;
  const total = res.checkpointsTotal || 10;
  return res.checkpointsCompleted >= total;
});

const isLevel3Failed = computed(() => {
  if (currentLevel.value !== 3) return false;
  return testTrack.status.value === 'failed' && Boolean(testTrack.lastResult.value);
});

watch(currentLevel, (lvl) => {
  syncTrackLevel(lvl);
  if (lvl === 3) {
    resultModalOpen.value = false;
  }
});

onMounted(async () => {
  syncTrackLevel(currentLevel.value);
  testTrack.resetTrackState();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  try {
    const atlases = await loadGameAtlases('./images/AtlasCarros.png', './images/AtlasPistas.png');
    if (isUnmounted) return;
    atlasesRef.value = atlases;
    mountTrackLoop();
  } catch (err) {
    if (!isUnmounted) {
      loadError.value = err instanceof Error ? err.message : 'Erro ao carregar os atlas do jogo.';
    }
  } finally {
    if (!isUnmounted) {
      loadingAtlases.value = false;
    }
  }
});

onBeforeUnmount(() => {
  isUnmounted = true;
  clearVictoryEffects();
  resetDrivingInput();
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('blur', onWindowBlur);
  loopInstance?.stop();
  loopInstance = null;
  soundFX.stopEngineSound();
  soundFX.dispose();
});
</script>

<style scoped>
.action-btn {
  border-radius: 10px;
}
</style>
