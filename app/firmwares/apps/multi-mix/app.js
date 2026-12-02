// The MULTI-MIX settings page's script. Written in this repo (like the Audio Lab),
// laid out like the 32bit Master's page. AppHost.tsx runs it on the shadow root:
// document, window, the listeners and the timers are scoped to it, and the
// returned function closes it (the serial port, the reconnect after a restart).
//
// The module's USB serial console (firmware 0.4.0 and newer), lines ending in
// '\n' in, CRLF lines out; the console echoes what it is sent and prints "> ":
//   cfg                      -> cfg name=<name>, cfg pot=<lin|log>, cfg cc=<lin|log|ilog>,
//                               cfg rtna=<jack|usb|both>, cfg rtnb=<..>, cfg end
//   cfg name <text>          -> cfg ok name          cfg pot <lin|log>  -> cfg ok pot
//   cfg cc <lin|log|ilog>    -> cfg ok cc            cfg rtn a|b <..>   -> cfg ok rtn a|b
//   cfg save                 -> cfg ok save          cfg reset          -> cfg ok reset
//   any of them              -> cfg err <reason>
// and the console's own: status (the firmware version), reboot (restart).
import { MULTIMIX_DEMO } from './demo.js';

export default function run(document, window, addEventListener, matchMedia, setInterval, setTimeout) {

const CHOICES = { pot: ['lin', 'log'], cc: ['lin', 'log', 'ilog'], rtna: ['jack', 'usb', 'both'], rtnb: ['jack', 'usb', 'both'] };
const SET_LINE = { name: (v) => `cfg name ${v}`, pot: (v) => `cfg pot ${v}`, cc: (v) => `cfg cc ${v}`, rtna: (v) => `cfg rtn a ${v}`, rtnb: (v) => `cfg rtn b ${v}` };
const OK_LINE = { name: 'cfg ok name', pot: 'cfg ok pot', cc: 'cfg ok cc', rtna: 'cfg ok rtn a', rtnb: 'cfg ok rtn b' };
const KEY_NAME = { name: 'device name', pot: 'pot law', cc: 'knob CC law', rtna: 'Return A source', rtnb: 'Return B source' };
// Knob position p (0..1) -> CC value
const LAWS = { lin: (p) => p, log: (p) => p * p * p, ilog: (p) => Math.cbrt(p) };
const LAW_NAME = { lin: 'Linear', log: 'Log', ilog: 'Inverse log' };
const ccOf = (law, p) => Math.round(127 * LAWS[law](p));
const NAME_MAX = 32;
const MIN_VERSION = '0.4.0';
const REPLY_MS = 2000, QUERY_MS = 2500, HELLO_TRIES = 12, HELLO_MS = 400, RECONNECT_MS = 25000;
const POT_TEXT = {
  lin: 'Linear: the gain follows the knob, half way is half the level.',
  log: 'Log (audio taper): the level moves evenly in dB over the knob’s travel, so quiet levels are easier to set.',
};
const RTN_TEXT = {
  jack: (x, n) => `RETURN ${x} mixes the RTN ${x} jack only; the computer’s RTN ${x} channel (USB out ${n}) is left out.`,
  usb: (x, n) => `RETURN ${x} mixes the computer’s RTN ${x} channel (USB out ${n}) only; the jack is left out.`,
  both: (x, n) => `RETURN ${x} mixes the RTN ${x} jack and the computer’s RTN ${x} channel (USB out ${n}) added. This is the default, as in 0.3.0.`,
};

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = {
  link: null, demo: false, version: null, cfg: null, ready: false, unsaved: false, nameDue: false,
  pending: [], query: null, onReboot: null, reconnect: 0, layout: '', closed: false,
};
// The demo module's flash: what Save stored survives Restart, like the module.
let demoFlash = null;

// ---------------------------------------------------------------- phone layout
//
// Phones and small tablets: the settings under a thin status bar, the side panel a
// drawer behind the menu button (the browser's back closes it), notes as toasts.
const MOBILE_MQ = matchMedia('(max-width: 900px), (pointer: coarse) and (max-height: 520px)');
const isMobile = () => state.layout === 'm';
function layout() {
  const m = MOBILE_MQ.matches;
  document.body.classList.toggle('mobile', m);
  if (!m) document.body.classList.remove('side-open');
  state.layout = m ? 'm' : 'd';
}
layout();
addEventListener('resize', layout);
MOBILE_MQ.addEventListener('change', layout);

function openLayer(cls) {
  if (!isMobile() || document.body.classList.contains(cls)) return;
  document.body.classList.add(cls);
  history.pushState({ layer: cls }, '');
}
// Closed at once; the history entry it pushed is taken back after (its popstate ignored).
let backs = 0;
function closeLayer(cls) {
  if (!document.body.classList.contains(cls)) return;
  document.body.classList.remove(cls);
  if (history.state && history.state.layer === cls) { backs++; history.back(); }
}
addEventListener('popstate', () => {
  if (backs) { backs--; return; }
  document.body.classList.remove('side-open');
});

// ---------------------------------------------------------------- links

// Bytes -> lines (CR dropped), for the port and the demo alike.
function lineSplitter(onLine) {
  let rest = '';
  return (text) => {
    rest += text;
    const lines = rest.split('\n');
    rest = lines.pop();
    for (const line of lines) onLine(line.replace(/\r/g, ''));
  };
}

// The module over Web Serial: lines in, lines out. Any baud rate works (USB CDC);
// never 1200, which restarts the module into its DFU bootloader when the port closes.
class SerialLink {
  constructor(port, onLine, onClose) { this.port = port; this.feed = lineSplitter(onLine); this.onClose = onClose; this.open = false; }
  async start() {
    await this.port.open({ baudRate: 115200 });
    // the console only talks while DTR is set (most systems set it on open anyway)
    try { await this.port.setSignals({ dataTerminalReady: true }); } catch { /* not supported */ }
    this.open = true;
    this.writer = this.port.writable.getWriter();
    this.readLoop();
  }
  async readLoop() {
    const decoder = new TextDecoder();
    try {
      this.reader = this.port.readable.getReader();
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        this.feed(decoder.decode(value, { stream: true }));
      }
    } catch { /* unplugged */ }
    try { this.reader.releaseLock(); } catch { /* gone */ }
    if (this.open) { this.open = false; this.onClose(); }
  }
  send(line) {
    if (!this.open) return;
    this.writer.write(new TextEncoder().encode(line + '\n')).catch(() => {});
  }
  async close() {
    this.open = false;
    try { await this.reader.cancel(); } catch { /* closed */ }
    try { this.writer.releaseLock(); } catch { /* closed */ }
    try { await this.port.close(); } catch { /* closed */ }
  }
}

