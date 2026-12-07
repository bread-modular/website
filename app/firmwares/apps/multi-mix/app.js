// The MULTI-MIX settings page's script. Written in this repo (like the Audio Lab),
// laid out like the 32bit Master's page. AppHost.tsx runs it on the shadow root:
// document, window, the listeners and the timers are scoped to it, and the
// returned function closes it (the serial port, the reconnect after a restart).
//
// The module's USB serial console (firmware 0.4.0 and newer), lines ending in
// '\n' in, CRLF lines out; the console echoes what it is sent and prints "> ":
//   cfg                      -> [cfg fw=<version>], cfg name=<name>, cfg pot=<lin|log>,
//                               cfg cc=<lin|log|ilog>, cfg rtna=<jack|usb|both>,
//                               cfg rtnb=<..>, cfg end   (other "cfg .." lines: ignored)
//   cfg name <text>          -> cfg ok name          cfg pot <lin|log>  -> cfg ok pot
//   cfg cc <lin|log|ilog>    -> cfg ok cc            cfg rtn a|b <..>   -> cfg ok rtn a|b
//   cfg save                 -> cfg ok save          cfg reset          -> cfg ok reset
//   any of them              -> cfg err <reason>
// and the console's own: status (the firmware version), reboot (restart).
//
// There is no Save button: every change is sent at once and stored in flash
// (`cfg save`) a moment after the last one. The firmware stops the audio around
// a flash write, so a save's reply can be slow; replies that come after their
// timeout are still taken (state.late).
import { MULTIMIX_DEMO } from './demo.js';

