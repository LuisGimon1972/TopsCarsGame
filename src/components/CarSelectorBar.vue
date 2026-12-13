<template>
  <div class="row q-col-gutter-sm">
    <div v-for="car in CAR_LIST" :key="car.id" class="col-12 col-sm-6 col-md-3">
      <q-card
        flat
        bordered
        class="cursor-pointer full-height transition-generic"
        :class="selectedCarId === car.id ? 'bg-amber-10 text-grey-10' : 'bg-dark text-white'"
        @click="!disabled && emit('select', car.id)"
      >
        <q-card-section class="q-pa-sm">
          <div class="row items-center justify-between q-mb-xs">
            <div class="text-subtitle2 text-weight-bold">
              {{ car.name }}
            </div>
            <q-badge
              :color="selectedCarId === car.id ? 'grey-10' : 'amber-8'"
              :text-color="selectedCarId === car.id ? 'amber-4' : 'grey-10'"
            >
              Linha {{ car.atlasRow + 1 }}
            </q-badge>
          </div>

          <div class="text-caption q-mb-sm" style="opacity: 0.85">
            {{ car.tagline }}
          </div>

          <div class="row q-col-gutter-xs text-caption">
            <div class="col-6">Vel: {{ car.stats.maxSpeed }}</div>
            <div class="col-6">Aderência: {{ Math.round(car.stats.grip * 100) }}%</div>
            <div class="col-6">Curva: {{ car.stats.turnSpeed.toFixed(1) }}</div>
            <div class="col-6">Resistência: {{ car.stats.durability }}</div>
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
