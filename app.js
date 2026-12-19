// Add your details here. The form then offers them as the place to send the request.
const CONTACT = { email: '', phone: '' };

const PAINTS = {
  Red:    { paint: '#bd1210', deep: '#0c0a0a', on: '#ffffff' },
  Blue:   { paint: '#123f94', deep: '#081d47', on: '#ffffff' },
  Green:  { paint: '#0c4a39', deep: '#05241c', on: '#ffffff' },
  Silver: { paint: '#a9aeb3', deep: '#2b2f33', on: '#17120f' },
  Black:  { paint: '#1b1c1f', deep: '#0b0b0d', on: '#ffffff' }
};
const $ = s => document.querySelector(s);
const still = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- Panel renderer: one WebGL canvas, copied into every view ---------- */
// The stripes are a light board reflected in the paint. Surface slope moves each
// reflection, so a dent bends the lines the same way it does in a workshop.
const FRAG = `#version 300 es
precision highp float;
uniform vec2 R, C, seam, handle; uniform float Z, bodyY, reach; uniform vec3 paint;
uniform vec4 L[40]; uniform int N; uniform vec4 P; out vec4 o;
float cap(vec2 p, float h, float r){ p.x -= clamp(p.x,-h,h); return length(p)-r; }
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void main(){
  vec2 p = (gl_FragCoord.xy*2.-R)/R.y*Z + C;
  vec2 g = vec2(0); float low = 0.;
  for(int i=0;i<N;i++){ vec4 l=L[i]; vec2 d=p-l.xy; float e=exp(-dot(d,d)/(l.z*l.z)); g += l.w*2.*d/(l.z*l.z)*e; low += l.w*e; }
  vec2 d = p-P.xy; float e=exp(-dot(d,d)/(P.z*P.z)); g -= P.w*2.*d/(P.z*P.z)*e;
  float by = p.y - bodyY - .05*p.x;
  g.y += .20*smoothstep(-.035,.035,by) - .10;
  float gap = 1.;
  if(handle.x < 50.){ // flush handle: a thin gap with rolled edges
    vec2 q=p-handle; float h=.002, s=cap(q,.2,.05);
    vec2 m=vec2(cap(q+vec2(h,0),.2,.05)-cap(q-vec2(h,0),.2,.05), cap(q+vec2(0,h),.2,.05)-cap(q-vec2(0,h),.2,.05))/(2.*h);
    g += m*sign(s)*-.35*smoothstep(.022,.005,abs(s)); gap = smoothstep(.0035,.0075,abs(s));
  }
  float sx = p.x - seam.x - .02*p.y*p.y, sd = abs(sx);
  g.x += sign(sx)*-.8*smoothstep(.045,.008,sd);
  vec3 n = normalize(vec3(-g,1.));
  float v = p.y + g.y + .07*p.x + .035*p.x*p.x, u = p.x + g.x;
  float lit = max(dot(n, normalize(vec3(-.4,.6,.8))),0.);
  vec3 c = paint*(.28+.95*lit*lit);
  c *= mix(paint.g > .5 ? .88 : .42, 1.12,smoothstep(-1.5,.7,v));
  c += (paint*.5+.04)*.5*smoothstep(.55,1.9,v);
  c *= 1.-min(low*1.1,.22);
  float f = hash(floor(gl_FragCoord.xy*.7)); c += paint*(f-.5)*.07;
  float sp=.135, t=v/sp, k=abs(fract(t)-.5)*sp, a=max(fwidth(t)*sp*.8,.0015);
  float board = smoothstep(-reach,-reach+.015,v)*smoothstep(reach,reach-.015,v)*mix(.35,1.,smoothstep(-2.3,-.6,u));
  float w=.0185, tube=1.-smoothstep(w-a,w+a,k);
  if(a>.06) tube=.27;
  c += (paint*.8+.07)*exp(-k*k/.0014)*.42*board;
  c = mix(c, vec3(1.,.988,.965), tube*board*.94);
  c *= mix(.07,1.,gap);
  c = mix(c, c*.06, smoothstep(.0135,.0085,sd));
  o = vec4(c + (hash(gl_FragCoord.xy)-.5)/200., 1.);
}`;
const glc = document.createElement('canvas');
const gl = glc.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
let U = null;
if (gl) {
  const pr = gl.createProgram();
  const add = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); gl.attachShader(pr, s); };
  add(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}');
  add(gl.FRAGMENT_SHADER, FRAG);
  gl.linkProgram(pr);
  if (gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    gl.useProgram(pr); U = {};
    for (const k of ['R', 'C', 'seam', 'handle', 'Z', 'bodyY', 'reach', 'paint', 'L', 'N', 'P']) U[k] = gl.getUniformLocation(pr, k);
  }
}
let paintRGB = [];

