import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildWorld, MARBLE_RADIUS, type RapierNS } from '../../shared/sim/buildWorld';
import {
  isInsideGoal,
  BASE_GEOMETRY,
  SHAFT_BOUNDS,
  GOAL_HALF_EXTENTS,
  PEG_HALF_EXTENTS,
  type LevelDef,
} from '../../shared/sim/level';
import { scoreFrom } from '../../shared/sim/simulate';
import { PART_SPECS } from '../../shared/sim/parts';
import type { Placement, Score, Vec3 } from '../../shared/sim/types';
import type { GhostSummary } from '../../shared/api';

const FELL_Y = -3;
const DT = 1 / 60;

type GhostRun = {
  world: InstanceType<RapierNS['World']>;
  marble: InstanceType<RapierNS['RigidBody']>;
  mesh: THREE.Mesh;
};

/**
 * Owns the Three.js scene + a live Rapier3D world. Renders continuously (even before
 * a simulation starts, so the diorama is visible behind menus) and is driven from the
 * Phaser HUD scene via plain method calls rather than an event bus — there is only one
 * consumer, so a pub/sub layer would be pure overhead.
 */
export class World {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly raycaster = new THREE.Raycaster();
  private readonly placementPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly previewGroup = new THREE.Group();
  private readonly staticGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();
  private readonly editorGroup = new THREE.Group();

  private rapier: RapierNS | null = null;
  private level: LevelDef | null = null;
  private marbleMesh: THREE.Mesh | null = null;
  private lanternLight: THREE.PointLight | null = null;
  private ghosts: GhostSummary[] = [];
  private ghostRuns: GhostRun[] = [];

  private simState: { world: InstanceType<RapierNS['World']>; marble: InstanceType<RapierNS['RigidBody']>; step: number; maxSteps: number; partsUsed: number; resolve: (score: Score) => void } | null = null;

  constructor(private readonly container: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.camera.position.set(0, 6.2, 13);
    this.camera.lookAt(0, 4.4, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.container.appendChild(this.renderer.domElement);

    this.scene.add(this.previewGroup, this.staticGroup, this.ghostGroup, this.editorGroup);
    this.setupLighting();

    window.addEventListener('resize', () => this.handleResize());
    this.handleResize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  async init(): Promise<void> {
    await RAPIER.init();
    this.rapier = RAPIER;
  }

  private setupLighting(): void {
    this.scene.background = new THREE.Color(0x120c18);
    this.scene.fog = new THREE.FogExp2(0x120c18, 0.045);

    this.scene.add(new THREE.AmbientLight(0x4a3b5c, 0.7));

    const rim = new THREE.DirectionalLight(0x8a6bcf, 0.5);
    rim.position.set(-4, 10, -6);
    this.scene.add(rim);

    this.lanternLight = new THREE.PointLight(0xffb570, 2.4, 22, 2);
    this.scene.add(this.lanternLight);
  }

  private handleResize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private tick(): void {
    if (this.simState) {
      const s = this.simState;
      s.world.step();
      s.step += 1;

      const pos = s.marble.translation();
      if (this.marbleMesh) this.marbleMesh.position.set(pos.x, pos.y, pos.z);

      for (const run of this.ghostRuns) {
        run.world.step();
        const ghostPos = run.marble.translation();
        run.mesh.position.set(ghostPos.x, ghostPos.y, ghostPos.z);
      }

      const level = this.level;
      if (level) {
        if (pos.y < FELL_Y || isInsideGoal(pos, level) || s.step >= s.maxSteps) {
          const reason = pos.y < FELL_Y ? 'fell' : isInsideGoal(pos, level) ? 'goal' : 'timeout';
          const score = scoreFrom(reason, Math.round(s.step * DT * 1000), s.partsUsed);
          if (score.solved) this.pulseLantern();
          this.simState = null;
          this.clearGhostRuns();
          s.resolve(score);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  private clearGhostRuns(): void {
    this.ghostGroup.clear();
    this.ghostRuns = [];
  }

  private pulseLantern(): void {
    if (!this.lanternLight) return;
    const light = this.lanternLight;
    const base = 2.4;
    light.intensity = base * 3;
    const start = performance.now();
    const fade = (): void => {
      const t = (performance.now() - start) / 600;
      if (t >= 1) {
        light.intensity = base;
        return;
      }
      light.intensity = base * 3 - base * 2 * t;
      requestAnimationFrame(fade);
    };
    requestAnimationFrame(fade);
  }

  loadGhosts(ghosts: GhostSummary[]): void {
    this.ghosts = ghosts;
  }

  loadLevel(level: LevelDef): void {
    this.level = level;
    this.staticGroup.clear();
    this.previewGroup.clear();
    this.editorGroup.clear();
    this.clearGhostRuns();
    this.ghosts = [];

    for (const box of level.geometry) {
      if (!box.visible) continue;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(box.halfExtents.x * 2, box.halfExtents.y * 2, box.halfExtents.z * 2),
        new THREE.MeshStandardMaterial({ color: box.color, roughness: 0.9, metalness: 0.05 })
      );
      mesh.position.set(box.position.x, box.position.y, box.position.z);
      this.staticGroup.add(mesh);
    }

    const goal = level.goal;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, goal.halfExtents.y * 2, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd39b, emissive: 0xff9a3d, emissiveIntensity: 1.2 })
    );
    beam.position.set(goal.position.x, goal.position.y, goal.position.z);
    this.staticGroup.add(beam);
    this.lanternLight?.position.set(goal.position.x, goal.position.y + 1, goal.position.z + 1.5);

    const pocket = new THREE.Mesh(
      new THREE.CylinderGeometry(goal.halfExtents.x, goal.halfExtents.x, 0.15, 20),
      new THREE.MeshStandardMaterial({ color: 0xd8a53d, roughness: 0.7 })
    );
    pocket.position.set(goal.position.x, 0.05, goal.position.z);
    this.staticGroup.add(pocket);

    this.marbleMesh = new THREE.Mesh(
      new THREE.SphereGeometry(MARBLE_RADIUS, 24, 24),
      new THREE.MeshStandardMaterial({
        color: 0xffe9c4,
        emissive: 0xff8a3d,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.1,
      })
    );
    this.resetMarblePosition();
    this.scene.add(this.marbleMesh);
  }

  private resetMarblePosition(): void {
    if (!this.marbleMesh || !this.level) return;
    const p = this.level.marbleStart;
    this.marbleMesh.position.set(p.x, p.y, p.z);
  }

  screenToPlacementPlane(px: number, py: number): Vec3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndcX = (px / rect.width) * 2 - 1;
    const ndcY = -(py / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.placementPlane, hit)) return null;
    return {
      x: THREE.MathUtils.clamp(hit.x, SHAFT_BOUNDS.xMin, SHAFT_BOUNDS.xMax),
      y: THREE.MathUtils.clamp(hit.y, SHAFT_BOUNDS.yMin, SHAFT_BOUNDS.yMax),
      z: 0,
    };
  }

