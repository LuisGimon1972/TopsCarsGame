import type { CarDefinition, CarId, CarVisualState } from '../types/car.types';

export const CAR_ATLAS_COLS = 4;
export const CAR_ATLAS_ROWS = 4;

export const CAR_VISUAL_STATES: Record<'idle' | 'boost' | 'drift' | 'damage', CarVisualState> = {
  idle: 0,
  boost: 1,
  drift: 2,
  damage: 3,
};

export const CARS_CONFIG: Record<CarId, CarDefinition> = {
  'red-muscle': {
    id: 'red-muscle',
    name: 'V8 Interceptor',
    tagline: 'Balanced and strong on Test Stage acceleration',
    atlasRow: 0,
    stats: {
      maxSpeed: 420,
      acceleration: 540,
      turnSpeed: 3.1,
      grip: 0.86,
      durability: 3,
    },
  },
  'blue-rally': {
    id: 'blue-rally',
    name: 'AWD Apex Rally',
    tagline: 'Great control through chicanes and tight corners',
    atlasRow: 1,
    stats: {
      maxSpeed: 405,
      acceleration: 575,
      turnSpeed: 3.55,
      grip: 0.93,
      durability: 3,
    },
  },
  'yellow-super': {
    id: 'yellow-super',
    name: 'Solar GT-X',
    tagline: 'High top speed for players chasing the best time',
    atlasRow: 2,
    stats: {
      maxSpeed: 460,
      acceleration: 520,
      turnSpeed: 2.95,
      grip: 0.82,
      durability: 2,
    },
  },
  'green-pickup': {
    id: 'green-pickup',
    name: 'TerraForce 4x4',
    tagline: 'More resistant to impacts and stable over obstacles',
    atlasRow: 3,
    stats: {
      maxSpeed: 385,
      acceleration: 495,
      turnSpeed: 2.8,
      grip: 0.9,
      durability: 5,
    },
  },
};

export const CAR_LIST: CarDefinition[] = [
  CARS_CONFIG['red-muscle'],
  CARS_CONFIG['blue-rally'],
  CARS_CONFIG['yellow-super'],
  CARS_CONFIG['green-pickup'],
];
