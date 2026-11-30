import { STATS_URL } from './config.js';

document.getElementById('stats-link').href = STATS_URL;
const stage = document.getElementById('stage');
import('./game/game.js')
  .then(({ mountGame }) => mountGame(stage))
  .catch((e) => { console.warn('Game unavailable', e); stage.classList.add('no-webgl'); });
