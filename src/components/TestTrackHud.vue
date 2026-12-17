<template>
  <q-card flat bordered class="hud-card bg-grey-10 text-white">
    <div class="row items-center justify-between q-col-gutter-sm">
      <div class="col-12 col-sm-5 col-md-auto">
        <div class="row items-center q-gutter-xs no-wrap hud-label-row">
          <span class="hud-label text-grey-4">TEMPO DA PROVA</span>
          <q-badge
            v-if="activeLevel === 3"
            color="indigo-9"
            text-color="light-blue-2"
            label="NÍVEL 3 · NOITE"
            class="hud-badge"
          />
          <q-badge
            v-else-if="activeLevel === 2"
            color="blue-grey-8"
            text-color="amber-3"
            label="NÍVEL 2"
            class="hud-badge"
          />
        </div>
        <div class="hud-value text-weight-bold text-amber-4">
          {{ formattedElapsed }}
          <span class="hud-target text-grey-4">/ {{ formattedTarget }}</span>
        </div>
      </div>

      <div class="col-6 col-sm-3 col-md-auto">
        <div class="hud-label text-grey-4">COLISÕES</div>
        <div
          class="hud-value text-weight-bold"
          :class="collisions >= maxCollisions - 1 ? 'text-negative' : 'text-white'"
        >
          {{ collisions }} / {{ maxCollisions }}
        </div>
      </div>

      <div class="col-6 col-sm-4 col-md-auto">
        <div class="hud-label text-grey-4">CHECKPOINTS</div>
        <div class="hud-value text-weight-bold text-light-blue-3">
          {{ checkpointsCompleted }} / {{ checkpointsTotal }}
        </div>
      </div>

      <div class="col-12 col-md-auto hud-actions">
        <q-btn
          v-if="status === 'idle'"
          class="action-btn"
          color="amber-8"
          text-color="grey-10"
          icon="play_arrow"
          label="Iniciar Prova"
          unelevated
          @click="emit('start')"
        />

        <q-btn
          v-else
          class="action-btn"
          :color="hasVictory ? 'positive' : 'grey-8'"
          text-color="white"
          :icon="hasVictory ? 'play_circle' : 'replay'"
          :label="hasVictory ? 'Jogar de novo' : 'Reiniciar'"
          unelevated
          @click="handleRestartClick"
        />

        <q-btn
          flat
          round
          class="mute-btn"
          color="grey-3"
          :icon="muted ? 'volume_off' : 'volume_up'"
          @click="emit('toggleMute')"
        >
          <q-tooltip>{{ muted ? 'Ativar som' : 'Silenciar' }}</q-tooltip>
        </q-btn>
      </div>
    </div>

    <q-linear-progress
      class="hud-progress"
      rounded
      size="8px"
      :value="timeProgress"
      :color="isTimeCritical ? 'negative' : 'amber-6'"
      track-color="grey-8"
    />
  </q-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TestTrackStatus } from '../types/testTrack.types';

const props = withDefaults(
  defineProps<{
    level?: 1 | 2 | 3;
    status: TestTrackStatus;
    isVictory?: boolean;
    elapsedTimeMs: number;
    targetTimeMs: number;
    collisions: number;
    maxCollisions: number;
    checkpointsCompleted: number;
    checkpointsTotal: number;
    muted: boolean;
  }>(),
  {
    level: 1,
    isVictory: false,
  },
);

const emit = defineEmits<{
  start: [];
  restart: [];
  restartFromLevel1: [];
  restartFullGame: [];
  toggleMute: [];
}>();

const isRestarting = ref(false);

const activeLevel = computed(() => props.level ?? 1);
const safeElapsedMs = computed(() => Math.max(0, props.elapsedTimeMs));
const safeTargetMs = computed(() => Math.max(0, props.targetTimeMs));

const formattedElapsed = computed(() => `${(safeElapsedMs.value / 1000).toFixed(1)}s`);
const formattedTarget = computed(() => `${(safeTargetMs.value / 1000).toFixed(0)}s`);

const hasVictory = computed(() => {
  const normalizedStatus = String(props.status).toLowerCase();
  const isVictoryStatus =
    normalizedStatus === 'victory' ||
    normalizedStatus === 'won' ||
    normalizedStatus === 'passed' ||
    normalizedStatus === 'completed' ||
    normalizedStatus === 'finished';

  return Boolean(props.isVictory) || (activeLevel.value === 3 && isVictoryStatus);
});

function handleRestartClick(): void {
  if (isRestarting.value) return;
  isRestarting.value = true;

  try {
    if (hasVictory.value) {
      emit('restartFullGame');
      emit('restartFromLevel1');
      return;
    }
    emit('restart');
  } finally {
    window.setTimeout(() => {
      isRestarting.value = false;
    }, 150);
  }
}

const timeProgress = computed(() => {
  if (safeTargetMs.value <= 0) return 0;
  return Math.min(1, safeElapsedMs.value / safeTargetMs.value);
});

const isTimeCritical = computed(() => timeProgress.value > 0.8);
</script>

<style scoped>
.hud-card {
  padding: 10px 12px;
}

.hud-label-row {
  flex-wrap: wrap;
}

.hud-label {
  font-size: 0.75rem;
  line-height: 1.2;
  letter-spacing: 0.03em;
}

.hud-badge {
  font-size: 0.65rem;
}

.hud-value {
  font-size: clamp(1rem, 2.2vw, 1.25rem);
  line-height: 1.3;
}

.hud-target {
  font-size: 0.75rem;
  font-weight: 400;
}

.hud-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.action-btn {
  border-radius: 8px;
}

.mute-btn {
  flex-shrink: 0;
}

.hud-progress {
  margin-top: 10px;
}

@media (max-width: 1023.98px) {
  .hud-actions .action-btn {
    flex: 1;
    min-height: 38px;
  }
}

@media (max-width: 599.98px) {
  .hud-card {
    padding: 8px 10px;
  }

  .hud-label {
    font-size: 0.68rem;
  }

  .hud-progress {
    margin-top: 8px;
  }
}

@media (max-height: 540px) and (orientation: landscape) {
  .hud-card {
    padding: 6px 10px;
  }

  .hud-label {
    font-size: 0.65rem;
  }

  .hud-value {
    font-size: 0.95rem;
  }

  .hud-actions .action-btn {
    min-height: 32px;
  }

  .hud-progress {
    margin-top: 6px;
  }
}
</style>
