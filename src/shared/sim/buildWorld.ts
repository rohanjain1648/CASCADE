import type RapierType from '@dimforge/rapier3d-compat';
import type { LevelDef } from './level';
import type { Placement } from './types';
import { PART_SPECS } from './parts';
import { yawPitchQuat } from './quat';

export type RapierNS = typeof RapierType;
export const MARBLE_RADIUS = 0.35;
const GRAVITY_Y = -18;
const STATIC_FRICTION = 0.7;
const STATIC_RESTITUTION = 0.1;

export type BuiltWorld = {
  world: RapierType.World;
  marble: RapierType.RigidBody;
};

export function buildWorld(
  RAPIER: RapierNS,
  level: LevelDef,
  placements: Placement[]
): BuiltWorld {
  const world = new RAPIER.World({ x: 0, y: GRAVITY_Y, z: 0 });

  for (const box of level.geometry) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        box.position.x,
        box.position.y,
        box.position.z
      )
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(box.halfExtents.x, box.halfExtents.y, box.halfExtents.z)
        .setFriction(STATIC_FRICTION)
        .setRestitution(STATIC_RESTITUTION),
      body
    );
  }

  for (const placement of placements) {
    const spec = PART_SPECS[placement.part];
    const q = yawPitchQuat(placement.rotationY, placement.tilt);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(placement.position.x, placement.position.y, placement.position.z)
        .setRotation(q)
    );
    const colliderDesc =
      spec.shape === 'box'
        ? RAPIER.ColliderDesc.cuboid(spec.size.x, spec.size.y, spec.size.z)
        : RAPIER.ColliderDesc.cylinder(spec.size.y, spec.size.x);
    world.createCollider(
      colliderDesc.setFriction(spec.friction).setRestitution(spec.restitution),
      body
    );
  }

  const marble = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(level.marbleStart.x, level.marbleStart.y, level.marbleStart.z)
      .setLinearDamping(0.05)
      .setAngularDamping(0.2)
  );
  world.createCollider(
    RAPIER.ColliderDesc.ball(MARBLE_RADIUS).setFriction(0.5).setRestitution(0.3).setDensity(2.5),
    marble
  );

  return { world, marble };
}
