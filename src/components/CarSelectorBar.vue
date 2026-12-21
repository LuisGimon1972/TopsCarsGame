<template>
  <div class="car-selector-grid row q-col-gutter-xs select-none">
    <div v-for="car in CAR_LIST" :key="car.id" class="col-6 col-md-3">
      <q-card
        flat
        bordered
        :aria-disabled="disabled ? 'true' : 'false'"
        class="full-height transition-generic car-card"
        :class="[
          selectedCarId === car.id ? 'bg-amber-10 text-grey-10' : 'bg-dark text-white',
          disabled ? 'car-card--disabled' : 'cursor-pointer',
        ]"
        @click="!disabled && emit('select', car.id)"
      >
        <q-card-section class="q-pa-xs car-card__body">
          <div class="row items-center justify-between q-mb-xs car-card__header">
            <div class="text-subtitle2 text-weight-bold ellipsis car-card__name">
              {{ car.name }}
            </div>
            <q-badge
              class="car-card__row-badge"
              :color="selectedCarId === car.id ? 'grey-10' : 'amber-8'"
              :text-color="selectedCarId === car.id ? 'amber-4' : 'grey-10'"
            >
              Row {{ car.atlasRow + 1 }}
            </q-badge>
          </div>

          <div class="text-caption q-mb-xs car-card__tagline" style="opacity: 0.85">
            {{ car.tagline }}
          </div>

          <div class="row q-col-gutter-xs text-caption car-card__stats">
            <div class="col-6">Spd: {{ car.stats.maxSpeed }}</div>
            <div class="col-6">Grip: {{ Math.round(car.stats.grip * 100) }}%</div>
            <div class="col-6">Turn: {{ car.stats.turnSpeed.toFixed(1) }}</div>
            <div class="col-6">Dur: {{ car.stats.durability }}</div>
          </div>
        </q-card-section>
      </q-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { CAR_LIST } from '../config/cars.config';
import type { CarId } from '../types/car.types';

defineProps<{
  selectedCarId: CarId;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  select: [carId: CarId];
}>();
</script>

<style scoped>
.car-card--disabled {
  opacity: 0.65;
  cursor: not-allowed;
  pointer-events: none;
}

@media (max-height: 460px) {
  .car-selector-grid {
    flex-wrap: nowrap;
    overflow-x: auto;
  }

  .car-selector-grid > div {
    flex: 0 0 25%;
    max-width: 25%;
  }

  .car-card__tagline,
  .car-card__row-badge,
  .car-card__stats {
    display: none;
  }

  .car-card__header {
    margin-bottom: 0;
  }

  .car-card__name {
    font-size: 0.72rem;
  }
}
</style>