export default function run(document, window, addEventListener, matchMedia, setInterval, setTimeout) {

const CHOICES = { pot: ['lin', 'log'], cc: ['lin', 'log', 'ilog'], rtna: ['jack', 'usb', 'both'], rtnb: ['jack', 'usb', 'both'] };
const KEYS = ['name', ...Object.keys(CHOICES)];
const SET_LINE = { name: (v) => `cfg name ${v}`, pot: (v) => `cfg pot ${v}`, cc: (v) => `cfg cc ${v}`, rtna: (v) => `cfg rtn a ${v}`, rtnb: (v) => `cfg rtn b ${v}` };
const OK_LINE = { name: 'cfg ok name', pot: 'cfg ok pot', cc: 'cfg ok cc', rtna: 'cfg ok rtn a', rtnb: 'cfg ok rtn b' };
const KEY_NAME = { name: 'device name', pot: 'pot law', cc: 'knob CC law', rtna: 'Return A source', rtnb: 'Return B source' };
// Knob position p (0..1) -> CC value
const LAWS = { lin: (p) => p, log: (p) => p * p * p, ilog: (p) => Math.cbrt(p) };
const LAW_NAME = { lin: 'Linear', log: 'Log', ilog: 'Inverse log' };
const ccOf = (law, p) => Math.round(127 * LAWS[law](p));
const NAME_MAX = 32;
const MIN_VERSION = '0.4.0';
// QUERY_MS: the `cfg` query; REPLY_MS: a setting or `cfg save` (the flash write stops
// the audio for ~0.6 s); LATE_MS: how long a reply after its timeout is still taken.
const QUERY_MS = 2000, REPLY_MS = 4000, LATE_MS = 15000;
const SAVE_DELAY_MS = 600, NAME_DELAY_MS = 700;
const HELLO_TRIES = 12, HELLO_MS = 400, RECONNECT_MS = 25000;
const HAS_SERIAL = 'serial' in navigator;
const POT_TEXT = {
  lin: 'Linear: the gain follows the knob, half way is half the level.',
  log: 'Log (audio taper): the level moves evenly in dB over the knob’s travel, so quiet levels are easier to set.',
};
const RTN_TEXT = {
  jack: (x, n) => `RETURN ${x} mixes the RTN ${x} jack only; the computer’s RTN ${x} channel (USB out ${n}) is left out. This is the default.`,
  usb: (x, n) => `RETURN ${x} mixes the computer’s RTN ${x} channel (USB out ${n}) only; the jack is left out.`,
  both: (x, n) => `RETURN ${x} mixes the RTN ${x} jack and the computer’s RTN ${x} channel (USB out ${n}) added, as 0.3.0 did.`,
};

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const drop = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };
const state = {
  link: null, demo: false, version: null, fwCfg: null, cfg: null, ready: false, nocfg: false,
  nameDue: false, nameEditing: false, nameErr: '',
  // dirty: changes the module runs but has not stored yet; saveTimer: the save to come;
  // saving: saves in flight; saveErr: why the last save did not happen (the module's words)
  dirty: false, saveTimer: 0, saving: 0, saveErr: '',
  pending: [], late: [], query: null, onReboot: null, reconnect: 0, layout: '', closed: false,
};
// The demo module's flash: what it saved survives Restart, like the module.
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
  out(text, ms = 15) { setTimeout(() => { if (this.open) this.feed(text); }, ms); }
  send(line) {
    if (!this.open) return;
    const cmd = line.trim();
    this.out(line + '\r\n');
    // a flash write takes a moment on the module (the audio stops around it)
    this.out(this.reply(cmd) + '> ', cmd === 'cfg save' ? 350 : 15);
  }
  reply(cmd) {
    const v = this.values;
    const version = this.old ? MULTIMIX_DEMO.oldVersion : MULTIMIX_DEMO.version;
    if (cmd === '' || cmd === 'status') {
      return `\r\nBread Modular Multi-Mix firmware ${version} (demo)\r\n`
        + 'MCU:   up 42 s, last reset: power on\r\nUSB:   configured, high speed\r\n';
    }
    if (cmd === 'reboot') return 'rebooting\r\n';
    if (this.old || !/^cfg\b/.test(cmd)) return '\r\ncommands:\r\n  status        firmware, USB, codec ...\r\n';
    const w = cmd.split(' ');
    if (cmd === 'cfg') {
      return `cfg fw=${version}\r\ncfg name=${v.name}\r\ncfg pot=${v.pot}\r\ncfg cc=${v.cc}\r\ncfg rtna=${v.rtna}\r\ncfg rtnb=${v.rtnb}\r\ncfg end\r\n`;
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
  // What the page sent comes back as an echo ("cfg", "cfg pot log", ..): a reply
  // is "cfg ok ..", "cfg err ..", "cfg end" or, inside the query, "cfg <key>=<value>".
  const q = state.query;
  if ((m = /^cfg err\b ?(.*)$/.exec(line))) {
    logLine('← ' + line);
    const reason = m[1].trim() || 'error';
    if (q && !q.timedOut) q.fail(reason);
    else if (!settle(null, reason) && q) q.fail(reason);
  } else if ((m = /^cfg ok (.+)$/.exec(line))) {
    logLine('← ' + line);
    settle('cfg ok ' + m[1].trim());
  } else if (line === 'cfg end') {
    logLine('← ' + line);
    if (q) q.finish();
  } else if (q && (m = /^cfg ([A-Za-z0-9_.-]+)=(.*)$/.exec(line))) {
    logLine('← ' + line);
    if (m[1] === 'fw') q.fw = m[2].trim();
    else if (KEYS.includes(m[1])) q.values[m[1]] = m[2];
    // anything else is a newer firmware's: ignored
  }
}

function send(line) {
  if (!state.link) return;
  if (/^cfg\b/.test(line) || line === 'reboot') logLine('→ ' + line);
  state.link.send(line);
}

// One command at a time: each waits for the one before to be answered (or to time out),
// so a "cfg err" always belongs to the oldest command still waiting.
let chain = Promise.resolve();
function serial(task) {
  const p = chain.then(task);
  chain = p.catch(() => {});
  return p;
}

const noReply = (ms) => Object.assign(new Error(`no reply within ${ms / 1000} s`), { noReply: true });

// Sends a line on `link` and waits for its "cfg ok ..". Rejects with the module's own
// reason on "cfg err <reason>". After a timeout the command still listens (state.late):
// onLate(reason) is called when its reply comes after all (reason '' for ok).
function exchange(link, line, ok, ms, onLate) {
  return new Promise((resolve, reject) => {
    if (!link || state.link !== link) { reject(new Error('not connected')); return; }
    const p = { ok, resolve, reject, onLate };
    p.timer = setTimeout(() => {
      drop(state.pending, p);
      p.late = true;
      state.late.push(p);
      p.timer = setTimeout(() => drop(state.late, p), LATE_MS);
      reject(noReply(ms));
    }, ms);
    state.pending.push(p);
    send(line);
  });
}
// A reply, for the oldest command waiting for it (replies come in the order sent).
function settle(okLine, err) {
  const all = [...state.late, ...state.pending];
  const p = okLine ? all.find((x) => x.ok === okLine) : all[0];
  if (!p) return false;
  clearTimeout(p.timer);
  if (p.late) {
    drop(state.late, p);
    if (p.onLate) p.onLate(okLine ? '' : err);
  } else {
    drop(state.pending, p);
    if (okLine) p.resolve(); else p.reject(new Error(err));
  }
  return true;
}
function request(line, ok, onLate) {
  const link = state.link;
  return serial(() => exchange(link, line, ok, REPLY_MS, onLate));
}

// `cfg`: { values, fw } or { error, kind } (kind 'timeout': no answer at all,
// 'err': the module's "cfg err <reason>", 'bad': settings this page does not know).
// onLate(result): the answer, when it comes after the timeout.
function query(onLate) {
  const link = state.link;
  return serial(() => new Promise((resolve) => {
    if (!link || state.link !== link) { resolve({ error: 'not connected', kind: 'gone' }); return; }
    const q = { values: {}, fw: null, timedOut: false };
    const end = (result) => {
      clearTimeout(q.timer);
      if (state.query === q) state.query = null;
      if (!q.timedOut) resolve(result);
      else if (onLate && state.link === link) onLate(result);
    };
    q.finish = () => {
      const v = q.values;
      const bad = KEYS.filter((k) => (k === 'name' ? typeof v.name !== 'string' : !CHOICES[k].includes(v[k])));
      end(bad.length
        ? { error: `It sent settings this page does not know (${bad.map((k) => KEY_NAME[k]).join(', ')}). Reload the page for its newest version.`, kind: 'bad' }
        : { values: Object.fromEntries(KEYS.map((k) => [k, v[k]])), fw: q.fw });
    };
    q.fail = (reason) => end({ error: reason, kind: 'err' });
    q.timer = setTimeout(() => {
      q.timedOut = true;
      resolve({ error: 'timeout', kind: 'timeout' });
      q.timer = setTimeout(() => { if (state.query === q) state.query = null; }, LATE_MS);
    }, QUERY_MS);
    state.query = q;
    send('cfg');
  }));
}

// ---------------------------------------------------------------- saving
//
// The page's state is the module's state: a change is sent at once, and `cfg save`
// stores everything a moment after the last change (flipping through the choices
// writes the flash once).

function changed() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => { state.saveTimer = 0; saveNow(); }, SAVE_DELAY_MS);
  showSave();
}
const saveBusy = () => !!(state.saveTimer || state.saving);

