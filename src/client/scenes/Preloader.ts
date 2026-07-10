import { Scene } from 'phaser';

export class Preloader extends Scene {
  constructor() {
    super('Preloader');
  }

  create(): void {
    // Seam for future asset loading (SFX, part icons). The 3D diorama is the visual
    // layer, so there's nothing to preload yet.
    this.scene.start('MainMenu');
  }
}
