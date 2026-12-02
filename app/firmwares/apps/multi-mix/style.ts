// The MULTI-MIX settings page's CSS, scoped to its shadow root (AppHost.tsx).
// Written in this repo. The tokens and control shapes are the 32bit Master's
// (app/firmwares/apps/32bit-master/style.ts), so the pages look like one family.

const style = `
:host { all: initial; display: block; height: 100%; }
:host {
  color-scheme: dark;
  --surface-0: #121211;
  --surface-1: #1a1a19;
  --surface-2: #232321;
  --surface-3: #2c2c29;
  --line: #34342f;
  --grid: #262624;
  --text-primary: #f0efec;
  --text-secondary: #c3c2b7;
  --text-muted: #8f8e85;
  --track: #2e2e2b;
  /* one accent for everything that is set or acts */
  --accent: #e3a443;
  --accent-dim: #8a6a35;
  --accent-ink: #1a1408;
  --warning: #fab219;
  --critical: #d03b3b;
  --side-w: 252px;
}
* { box-sizing: border-box; }
.ms-body {
  height: 100%; margin: 0; background: var(--surface-0); color: var(--text-primary); overflow: hidden;
  font: 13px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  position: relative; contain: layout;
}
button, input, select { font: inherit; color: inherit; }
#app { height: 100%; display: grid; grid-template-columns: minmax(0, 1fr) var(--side-w); }
#main { min-width: 0; min-height: 0; display: flex; flex-direction: column; }

/* ---- side panel: connection, state, save */
#side {
  background: var(--surface-1); border-left: 1px solid var(--line); display: flex; flex-direction: column;
  gap: 12px; padding: 14px 14px 10px; min-height: 0; overflow: hidden;
}
.brand { font-size: 15px; font-weight: 700; letter-spacing: 0.08em; }
.brand small { display: block; color: var(--text-muted); font-weight: 400; letter-spacing: 0; font-size: 12px; margin-top: 2px; }
.brandrow { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.sgroup { display: grid; gap: 6px; }
.sgroup h4 { margin: 0; font-size: 10px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-muted); }
.btn {
  background: var(--surface-2); border: 1px solid var(--line); border-radius: 5px;
  height: 30px; padding: 0 10px; cursor: pointer; white-space: nowrap; text-align: center;
}
.btn:hover:not(:disabled) { border-color: var(--text-muted); }
.btn:disabled { opacity: 0.4; cursor: default; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); font-weight: 600; }
/* button labels sit on the middle of their capital letters (text-box), so the buttons have fixed heights */
.btn, .bbtn, .seg button { line-height: 1; text-box: trim-both cap alphabetic; }
.ico { display: inline-flex; align-items: center; justify-content: center; padding: 0; color: var(--text-secondary); }
.ico svg { display: block; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.status { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; font-size: 12px; color: var(--text-muted); }
.status b { color: var(--text-primary); font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--text-secondary); }
.badge .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-muted); flex: 0 0 8px; }
.badge.on .dot { background: var(--accent); box-shadow: 0 0 6px var(--accent); }
.badge.warn { color: var(--warning); }
.badge.warn .dot { background: var(--warning); }
.badge.hidden { display: none; }
/* the save state: Saving… / Saved / Not saved */
.badge.busy .dot { background: var(--accent-dim); }
.badge.error { color: #f08a8a; }
.badge.error .dot { background: var(--critical); }
#saveRetry[hidden] { display: none; }
/* before connecting: the port list's names, and browsers without Web Serial */
.hint { margin: 0; font-size: 11px; color: var(--text-muted); line-height: 1.45; }
.ms-body.linked #side .hint { display: none; }
.noserial { margin: 0; font-size: 12px; color: var(--text-primary); line-height: 1.45; border-left: 2px solid var(--critical); padding-left: 8px; }
.noserial[hidden] { display: none; }
#note { font-size: 12px; color: var(--text-secondary); line-height: 1.45; border-left: 2px solid var(--line); padding-left: 8px; }
#note.error { color: var(--text-primary); border-left-color: var(--critical); }
#log { flex: 1 1 auto; min-height: 40px; overflow: auto; color: var(--text-muted); font: 11px/1.4 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; word-break: break-all; border-top: 1px solid var(--line); padding-top: 6px; }

/* ---- the settings */
#settings { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 14px; }
.wrap { max-width: 920px; margin: 0 auto; display: grid; gap: 12px; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; align-items: start; }
.card {
  background: var(--surface-1); border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px;
  display: flex; flex-direction: column; gap: 9px; min-width: 0;
}
.card h5 { margin: 0; font-size: 10px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-muted); display: flex; align-items: center; gap: 8px; }
.card h5 .sp { flex: 1; }
.card h5 .tag { letter-spacing: 0.04em; text-transform: none; font-weight: 400; color: var(--text-muted); font-variant-numeric: tabular-nums; }
.info { color: var(--text-muted); font-size: 12px; line-height: 1.45; margin: 0; }
.info b { color: var(--text-secondary); font-weight: 600; }
.ms-body:not(.ready) .card { opacity: 0.45; }
.ms-body:not(.ready) .card :is(button, input) { pointer-events: none; }

/* switches and choices */
.seg { display: inline-flex; border: 1px solid var(--line); border-radius: 4px; overflow: hidden; align-self: flex-start; max-width: 100%; }
.seg button {
  background: var(--surface-2); border: 0; border-left: 1px solid var(--line); height: 28px; padding: 0 14px; cursor: pointer;
  color: var(--text-secondary); font-size: 12px; white-space: nowrap;
}
.seg button:first-child { border-left: 0; }
.seg button:hover:not(.sel):not(:disabled) { background: var(--surface-3); }
.seg button.sel { background: var(--accent); color: var(--accent-ink); font-weight: 600; }
.seg button:focus-visible, .btn:focus-visible, .bbtn:focus-visible { outline: 2px solid var(--accent-dim); outline-offset: 1px; }
.seg button:disabled { cursor: default; }
.row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.field { flex: 1 1 220px; min-width: 0; display: flex; align-items: center; gap: 6px; }
.field input {
  flex: 1; min-width: 0; height: 30px; background: var(--surface-0); border: 1px solid var(--line); border-radius: 5px;
  padding: 0 8px; outline: none;
}
.field input:focus { border-color: var(--accent); }
.field input.bad { border-color: var(--critical); }
.count { color: var(--text-muted); font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.msg { font-size: 12px; color: var(--text-secondary); min-height: 16px; margin: 0; }
.msg.error { color: #f08a8a; }
.restart { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; border-top: 1px solid var(--line); padding-top: 9px; }
.restart .info { flex: 1 1 260px; }
.restart.due .info { color: var(--text-secondary); }
.restart.due .btn { border-color: var(--warning); color: var(--warning); }
.choice { display: grid; gap: 6px; }
.choice + .choice { border-top: 1px solid var(--line); padding-top: 10px; }
.choice .seg { justify-self: start; }
.choice .label { font-size: 12px; font-weight: 600; color: var(--text-secondary); }

/* the CC law curve */
.curve { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.curve svg { width: 220px; max-width: 100%; height: auto; display: block; background: var(--surface-0); border: 1px solid var(--line); border-radius: 6px; flex: 0 0 auto; }
.curve .readout { font-size: 12px; color: var(--text-secondary); font-variant-numeric: tabular-nums; line-height: 1.6; flex: 1 1 120px; }
.curve .readout b { color: var(--text-primary); }
svg text { font-family: inherit; }
.ax { fill: var(--text-muted); font-size: 9px; font-variant-numeric: tabular-nums; }
.gl { stroke: var(--grid); stroke-width: 1; }
.gl0 { stroke: #3a3a36; stroke-width: 1; }
.cv { fill: none; stroke: #4a4a45; stroke-width: 1.5; stroke-linejoin: round; }
.cv.sel { stroke: var(--accent); stroke-width: 2.5; }
.mark { fill: var(--accent); }
.markline { stroke: var(--accent-dim); stroke-width: 1; stroke-dasharray: 3 3; }

/* firmware without the settings */
.notice { background: var(--surface-1); border: 1px solid var(--line); border-left: 3px solid var(--critical); border-radius: 8px; padding: 12px 14px; display: grid; gap: 4px; }
.notice[hidden] { display: none; }
.notice strong { font-size: 14px; }
.notice span { color: var(--text-secondary); font-size: 12px; line-height: 1.45; }
.notice .row { margin-top: 6px; }
/* ...replaces the settings: nothing to change, nothing to save */
.ms-body.nocfg .wrap > .card, .ms-body.nocfg .grid { display: none; }

/* ---- phones and small tablets (.ms-body.mobile, from MOBILE_MQ): the settings under a thin
   status bar, the side panel a drawer behind the menu button, like the 32bit Master */
.monly, #bar, #gate, #scrim, #toast { display: none; }
.ms-body.mobile .monly { display: revert; }
.ms-body.mobile #app { display: block; }
.ms-body.mobile #main { height: 100%; position: relative; }
#bar { align-items: center; gap: 6px; flex: 0 0 auto; height: 36px; padding: 0 4px 0 10px; background: var(--surface-1); border-bottom: 1px solid var(--line); }
.ms-body.mobile #bar { display: flex; }
.bbrand { font-weight: 700; font-size: 12px; letter-spacing: 0.08em; margin-right: 4px; white-space: nowrap; }
.bbrand, #barLinkText { line-height: 1; text-box: trim-both cap alphabetic; }
#bar .badge { font-size: 11px; white-space: nowrap; min-width: 0; overflow: hidden; padding: 4px 0; margin: -4px 0; }
#bar .bsp { flex: 1; }
.bbtn { height: 28px; padding: 0 9px; border-radius: 4px; border: 1px solid var(--line); background: var(--surface-2); font-size: 11px; font-weight: 700; letter-spacing: 0.04em; cursor: pointer; white-space: nowrap; }
.bbtn.warn { border-color: var(--warning); color: var(--warning); }
.bbtn[hidden] { display: none; }
.bfw { font-size: 11px; color: var(--text-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.bstate { font-size: 11px; color: var(--text-secondary); white-space: nowrap; margin-right: 2px; }
.bstate.hidden { display: none; }
.bstate.on { color: var(--text-muted); }
.bstate.error { color: #f08a8a; font-weight: 600; }
#menu { width: 38px; }
.ms-body.mobile:not(.live) #gate {
  display: flex; position: absolute; inset: 36px 0 0 0; z-index: 5; align-items: center; justify-content: center; padding: 20px;
  background: color-mix(in srgb, var(--surface-0) 82%, transparent);
}
.gatebox { width: min(340px, 100%); display: grid; gap: 12px; background: var(--surface-1); border: 1px solid var(--line); border-radius: 10px; padding: 18px; }
.gatebox .btn { height: 42px; }
#gateNote { font-size: 12px; color: var(--text-secondary); line-height: 1.45; }
#gateNote.error { color: var(--text-primary); border-left: 2px solid var(--critical); padding-left: 8px; }
.ms-body.mobile #settings { padding: 10px; }
.ms-body.mobile .grid { grid-template-columns: minmax(0, 1fr); gap: 10px; }
.ms-body.mobile .wrap { gap: 10px; }
.ms-body.mobile .card { padding: 11px 12px; }
.ms-body.mobile .seg { display: flex; align-self: stretch; justify-self: stretch; }
.ms-body.mobile .seg button { flex: 1; height: 36px; padding: 0 8px; }
.ms-body.mobile .btn { height: 36px; }
.ms-body.mobile .field input { height: 36px; font-size: 16px; }  /* 16 px: no zoom on focus (iOS) */
.ms-body.mobile .curve svg { width: 100%; max-width: 300px; }

/* the side panel as a drawer */
.ms-body.mobile #side {
  position: fixed; top: 0; right: 0; bottom: 0; width: min(320px, 88vw); z-index: 15; transform: translateX(100%);
  transition: transform 0.18s; visibility: hidden; box-shadow: -8px 0 24px #0008; overflow: hidden auto;
}
.ms-body.mobile.side-open #side { transform: none; visibility: visible; }
.ms-body.mobile.side-open #scrim { display: block; position: fixed; inset: 0; z-index: 14; background: #0009; }
#sideClose { width: 34px; height: 30px; }
.ms-body.mobile #sideClose { display: inline-flex; }
.ms-body.mobile #toast {
  display: block; position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 25; width: max-content; max-width: calc(100% - 24px);
  background: var(--surface-3); border: 1px solid var(--line); border-radius: 8px; padding: 9px 12px; font-size: 12px; box-shadow: 0 6px 20px #000a;
  transition: opacity 0.2s; pointer-events: none;
}
.ms-body.mobile #toast.error { border-color: var(--critical); }
.ms-body.mobile #toast[hidden] { display: block; opacity: 0; }
@media (pointer: coarse) { .ms-body { -webkit-tap-highlight-color: transparent; } }
`;

export default style;