// A dent is a cluster of small low spots, [x, y, radius, depth], so it can be raised bit by bit.
function dent(x, y, r, depth) {
  const out = [[x, y, r * .62, depth * .55]];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .3;
    out.push([x + Math.cos(a) * r * .48, y + Math.sin(a) * r * .42, r * .5, depth * (.2 + .05 * Math.sin(i * 2.4))]); }
  return out;
}
function drawPanel(cv, v) {
  const b = cv.getBoundingClientRect(); if (!b.width || !U) return;
  const q = Math.min(devicePixelRatio || 1, 2) * (b.width > 1000 ? .85 : 1);
  const w = Math.round(b.width * q), h = Math.round(b.height * q);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  if (glc.width !== w || glc.height !== h) { glc.width = w; glc.height = h; }
  const z = v.zoom || 1, c = v.at || [0, 0], L = new Float32Array(160);
  v.dents.forEach((d, i) => L.set([d[0], d[1], d[2], d[3]], i * 4));
  gl.viewport(0, 0, w, h);
  gl.uniform2f(U.R, w, h); gl.uniform2f(U.C, ...c); gl.uniform1f(U.Z, z);
  gl.uniform2f(U.seam, v.seam ?? 99, 0); gl.uniform2f(U.handle, ...(v.handle || [99, 99]));
  gl.uniform1f(U.bodyY, v.bodyY ?? -9); gl.uniform1f(U.reach, v.reach || .475); gl.uniform3f(U.paint, ...paintRGB);
  gl.uniform4fv(U.L, L); gl.uniform1i(U.N, v.dents.length); gl.uniform4f(U.P, ...(v.push || [0, 0, 1, 0]));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const x = cv.getContext('2d'); x.drawImage(glc, 0, 0);
  if (v.crack) drawCrack(x, v, w, h, z, c);
}
function drawCrack(x, v, w, h, z, c) {
  const px = h / 2 / z, X = w / 2 + (v.dents[0][0] - c[0]) * px, Y = h / 2 - (v.dents[0][1] - c[1]) * px;
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const len = v.crack === 'chip' ? 0 : px * .16;
  x.save(); x.lineJoin = 'round';
  if (len) for (let i = 0; i < 7; i++) {
    let a = i * .9 + rnd() * .5, cx = X, cy = Y; const pts = [[cx, cy]];
    for (let j = 0; j < 5; j++) { a += (rnd() - .5) * .9; cx += Math.cos(a) * len * .3; cy += Math.sin(a) * len * .3; pts.push([cx, cy]); }
    for (const [o, col, lw] of [[1.4, '#fff9', .006], [0, '#120c0a', .0065]]) {
      x.strokeStyle = col; x.lineWidth = px * lw; x.beginPath(); pts.forEach((p, j) => x[j ? 'lineTo' : 'moveTo'](p[0] + o, p[1] + o)); x.stroke(); }
  }
  for (const [r, col] of [[.034, '#f1eeea'], [.025, '#8d9093']]) {
    x.fillStyle = col; x.beginPath();
    for (let j = 0; j < 9; j++) { const a = j / 9 * 6.283, q = px * r * (.75 + .4 * Math.abs(Math.sin(j * 2.3))); x.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); }
    x.fill(); }
  x.restore();
}

/* ---------- Views further down the page ---------- */
const hail = []; { let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 34; i++) hail.push([-1 + (i % 6) * .4 + (r() - .5) * .28, -.62 + Math.floor(i / 6) * .24 + (r() - .5) * .15, .05 + r() * .045, .005 + r() * .006]); }
const crease = []; for (let i = 0; i < 24; i++) { const t = i / 23; crease.push([-.75 + t * 1.5, -.10 + t * .16, .085, .022 * Math.sin(Math.PI * (t * .9 + .05))]); }
const VIEWS = {
  hail: { dents: hail, zoom: .66, reach: 3 },
  ding: { dents: dent(.1, .04, .13, .038), zoom: .5, seam: -.5 },
  palm: { dents: dent(-.05, 0, .42, .13), zoom: .72, bodyY: -.5 },
  crease: { dents: crease, zoom: .52 },
  check: {},
  shot: { dents: [], zoom: .55, reach: 3, handle: [.3, .05], seam: .72, bodyY: -.3 }
};
const views = [...document.querySelectorAll('[data-view]')];
const drawViews = () => views.forEach(c => drawPanel(c, VIEWS[c.dataset.view]));