// Stores the settings now (after what is already queued). Resolves to '' when they
// are stored (or nothing needed it), else the reason (the module's words).
function saveNow() {
  clearTimeout(state.saveTimer);
  state.saveTimer = 0;
  const link = state.link;
  state.saving++;
  showSave();
  return serial(async () => {
    if (!link || state.link !== link) return 'not connected';
    if (!state.dirty) return '';
    state.dirty = false;
    try {
      await exchange(link, 'cfg save', 'cfg ok save', REPLY_MS, (reason) => {
        // the answer to a save that timed out
        if (state.link !== link) return;
        if (reason) { state.saveErr = reason; note('The module did not save the settings: ' + reason, true); }
        else {
          state.saveErr = '';
          if (!saveBusy()) state.dirty = false;
          note('Saved: the module confirmed the save late (after more than ' + REPLY_MS / 1000 + ' s).');
        }
        showSave();
      });
      state.saveErr = '';
      return '';
    } catch (e) {
      if (state.link !== link) return 'not connected';
      state.dirty = true;  // the next change, Try again or Restart saves again
      state.saveErr = e.message;
      note(e.noReply
        ? `The module did not confirm the save (${e.message}). It may still be writing; the page takes its answer if it comes.`
        : 'The module did not save the settings: ' + e.message, true);
      return e.message;
    }
  }).finally(() => { state.saving--; showSave(); });
}

