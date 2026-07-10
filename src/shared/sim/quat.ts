export type Quat = { x: number; y: number; z: number; w: number };

function axisAngle(axisX: number, axisY: number, axisZ: number, angle: number): Quat {
  const half = angle / 2;
  const s = Math.sin(half);
  return { x: axisX * s, y: axisY * s, z: axisZ * s, w: Math.cos(half) };
}

function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

/** Yaw around world Y, then pitch around the resulting local X. Used identically by the
 * client renderer and the server verifier so a placement looks and behaves the same. */
export function yawPitchQuat(yaw: number, pitch: number): Quat {
  const qYaw = axisAngle(0, 1, 0, yaw);
  const qPitch = axisAngle(1, 0, 0, pitch);
  return multiplyQuat(qYaw, qPitch);
}
