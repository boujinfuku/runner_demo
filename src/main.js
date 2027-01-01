import { CyberRunnerGame } from './game.js';

function boot() {
  new CyberRunnerGame();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
