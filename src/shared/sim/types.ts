export type Vec3 = { x: number; y: number; z: number };

export type PartType = 'ramp' | 'bouncer';

export type Placement = {
  part: PartType;
  position: Vec3;
  /** Yaw around the world Y axis, radians. */
  rotationY: number;
  /** Pitch applied after yaw, radians. Only meaningful for the ramp. */
  tilt: number;
};

export type Score = {
  solved: boolean;
  partsUsed: number;
  timeMs: number;
  styleScore: number;
  reason: 'goal' | 'timeout' | 'fell';
};
