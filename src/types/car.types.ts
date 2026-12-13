export type CarId = 'red-muscle' | 'blue-rally' | 'yellow-super' | 'green-pickup';

/** Colunas 0..3 de AtlasCarros.png */
export type CarVisualState = 0 | 1 | 2 | 3;

export interface CarStats {
  /** Velocidade máxima base */
  maxSpeed: number;
  /** Aceleração linear */
  acceleration: number;
  /** Capacidade de curva/esterçamento */
  turnSpeed: number;
  /** Aderência lateral (menor valor = derrapa mais fácil) */
  grip: number;
  /** Resistência a impactos em obstáculos */
  durability: number;
}

export interface CarDefinition {
  id: CarId;
  name: string;
  tagline: string;
  /** Linha (0..3) em AtlasCarros.png */
  atlasRow: 0 | 1 | 2 | 3;
  stats: CarStats;
}