// No module: a console that answers like the firmware, echo and prompts included,
// so the page reads it exactly as it reads the module. `old`: a firmware before 0.4.0.
class DemoLink {
  constructor(onLine, old) {
    this.feed = lineSplitter(onLine);
    this.old = old;
    this.open = false;
    this.values = { ...(demoFlash || MULTIMIX_DEMO.defaults) };
  }
  async start() {
    this.open = true;
    this.out('\r\nBread Modular Multi-Mix console. Type help.\r\n> ');
  }
  out(text) { setTimeout(() => { if (this.open) this.feed(text); }, 15); }
  send(line) {
    if (!this.open) return;
    this.out(line + '\r\n' + this.reply(line.trim()) + '> ');
  }
  reply(cmd) {
    const v = this.values;
    if (cmd === '' || cmd === 'status') {
      return `\r\nBread Modular Multi-Mix firmware ${this.old ? MULTIMIX_DEMO.oldVersion : MULTIMIX_DEMO.version} (demo)\r\n`
        + 'MCU:   up 42 s, last reset: power on\r\nUSB:   configured, high speed\r\n';
    }
    if (cmd === 'reboot') return 'rebooting\r\n';
    if (this.old || !/^cfg\b/.test(cmd)) return '\r\ncommands:\r\n  status        firmware, USB, codec ...\r\n';
    const w = cmd.split(' ');
    if (cmd === 'cfg') {
      return `cfg name=${v.name}\r\ncfg pot=${v.pot}\r\ncfg cc=${v.cc}\r\ncfg rtna=${v.rtna}\r\ncfg rtnb=${v.rtnb}\r\ncfg end\r\n`;
    }
    if (w[1] === 'name') {
      const name = cmd.slice('cfg name '.length);
      if (!validName(name)) return 'cfg err name: 1-32 printable characters, no =\r\n';
      v.name = name;
      return 'cfg ok name\r\n';
    }
    if ((w[1] === 'pot' || w[1] === 'cc') && w.length === 3) {
      if (!CHOICES[w[1]].includes(w[2])) return `cfg err ${w[1]}: ${CHOICES[w[1]].join(' | ')}\r\n`;
      v[w[1]] = w[2];
      return `cfg ok ${w[1]}\r\n`;
    }
    if (w[1] === 'rtn' && (w[2] === 'a' || w[2] === 'b') && w.length === 4) {
      if (!CHOICES.rtna.includes(w[3])) return 'cfg err rtn: jack | usb | both\r\n';
      v['rtn' + w[2]] = w[3];
      return `cfg ok rtn ${w[2]}\r\n`;
    }
    if (cmd === 'cfg save') { demoFlash = { ...v }; return 'cfg ok save\r\n'; }
    if (cmd === 'cfg reset') { Object.assign(v, MULTIMIX_DEMO.defaults); return 'cfg ok reset\r\n'; }
    return 'cfg err unknown command\r\n';
  }
  async close() { this.open = false; }
}

