/**
 * Keyboard controls: bindings are stored as physical key positions (KeyboardEvent.code), so the same
 * hand position works on every layout. Labels shown to the player follow the detected or chosen layout
 * (e.g. the "KeyW" position is labelled Z on AZERTY).
 */
export const ACTIONS = [
  ['forward', 'Drive forward'],
  ['back', 'Reverse'],
  ['left', 'Turn left'],
  ['right', 'Turn right'],
  ['ap', 'Armour-piercing round'],
  ['he', 'High-explosive round'],
  ['sp', 'Special round (HEAT / APCR / HESH)'],
  ['sniper', 'Sniper view'],
  ['mute', 'Mute sound'],
  ['pause', 'Pause'],
  ['board', 'Scoreboard (hold)'],
  ['reload', 'Reload magazine (autoloaders, autocannon)'],
  ['repair', 'Use repair kit'],
  ['siege', 'Siege mode (Swedish tank destroyer)'],
  ['mapSmaller', 'Minimap smaller'],
  ['mapBigger', 'Minimap bigger'],
];
const DEFAULTS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  ap: ['Digit1', 'Numpad1'], he: ['Digit2', 'Numpad2'], sp: ['Digit3', 'Numpad3'], sniper: ['ShiftLeft', 'ShiftRight'], mute: ['KeyM'], pause: ['KeyP', 'Escape'], board: ['Tab'], reload: ['KeyR'], repair: ['Digit4', 'Numpad4'], siege: ['KeyX'],
  mapSmaller: ['Minus', 'NumpadSubtract'], mapBigger: ['Equal', 'NumpadAdd'],
};
// Labels for physical positions that differ from QWERTY
const PRESETS = {
  qwerty: {},
  azerty: { KeyQ: 'A', KeyA: 'Q', KeyW: 'Z', KeyZ: 'W', KeyM: ',', Semicolon: 'M', Digit1: '1 (&)', Digit2: '2 (é)', Digit3: '3 (")', Digit4: "4 (')", Comma: ';', Minus: ')', Equal: '=' },
  qwertz: { KeyY: 'Z', KeyZ: 'Y' },
};
export const LAYOUT_NAMES = { qwerty: 'QWERTY', azerty: 'AZERTY', qwertz: 'QWERTZ' };

const load = () => { try { return JSON.parse(localStorage.getItem('ti:controls') || '{}'); } catch { return {}; } };

export class Controls {
  constructor() {
    const s = load();
    this.layoutPref = s.layout || 'auto';
    this.binds = { ...DEFAULTS, ...(s.binds || {}) };
    this.sens = s.sens || 1;
    this.invertY = !!s.invertY;
    this.carReverse = s.carReverse !== false;
    this.detected = { layout: 'qwerty', source: 'default' };
    this.map = null;   // real layout map from the browser, when available
    this.down = new Set();
    this.ready = this.detect();
  }

  async detect() {
    try {
      if (navigator.keyboard?.getLayoutMap) {
        const map = await navigator.keyboard.getLayoutMap();
        this.map = map;
        const q = map.get('KeyQ'), y = map.get('KeyY');
        this.detected = { layout: q === 'a' ? 'azerty' : y === 'z' ? 'qwertz' : 'qwerty', source: 'keyboard' };
        return this.detected;
      }
    } catch { /* not allowed in this context */ }
    const langs = (navigator.languages?.length ? navigator.languages : [navigator.language || '']).map((l) => l.toLowerCase());
    const lang = langs[0] || '';
    if (!lang) return (this.detected = { layout: 'qwerty', source: 'default' });
    let layout = 'qwerty';
    if (lang.startsWith('fr') && lang !== 'fr-ca') layout = 'azerty';
    else if (lang === 'nl-be') layout = 'azerty';
    else if (/^(de|cs|sk|hu|sl|hr)/.test(lang) || lang.endsWith('-ch') || lang.endsWith('-at')) layout = 'qwertz';
    return (this.detected = { layout, source: 'language', lang });
  }

  get layout() { return this.layoutPref === 'auto' ? this.detected.layout : this.layoutPref; }

  label(code) {
    if (!code) return '—';
    // Trust the browser's real map only when it matches the layout in use
    if (this.map && this.layoutPref === 'auto') {
      const k = this.map.get(code);
      if (k && code.startsWith('Digit')) { const d = code.slice(5); return k === d ? d : `${d} (${k})`; }
      if (k) return k.length === 1 ? k.toUpperCase() : k;
    }
    const p = PRESETS[this.layout]?.[code];
    if (p) return p;
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
    return ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', Space: 'Space', Escape: 'Esc',
      ControlLeft: 'Ctrl', AltLeft: 'Alt', Tab: 'Tab', Enter: 'Enter', CapsLock: 'Caps', Backquote: '`', Semicolon: ';', Comma: ',', Period: '.', Minus: '-', Equal: '=', NumpadSubtract: 'Num -', NumpadAdd: 'Num +' })[code] || code;
  }
  primary(action) { return this.label(this.binds[action]?.[0]); }
  /** Movement keys as one string, e.g. "ZQSD" on AZERTY. */
  moveKeys() { return ['forward', 'left', 'back', 'right'].map((a) => this.primary(a)).join(''); }

  /** Which action(s) a key event triggers. Falls back to the typed character when `code` is missing. */
  actionsFor(e) {
    const out = [];
    for (const [a] of ACTIONS) {
      if (this.binds[a]?.includes(e.code)) out.push(a);
      else if (!e.code && e.key && this.binds[a]?.some((c) => this.label(c).toLowerCase() === e.key.toLowerCase())) out.push(a);
    }
    return out;
  }
  press(e) { this.down.add(e.code || e.key?.toLowerCase()); }
  release(e) { this.down.delete(e.code || e.key?.toLowerCase()); }
  clear() { this.down.clear(); }
  isDown(action) {
    return (this.binds[action] || []).some((c) => this.down.has(c) || this.down.has(this.label(c).toLowerCase()));
  }

  rebind(action, code) {
    // free the key from any other action first
    for (const [a] of ACTIONS) if (a !== action) this.binds[a] = this.binds[a].filter((c) => c !== code);
    const rest = (this.binds[action] || []).slice(1).filter((c) => c !== code);
    this.binds[action] = [code, ...rest];
    this.save();
  }
  reset() { this.binds = { ...DEFAULTS }; this.sens = 1; this.invertY = false; this.carReverse = true; this.layoutPref = 'auto'; this.save(); }
  save() {
    const custom = {};
    for (const [a] of ACTIONS) if (this.binds[a].join() !== DEFAULTS[a].join()) custom[a] = this.binds[a];
    try { localStorage.setItem('ti:controls', JSON.stringify({ layout: this.layoutPref, binds: custom, sens: this.sens, invertY: this.invertY, carReverse: this.carReverse })); } catch { /* ignore */ }
  }
  detectedText() {
    const d = this.detected;
    if (d.source === 'keyboard') return `${LAYOUT_NAMES[d.layout]}, read from your keyboard`;
    if (d.source === 'language') return `${LAYOUT_NAMES[d.layout]}, guessed from your browser language (${d.lang})`;
    return 'not detected, using QWERTY';
  }
}
