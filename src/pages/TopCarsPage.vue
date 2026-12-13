<template>
  <q-page class="bg-grey-9 text-white q-pa-md">
    <div class="q-mx-auto" style="max-width: 1120px">
      <div class="row items-center justify-between q-mb-md q-gutter-sm">
        <div>
          <div class="text-h5 text-weight-bold text-amber-4">
            Top Cars Evolution — {{ TEST_TRACK_CONFIG.title }}
          </div>
          <div class="text-caption text-grey-4">
            Passe por todos os checkpoints e cruze a chegada dentro de
            {{ (TEST_TRACK_CONFIG.targetTimeMs / 1000).toFixed(0) }}s (máx.
            {{ TEST_TRACK_CONFIG.maxCollisions }} colisões) para liberar a competição.
          </div>
        </div>

        <div class="row items-center q-gutter-sm">
          <q-badge
            :color="raceUnlocked ? 'positive' : 'grey-8'"
            :text-color="raceUnlocked ? 'white' : 'grey-3'"
            class="q-pa-sm"
          >
            {{ raceUnlocked ? 'Competição Liberada' : 'Competição Bloqueada' }}
          </q-badge>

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
          :status="testTrack.status.value"
          :elapsed-time-ms="testTrack.elapsedTimeMs.value"
          :target-time-ms="TEST_TRACK_CONFIG.targetTimeMs"
          :collisions="testTrack.collisions.value"
          :max-collisions="TEST_TRACK_CONFIG.maxCollisions"
          :checkpoints-completed="testTrack.checkpointsCompleted.value"
          :checkpoints-total="testTrack.checkpoints.value.length"
          :muted="soundFX.muted.value"
          @start="handleStartTest"
          @restart="handleRestartTest"
          @toggle-mute="soundFX.toggleMute"
        />
      </div>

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
        v-model="resultModalOpen"
        :result="testTrack.lastResult.value"
        @retry="handleRestartTest"
        @go-to-race="handleGoToRace"
        @back-to-garage="handleBackToGarage"
      />
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import CarSelectorBar from '../components/CarSelectorBar.vue';
import TestTrackHud from '../components/TestTrackHud.vue';
import TestTrackResultModal from '../components/TestTrackResultModal.vue';
import TouchControls from '../components/TouchControls.vue';
import { useGameStorage } from '../composables/useGameStorage';
import { useSoundFX } from '../composables/useSoundFX';
import { useTestTrack } from '../composables/useTestTrack';
import { CARS_CONFIG } from '../config/cars.config';
import { TEST_TRACK_CONFIG } from '../config/testTrack.config';
import { loadGameAtlases, type LoadedAtlases } from '../engine/AtlasLoader';
import type { DrivingInput } from '../engine/PhysicsStep';
import { TestTrackLoop } from '../engine/TestTrackLoop';
import type { CarId } from '../types/car.types';

const canvasRef = ref<HTMLCanvasElement | null>(null);
const selectedCarId = ref<CarId>('red-muscle');
const loadingAtlases = ref(true);
const loadError = ref<string | null>(null);
const resultModalOpen = ref(false);
const atlasesRef = ref<LoadedAtlases | null>(null);

let loopInstance: TestTrackLoop | null = null;

const { isRaceUnlocked, getStageProgress } = useGameStorage();
const soundFX = useSoundFX();
const testTrack = useTestTrack(TEST_TRACK_CONFIG);

const selectedCarDef = computed(() => CARS_CONFIG[selectedCarId.value]);
const raceUnlocked = computed(() => isRaceUnlocked(TEST_TRACK_CONFIG.id));
const stageProgress = computed(() => getStageProgress(TEST_TRACK_CONFIG.id));

const drivingInput = reactive<DrivingInput>({
  accelerate: false,
  brake: false,
  turnLeft: false,
  turnRight: false,
  boost: false,
});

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

function handleStartTest(): void {
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.startTestTrack();
}

function handleRestartTest(): void {
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.startTestTrack();
}

function handleSelectCar(carId: CarId): void {
  if (testTrack.status.value === 'running') return;
  selectedCarId.value = carId;
  soundFX.stopEngineSound();
  loopInstance?.resetCar();
  testTrack.resetTrackState();
}

function handleGoToRace(): void {
  resultModalOpen.value = false;
  soundFX.stopEngineSound();
}

function handleBackToGarage(): void {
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
    resultModalOpen.value = true;
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  try {
    const atlases = await loadGameAtlases('/images/AtlasCarros.png', '/images/AtlasPistas.png');
    atlasesRef.value = atlases;

    const canvas = canvasRef.value;
    if (!canvas) return;

    const loop = new TestTrackLoop(canvas, atlases, TEST_TRACK_CONFIG, {
      getStatus: () => testTrack.status.value,
      getInput: () => drivingInput,
      getCarDef: () => selectedCarDef.value,
      getCheckpoints: () => testTrack.checkpoints.value,
      getObstacles: () => testTrack.obstacles.value,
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
      onCollision: (obstacleId) => {
        testTrack.registerCollision(obstacleId, selectedCarId.value);
        soundFX.playCollision();
        openResultIfFinished();
      },
      onCheckFinish: (x, y) => {
        testTrack.checkFinishLine(x, y, selectedCarId.value);
        if (testTrack.status.value === 'passed') {
          soundFX.playPass();
        } else if (testTrack.status.value === 'failed') {
          soundFX.playFail();
        }
        openResultIfFinished();
      },
      onBoostStart: () => soundFX.playBoost(),
      onDriftStart: () => soundFX.playDrift(),
      onEngineTelemetry: (telemetry) => soundFX.updateEngineSound(telemetry),
    });

    loopInstance = loop;
    loop.start();
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Erro ao carregar os atlas do jogo.';
  } finally {
    loadingAtlases.value = false;
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  loopInstance?.stop();
  loopInstance = null;
  soundFX.stopEngineSound();
  soundFX.dispose();
});
</script>