// ---------------------------------------------------------------- the console's lines

function onLine(raw) {
  // the prompt ("> ") starts the next line, before the echo of what was sent
  const line = raw.replace(/^(?:> ?)+/, '');
  if (!line) return;
  let m;
  if ((m = /^Bread Modular Multi-Mix firmware (\S+)/.exec(line))) { state.version = m[1]; return; }
  if (line === 'rebooting') { if (state.onReboot) state.onReboot(); return; }
  // what the page sent, echoed: "cfg", "cfg pot log", ... (a reply has "=", "ok" or "err")
  if ((m = /^cfg (name|pot|cc|rtna|rtnb)=(.*)$/.exec(line))) {
    logLine('← ' + line);
    if (state.query) state.query.values[m[1]] = m[2];
  } else if (line === 'cfg end') {
    logLine('← ' + line);
    if (state.query) state.query.finish();
  } else if ((m = /^cfg ok (.+)$/.exec(line))) {
    logLine('← ' + line);
    settle('cfg ok ' + m[1].trim());
  } else if ((m = /^cfg err\b ?(.*)$/.exec(line))) {
    logLine('← ' + line);
    if (state.pending.length) settle(null, m[1] || 'error');
    else if (state.query) state.query.fail('error: ' + (m[1] || 'error'));
  }
}

function send(line) {
  if (!state.link) return;
  if (/^cfg\b/.test(line) || line === 'reboot') logLine('→ ' + line);
  state.link.send(line);
}

// A command and the "cfg ok .." it waits for. Replies come in the order sent.
function request(line, ok) {
  return new Promise((resolve, reject) => {
    if (!state.link) { reject(new Error('not connected')); return; }
    const p = { ok, resolve, reject };
    p.timer = setTimeout(() => {
      const i = state.pending.indexOf(p);
      if (i >= 0) state.pending.splice(i, 1);
      reject(new Error('no answer from the module'));
    }, REPLY_MS);
    state.pending.push(p);
    send(line);
  });
}
function settle(okLine, err) {
  const i = okLine ? state.pending.findIndex((p) => p.ok === okLine) : 0;
  if (i < 0 || !state.pending.length) return;
  const [p] = state.pending.splice(i, 1);
  clearTimeout(p.timer);
  if (okLine) p.resolve(); else p.reject(new Error(err));
}

// `cfg`: all the settings, or { error } (no answer: a firmware before 0.4.0).
function query() {
  if (state.query) return state.query.promise;
  const q = { values: {} };
  q.promise = new Promise((resolve) => {
    const done = (result) => {
      clearTimeout(q.timer);
      if (state.query === q) state.query = null;
      resolve(result);
    };
    q.finish = () => {
      const v = q.values;
      const bad = typeof v.name !== 'string' || Object.keys(CHOICES).some((k) => !CHOICES[k].includes(v[k]));
      done(bad ? { error: 'The module answered with settings this page does not know: update the page (reload it).' } : { values: { ...v } });
    };
    q.fail = (error) => done({ error });
    q.timer = setTimeout(() => done({ error: 'timeout' }), QUERY_MS);
  });
  state.query = q;
  send('cfg');
  return q.promise;
}

