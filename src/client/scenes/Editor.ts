import { Scene, GameObjects } from 'phaser';
import type * as Phaser from 'phaser';
import type * as THREE from 'three';
import { showForm, showToast } from '@devvit/web/client';
import type { World } from '../three/World';
import { PART_ORDER, PART_SPECS, DEFAULT_RAMP_TILT } from '../../shared/sim/parts';
import { buildCustomLevel, MAX_PEGS, MAX_BUDGET_PER_PART, type LevelDef } from '../../shared/sim/level';
import type { Placement, PartType, Vec3 } from '../../shared/sim/types';
import type { SubmitLevelRequest, ErrorResponse } from '../../shared/api';

type PegEntry = { position: Vec3; mesh: THREE.Object3D };
type TestPlacedEntry = { placement: Placement; mesh: object };
type Tool = 'goal' | 'peg';
type Phase = 'building' | 'testing';

export class Editor extends Scene {
  private world: World | null = null;
  private phase: Phase = 'building';
  private tool: Tool = 'goal';

  private pegs: PegEntry[] = [];
  private goalPosition: Vec3 | null = null;
  private goalMesh: THREE.Object3D | null = null;
  private budget: Record<PartType, number> = { ramp: 1, bouncer: 1 };

  private testLevel: LevelDef | null = null;
  private testPlaced: TestPlacedEntry[] = [];
  private testRemaining: Partial<Record<PartType, number>> = {};
  private testSelected: PartType | null = null;

  private hintText: GameObjects.Text | null = null;
  private buildButtons: GameObjects.Text[] = [];
  private testButtons: GameObjects.Text[] = [];
  private testPaletteButtons: Map<PartType, GameObjects.Text> = new Map();

  constructor() {
    super('Editor');
  }

  init(): void {
    this.world = null;
    this.phase = 'building';
    this.tool = 'goal';
    this.pegs = [];
    this.goalPosition = null;
    this.goalMesh = null;
    this.budget = { ramp: 1, bouncer: 1 };
    this.testLevel = null;
    this.testPlaced = [];
    this.testRemaining = {};
    this.testSelected = null;
    this.hintText = null;
    this.buildButtons = [];
    this.testButtons = [];
    this.testPaletteButtons = new Map();
  }

