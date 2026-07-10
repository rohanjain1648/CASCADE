import type { PartType } from './types';

export type PartSpec = {
  type: PartType;
  label: string;
  shape: 'box' | 'cylinder';
  /** Box: half-extents (x,y,z). Cylinder: x = radius, y = half-height, z unused. */
  size: { x: number; y: number; z: number };
  friction: number;
  restitution: number;
  color: number;
  /** Whether the HUD should offer tilt controls when placing this part. */
  tiltable: boolean;
};

export const PART_SPECS: Record<PartType, PartSpec> = {
  ramp: {
    type: 'ramp',
    label: 'Plank Bridge',
    shape: 'box',
    size: { x: 1, y: 0.1, z: 1 },
    friction: 0.9,
    restitution: 0.05,
    color: 0x8a5a34,
    tiltable: true,
  },
  bouncer: {
    type: 'bouncer',
    label: 'Spring Cap',
    shape: 'cylinder',
    size: { x: 0.6, y: 0.2, z: 0.6 },
    friction: 0.6,
    restitution: 1.6,
    color: 0x7a2d5e,
    tiltable: false,
  },
};

export const PART_ORDER: PartType[] = ['ramp', 'bouncer'];

/** Default tilt applied when a tiltable part is placed (deflects toward +x, where the goal sits). */
export const DEFAULT_RAMP_TILT = Math.PI / 6.5;