// ---------------------------------------------------------------- the page

function validName(v) { return v.length >= 1 && v.length <= NAME_MAX && /^[\x20-\x7e]*$/.test(v) && !v.includes('='); }
function nameProblem(v) {
  if (!v.length) return 'The name needs at least one character.';
  if (v.length > NAME_MAX) return `At most ${NAME_MAX} characters.`;
  if (v.includes('=')) return 'The name cannot have an = in it.';
  if (!/^[\x20-\x7e]*$/.test(v)) return 'Plain ASCII only: letters, digits, spaces and punctuation (no accents or emoji).';
  return '';
}

function render() {
  const cfg = state.cfg, ready = state.ready;
  document.body.classList.toggle('ready', ready);
  for (const key of Object.keys(CHOICES)) {
    for (const b of $(key).querySelectorAll('button')) {
      const sel = !!cfg && b.dataset.v === cfg[key];
      b.classList.toggle('sel', sel);
      b.setAttribute('aria-checked', String(sel));
      b.disabled = !ready;
    }
  }
  $('potText').textContent = POT_TEXT[cfg ? cfg.pot : 'lin'];
  $('rtnaText').textContent = RTN_TEXT[cfg ? cfg.rtna : 'both']('A', 3);
  $('rtnbText').textContent = RTN_TEXT[cfg ? cfg.rtnb : 'both']('B', 4);
  drawCurve(cfg ? cfg.cc : 'lin');
  const input = $('name');
  input.disabled = !ready;
  if (!state.nameEditing) input.value = cfg ? cfg.name : '';
  nameInput();
  $('restart').disabled = !ready;
  $('restartRow').classList.toggle('due', state.nameDue);
  $('restartText').textContent = state.nameDue
    ? 'The computer still shows the old name. Restart the module (the settings are saved first), or unplug it and plug it back in.'
    : 'A new name takes effect after the module re-enumerates on USB: restart it here, or unplug it and plug it back in.';
  $('save').disabled = !ready;
  $('reset').disabled = !ready;
}

// The CC law: CC value (y) over knob position (x), all three laws, the chosen one lit.
function drawCurve(law) {
  const X0 = 30, X1 = 210, Y0 = 130, Y1 = 12;
  const x = (p) => X0 + (X1 - X0) * p, y = (cc) => Y0 - (Y0 - Y1) * cc / 127;
  let s = '';
  for (const f of [0.25, 0.5, 0.75]) {
    s += `<line class="gl" x1="${x(f)}" y1="${Y1}" x2="${x(f)}" y2="${Y0}"/><line class="gl" x1="${X0}" y1="${y(127 * f)}" x2="${X1}" y2="${y(127 * f)}"/>`;
  }
  s += `<line class="gl0" x1="${X0}" y1="${Y0}" x2="${X1}" y2="${Y0}"/><line class="gl0" x1="${X0}" y1="${Y1}" x2="${X0}" y2="${Y0}"/>`;
  s += `<text class="ax" x="${X0 - 4}" y="${Y0 + 3}" text-anchor="end">0</text><text class="ax" x="${X0 - 4}" y="${Y1 + 3}" text-anchor="end">127</text>`;
  s += `<text class="ax" x="${X0 - 4}" y="${y(63.5) + 3}" text-anchor="end">CC</text>`;
  s += `<text class="ax" x="${X0}" y="${Y0 + 13}">CCW</text><text class="ax" x="${(X0 + X1) / 2}" y="${Y0 + 13}" text-anchor="middle">knob</text><text class="ax" x="${X1}" y="${Y0 + 13}" text-anchor="end">CW</text>`;
  const path = (l) => {
    const pts = [];
    for (let i = 0; i <= 90; i++) { const p = i / 90; pts.push(`${x(p).toFixed(1)},${y(ccOf(l, p)).toFixed(1)}`); }
    return `<polyline class="cv${l === law ? ' sel' : ''}" points="${pts.join(' ')}"/>`;
  };
  for (const l of Object.keys(LAWS)) if (l !== law) s += path(l);
  s += path(law);
  const half = ccOf(law, 0.5);
  s += `<line class="markline" x1="${x(0.5)}" y1="${Y0}" x2="${x(0.5)}" y2="${y(half)}"/><line class="markline" x1="${X0}" y1="${y(half)}" x2="${x(0.5)}" y2="${y(half)}"/>`;
  s += `<circle class="mark" cx="${x(0.5)}" cy="${y(half)}" r="3"/>`;
  $('curve').innerHTML = s;
  $('curve').setAttribute('aria-label', `${LAW_NAME[law]} CC law: CC value against knob position`);
  $('curveText').innerHTML = `<b>${LAW_NAME[law]}</b><br>Knob at 25 %: CC ${ccOf(law, 0.25)}<br>Knob at 50 %: CC ${half}<br>Knob at 75 %: CC ${ccOf(law, 0.75)}`;
}