  create(): void {
    this.world = this.game.registry.get('world') as World;
    this.world.showEditorBase();

    this.add
      .text(24, 20, 'Build a level', {
        fontFamily: 'Georgia, serif',
        fontSize: '22px',
        color: '#f2c879',
      })
      .setScrollFactor(0);

    this.hintText = this.add
      .text(24, 52, '', { fontFamily: 'Georgia, serif', fontSize: '15px', color: '#cbb8d8' })
      .setScrollFactor(0);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.input.hitTestPointer(pointer).length > 0) return;
      if (this.phase === 'building') this.handleBuildingTap(pointer.x, pointer.y);
      else this.handleTestingTap(pointer.x, pointer.y);
    });

    this.buildBuildingUI();
  }

  // ---- Building phase ----

  private buildBuildingUI(): void {
    for (const b of this.buildButtons) b.destroy();
    this.buildButtons = [];

    const startY = this.scale.height - 170;
    const make = (x: number, y: number, text: string, onClick: () => void): GameObjects.Text => {
      const button = this.add
        .text(x, y, text, {
          fontFamily: 'Georgia, serif',
          fontSize: '18px',
          color: '#f2e8d5',
          backgroundColor: '#3a2a4a',
          padding: { x: 14, y: 8 },
        })
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', onClick);
      this.buildButtons.push(button);
      return button;
    };

    make(24, startY, this.toolLabel('goal'), () => this.setTool('goal'));
    make(190, startY, this.toolLabel('peg'), () => this.setTool('peg'));

    make(24, startY + 44, `Ramps ${this.budget.ramp}`, () => this.adjustBudget('ramp', 1));
    make(190, startY + 44, `Bouncers ${this.budget.bouncer}`, () => this.adjustBudget('bouncer', 1));
    this.hintText?.setText(
      'Tap a tool, then tap the shaft. Tap a peg again to remove it. Tap Ramps/Bouncers to raise the solver budget (tap again to cycle back to 0).'
    );

    make(24, startY + 88, 'Test Solve', () => this.startTesting());
    make(190, startY + 88, 'Back to Menu', () => this.scene.start('MainMenu'));

    this.refreshBuildingLabels();
  }

  private toolLabel(tool: Tool): string {
    const marker = this.tool === tool ? '> ' : '';
    if (tool === 'goal') return `${marker}Place Goal`;
    return `${marker}Place Peg (${this.pegs.length}/${MAX_PEGS})`;
  }

  private refreshBuildingLabels(): void {
    const [goalBtn, pegBtn, rampBtn, bouncerBtn] = this.buildButtons;
    goalBtn?.setText(this.toolLabel('goal'));
    pegBtn?.setText(this.toolLabel('peg'));
    rampBtn?.setText(`Ramps ${this.budget.ramp}`);
    bouncerBtn?.setText(`Bouncers ${this.budget.bouncer}`);
  }

  private setTool(tool: Tool): void {
    this.tool = tool;
    this.refreshBuildingLabels();
  }

  private adjustBudget(part: PartType, delta: number): void {
    const next = (this.budget[part] + delta) % (MAX_BUDGET_PER_PART + 1);
    this.budget[part] = next;
    this.refreshBuildingLabels();
  }

  private handleBuildingTap(x: number, y: number): void {
    const world = this.world;
    if (!world) return;

    const hit = world.pickEditorObject(x, y);
    if (hit && hit !== this.goalMesh) {
      const index = this.pegs.findIndex((entry) => entry.mesh === hit);
      if (index >= 0) {
        world.removeEditorObject(hit);
        this.pegs.splice(index, 1);
        this.refreshBuildingLabels();
      }
      return;
    }

    const position = world.screenToPlacementPlane(x, y);
    if (!position) return;

    if (this.tool === 'goal') {
      if (this.goalMesh) world.removeEditorObject(this.goalMesh);
      this.goalMesh = world.addEditorGoalMarker(position);
      this.goalPosition = position;
    } else {
      if (this.pegs.length >= MAX_PEGS) {
        this.hintText?.setText(`Max ${MAX_PEGS} pegs — tap an existing peg to remove it first.`);
        return;
      }
      const mesh = world.addEditorPeg(position);
      this.pegs.push({ position, mesh });
    }
    this.refreshBuildingLabels();
  }

  private rebuildEditorScene(): void {
    const world = this.world;
    if (!world) return;
    world.showEditorBase();
    this.goalMesh = this.goalPosition ? world.addEditorGoalMarker(this.goalPosition) : null;
    this.pegs = this.pegs.map((entry) => ({ position: entry.position, mesh: world.addEditorPeg(entry.position) }));
  }

  // ---- Testing phase ----

  private startTesting(): void {
    const world = this.world;
    const goalPosition = this.goalPosition;
    if (!world || !goalPosition) {
      this.hintText?.setText('Place a goal before testing.');
      return;
    }

    const level = buildCustomLevel('draft', 'Untitled', 'you', {
      goalPosition,
      pegs: this.pegs.map((entry) => entry.position),
      partsBudget: this.budget,
    });

    this.testLevel = level;
    this.testRemaining = { ...level.partsBudget };
    this.testPlaced = [];
    this.testSelected = null;
    this.phase = 'testing';

    world.loadLevel(level);
    for (const b of this.buildButtons) b.destroy();
    this.buildButtons = [];
    this.buildTestingUI();
  }

  private buildTestingUI(): void {
    for (const b of this.testButtons) b.destroy();
    this.testButtons = [];
    this.testPaletteButtons.clear();

    const startY = this.scale.height - 170;
    const make = (x: number, y: number, text: string, onClick: () => void): GameObjects.Text => {
      const button = this.add
        .text(x, y, text, {
          fontFamily: 'Georgia, serif',
          fontSize: '18px',
          color: '#f2e8d5',
          backgroundColor: '#3a2a4a',
          padding: { x: 14, y: 8 },
        })
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', onClick);
      this.testButtons.push(button);
      return button;
    };

    PART_ORDER.forEach((part, i) => {
      const button = make(24 + i * 190, startY, this.testPaletteLabel(part), () => this.selectTestPart(part));
      this.testPaletteButtons.set(part, button);
    });

    make(this.scale.width - 140, startY + 44, 'GO', () => void this.runTestSolve());
    make(24, startY + 44, 'Reset', () => this.resetTest());
    make(190, startY + 44, 'Back to editing', () => this.backToEditing());

    this.hintText?.setText('Prove it is solvable: place parts within your budget, then tap GO.');
  }

  private testPaletteLabel(part: PartType): string {
    const spec = PART_SPECS[part];
    const count = this.testRemaining[part] ?? 0;
    const marker = this.testSelected === part ? '> ' : '';
    return `${marker}${spec.label} (${count})`;
  }

  private refreshTestPalette(): void {
    for (const part of PART_ORDER) {
      this.testPaletteButtons.get(part)?.setText(this.testPaletteLabel(part));
    }
  }

  private selectTestPart(part: PartType): void {
    if ((this.testRemaining[part] ?? 0) <= 0) return;
    this.testSelected = this.testSelected === part ? null : part;
    this.refreshTestPalette();
  }

  private handleTestingTap(x: number, y: number): void {
    const world = this.world;
    if (!world) return;

    const hitMesh = world.pickPreviewMesh(x, y);
    if (hitMesh) {
      const index = this.testPlaced.findIndex((entry) => entry.mesh === hitMesh);
      const entry = index >= 0 ? this.testPlaced[index] : undefined;
      if (entry) {
        this.testPlaced.splice(index, 1);
        world.removePreviewMesh(hitMesh);
        this.testRemaining[entry.placement.part] = (this.testRemaining[entry.placement.part] ?? 0) + 1;
        this.refreshTestPalette();
      }
      return;
    }

    const selected = this.testSelected;
    if (!selected) return;
    const remaining = this.testRemaining[selected] ?? 0;
    if (remaining <= 0) return;

    const position = world.screenToPlacementPlane(x, y);
    if (!position) return;

    const placement: Placement = {
      part: selected,
      position,
      rotationY: 0,
      tilt: selected === 'ramp' ? DEFAULT_RAMP_TILT : 0,
    };
    const mesh = world.addPreviewPart(placement);
    this.testPlaced.push({ placement, mesh });
    this.testRemaining[selected] = remaining - 1;
    if (this.testRemaining[selected] === 0) this.testSelected = null;
    this.refreshTestPalette();
  }

  private resetTest(): void {
    const world = this.world;
    const level = this.testLevel;
    if (!world || !level) return;
    world.resetLevel();
    this.testPlaced = [];
    this.testRemaining = { ...level.partsBudget };
    this.testSelected = null;
    this.hintText?.setText('Prove it is solvable: place parts within your budget, then tap GO.');
    this.refreshTestPalette();
  }

  private backToEditing(): void {
    for (const b of this.testButtons) b.destroy();
    this.testButtons = [];
    this.testPaletteButtons.clear();
    this.testLevel = null;
    this.testPlaced = [];
    this.phase = 'building';
    this.rebuildEditorScene();
    this.buildBuildingUI();
  }

  private async runTestSolve(): Promise<void> {
    const world = this.world;
    const level = this.testLevel;
    if (!world || !level) return;

    this.hintText?.setText('Watching it cascade…');
    const placements = this.testPlaced.map((entry) => entry.placement);
    const score = await world.runSimulation(placements);

    if (!score.solved) {
      this.hintText?.setText('Not solvable with that layout yet. Tap Reset to retry, or Back to editing to change it.');
      return;
    }

    await this.submitFlow(placements);
  }

  // ---- Submission ----

  private async submitFlow(provenPlacements: Placement[]): Promise<void> {
    const goalPosition = this.goalPosition;
    if (!goalPosition) return;

    this.hintText?.setText('Solved! Name your level to submit it.');
    const result = await showForm({
      title: 'Name your level',
      acceptLabel: 'Submit',
      fields: [{ type: 'string', name: 'title', label: 'Level title', required: true }],
    });

    if (result.action !== 'SUBMITTED') {
      this.hintText?.setText('Submission cancelled. Tap GO to try again.');
      return;
    }

    try {
      const response = await fetch('/api/levels/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: result.values.title,
          goalPosition,
          pegs: this.pegs.map((entry) => entry.position),
          partsBudget: this.budget,
          proofPlacements: provenPlacements,
        } satisfies SubmitLevelRequest),
      });
      if (!response.ok) {
        const err = (await response.json()) as ErrorResponse;
        throw new Error(err.message);
      }
      showToast('Level submitted! It joins the queue for community playtesting.');
      this.scene.start('MainMenu');
    } catch (error) {
      console.error('Failed to submit level:', error);
      this.hintText?.setText('Submission failed — please try again.');
    }
  }
}