// "Saving… / Saved / Not saved: <reason>", in the side panel and the phone's bar.
function showSave() {
  const el = $('saveState'), bar = $('barSave');
  let cls = '', text = '';
  if (state.nocfg) { cls = 'error'; text = 'Nothing can be saved'; }
  else if (!state.ready) { cls = 'hidden'; }
  else if (saveBusy()) { cls = 'busy'; text = 'Saving…'; }
  else if (state.saveErr) { cls = 'error'; text = 'Not saved: ' + state.saveErr; }
  else { cls = 'on'; text = 'Saved'; }
  el.className = 'badge ' + cls;
  $('saveText').textContent = text;
  el.title = cls === 'error' && !state.nocfg ? 'The module runs these settings, but they are not stored: they are lost at power-off' : '';
  bar.textContent = cls === 'error' ? 'Not saved' : text;
  bar.className = 'bstate ' + cls;
  $('saveRetry').hidden = !(state.ready && !saveBusy() && state.saveErr);
}
$('saveRetry').onclick = () => { if (state.ready) { state.dirty = true; saveNow(); } };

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
  document.body.classList.toggle('nocfg', state.nocfg);
  document.body.classList.toggle('linked', !!state.link);
  for (const key of Object.keys(CHOICES)) {
    for (const b of $(key).querySelectorAll('button')) {
      const sel = !!cfg && b.dataset.v === cfg[key];
      b.classList.toggle('sel', sel);
      b.setAttribute('aria-checked', String(sel));
      b.disabled = !ready;
    }
  }
  const shown = cfg || MULTIMIX_DEMO.defaults;
  $('potText').textContent = POT_TEXT[shown.pot];
  $('rtnaText').textContent = RTN_TEXT[shown.rtna]('A', 3);
  $('rtnbText').textContent = RTN_TEXT[shown.rtnb]('B', 4);
  drawCurve(shown.cc);
  const input = $('name');
  input.disabled = !ready;
  if (!state.nameEditing) input.value = cfg ? cfg.name : '';
  nameInput();
  $('restart').disabled = !ready;
  $('restartRow').classList.toggle('due', state.nameDue);
  $('restartText').textContent = state.nameDue
    ? 'The new name is saved, but the computer still shows the old one. Restart the module, or unplug it and plug it back in.'
    : 'A new name takes effect after the module re-enumerates on USB: restart it here, or unplug it and plug it back in.';
  $('reset').disabled = !ready;
  showSave();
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
  const msg = $('nameMsg');
  const error = state.ready && (problem || (changed && state.nameErr));
  msg.classList.toggle('error', !!error);
  msg.textContent = !state.ready ? ''
    : problem || (changed && state.nameErr ? `The module did not take the name: ${state.nameErr}`
      : changed ? 'Saved to the module when you press Enter, leave the field or stop typing.' : '');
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
  const fw = state.fwCfg || state.version;
  for (const [badge, label] of [['link', 'linkText'], ['barLink', 'barLinkText'], ['gateLink', 'gateLinkText']]) {
    $(label).textContent = text;
    $(badge).classList.toggle('on', !!on);
  }
  $('connect').textContent = state.link ? 'Disconnect' : 'Connect';
  $('connect').classList.toggle('primary', !state.link);
  $('gateConnect').disabled = !!state.link;
  $('fw').textContent = fw ? fw + (state.demo ? ' (demo)' : '') : '–';
  $('barFw').textContent = fw && state.link ? 'fw ' + fw : '';
  $('port').textContent = state.link ? (state.demo ? 'Demo' : 'USB serial') : '–';
  $('version').textContent = fw ? `firmware ${fw}${state.demo ? ' (demo)' : ''}` : 'mixer settings';
  document.body.classList.toggle('linked', !!state.link);
}
// Phone: the settings (and the bar's buttons) once the module has answered.
function setLive(on) {
  document.body.classList.toggle('live', on);
  if (!on) closeLayer('side-open');
}
// The panel in place of the settings when the module does not send them.
function showPanel(title, text, more) {
  $('oldfw').hidden = !title;
  if (!title) return;
  $('oldfwTitle').textContent = title;
  $('oldfwText').textContent = text;
  $('oldfwMore').textContent = more;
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
  state.nocfg = false;
  state.version = null;
  state.fwCfg = null;
  clearTimeout(state.saveTimer);
  state.saveTimer = 0;
  state.dirty = false;
  state.saveErr = '';
  clearTimeout(nameTimer);
  for (const p of state.pending.splice(0)) { clearTimeout(p.timer); p.reject(new Error('disconnected')); }
  for (const p of state.late.splice(0)) clearTimeout(p.timer);
  if (state.query) { const q = state.query; state.query = null; clearTimeout(q.timer); if (!q.timedOut) q.fail('disconnected'); }
  if (link) await link.close();
  setLive(false);
  showPanel('');
  setLink('Not connected', false);
  render();
  if (reason) note(reason, true);
}

