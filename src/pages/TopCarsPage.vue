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
          <q-btn-toggle
            v-model="currentLevel"
            unelevated
            dense
            toggle-color="amber-8"
            color="grey-8"
            text-color="white"
            :disable="testTrack.status.value === 'running' || loadingAtlases"
            :options="[
              { label: 'Nível 1', value: 1 },
              { label: 'Nível 2', value: 2 },
              { label: 'Nível 3', value: 3 },
            ]"
            @update:model-value="handleSelectLevel"
          />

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
          :elapsed-time-ms="testTrack.elapsedTimeMs.value"
          :target-time-ms="activeTrackConfig.targetTimeMs"
          :collisions="testTrack.collisions.value"
          :max-collisions="activeTrackConfig.maxCollisions"
          :checkpoints-completed="testTrack.checkpointsCompleted.value"
          :checkpoints-total="hudCheckpointsTotal"
          :muted="soundFX.muted.value"
          @start="handleStartTest"
          @restart="handleRestartTest"
          @toggle-mute="soundFX.toggleMute"
        />
      </div>

      <transition name="q-transition--fade">
        <q-banner
          v-if="
            currentLevel === 3 && testTrack.status.value === 'passed' && testTrack.lastResult.value
          "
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
                <strong>{{ (testTrack.lastResult.value.elapsedTimeMs / 1000).toFixed(1) }}s</strong>
                · Colisões: <strong>{{ testTrack.lastResult.value.collisions }}</strong> ·
                Checkpoints: <strong>10/10</strong>
              </div>
            </div>

            <div class="row items-center q-gutter-xs">
              <q-btn
                unelevated
                dense
                color="amber-8"
                text-color="black"
                icon="replay"
                label="Tentar Novamente"
                @click="handleRestartTest"
              />
              <q-btn
                unelevated
                dense
                color="positive"
                text-color="white"
                icon="flag"
                label="Próxima Prova"
                @click="handleGoToNextLevel"
              />
            </div>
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
            style="width: 100%; max-width: 960px; height: auto; display: block"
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
import {
  isLevel3VictoryCelebrationFinished,
  triggerLevel3VictoryCelebration,
} from '../engine/CanvasRendererLevel3';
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
      title: chosen.title.includes('Nível 3') ? chosen.title : `${chosen.title} — Nível 3 (Noite)`,
    };
  }

  return chosen;
}

const currentLevel = ref<LevelNumber>(1);
const activeTrackConfig = computed(() => getTrackConfigForLevel(currentLevel.value));
const isLevel2 = computed(() => currentLevel.value === 2);

const hudCheckpointsTotal = computed(() => {
  if (currentLevel.value === 3) return 10;
  if (currentLevel.value === 2) return 9;
  return testTrack.checkpointsTotal.value;
});

const canvasRef = ref<HTMLCanvasElement | null>(null);
const selectedCarId = ref<CarId>(getDefaultPlayerCarId());
const loadingAtlases = ref(true);
const loadError = ref<string | null>(null);
const resultModalOpen = ref(false);
const atlasesRef = ref<LoadedAtlases | null>(null);

let loopInstance: TestTrackLoop | null = null;
let victoryAnimFrameId: number | null = null;
let level3CelebrationTriggered = false;

const { getStageProgress } = useGameStorage();
const soundFX = useSoundFX();
const testTrack = useTestTrack(activeTrackConfig.value, isLevel2.value);

const selectedCarDef = computed(() => CARS_CONFIG[selectedCarId.value]);
const stageProgress = computed(() => getStageProgress(activeTrackConfig.value.id));

const drivingInput = reactive<DrivingInput>({
  accelerate: false,
  brake: false,
  turnLeft: false,
  turnRight: false,
  boost: false,
});

function clearVictoryEffects(): void {
  level3CelebrationTriggered = false;
  if (victoryAnimFrameId !== null) {
    window.cancelAnimationFrame(victoryAnimFrameId);
    victoryAnimFrameId = null;
  }
}

function startLevel3VictoryCelebrationFlow(): void {
  const canvas = canvasRef.value;
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) {
    return;
  }

  clearVictoryEffects();
  level3CelebrationTriggered = true;
  triggerLevel3VictoryCelebration(ctx, canvas.width, canvas.height);

  const stepCelebration = () => {
    if (!canvasRef.value) return;
    if (!isLevel3VictoryCelebrationFinished(ctx)) {
      victoryAnimFrameId = window.requestAnimationFrame(stepCelebration);
    } else {
      victoryAnimFrameId = null;
    }
  };
  victoryAnimFrameId = window.requestAnimationFrame(stepCelebration);
}

function syncTrackLevel(lvl: LevelNumber): void {
  testTrack.setTrackLevel(lvl);
}

function handleKeyChange(e: KeyboardEvent, pressed: boolean): void {
  const key = e.key.toLowerCase();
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
  }
}

const onKeyDown = (e: KeyboardEvent) => handleKeyChange(e, true);
const onKeyUp = (e: KeyboardEvent) => handleKeyChange(e, false);

function handleTouchInput(patch: Partial<DrivingInput>): void {
  Object.assign(drivingInput, patch);
}

function mountTrackLoop(): void {
  const canvas = canvasRef.value;
  const atlases = atlasesRef.value;
  if (!canvas || !atlases) return;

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
        testTrack.setExtendedCheckpointProgress(passedCount);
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
  currentLevel.value = level;
  syncTrackLevel(level);
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  testTrack.resetTrackState();
  mountTrackLoop();
}

function handleSelectLevel(level: LevelNumber | null): void {
  if (!level || testTrack.status.value === 'running') return;
  applyLevel(level);
}

function handleStartTest(): void {
  clearVictoryEffects();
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
  selectedCarId.value = carId;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.resetTrackState();
}

function handleGoToNextLevel(): void {
  clearVictoryEffects();
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  const nextLevel: LevelNumber = currentLevel.value === 1 ? 2 : currentLevel.value === 2 ? 3 : 1;
  applyLevel(nextLevel);
}

function handleBackToGarage(): void {
  clearVictoryEffects();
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

  try {
    const atlases = await loadGameAtlases('/images/AtlasCarros.png', '/images/AtlasPistas.png');
    atlasesRef.value = atlases;
    mountTrackLoop();
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Erro ao carregar os atlas do jogo.';
  } finally {
    loadingAtlases.value = false;
  }
});

onBeforeUnmount(() => {
  clearVictoryEffects();
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  loopInstance?.stop();
  loopInstance = null;
  soundFX.stopEngineSound();
  soundFX.dispose();
});
</script>