  pickPreviewMesh(px: number, py: number): THREE.Object3D | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndcX = (px / rect.width) * 2 - 1;
    const ndcY = -(py / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.previewGroup.children, false);
    const first = hits[0];
    return first ? first.object : null;
  }

  addPreviewPart(placement: Placement): THREE.Object3D {
    const spec = PART_SPECS[placement.part];
    const geometry =
      spec.shape === 'box'
        ? new THREE.BoxGeometry(spec.size.x * 2, spec.size.y * 2, spec.size.z * 2)
        : new THREE.CylinderGeometry(spec.size.x, spec.size.x, spec.size.y * 2, 20);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.75 }));
    mesh.position.set(placement.position.x, placement.position.y, placement.position.z);
    mesh.rotateY(placement.rotationY);
    mesh.rotateX(placement.tilt);
    this.previewGroup.add(mesh);
    return mesh;
  }

  removePreviewMesh(mesh: THREE.Object3D): void {
    this.previewGroup.remove(mesh);
  }

  clearPreview(): void {
    this.previewGroup.clear();
  }

  resetLevel(): void {
    this.simState = null;
    this.clearPreview();
    this.clearGhostRuns();
    this.resetMarblePosition();
  }

  runSimulation(placements: Placement[]): Promise<Score> {
    if (!this.rapier || !this.level) return Promise.reject(new Error('World not initialized'));
    const RAPIER = this.rapier;
    const level = this.level;

    const { world, marble } = buildWorld(RAPIER, level, placements);
    world.timestep = DT;
    const maxSteps = Math.ceil(level.maxSimSeconds / DT);

    this.ghostRuns = this.ghosts.map((ghost, i): GhostRun => {
      const built = buildWorld(RAPIER, level, ghost.placements);
      built.world.timestep = DT;
      const isTopGhost = i === 0;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(MARBLE_RADIUS, 16, 16),
        new THREE.MeshStandardMaterial({
          color: isTopGhost ? 0xf2c879 : 0x9fb4d8,
          transparent: true,
          opacity: isTopGhost ? 0.55 : 0.3,
        })
      );
      mesh.position.set(level.marbleStart.x, level.marbleStart.y, level.marbleStart.z);
      this.ghostGroup.add(mesh);
      return { world: built.world, marble: built.marble, mesh };
    });

    return new Promise<Score>((resolve) => {
      this.simState = { world, marble, step: 0, maxSteps, partsUsed: placements.length, resolve };
    });
  }

  // ---- Level editor mode ----

  /** Clears the scene down to the fixed floor/walls every level shares, with no goal
   * or marble yet — the level editor's blank canvas. */
  showEditorBase(): void {
    this.level = null;
    this.staticGroup.clear();
    this.previewGroup.clear();
    this.editorGroup.clear();
    this.clearGhostRuns();
    if (this.marbleMesh) {
      this.scene.remove(this.marbleMesh);
      this.marbleMesh = null;
    }

    for (const box of BASE_GEOMETRY) {
      if (!box.visible) continue;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(box.halfExtents.x * 2, box.halfExtents.y * 2, box.halfExtents.z * 2),
        new THREE.MeshStandardMaterial({ color: box.color, roughness: 0.9, metalness: 0.05 })
      );
      mesh.position.set(box.position.x, box.position.y, box.position.z);
      this.staticGroup.add(mesh);
    }
  }

  addEditorPeg(position: Vec3): THREE.Object3D {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(PEG_HALF_EXTENTS.x * 2, PEG_HALF_EXTENTS.y * 2, PEG_HALF_EXTENTS.z * 2),
      new THREE.MeshStandardMaterial({ color: 0x6b6b7a, roughness: 0.8 })
    );
    mesh.position.set(position.x, position.y, position.z);
    this.editorGroup.add(mesh);
    return mesh;
  }

  addEditorGoalMarker(position: Vec3): THREE.Object3D {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, GOAL_HALF_EXTENTS.y * 2, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd39b, emissive: 0xff9a3d, emissiveIntensity: 1.2 })
    );
    mesh.position.set(position.x, position.y, position.z);
    this.editorGroup.add(mesh);
    return mesh;
  }

  removeEditorObject(mesh: THREE.Object3D): void {
    this.editorGroup.remove(mesh);
  }

  pickEditorObject(px: number, py: number): THREE.Object3D | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndcX = (px / rect.width) * 2 - 1;
    const ndcY = -(py / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.editorGroup.children, false);
    const first = hits[0];
    return first ? first.object : null;
  }
}
