import { Scene, GameObjects } from 'phaser';
import type * as Phaser from 'phaser';
import { showToast } from '@devvit/web/client';
import type { World } from '../three/World';
import { PART_ORDER, PART_SPECS, DEFAULT_RAMP_TILT } from '../../shared/sim/parts';
import type { LevelDef } from '../../shared/sim/level';
import type { Placement, PartType } from '../../shared/sim/types';
import type { LevelByIdResponse, PlaytestQueueResponse, RateLevelResponse } from '../../shared/api';

type ListEntry = { id: string; title: string; creatorUsername: string };
type PlacedEntry = { placement: Placement; mesh: object };
type Phase = 'list' | 'playing' | 'rating';

export class Playtest extends Scene {
  private world: World | null = null;
  private phase: Phase = 'list';

  private levels: ListEntry[] = [];
  private currentLevel: LevelDef | null = null;
  private placed: PlacedEntry[] = [];
  private remaining: Partial<Record<PartType, number>> = {};
  private selected: PartType | null = null;

  private titleText: GameObjects.Text | null = null;
  private hintText: GameObjects.Text | null = null;
  private rowButtons: GameObjects.Text[] = [];
  private paletteButtons: Map<PartType, GameObjects.Text> = new Map();

  constructor() {
    super('Playtest');
  }

  init(): void {
    this.world = null;
    this.phase = 'list';
    this.levels = [];
    this.currentLevel = null;
    this.placed = [];
    this.remaining = {};
    this.selected = null;
    this.titleText = null;
    this.hintText = null;
    this.rowButtons = [];
    this.paletteButtons = new Map();
  }

  create(): void {
    this.world = this.game.registry.get('world') as World;
    this.world.showEditorBase();

    this.titleText = this.add
      .text(24, 20, 'Playtest community levels', { fontFamily: 'Georgia, serif', fontSize: '22px', color: '#f2c879' })
      .setScrollFactor(0);
    this.hintText = this.add
      .text(24, 52, 'Loading…', { fontFamily: 'Georgia, serif', fontSize: '15px', color: '#cbb8d8' })
      .setScrollFactor(0);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.input.hitTestPointer(pointer).length > 0) return;
      if (this.phase === 'playing') this.handlePlayTap(pointer.x, pointer.y);
    });

    void this.loadQueue();
  }

  private clearRowButtons(): void {
    for (const b of this.rowButtons) b.destroy();
    this.rowButtons = [];
    for (const b of this.paletteButtons.values()) b.destroy();
    this.paletteButtons.clear();
  }

  private makeButton(x: number, y: number, text: string, onClick: () => void, track = true): GameObjects.Text {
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
    if (track) this.rowButtons.push(button);
    return button;
  }

  // ---- List phase ----

  private async loadQueue(): Promise<void> {
    try {
      const response = await fetch('/api/levels/playtest');
      if (!response.ok) throw new Error(`API error: ${response.status}`);
      const data = (await response.json()) as PlaytestQueueResponse;
      this.levels = data.levels;
      this.showList();
    } catch (error) {
      console.error('Failed to load playtest queue:', error);
      this.hintText?.setText('Could not load the playtest queue.');
    }
  }

  private showList(): void {
    this.phase = 'list';
    this.clearRowButtons();
    this.world?.showEditorBase();

    if (this.levels.length === 0) {
      this.hintText?.setText('No community levels waiting for playtesting right now.');
    } else {
      this.hintText?.setText('Tap a level to try it, then rate how fun it is.');
      this.levels.forEach((level, i) => {
        this.makeButton(24, 90 + i * 46, `${level.title} — by u/${level.creatorUsername}`, () =>
          void this.loadLevelForPlaytest(level.id)
        );
      });
    }

    this.makeButton(24, this.scale.height - 60, 'Back to Menu', () => this.scene.start('MainMenu'));
  }

  // ---- Playing phase ----

  private async loadLevelForPlaytest(id: string): Promise<void> {
    const world = this.world;
    if (!world) return;
    try {
      const response = await fetch(`/api/levels/${id}`);
      if (!response.ok) throw new Error(`API error: ${response.status}`);
      const data = (await response.json()) as LevelByIdResponse;

      this.currentLevel = data.level;
      this.remaining = { ...data.level.partsBudget };
      this.placed = [];
      this.selected = null;
      this.phase = 'playing';

      world.loadLevel(data.level);
      this.titleText?.setText(data.level.title);
      this.hintText?.setText('Tap a part below, then tap the shaft to place it.');
      this.buildPlayUI();
    } catch (error) {
      console.error('Failed to load level:', error);
      this.hintText?.setText('Could not load that level.');
    }
  }

  private buildPlayUI(): void {
    this.clearRowButtons();
    const startY = this.scale.height - 130;

    PART_ORDER.forEach((part, i) => {
      const button = this.makeButton(24 + i * 190, startY, this.paletteLabel(part), () => this.selectPart(part), false);
      this.paletteButtons.set(part, button);
    });
    this.makeButton(this.scale.width - 140, startY + 60, 'GO', () => void this.runGo());
    this.makeButton(24, startY + 60, 'Give up & rate', () => void this.beginRating());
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

  private selectPart(part: PartType): void {
    if (this.phase !== 'playing') return;
    if ((this.remaining[part] ?? 0) <= 0) return;
    this.selected = this.selected === part ? null : part;
    this.refreshPalette();
  }

  private handlePlayTap(x: number, y: number): void {
    const world = this.world;
    if (this.phase !== 'playing' || !world || !this.currentLevel) return;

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
    if (!selected) return;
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

  private async runGo(): Promise<void> {
    const world = this.world;
    if (this.phase !== 'playing' || !world) return;

    this.hintText?.setText('Watching it cascade…');
    const placements = this.placed.map((entry) => entry.placement);
    const score = await world.runSimulation(placements);

    this.hintText?.setText(score.solved ? 'Solved! Rate how fun this level was.' : 'Did not reach the goal. Rate it anyway?');
    await this.beginRating();
  }

  // ---- Rating phase ----

  private async beginRating(): Promise<void> {
    this.phase = 'rating';
    this.clearRowButtons();

    const startY = this.scale.height - 100;
    for (let stars = 1; stars <= 5; stars++) {
      this.makeButton(24 + (stars - 1) * 70, startY, '★'.repeat(stars), () => void this.submitRating(stars));
    }
    this.makeButton(24, startY - 44, 'Skip rating', () => this.finishLevel());
  }

  private async submitRating(fun: number): Promise<void> {
    const level = this.currentLevel;
    if (!level) return;

    try {
      const response = await fetch('/api/levels/rate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ levelId: level.id, fun }),
      });
      const data = (await response.json()) as RateLevelResponse;
      showToast(data.ok ? 'Thanks for rating!' : (data.reason ?? 'Could not submit rating.'));
    } catch (error) {
      console.error('Failed to submit rating:', error);
      showToast('Could not submit rating.');
    }

    this.finishLevel();
  }

  private finishLevel(): void {
    this.levels = this.levels.filter((entry) => entry.id !== this.currentLevel?.id);
    this.currentLevel = null;
    this.titleText?.setText('Playtest community levels');
    this.showList();
  }
}