/* ---------- Opening video: play, hold on the repaired truck, fade, repeat ---------- */
const film = $('#film'), clip = $('#clip'), pauseBtn = $('#pause');
let hold = 0, stopped = still.matches;
const label = () => pauseBtn.textContent = stopped ? 'Play video' : 'Pause video';
const play = () => clip.play().catch(() => { stopped = true; label(); });
function again() { film.classList.add('away'); hold = setTimeout(() => { clip.currentTime = 0; film.classList.remove('away'); play(); }, 750); }
clip.muted = true;
clip.addEventListener('ended', () => { if (!stopped) hold = setTimeout(again, 4000); });
pauseBtn.addEventListener('click', () => {
  stopped = !stopped; clearTimeout(hold); film.classList.remove('away'); label();
  if (stopped) clip.pause(); else { if (clip.ended) clip.currentTime = 0; play(); }
});
if (stopped) { clip.autoplay = false; clip.pause(); clip.load(); } // reduced motion: the poster shows the repaired truck
label();

/* ---------- Press to push the dent out ---------- */
const hero = $('#hero-panel'), pushBtn = $('#push'), note = $('#push-note');
let H, from, raf = 0, pointer = null, last = 0;
function layHero() {
  const b = hero.getBoundingClientRect(), asp = b.width / b.height, wide = asp > 1.05;
  const x = wide ? asp * .17 : .03, y = wide ? .02 : 0;
  const keep = H ? H.dents.map((d, i) => d[3] / from[i]) : null;
  const ds = dent(x, y, wide ? .37 : .26, wide ? .118 : .072);
  from = ds.map(d => d[3]);
  if (keep) ds.forEach((d, i) => d[3] *= keep[i]);
  H = { dents: ds, zoom: 1, at: [0, wide ? .10 : .02], seam: wide ? asp * .955 : 99, handle: asp > 1.5 ? [asp * .955 - .36, .13] : null, bodyY: wide ? -.60 : -.66, push: [0, 0, .12, 0] };
  drawPanel(hero, H);
}
const left = () => H.dents.reduce((s, d) => s + d[3], 0) / from.reduce((s, d) => s + d, 0);
let auto = null; // {to, start, begin[]}
function tell() {
  const done = left() < .02;
  pushBtn.textContent = done ? 'Put the dent back' : 'Push the dent out';
  note.textContent = done ? 'The lines run true. The dent is out.' : 'Or press and hold on the dent.';
}
function frame(now) {
  const dt = Math.min(now - last, 40); last = now; let busy = false;
  if (auto) {
    const t = Math.min((now - auto.start) / 2200, 1);
    H.dents.forEach((d, i) => { // the edge comes up first, the center last
      const lag = auto.to ? 0 : (i ? (i - 1) * .09 : .5), k = Math.min(Math.max((t - lag) / (auto.to ? 1 : .5), 0), 1), e = k * k * (3 - 2 * k);
      d[3] = auto.begin[i] + (from[i] * auto.to - auto.begin[i]) * e; });
    if (!auto.to && t < 1) { const i = t < .54 ? 1 + Math.min(5, Math.floor(t / .09)) : 0, d = H.dents[i]; H.push = [d[0], d[1], .09, .010 * Math.abs(Math.sin(now / 90))]; }
    else H.push[3] = 0;
    if (t < 1) busy = true; else { auto = null; tell(); }
  } else if (pointer) {
    H.push = [pointer[0], pointer[1], .10, .012 + .005 * Math.sin(now / 80)];
    for (let i = 0; i < H.dents.length; i++) { const d = H.dents[i], r2 = (d[0] - pointer[0]) ** 2 + (d[1] - pointer[1]) ** 2;
      d[3] = Math.max(0, d[3] - from[i] * dt / 650 * Math.exp(-r2 / .035)); }
    busy = true;
  } else if (H.push[3] > .0003) { H.push[3] *= .75; busy = true; } else { H.push[3] = 0; }
  drawPanel(hero, H);
  raf = busy ? requestAnimationFrame(frame) : 0;
}
const run = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
pushBtn.addEventListener('click', () => {
  const to = left() < .02 ? 1 : 0; pointer = null;
  if (still.matches) { H.dents.forEach((d, i) => d[3] = from[i] * to); H.push[3] = 0; drawPanel(hero, H); tell(); return; }
  auto = { to, start: performance.now(), begin: H.dents.map(d => d[3]) }; run();
});
const where = e => { const b = hero.getBoundingClientRect(); return [((e.clientX - b.left) * 2 - b.width) / b.height, 1 - (e.clientY - b.top) * 2 / b.height + H.at[1]]; };
hero.addEventListener('pointerdown', e => { if (e.button) return; auto = null; pointer = where(e); hero.setPointerCapture(e.pointerId); run(); });
hero.addEventListener('pointermove', e => {
  const w = where(e), d = H.dents[0]; hero.style.cursor = Math.hypot(w[0] - d[0], w[1] - d[1]) < .4 ? 'grab' : '';
  if (pointer) pointer = w; });
