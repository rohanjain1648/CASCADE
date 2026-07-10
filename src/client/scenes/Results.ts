import { Scene, GameObjects } from 'phaser';
import type { Score } from '../../shared/sim/types';

type ResultsData = { score: Score; streak: number; title: string; bestStyleScoreToday: number };

export class Results extends Scene {
  private resultsData: ResultsData | null = null;
  private banner: GameObjects.Text | null = null;
  private detail: GameObjects.Text | null = null;
  private again: GameObjects.Text | null = null;

  constructor() {
    super('Results');
  }

  init(data: ResultsData): void {
    this.resultsData = data;
    this.banner = null;
    this.detail = null;
    this.again = null;
  }

  create(): void {
    this.layout();
    this.scale.on('resize', () => this.layout());
  }

  private layout(): void {
    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    const scaleFactor = Math.min(width / 1024, height / 768, 1);
    const data = this.resultsData;
    if (!data) return;

    const headline = data.score.solved ? 'Solved!' : reasonHeadline(data.score.reason);
    const headlineColor = data.score.solved ? '#f2c879' : '#cbb8d8';

    if (!this.banner) {
      this.banner = this.add
        .text(0, 0, headline, {
          fontFamily: 'Georgia, serif',
          fontSize: '64px',
          color: headlineColor,
          stroke: '#1a1023',
          strokeThickness: 8,
        })
        .setOrigin(0.5);
    }
    this.banner.setPosition(width / 2, height * 0.34).setScale(scaleFactor);

    if (!this.detail) {
      const isNewBest = data.score.solved && data.score.styleScore >= data.bestStyleScoreToday;
      const lines = data.score.solved
        ? [
            `${data.title}`,
            `Time: ${(data.score.timeMs / 1000).toFixed(2)}s   Parts used: ${data.score.partsUsed}`,
            isNewBest ? `Style score: ${data.score.styleScore} — new best today!` : `Style score: ${data.score.styleScore}`,
            `Streak: ${data.streak} day${data.streak === 1 ? '' : 's'}`,
          ]
        : [`${data.title}`, 'The marble never reached the lantern.', 'Tap below to try again.'];

      this.detail = this.add
        .text(0, 0, lines.join('\n'), {
          fontFamily: 'Georgia, serif',
          fontSize: '22px',
          color: '#f2e8d5',
          align: 'center',
          lineSpacing: 10,
        })
        .setOrigin(0.5);
    }
    this.detail.setPosition(width / 2, height * 0.52).setScale(scaleFactor);

    if (!this.again) {
      this.again = this.add
        .text(0, 0, 'Play Again', {
          fontFamily: 'Georgia, serif',
          fontSize: '26px',
          color: '#120c18',
          backgroundColor: '#f2c879',
          padding: { x: 24, y: 12 },
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.scene.start('Hud'));
    }
    this.again.setPosition(width / 2, height * 0.72).setScale(scaleFactor);
  }
}

function reasonHeadline(reason: Score['reason']): string {
  if (reason === 'fell') return 'Lost in the workshop';
  return 'Out of time';
}
