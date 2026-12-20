export type CarId = 'red-muscle' | 'blue-rally' | 'yellow-super' | 'green-pickup';

/** Columns 0..3 of AtlasCarros.png */
export type CarVisualState = 0 | 1 | 2 | 3;

export interface CarStats {
  /** Base top speed */
  maxSpeed: number;
  /** Linear acceleration */
  acceleration: number;
  /** Turning/steering capability */
  turnSpeed: number;
  /** Lateral grip (lower value = easier to drift) */
  grip: number;
  /** Resistance to obstacle impacts */
  durability: number;
}

export interface CarDefinition {
  id: CarId;
  name: string;
  tagline: string;
  /** Row (0..3) in AtlasCarros.png */
  atlasRow: 0 | 1 | 2 | 3;
  stats: CarStats;
}