for (const t of ['pointerup', 'pointercancel']) hero.addEventListener(t, () => {
  pointer = null; if (left() < .12) H.dents.forEach(d => d[3] = 0); tell(); run(); });
hero.addEventListener('contextmenu', e => { if (pointer) e.preventDefault(); });

/* ---------- Method: side view ---------- */
const sec = $('#section'), STEPS = [
  { dip: 1, rod: 0, lamp: 1 }, { dip: 1, rod: .72, lamp: 0 }, { dip: .42, rod: 1, lamp: 0 }, { dip: 0, rod: 0, lamp: 1 }];
let S = { ...STEPS[0] }, secRaf = 0;
function drawSection() {
  const slim = innerWidth < 700; sec.setAttribute('viewBox', slim ? '150 0 560 560' : '0 0 800 560');
  const at = x => 215 + 92 * S.dip * Math.exp(-(((x - 430) / 105) ** 2));
  const band = (a, b) => { let t = '', u = ''; for (let x = -10; x <= 810; x += 10) { t += `${x ? (t ? 'L' : 'M') : 'L'}${x} ${(at(x) + a).toFixed(1)}`; u = `L${x} ${(at(x) + b).toFixed(1)}` + u; } return t + u + 'Z'; };
  const tip = at(430) + 62, y = tip + (1 - S.rod) * 330, lampX = [250, 330, 410, 490, 570];
  sec.querySelector('g')?.remove();
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.innerHTML = `<defs><linearGradient id="st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4d7d9"/><stop offset=".5" stop-color="#8f9498"/><stop offset="1" stop-color="#5f6468"/></linearGradient>
  <linearGradient id="rd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eceeef"/><stop offset=".4" stop-color="#8b9094"/><stop offset="1" stop-color="#383b3e"/></linearGradient></defs>
  <g opacity="${S.lamp}"><rect x="215" y="40" width="390" height="34" rx="6" fill="#17120f"/>${lampX.map(x => `<rect x="${x - 22}" y="62" width="44" height="12" rx="3" fill="#fff" stroke="#17120f" stroke-width="2"/><path d="M${x} 82L${x} ${at(x) - 10}" stroke="#17120f" stroke-opacity=".4" stroke-width="1.5" stroke-dasharray="3 7"/>`).join('')}<text x="${slim ? 215 : 622}" y="${slim ? 28 : 64}">Striped light</text></g>
  <path d="${band(26, 62)}" fill="url(#st)"/><path d="${band(17, 27)}" fill="#c9c5c1"/><path d="${band(5, 18)}" fill="var(--paint)"/><path d="${band(-4, 6)}" fill="#dfeaf0" stroke="#9fb0ba" stroke-width="1"/>
  <g opacity="${Math.min(1, S.rod * 3)}"><path d="M430 ${y + 12}C430 ${y + 80} 470 ${y + 104} 540 ${y + 112}L830 ${y + 146}" fill="none" stroke="#2c2f31" stroke-width="27" stroke-linecap="round"/><path d="M430 ${y + 12}C430 ${y + 80} 470 ${y + 104} 540 ${y + 112}L830 ${y + 146}" fill="none" stroke="#8b9094" stroke-width="20" stroke-linecap="round"/><path d="M426 ${y + 14}C427 ${y + 74} 470 ${y + 98} 540 ${y + 106}L830 ${y + 140}" fill="none" stroke="#f2f3f4" stroke-width="4" stroke-linecap="round"/><text x="${slim ? 560 : 600}" y="${y + 176}">Repair rod</text></g>
  ${slim ? '<text x="165" y="392">Clear coat, color,</text><text x="165" y="424">primer, metal</text>' : '<text x="24" y="196">Clear coat and color</text><text x="24" y="304">Primer, then sheet metal</text>'}`;
  sec.append(g);
}
const stepBtns = [...$('#steps').children];
stepBtns.forEach((b, i) => b.addEventListener('click', () => {
  stepBtns.forEach(o => o.setAttribute('aria-pressed', o === b));
  const a = { ...S }, z = STEPS[i], t0 = performance.now(); cancelAnimationFrame(secRaf);
  if (still.matches) { S = { ...z }; return drawSection(); }
  const go = n => { const t = Math.min(Math.max((n - t0) / 700, 0), 1), e = 1 - (1 - t) ** 3; for (const k in S) S[k] = a[k] + (z[k] - a[k]) * e; drawSection(); if (t < 1) secRaf = requestAnimationFrame(go); };
  secRaf = requestAnimationFrame(go);
}));

