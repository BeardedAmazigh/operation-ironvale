import { STATS_URL } from './config.js';

document.getElementById('stats-link').href = STATS_URL;
const stage = document.getElementById('stage');
import('./game/game.js')
  .then(({ mountGame }) => mountGame(stage))
  .catch((e) => {
    console.warn('Game unavailable', e);
    // most often a half-updated cache right after a new version went online (old and new files mixed):
    // say so and offer a reload that fetches every file again, instead of leaving a black screen
    const box = document.createElement('div');
    box.className = 'g-loadfail';
    const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
    box.innerHTML = `<h2 class="stencil">Operation Ironvale</h2>
      <p>${webgl ? 'The game could not start. This usually happens just after an update, when your browser mixes old and new files.' : 'Your browser does not support WebGL 2, which the game needs.'}</p>
      ${webgl ? '<button class="btn primary" type="button">Reload</button><small>If it persists: Ctrl + Shift + R (Cmd + Shift + R on a Mac).</small>' : ''}
      <code></code>`;
    box.querySelector('code').textContent = String(e?.message || e).slice(0, 300);
    box.querySelector('button')?.addEventListener('click', async () => {
      // fetch every script and style again, bypassing the cache, then reload
      const urls = [...new Set(performance.getEntriesByType('resource').map((r) => r.name).filter((u) => /\.(js|css)(\?|$)/.test(u)))];
      await Promise.all(urls.map((u) => fetch(u, { cache: 'reload' }).catch(() => {})));
      location.reload();
    });
    stage.appendChild(box);
  });