// The module's settings arrived: the page shows them and can change them.
function takeSettings(r) {
  state.cfg = r.values;
  state.fwCfg = r.fw || null;
  state.ready = true;
  state.nocfg = false;
  state.nameEditing = false;
  showPanel('');
  setLink(state.demo ? 'Demo mode' : 'Connected', true);
  render();
}

// Opens the link and reads the module. `quiet`: a reconnect, no note if the port does not open.
async function connect(link, demo, quiet) {
  await disconnect();
  state.demo = demo;
  state.cfg = null;
  state.nameEditing = false;
  state.nameErr = '';
  state.link = link;
  try { await link.start(); } catch (e) {
    state.link = null;
    setLink(quiet ? 'Restarting…' : 'Not connected', false);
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
    if (quiet) setLink('Restarting…', false);
    return false;
  }
  await sleep(150);  // the rest of the status lines
  if (state.link !== link) return false;
  setLink(demo ? 'Demo mode' : 'Connected', true);
  setLive(true);
  const r = await query((late) => {
    // the settings came after all, after the page had given up on them
    if (state.link !== link || !state.nocfg || !late.values) return;
    takeSettings(late);
    note('The module sent its settings late; every change is saved to it as you make it.');
  });
  if (state.link !== link) return false;
  if (r.values) {
    takeSettings(r);
    note(demo
      ? 'Demo mode: every control works and saves like on the module; nothing is sent over USB.'
      : 'Connected. Every change is sent to the module and saved in it as you make it.');
    return true;
  }
  state.nocfg = true;
  const nothing = 'Nothing on this page can be read or saved in this state.';
  if (r.kind === 'timeout') {
    const old = versionBelow(state.version, MIN_VERSION);
    showPanel('This page needs firmware 0.4.0 or newer.', 'The module answered, but not with settings.',
      `It reports firmware ${state.version}${old ? '' : ', but did not answer the settings query (cfg)'}. ${nothing} Update the firmware, then press Reconnect.`);
    note('This page needs firmware 0.4.0 or newer. The module answered, but not with settings.', true);
  } else if (r.kind === 'err') {
    showPanel('The module did not send its settings.', 'It answered: ' + r.error,
      `${nothing} Press Reconnect to ask again.`);
    note('The module did not send its settings: ' + r.error, true);
  } else {
    showPanel('The module sent settings this page does not know.', r.error, nothing);
    note(r.error, true);
  }
  render();
  return true;
}

// Asks the module again, on the port (or demo) already open.
$('reconnect').onclick = () => {
  const link = state.link;
  if (!link) return;
  stopReconnect();
  if (state.demo) connect(new DemoLink(onLine, link.old), true);
  else connect(serialLink(link.port), false);
};

// ---------------------------------------------------------------- the controls

// Sends one setting. Resolves true when the module took it; on "cfg err" the control
// goes back and the module's reason is shown as it wrote it.
async function setValue(key, value) {
  if (!state.ready || !state.cfg || state.cfg[key] === value) return false;
  const before = state.cfg[key], link = state.link;
  state.cfg[key] = value;
  render();
  if (key !== 'name') changed();
  try {
    await request(SET_LINE[key](value), OK_LINE[key]);
    state.dirty = true;
    return true;
  } catch (e) {
    if (state.link !== link) return false;
    if (state.cfg && state.cfg[key] === value) state.cfg[key] = before;
    // a refused name stays in the field, with the module's reason under it
    if (key === 'name') { state.nameErr = e.message; state.nameEditing = true; }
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
  if (state.link !== link || !r.values || !state.cfg) return;
  for (const k of Object.keys(CHOICES)) state.cfg[k] = r.values[k];
  if (!state.nameEditing) state.cfg.name = r.values.name;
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

// The name: saved on Enter, on leaving the field, or a moment after typing stops.
const nameField = $('name');
let nameTimer = 0;
nameField.addEventListener('input', () => {
  state.nameEditing = true;
  state.nameErr = '';
  nameInput();
  clearTimeout(nameTimer);
  if (!nameProblem(nameField.value.trim())) nameTimer = setTimeout(commitName, NAME_DELAY_MS);
});
nameField.addEventListener('blur', () => {
  commitName();
  if (state.cfg && nameField.value.trim() === state.cfg.name) state.nameEditing = false;
});
nameField.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); commitName(); }
  if (e.key === 'Escape' && state.cfg) {
    clearTimeout(nameTimer);
    nameField.value = state.cfg.name;
    state.nameEditing = false;
    state.nameErr = '';
    nameInput();
  }
});
async function commitName() {
  clearTimeout(nameTimer);
  const v = nameField.value.trim();
  if (!state.ready || !state.cfg || nameProblem(v) || v === state.cfg.name) return;
  const link = state.link;
  state.saving++;  // "Saving…" from the name's write on
  showSave();
  const took = await setValue('name', v).finally(() => { state.saving--; showSave(); });
  if (!took || state.link !== link) return;
  if (nameField.value.trim() === v && document.activeElement !== nameField) { nameField.value = v; state.nameEditing = false; }
  const err = await saveNow();
  if (state.link !== link || err) return;
  state.nameDue = true;
  render();
  note(`Name “${v}” saved in the module. Restart the module to pick up the new name: your computer shows the old one until then.`);
}