/* ---------- Checker ---------- */
const checker = $('#checker');
function check() {
  const f = new FormData(checker), size = f.get('size'), paint = f.get('paint'), place = f.get('place');
  const r = { coin: .13, palm: .30, large: .52 }[size], dp = { coin: .036, palm: .095, large: .17 }[size];
  const y = place === 'line' ? -.28 : .02;
  VIEWS.check = { dents: dent(0, y, r, dp), zoom: .78, bodyY: -.28, seam: place === 'edge' ? r * .75 + .06 : 99, crack: paint === 'whole' ? null : paint };
  let a;
  if (paint === 'crack') a = ['This one needs paint work', 'Paintless repair can move the metal but cannot mend cracked paint. A body shop is the right place to start.'];
  else if (size === 'large' || place === 'edge') a = ['Send photos first', (place === 'edge' ? 'Panel edges are folded and stiff, and the back can be hard to reach.' : 'A large dent may have stretched the metal.') + ' We need to see it before we can say.'];
  else if (place === 'line') a = ['Possible, with more work', 'A body line has to be rebuilt as well as raised. Photos will show how sharp the damage is.'];
  else a = ['Good candidate', 'The metal has room to move and the back is usually within reach. Photos will confirm it.'];
  if (paint === 'chip') a[1] += ' The chip will still show and needs separate touch-up paint.';
  $('#ans-h').textContent = a[0]; $('#ans-p').textContent = a[1];
  drawPanel($('[data-view=check]'), VIEWS.check);
}
checker.addEventListener('change', check);
checker.addEventListener('submit', e => e.preventDefault());

/* ---------- Paint color ---------- */
$('#paints').innerHTML = Object.entries(PAINTS).map(([n, p], i) => `<label><input type="radio" name="car-color" id="c${i}" value="${n}"${i ? '' : ' checked'}><span><i style="--c:${p.paint}"></i>${n}</span></label>`).join('');
function setPaint(n) {
  const p = PAINTS[n], st = document.documentElement.style;
  for (const k in p) st.setProperty('--' + k, p[k]);
  const dark = p.on !== '#ffffff';
  st.setProperty('--btn', dark ? '#17120f' : '#fff'); st.setProperty('--btn-ink', dark ? '#fff' : '#17120f');
  paintRGB = [1, 3, 5].map(i => parseInt(p.paint.slice(i, i + 2), 16) / 255);
}
$('#paints').addEventListener('change', e => { setPaint(e.target.value); drawPanel(hero, H); drawViews(); drawSection(); });

/* ---------- Quote request: prepared here, sent by the visitor ---------- */
$('#request').addEventListener('submit', e => {
  e.preventDefault(); const v = i => $(i).value.trim();
  $('#msg').textContent = `Dent repair quote request\nName: ${v('#name')}\nContact: ${v('#reach')}\nCar: ${v('#car')}\nPanel: ${v('#where')}${v('#more') ? `\nWhat happened: ${v('#more')}` : ''}\nPhotos: attached`;
  const to = [CONTACT.email, CONTACT.phone].filter(Boolean).join(' or ');
  $('#ready-note').textContent = `Nothing has been sent yet. Copy the text, then send it with your three photos${to ? ` to ${to}` : ''}.`;
  $('#copy').textContent = 'Copy the request'; $('#ready').hidden = false; $('#ready').focus();
});
$('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#msg').textContent); $('#copy').textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('#msg')); $('#copy').textContent = 'Text selected. Press copy on your device'; }
});

setPaint('Red'); layHero(); drawSection(); check(); drawViews();
let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { layHero(); drawSection(); drawViews(); }, 80); });
