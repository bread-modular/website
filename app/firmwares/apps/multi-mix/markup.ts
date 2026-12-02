// The MULTI-MIX settings page's HTML, in its shadow root (AppHost.tsx). Written
// in this repo; app.js fills it in. Laid out like the 32bit Master's page.

const markup = `<div id="app">
<div id="main">
  <header id="bar">
    <span class="bbrand">MULTI-MIX</span>
    <span class="badge" id="barLink"><span class="dot"></span><span id="barLinkText">Not connected</span></span>
    <span class="bsp"></span>
    <button class="bbtn warn" id="barSave" hidden title="The module runs these settings now, but they are not stored: tap to save them">SAVE</button>
    <button class="bbtn ico" id="menu" aria-label="Connection and saving" title="Connection, save, reset"><svg width="16" height="12" viewBox="0 0 16 12"><path d="M1 1h14M1 6h14M1 11h14"/></svg></button>
  </header>
  <main id="settings"><div class="wrap">
    <div class="notice" id="oldfw" role="alert" hidden>
      <strong>This page needs firmware 0.4.0 or newer.</strong>
      <span id="oldfwText">The module did not answer the settings query.</span>
    </div>

    <section class="card" aria-labelledby="hName">
      <h5 id="hName">Device name<span class="sp"></span><span class="tag" id="nameCount">0 / 32</span></h5>
      <p class="info">The name your computer shows for the module's USB audio, MIDI and serial ports. 1 to 32 characters, plain ASCII, no <b>=</b>.</p>
      <div class="row">
        <label class="field"><input id="name" type="text" maxlength="32" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Device name" disabled></label>
        <button class="btn primary" id="nameSave" disabled>Save</button>
      </div>
      <p class="msg" id="nameMsg"></p>
      <div class="restart" id="restartRow">
        <p class="info" id="restartText">A new name takes effect after the module re-enumerates on USB: restart it here, or unplug it and plug it back in.</p>
        <button class="btn" id="restart" disabled title="Save the settings and restart the module (the audio stops for a few seconds)">Restart module</button>
      </div>
    </section>

    <div class="grid">
      <section class="card" aria-labelledby="hPot">
        <h5 id="hPot">Pot law</h5>
        <div class="seg" id="pot" role="radiogroup" aria-labelledby="hPot">
          <button data-v="lin" role="radio" disabled>Linear</button><button data-v="log" role="radio" disabled>Log (audio taper)</button>
        </div>
        <p class="info" id="potText"></p>
        <p class="info">It only changes the mix inside the module (the 4 channels, the sends, the returns and MAIN). The MIDI CCs the knobs send follow the knob CC law.</p>
      </section>

      <section class="card" aria-labelledby="hCc">
        <h5 id="hCc">Knob CC law</h5>
        <div class="seg" id="cc" role="radiogroup" aria-labelledby="hCc">
          <button data-v="lin" role="radio" disabled>Linear</button><button data-v="log" role="radio" disabled>Log</button><button data-v="ilog" role="radio" disabled>Inverse log</button>
        </div>
        <div class="curve">
          <svg id="curve" viewBox="0 0 220 150" role="img" aria-label="CC value against knob position"></svg>
          <div class="readout" id="curveText"></div>
        </div>
        <p class="info">How a knob's position turns into the MIDI CC value (0 to 127) the module sends to your computer. The sound of the module does not change.</p>
      </section>
    </div>

    <section class="card" aria-labelledby="hRtn">
      <h5 id="hRtn">Returns</h5>
      <div class="choice">
        <span class="label" id="lRtna">Return A source</span>
        <div class="seg" id="rtna" role="radiogroup" aria-labelledby="lRtna">
          <button data-v="jack" role="radio" disabled>Jack</button><button data-v="usb" role="radio" disabled>USB</button><button data-v="both" role="radio" disabled>Both</button>
        </div>
        <p class="info" id="rtnaText"></p>
      </div>
      <div class="choice">
        <span class="label" id="lRtnb">Return B source</span>
        <div class="seg" id="rtnb" role="radiogroup" aria-labelledby="lRtnb">
          <button data-v="jack" role="radio" disabled>Jack</button><button data-v="usb" role="radio" disabled>USB</button><button data-v="both" role="radio" disabled>Both</button>
        </div>
        <p class="info" id="rtnbText"></p>
      </div>
    </section>
  </div></main>
  <div id="gate"><div class="gatebox">
    <div class="brand">MULTI-MIX <small>mixer settings</small></div>
    <span class="badge" id="gateLink"><span class="dot"></span><span id="gateLinkText">Not connected</span></span>
    <div id="gateNote">Plug the module's USB-C port into this device and press Connect.</div>
    <button class="btn primary" id="gateConnect">Connect</button>
    <button class="btn" id="gateDemo" hidden>Demo</button>
  </div></div>
</div>
<div id="scrim"></div>
<aside id="side">
  <div class="brandrow"><div class="brand">MULTI-MIX <small id="version">mixer settings</small></div><button class="btn monly ico" id="sideClose" aria-label="Close"><svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 1l10 10M11 1L1 11"/></svg></button></div>
  <div class="sgroup">
    <button class="btn primary" id="connect">Connect</button>
    <button class="btn" id="demo" hidden title="Try the page without the module: every control works, nothing is sent">Demo</button>
    <span class="badge" id="link"><span class="dot"></span><span id="linkText">Not connected</span></span>
    <span class="badge warn hidden" id="unsaved" title="The module runs these settings now, but they are not stored: press Save to module"><span class="dot"></span>Unsaved changes</span>
  </div>
  <div id="note">Plug the module's USB-C port into this computer and press Connect. It needs firmware 0.4.0 or newer.</div>
  <div class="sgroup">
    <h4>Module</h4>
    <div class="status"><span>Firmware</span><b id="fw">–</b><span>Port</span><b id="port">–</b></div>
  </div>
  <div class="sgroup">
    <h4>Settings</h4>
    <button class="btn primary" id="save" disabled title="Store the settings in the module, so they stay after power-off">Save to module</button>
    <button class="btn" id="reset" disabled title="Back to the default settings (not saved until you press Save to module)">Reset to defaults</button>
  </div>
  <div id="log"></div>
</aside>
</div>
<div id="toast" hidden></div>`;

export default markup;
