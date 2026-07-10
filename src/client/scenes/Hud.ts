import { Scene, GameObjects } from 'phaser';
import type * as Phaser from 'phaser';
import type { World } from '../three/World';
import { PART_ORDER, PART_SPECS, DEFAULT_RAMP_TILT } from '../../shared/sim/parts';
import type { LevelDef } from '../../shared/sim/level';
import type { Placement, PartType, Score } from '../../shared/sim/types';
import type { LevelTodayResponse, SolveRequest, SolveResponse } from '../../shared/api';

type PlacedEntry = { placement: Placement; mesh: object };
type Phase = 'loading' | 'placing' | 'simulating';

export class Hud extends Scene {
  private world: World | null = null;
  private level: LevelDef | null = null;
  private placed: PlacedEntry[] = [];
  private remaining: Partial<Record<PartType, number>> = {};
  private selected: PartType | null = null;
  private phase: Phase = 'loading';
  private defaultHint = 'Tap a part below, then tap the shaft to place it.';

  private titleText: GameObjects.Text | null = null;
  private hintText: GameObjects.Text | null = null;
  private paletteButtons: Map<PartType, GameObjects.Text> = new Map();
  private goButton: GameObjects.Text | null = null;
  private resetButton: GameObjects.Text | null = null;

  constructor() {
    super('Hud');
  }

  init(): void {
    this.world = null;
    this.level = null;
    this.placed = [];
    this.remaining = {};
    this.selected = null;
    this.phase = 'loading';
    this.paletteButtons = new Map();
    this.titleText = null;
    this.hintText = null;
    this.goButton = null;
    this.resetButton = null;
  }

