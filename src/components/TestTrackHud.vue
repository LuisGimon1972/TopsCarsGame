<template>
  <q-card flat bordered class="hud-card bg-grey-10 text-white">
    <div class="hud-row">
      <div class="hud-metric hud-metric--time">
        <div class="row items-center q-gutter-xs no-wrap hud-label-row">
          <span class="hud-label text-grey-4">TEST TIME</span>
          <q-badge
            v-if="activeLevel === 3"
            color="indigo-9"
            text-color="light-blue-2"
            label="L3 · NIGHT"
            class="hud-badge"
          />
          <q-badge
            v-else-if="activeLevel === 2"
            color="blue-grey-8"
            text-color="amber-3"
            label="L2"
            class="hud-badge"
          />
        </div>
        <div class="hud-value text-weight-bold text-amber-4">
          {{ formattedElapsed }}
          <span class="hud-target text-grey-4">/ {{ formattedTarget }}</span>
        </div>
      </div>

      <div class="hud-metric">
        <div class="hud-label text-grey-4">COLLISIONS</div>
        <div
          class="hud-value text-weight-bold"
          :class="collisions >= maxCollisions - 1 ? 'text-negative' : 'text-white'"
        >
          {{ collisions }} / {{ maxCollisions }}
        </div>
      </div>

      <div class="hud-metric">
        <div class="hud-label text-grey-4">CHECKPOINTS</div>
        <div class="hud-value text-weight-bold text-light-blue-3">
          {{ checkpointsCompleted }} / {{ checkpointsTotal }}
        </div>
      </div>

      <div class="hud-actions">
        <q-btn
          v-if="status === 'idle'"
          dense
          class="action-btn"
          color="amber-8"
          text-color="grey-10"
          icon="play_arrow"
          label="Start Test"
          unelevated
          @click="emit('start')"
        />

        <q-btn
          v-else
          dense
          class="action-btn"
          :disable="isRestarting"
          :color="hasVictory ? 'positive' : 'grey-8'"
          text-color="white"
          :icon="hasVictory ? 'play_circle' : 'replay'"
          :label="hasVictory ? 'Play Again' : 'Restart'"
          unelevated
          @click="handleRestartClick"
        />
        <q-btn
          flat
          round
          dense
          class="mute-btn"
          color="grey-3"
          :icon="muted ? 'volume_off' : 'volume_up'"
          @click="emit('toggleMute')"
        >
          <q-tooltip>{{ muted ? 'Unmute' : 'Mute' }}</q-tooltip>
        </q-btn>
      </div>
    </div>

    <q-linear-progress
      class="hud-progress"
      rounded
      size="6px"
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
  padding: 8px 12px;
}

.hud-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
}

.hud-metric {
  min-width: 0;
}

.hud-label-row {
  flex-wrap: nowrap;
}

.hud-label {
  font-size: 0.7rem;
  line-height: 1.15;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.hud-badge {
  font-size: 0.62rem;
  padding: 1px 5px;
}

.hud-value {
  font-size: clamp(0.95rem, 2vw, 1.2rem);
  line-height: 1.25;
  white-space: nowrap;
}

.hud-target {
  font-size: 0.75rem;
  font-weight: 400;
}

.hud-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.action-btn {
  border-radius: 8px;
  padding: 4px 12px;
  white-space: nowrap;
}

.mute-btn {
  flex-shrink: 0;
}

.hud-progress {
  margin-top: 6px;
}

@media (max-height: 440px) {
  .hud-card {
    padding: 4px 8px;
  }

  .hud-row {
    flex-wrap: nowrap;
    gap: 4px 10px;
  }

  .hud-label {
    font-size: 0.6rem;
  }

  .hud-badge {
    display: none;
  }

  .hud-value {
    font-size: 0.85rem;
    line-height: 1.15;
  }

  .hud-target {
    display: none;
  }

  .action-btn {
    min-height: 28px;
    padding: 2px 10px;
    font-size: 0.78rem;
  }

  .hud-progress {
    margin-top: 4px;
  }
}
</style>
