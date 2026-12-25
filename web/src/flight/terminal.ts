export const terminal = `
<div class="crt-shell flight" data-intensity="full"><div class="crt-bezel">
<div class="crt-screen">
<canvas id="map" aria-label="Mission trajectory and maneuver plot"></canvas>
<header>
  <strong>ORBITSIM</strong>
  <select id="mode" aria-label="Station mode"><option>FLIGHT OPS</option><option>LAB</option></select>
  <span id="progress"></span>
  <button id="brief" title="Mission briefing" aria-label="Mission 01 First Orbit">01<span> / FIRST ORBIT</span></button>
  <output id="fuel"></output>
  <button id="place" title="Place maneuver (N)">+ NODE</button>
  <button id="view">VIEW</button><button id="inspect">INSPECT</button>
</header>
<div id="options" hidden>
  <label><input id="labels" type="checkbox" checked> Labels</label>
  <label><input id="traces" type="checkbox" checked> Trails</label>
  <label><input id="grid" type="checkbox"> Grid</label>
  <label><input id="tips" type="checkbox" checked> Free tips</label>
  <label><input id="mute" type="checkbox"> Mute sound</label>
  <label>CRT <select id="intensity"><option value="full">Full</option><option value="low">Low</option><option value="off">Off</option></select></label>
  <button id="follow">FOLLOW CRAFT [F]</button>
  <button id="retry">RETRY MISSION</button>
  <small>N node · C parachute · T target · 1–3 select · E arm · W warp to next · Del delete · Esc cancel · [ ] speed · Space pause · Z fit</small>
</div>
<aside id="inspector" hidden>
  <nav><button data-tab="track">TRACK</button><button data-tab="orbit">ORBIT</button><button data-tab="data">DATA</button><button id="close" aria-label="Close inspector">X</button></nav>
  <div class="primary">KESTREL <span>REFERENCE / EARTH</span></div>
  <div id="entry-alert" hidden>
    <div id="air-data"></div>
    <button id="chute" hidden>+ PARACHUTE [C]</button>
  </div>
  <section id="track">
    <h3>TARGET LOCK</h3>
    <select id="target" aria-label="Target body"><option value="beacon">RELAY</option><option value="earth">EARTH</option></select>
    <button id="lock">SET TARGET</button><button id="clear">CLEAR</button>
    <div id="approach"></div>
    <p>Press T and pick a target on the map.</p>
    <small>Closest approach measures a flyby. Rendezvous requires staying close at low relative speed.</small>
  </section>
  <section id="orbit" hidden>
    <h3>LIVE ORBIT</h3><div id="elements"></div>
    <h3>FORECAST</h3><div id="projected"></div>
    <h3>OBJECTIVE</h3><div id="objective"></div>
  </section>
  <section id="data" hidden>
    <div id="nodes"></div>
    <div id="quick-actions"></div>
    <div id="editor" hidden>
      <div id="node-status"></div>
      <label>T+ seconds<input type="number" step="any" id="burn-time"></label>
      <label id="prograde-field">Prograde · m/s<input type="number" step="any" id="prograde"></label>
      <label id="radial-field">Radial · m/s<input type="number" step="any" id="radial"></label>
      <div class="actions"><button id="arm">ARM [E]</button><button id="warp">WARP [W]</button><button id="remove">DEL</button></div>
    </div>
    <h3>FORECAST</h3><div id="preview"></div>
    <div id="balance"></div>
    <small id="node-hint">Drag +P/−P or +R/−R handles, or type values. Shift fine · Ctrl coarse. Drag marker to change time.</small>
    <details id="assistance">
      <summary>FLIGHT ASSISTS</summary>
      <small>Each step costs 5% of this score. View settings and tips are free.</small>
      <div id="guidance"></div>
      <button id="assist"></button>
    </details>
  </section>
</aside>
<div id="hud" hidden></div>
<div id="notice" role="status" hidden></div>
<div id="countdown" hidden><span></span><button id="execute">EXECUTE</button></div>
<article id="mission" tabindex="-1" aria-labelledby="mission-title">

  <h2 id="mission-title">FIRST ORBIT</h2>
  <div id="report"></div>
  <div id="next-step" aria-live="polite"></div>
  <div class="mission-actions"><button id="begin" class="lit">START MISSION &gt;</button>
<button id="manifest">MISSIONS</button></div>
</article>
<footer>
  <span id="status-line">Select a mission to open its briefing</span>
  <button id="play">PLAY</button>
  <button id="slower" aria-label="Slower">−</button><select id="rate" aria-label="Warp speed"></select><button id="faster" aria-label="Faster">+</button>
  <strong id="elapsed"></strong>
  <button id="out" aria-label="Zoom out">−</button><button id="in" aria-label="Zoom in">+</button><button id="fit">FIT</button>
</footer>
<canvas class="crt-noise" aria-hidden="true"></canvas>
</div>
<div class="crt-glass" aria-hidden="true"></div>
<div id="crt-boot"><strong>ORBITSIM</strong><span>MEMORY CHECK.... OK</span><span>GRAVITY CORE.... ONLINE</span><span>KESTREL TELEMETRY.... LOCKED</span><span>MANEUVER COMPUTER.... READY</span><b>FLIGHT OPS / CAMPAIGN</b></div>
</div></div>`;
