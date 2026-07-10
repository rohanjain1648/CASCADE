import { Scene, GameObjects } from 'phaser';

export class MainMenu extends Scene {
  private title: GameObjects.Text | null = null;
  private subtitle: GameObjects.Text | null = null;
  private playButton: GameObjects.Text | null = null;
  private buildButton: GameObjects.Text | null = null;
  private playtestButton: GameObjects.Text | null = null;

  constructor() {
    super('MainMenu');
  }

  init(): void {
    this.title = null;
    this.subtitle = null;
    this.playButton = null;
    this.buildButton = null;
    this.playtestButton = null;
  }

  create(): void {
    this.layout();
    this.scale.on('resize', () => this.layout());
  }

  private layout(): void {
    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    const scaleFactor = Math.min(width / 1024, height / 768, 1);

    if (!this.title) {
      this.title = this.add
        .text(0, 0, 'CASCADE', {
          fontFamily: 'Georgia, serif',
          fontSize: '96px',
          color: '#f2c879',
          stroke: '#1a1023',
          strokeThickness: 10,
        })
        .setOrigin(0.5);
    }
    this.title.setPosition(width / 2, height * 0.3).setScale(scaleFactor);

    if (!this.subtitle) {
      this.subtitle = this.add
        .text(0, 0, 'a workshop of falling things', {
          fontFamily: 'Georgia, serif',
          fontSize: '28px',
          color: '#cbb8d8',
          fontStyle: 'italic',
        })
        .setOrigin(0.5);
    }
    this.subtitle.setPosition(width / 2, height * 0.39).setScale(scaleFactor);

    const buttonStyle = {
      fontFamily: 'Georgia, serif',
      fontSize: '26px',
      color: '#120c18',
      backgroundColor: '#f2c879',
      padding: { x: 26, y: 12 },
    };
    const linkStyle = {
      fontFamily: 'Georgia, serif',
      fontSize: '20px',
      color: '#cbb8d8',
    };

    if (!this.playButton) {
      this.playButton = this.add
        .text(0, 0, "Play today's level", buttonStyle)
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.scene.start('Hud'));
    }
    this.playButton.setPosition(width / 2, height * 0.56).setScale(scaleFactor);

    if (!this.buildButton) {
      this.buildButton = this.add
        .text(0, 0, 'Build a level', linkStyle)
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.scene.start('Editor'));
    }
    this.buildButton.setPosition(width / 2, height * 0.67).setScale(scaleFactor);

    if (!this.playtestButton) {
      this.playtestButton = this.add
        .text(0, 0, 'Playtest community levels', linkStyle)
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.scene.start('Playtest'));
    }
    this.playtestButton.setPosition(width / 2, height * 0.75).setScale(scaleFactor);
  }
}