$('reset').onclick = async () => {
  if (!state.ready) return;
  if (!confirm('Back to the default settings? They are written to the module and saved in it at once.')) return;
  const link = state.link, oldName = state.cfg.name;
  clearTimeout(nameTimer);
  state.nameEditing = false;
  state.nameErr = '';
  state.saving++;
  showSave();
  try {
    await request('cfg reset', 'cfg ok reset');
  } catch (e) {
    if (state.link === link) note('The module did not reset the settings: ' + e.message, true);
    return;
  } finally { state.saving--; showSave(); }
  state.dirty = true;
  const err = await saveNow();
  const r = await query();
  if (state.link !== link) return;
  if (r.values) state.cfg = r.values;
  const renamed = !!r.values && r.values.name !== oldName;
  if (renamed && !err) state.nameDue = true;
  render();
  if (!err) note('Back to the defaults, saved in the module.' + (renamed ? ' Restart the module to pick up the default name.' : ''));
};

// Restart: whatever is still to be saved is saved, then `reboot`, close the port, and
// connect again when the module is back on USB (a port this page may use already).
$('restart').onclick = async () => {
  if (!state.ready) return;
  if (!confirm('Restart the module? The audio stops for a few seconds and the page connects again.')) return;
  const link = state.link, demo = state.demo;
  if (state.dirty || saveBusy()) {
    const err = await saveNow();
    if (state.link !== link) return;
    if (err) { note(`Not restarting: the settings are not saved (${err}). A restart would lose them.`, true); return; }
  }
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
  if (!HAS_SERIAL) return;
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

const noSerialText = () => 'This browser has no Web Serial, so it cannot talk to the module. Use Chrome, Edge or Firefox'
  + (isMobile() ? ' on a computer, or try the Demo.' : ' (or another Chromium browser), or try the Demo.');
$('connect').onclick = async () => {
  stopReconnect();
  if (state.link) { await disconnect(); note('Disconnected.'); return; }
  if (!HAS_SERIAL) { note(noSerialText(), true); return; }
  let port;
  try { port = await navigator.serial.requestPort(); } catch { return; }
  if (state.closed) return;
  connect(serialLink(port), false);
};
// No navigator.serial (Safari, and Firefox where it is not enabled): say so before anyone presses Connect.
for (const el of document.querySelectorAll('.noserial')) el.hidden = HAS_SERIAL;
$('demo').hidden = false;
$('gateDemo').hidden = false;
$('demo').onclick = () => { stopReconnect(); connect(new DemoLink(onLine, /^old$/.test(new URLSearchParams(location.search).get('demo') || '')), true); };
if (new URLSearchParams(location.search).has('demo')) $('demo').onclick();

// Leaving while a change is still on its way to the flash.
window.addEventListener('beforeunload', (e) => {
  if (state.link && !state.demo && (state.dirty || saveBusy())) { e.preventDefault(); e.returnValue = ''; }
});

render();

return () => {
  state.closed = true;
  stopReconnect();
  clearTimeout(state.saveTimer);
  clearTimeout(nameTimer);
  if (state.link) disconnect();
};
}