function nameInput() {
  const input = $('name'), v = input.value.trim();
  const problem = input.value ? nameProblem(v) : (state.ready ? nameProblem('') : '');
  input.classList.toggle('bad', !!problem && state.ready);
  $('nameCount').textContent = `${v.length} / ${NAME_MAX}`;
  const changed = !!state.cfg && v !== state.cfg.name;
  $('nameSave').disabled = !state.ready || !!problem || !changed;
  const msg = $('nameMsg');
  msg.classList.toggle('error', !!problem && state.ready);
  msg.textContent = !state.ready ? '' : problem || (changed ? 'Press Save (or Enter) to send the name to the module.' : '');
}

function setUnsaved(on) {
  state.unsaved = on;
  $('unsaved').classList.toggle('hidden', !on);
  $('barSave').hidden = !on;
}

function note(text, error) {
  $('note').textContent = text;
  $('note').classList.toggle('error', !!error);
  $('gateNote').textContent = text;
  $('gateNote').classList.toggle('error', !!error);
  const b = document.body.classList;
  if (isMobile() && b.contains('live') && !b.contains('side-open')) toast(text, error);
}
// Phone: a note shows for a moment at the bottom (the side panel is out of sight).
let toastTimer = 0;
function toast(text, error) {
  const t = $('toast');
  t.textContent = text;
  t.classList.toggle('error', !!error);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, error ? 5000 : 2800);
}
function logLine(text) {
  const log = $('log');
  log.textContent = (log.textContent + text + '\n').split('\n').slice(-40).join('\n');
  log.scrollTop = log.scrollHeight;
}

function setLink(text, on) {
  for (const [badge, label] of [['link', 'linkText'], ['barLink', 'barLinkText'], ['gateLink', 'gateLinkText']]) {
    $(label).textContent = text;
    $(badge).classList.toggle('on', !!on);
  }
  $('connect').textContent = state.link ? 'Disconnect' : 'Connect';
  $('connect').classList.toggle('primary', !state.link);
  $('gateConnect').disabled = !!state.link;
  $('fw').textContent = state.version ? state.version + (state.demo ? ' (demo)' : '') : '–';
  $('port').textContent = state.link ? (state.demo ? 'Demo' : 'USB serial') : '–';
  $('version').textContent = state.version ? `firmware ${state.version}${state.demo ? ' (demo)' : ''}` : 'mixer settings';
}
// Phone: the settings (and the bar's buttons) once the module has answered.
function setLive(on) {
  document.body.classList.toggle('live', on);
  if (!on) closeLayer('side-open');
}
function showOld(text) {
  $('oldfw').hidden = !text;
  if (text) $('oldfwText').textContent = text;
}

function versionBelow(v, min) {
  const a = v.split(/[.-]/).map((n) => parseInt(n, 10) || 0), b = min.split('.').map(Number);
  for (let i = 0; i < b.length; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) < b[i];
  return false;
}

// ---------------------------------------------------------------- connection

function stopReconnect() {
  if (state.reconnect) { clearInterval(state.reconnect); state.reconnect = 0; }
}

async function disconnect(reason) {
  const link = state.link;
  state.link = null;
  state.ready = false;
  state.version = null;
  for (const p of state.pending.splice(0)) { clearTimeout(p.timer); p.reject(new Error('disconnected')); }
  if (state.query) state.query.fail('disconnected');
  if (link) await link.close();
  setUnsaved(false);
  setLive(false);
  showOld('');
  setLink('Not connected', false);
  render();
  if (reason) note(reason, true);
}

