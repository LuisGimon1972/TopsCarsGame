import type { CarDefinition, CarId, CarVisualState } from '../types/car.types';

export const CAR_ATLAS_COLS = 4;
export const CAR_ATLAS_ROWS = 4;

/** Mapeamento das colunas (0..3) em AtlasCarros.png */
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
    tagline: 'Equilibrado e forte na retomada da Fase de Prova',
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
    tagline: 'Excelente controle em chicanes e curvas fechadas',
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
    tagline: 'Velocidade máxima alta para quem busca o melhor tempo',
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
    tagline: 'Mais resistente a batidas e estável sobre obstáculos',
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
