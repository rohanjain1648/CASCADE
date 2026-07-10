import { Boot } from './scenes/Boot';
import { Preloader } from './scenes/Preloader';
import { MainMenu } from './scenes/MainMenu';
import { Hud } from './scenes/Hud';
import { Results } from './scenes/Results';
import { Editor } from './scenes/Editor';
import { Playtest } from './scenes/Playtest';
import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { World } from './three/World';

async function bootstrap(): Promise<void> {
  const threeContainer = document.getElementById('three-container');
  if (!threeContainer) throw new Error('Missing #three-container element');

  const world = new World(threeContainer);
  await world.init();

  const config: Phaser.Types.Core.GameConfig = {
    type: AUTO,
    parent: 'game-container',
    transparent: true,
    scale: {
      // Keep a fixed reference resolution but scale to fit the webview / device.
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 1024,
      height: 768,
    },
    scene: [Boot, Preloader, MainMenu, Hud, Results, Editor, Playtest],
  };

  const game = new Game(config);
  game.registry.set('world', world);
}

document.addEventListener('DOMContentLoaded', () => {
  void bootstrap();
});