  create(): void {
    this.world = this.game.registry.get('world') as World;

    this.titleText = this.add
      .text(24, 20, 'Loading todays level…', {
        fontFamily: 'Georgia, serif',
        fontSize: '22px',
        color: '#f2c879',
      })
      .setScrollFactor(0);

    this.hintText = this.add
      .text(24, 52, '', {
        fontFamily: 'Georgia, serif',
        fontSize: '15px',
        color: '#cbb8d8',
      })
      .setScrollFactor(0);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.input.hitTestPointer(pointer).length > 0) return;
      this.handlePlayAreaTap(pointer.x, pointer.y);
    });

    void this.loadLevel();
  }

  private async loadLevel(): Promise<void> {
    const world = this.world;
    try {
      const response = await fetch('/api/level/today');
      if (!response.ok) throw new Error(`API error: ${response.status}`);
      const data = (await response.json()) as LevelTodayResponse;

      this.level = data.level;
      this.remaining = { ...data.level.partsBudget };
      world?.loadLevel(data.level);
      world?.loadGhosts(data.ghosts);

      this.defaultHint = this.placingHint(data.bestStyleScoreToday, data.ghosts.length);
      this.titleText?.setText(data.level.title);
      this.hintText?.setText(this.defaultHint);
      this.phase = 'placing';
      this.buildPalette();
    } catch (error) {
      console.error('Failed to load level:', error);
      this.titleText?.setText('Could not load todays level');
    }
  }

  private buildPalette(): void {
    const startY = this.scale.height - 130;
    PART_ORDER.forEach((part, i) => {
      const button = this.add
        .text(24 + i * 190, startY, this.paletteLabel(part), {
          fontFamily: 'Georgia, serif',
          fontSize: '20px',
          color: '#f2e8d5',
          backgroundColor: '#3a2a4a',
          padding: { x: 16, y: 10 },
        })
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.selectPart(part));
      this.paletteButtons.set(part, button);
    });

    this.goButton = this.add
      .text(this.scale.width - 140, startY + 60, 'GO', {
        fontFamily: 'Georgia, serif',
        fontSize: '28px',
        color: '#120c18',
        backgroundColor: '#f2c879',
        padding: { x: 30, y: 10 },
      })
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => void this.runGo());

    this.resetButton = this.add
      .text(24, startY + 60, 'reset', {
        fontFamily: 'Georgia, serif',
        fontSize: '18px',
        color: '#cbb8d8',
      })
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.resetPlacements());
  }

  private placingHint(bestStyleScoreToday: number, ghostCount: number): string {
    if (ghostCount === 0) return 'Be the first to solve it today. Tap a part, then tap the shaft.';
    return `Best today: ${bestStyleScoreToday}. Racing ${ghostCount} ghost${ghostCount === 1 ? '' : 's'} — tap a part to begin.`;
  }

  private paletteLabel(part: PartType): string {
    const spec = PART_SPECS[part];
    const count = this.remaining[part] ?? 0;
    const marker = this.selected === part ? '> ' : '';
    return `${marker}${spec.label} (${count})`;
  }

  private refreshPalette(): void {
    for (const part of PART_ORDER) {
      this.paletteButtons.get(part)?.setText(this.paletteLabel(part));
    }
  }

  private setControlsEnabled(enabled: boolean): void {
    const alpha = enabled ? 1 : 0.35;
    for (const button of this.paletteButtons.values()) {
      button.setAlpha(alpha);
      if (enabled) button.setInteractive({ useHandCursor: true });
      else button.disableInteractive();
    }
    this.goButton?.setAlpha(alpha);
    this.resetButton?.setAlpha(alpha);
    if (enabled) {
      this.goButton?.setInteractive({ useHandCursor: true });
      this.resetButton?.setInteractive({ useHandCursor: true });
    } else {
      this.goButton?.disableInteractive();
      this.resetButton?.disableInteractive();
    }
  }

  private selectPart(part: PartType): void {
    if (this.phase !== 'placing') return;
    if ((this.remaining[part] ?? 0) <= 0) return;
    this.selected = this.selected === part ? null : part;
    this.refreshPalette();
  }

  private handlePlayAreaTap(x: number, y: number): void {
    const world = this.world;
    if (this.phase !== 'placing' || !world || !this.level) return;

    const hitMesh = world.pickPreviewMesh(x, y);
    if (hitMesh) {
      const index = this.placed.findIndex((entry) => entry.mesh === hitMesh);
      const entry = index >= 0 ? this.placed[index] : undefined;
      if (entry) {
        this.placed.splice(index, 1);
        world.removePreviewMesh(hitMesh);
        this.remaining[entry.placement.part] = (this.remaining[entry.placement.part] ?? 0) + 1;
        this.refreshPalette();
      }
      return;
    }

    const selected = this.selected;
    if (!selected) {
      this.hintText?.setText('Pick a part first, then tap the shaft.');
      return;
    }

    const remaining = this.remaining[selected] ?? 0;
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
    this.placed.push({ placement, mesh });
    this.remaining[selected] = remaining - 1;
    if (this.remaining[selected] === 0) this.selected = null;
    this.refreshPalette();
  }

  private resetPlacements(): void {
    const world = this.world;
    const level = this.level;
    if (this.phase !== 'placing' || !world || !level) return;
    world.resetLevel();
    this.placed = [];
    this.remaining = { ...level.partsBudget };
    this.selected = null;
    this.hintText?.setText(this.defaultHint);
    this.refreshPalette();
  }

  private async runGo(): Promise<void> {
    const world = this.world;
    const level = this.level;
    if (this.phase !== 'placing' || !world || !level) return;

    this.phase = 'simulating';
    this.setControlsEnabled(false);
    this.hintText?.setText('Watching it cascade… (gold marble is the run to beat)');

    const placements = this.placed.map((entry) => entry.placement);
    await world.runSimulation(placements);

    const fallbackScore: Score = {
      solved: false,
      partsUsed: placements.length,
      timeMs: 0,
      styleScore: 0,
      reason: 'fell',
    };

    try {
      const response = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ levelId: level.id, placements } satisfies SolveRequest),
      });
      if (!response.ok) throw new Error(`API error: ${response.status}`);
      const data = (await response.json()) as SolveResponse;
      this.scene.start('Results', {
        score: data.score,
        streak: data.streak,
        title: level.title,
        bestStyleScoreToday: data.bestStyleScoreToday,
      });
    } catch (error) {
      console.error('Failed to submit solve:', error);
      this.scene.start('Results', { score: fallbackScore, streak: 0, title: level.title, bestStyleScoreToday: 0 });
    }
  }
}