// Opens the link and reads the module. `quiet`: a reconnect, no note if the port does not open.
async function connect(link, demo, quiet) {
  await disconnect();
  state.demo = demo;
  state.cfg = null;
  state.nameEditing = false;
  state.link = link;
  try { await link.start(); } catch (e) {
    state.link = null;
    setLink(quiet ? 'Restarting\u2026' : 'Not connected', false);
    if (!quiet) note('Could not open the port: ' + e.message, true);
    return false;
  }
  setLink(demo ? 'Demo mode' : 'Connecting…', demo);
  // The module may still be starting: ask until it says which firmware it runs.
  for (let i = 0; i < HELLO_TRIES && state.link === link && !state.version; i++) {
    send('status');
    await sleep(HELLO_MS);
  }
  if (state.link !== link) return false;
  if (!state.version) {
    await disconnect(quiet ? '' : 'No answer from the module. Is this a MULTI-MIX, and is its firmware running?');
    if (quiet) setLink('Restarting\u2026', false);
    return false;
  }
  await sleep(150);  // the rest of the status lines
  if (state.link !== link) return false;
  setLink(demo ? 'Demo mode' : 'Connected', true);
  setLive(true);
  const r = await query();
  if (state.link !== link) return false;
  if (r.values) {
    state.cfg = r.values;
    state.ready = true;
    render();
    note(demo
      ? 'Demo mode: every control works on the page, nothing is sent to a module.'
      : 'Connected. Changes are heard at once; press “Save to module” to keep them after power-off.');
  } else if (r.error === 'timeout') {
    const old = versionBelow(state.version, MIN_VERSION);
    showOld(old
      ? `This module runs firmware ${state.version}. Update it, then connect again.`
      : `The module (firmware ${state.version}) did not answer the settings query. Update it, then connect again.`);
    render();
    note('This page needs firmware 0.4.0 or newer.', true);
  } else {
    render();
    note(r.error, true);
  }
  return true;
}

// ---------------------------------------------------------------- the controls

async function setValue(key, value) {
  if (!state.ready || !state.cfg || state.cfg[key] === value) return;
  const before = state.cfg[key];
  state.cfg[key] = value;
  render();
  try {
    await request(SET_LINE[key](value), OK_LINE[key]);
    setUnsaved(true);
    if (key === 'name') state.nameDue = true;
    render();
    return true;
  } catch (e) {
    if (!state.link) return false;
    if (state.cfg) state.cfg[key] = before;
    render();
    note(`The module did not take the ${KEY_NAME[key]}: ${e.message}`, true);
    resync();
    return false;
  }
}
// After an error: the module's settings as they are.
async function resync() {
  const link = state.link;
  const r = await query();
  if (state.link !== link || !r.values) return;
  state.cfg = r.values;
  render();
}

for (const key of Object.keys(CHOICES)) {
  $(key).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && !b.disabled) setValue(key, b.dataset.v);
  });
  // arrow keys move along the choices (radio group)
  $(key).addEventListener('keydown', (e) => {
    if (!state.cfg || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const list = CHOICES[key], i = list.indexOf(state.cfg[key]);
    const j = Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1)));
    if (j === i) return;
    e.preventDefault();
    setValue(key, list[j]);
    $(key).querySelectorAll('button')[j].focus();
  });
}

const nameField = $('name');
nameField.addEventListener('input', () => { state.nameEditing = true; nameInput(); });
nameField.addEventListener('blur', () => { if (state.cfg && nameField.value.trim() === state.cfg.name) state.nameEditing = false; });
nameField.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); saveName(); }
  if (e.key === 'Escape' && state.cfg) { nameField.value = state.cfg.name; state.nameEditing = false; nameInput(); }
});
$('nameSave').onclick = () => saveName();
async function saveName() {
  const v = nameField.value.trim();
  if (!state.ready || !state.cfg || nameProblem(v) || v === state.cfg.name) return;
  nameField.value = v;
  state.nameEditing = false;
  if (await setValue('name', v)) {
    note(`Name set to “${v}”. Restart the module to see it on your computer.`);
  }
}

async function save() {
  if (!state.ready) return false;
  try {
    await request('cfg save', 'cfg ok save');
    setUnsaved(false);
    note('Saved in the module: the settings stay after power-off.');
    return true;
  } catch (e) {
    if (state.link) note('The module did not save the settings: ' + e.message, true);
    return false;
  }
}
$('save').onclick = () => save();
$('barSave').onclick = () => save();

$('reset').onclick = async () => {
  if (!state.ready) return;
  if (!confirm('Back to the default settings? They are not stored until you press Save to module.')) return;
  const link = state.link;
  try {
    await request('cfg reset', 'cfg ok reset');
  } catch (e) {
    if (state.link) note('The module did not reset the settings: ' + e.message, true);
    return;
  }
  setUnsaved(true);
  state.nameEditing = false;
  const r = await query();
  if (state.link !== link) return;
  if (r.values) {
    if (state.cfg && r.values.name !== state.cfg.name) state.nameDue = true;
    state.cfg = r.values;
  }
  render();
  note('Back to the defaults. Press “Save to module” to keep them after power-off.');
};

// Restart: save (when there are changes), `reboot`, close the port, and connect
// again when the module is back on USB (a port this page may use already).
$('restart').onclick = async () => {
  if (!state.ready) return;
  const ask = 'Restart the module? The audio stops for a few seconds and the page connects again.'
    + (state.unsaved ? ' Your changes are saved to the module first.' : '');
  if (!confirm(ask)) return;
  if (state.unsaved && !(await save())) return;
  const link = state.link, demo = state.demo;
  const info = !demo && link.port && link.port.getInfo ? link.port.getInfo() : null;
  const rebooted = new Promise((resolve) => { state.onReboot = resolve; setTimeout(resolve, 800); });
  send('reboot');
  await rebooted;
  state.onReboot = null;
  if (state.link !== link) return;
  state.nameDue = false;
  await disconnect();
  setLink('Restarting…', false);
  note('The module is restarting. The page connects again when it is back.');
  if (demo) {
    const old = link.old;
    setTimeout(() => { if (!state.link && !state.closed) connect(new DemoLink(onLine, old), true); }, 1500);
    return;
  }
  reconnect(info);
};

function reconnect(info) {
  stopReconnect();
  if (!('serial' in navigator)) return;
  const until = performance.now() + RECONNECT_MS;
  let trying = false;
  state.reconnect = setInterval(async () => {
    if (trying || state.closed) return;
    if (state.link) { stopReconnect(); return; }
    if (performance.now() > until) {
      stopReconnect();
      setLink('Not connected', false);
      note('The module did not come back. Press Connect once it is plugged in.', true);
      return;
    }
    trying = true;
    try {
      for (const port of await navigator.serial.getPorts()) {
        const i = port.getInfo();
        if (info && (i.usbVendorId !== info.usbVendorId || i.usbProductId !== info.usbProductId)) continue;
        if (!state.reconnect || state.link || state.closed) break;
        const link = serialLink(port);
        if (await connect(link, false, true)) { stopReconnect(); break; }
      }
    } catch { /* not back yet */ }
    trying = false;
  }, 1000);
}

function serialLink(port) {
  const link = new SerialLink(port, onLine, () => { if (state.link === link) disconnect('The module was unplugged.'); });
  return link;
}

$('gateConnect').onclick = () => $('connect').onclick();
$('gateDemo').onclick = () => $('demo').onclick();
$('menu').onclick = () => openLayer('side-open');
$('sideClose').onclick = $('scrim').onclick = () => closeLayer('side-open');

$('connect').onclick = async () => {
  stopReconnect();
  if (state.link) { await disconnect(); note('Disconnected.'); return; }
  if (!('serial' in navigator)) {
    note('This browser has no Web Serial. Use Chrome or Edge on a computer' + (isMobile() ? ', or try the demo.' : '.'), true);
    return;
  }
  let port;
  try { port = await navigator.serial.requestPort(); } catch { return; }
  if (state.closed) return;
  connect(serialLink(port), false);
};
$('demo').hidden = false;
$('gateDemo').hidden = false;
$('demo').onclick = () => { stopReconnect(); connect(new DemoLink(onLine, /^old$/.test(new URLSearchParams(location.search).get('demo') || '')), true); };
if (new URLSearchParams(location.search).has('demo')) $('demo').onclick();

window.addEventListener('beforeunload', (e) => {
  if (state.link && !state.demo && state.unsaved) { e.preventDefault(); e.returnValue = ''; }
});

render();

return () => {
  state.closed = true;
  stopReconnect();
  if (state.link) disconnect();
};
}
