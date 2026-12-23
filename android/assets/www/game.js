


const $ = id => document.getElementById(id);
const gameEl = $('game'), canvas = $('c');

const renderer = new THREE.WebGLRenderer({ canvas, antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5e0);
scene.fog = new THREE.Fog(0x87b5e0, 40, 95);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);

scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(20, 40, 10);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(110, 110),
  new THREE.MeshLambertMaterial({ color:0x4a7a3a })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const grid = new THREE.GridHelper(110, 55, 0x2c4a22, 0x3a5c2e);
scene.add(grid);
for (let i = 0; i < 26; i++) { // декор: блоки-укрытия
  const s = 1 + Math.random() * 2.5;
  const b = new THREE.Mesh(new THREE.BoxGeometry(s, s * 2, s),
    new THREE.MeshLambertMaterial({ color:new THREE.Color().setHSL(Math.random() * 0.12 + 0.05, 0.3, 0.45) }));
  const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 26;
  b.position.set(Math.cos(a) * r, s, Math.sin(a) * r);
  scene.add(b);
}

const ARENA = 40;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- звук ----------
let actx = null;
function beep(freq, dur, type = 'square', vol = 0.06) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(); o.stop(actx.currentTime + dur);
  } catch (e) {}
}

// ---------- игрок ----------
const player = {
  mesh: new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 1.1, 6, 12),
    new THREE.MeshLambertMaterial({ color:0x33ccff })),
  hp: 100, speed: 8, fireCd: 0, hurtCd: 0
};
player.mesh.position.set(0, 1.1, 0);
scene.add(player.mesh);

// ---------- боссы ----------
const TYPES = {
  grunt:    { hp:60,  speed:3.0, dmg:10, size:1.5, color:0xff3333, armor:0,  ai:'chase' },
  fast:     { hp:45,  speed:5.5, dmg:8,  size:1.2, color:0xff9933, armor:0,  ai:'chase' },
  tank:     { hp:220, speed:1.5, dmg:18, size:2.4, color:0x888888, armor:0.5, ai:'chase' },
  disco:    { hp:130, speed:3.4, dmg:10, size:1.7, color:0xaa44ff, armor:0,  ai:'shooter', fire:2.4 },
  king:     { hp:170, speed:2.6, dmg:12, size:1.9, color:0xffcc22, armor:0,  ai:'shooter', fire:1.6 },
  clown:    { hp:110, speed:4.2, dmg:10, size:1.6, color:0xff66cc, armor:0,  ai:'bounce' },
  twin:     { hp:90,  speed:4.4, dmg:9,  size:1.3, color:0x33ffcc, armor:0,  ai:'chase' },
  shooter:  { hp:70,  speed:2.4, dmg:8,  size:1.4, color:0x66ff66, armor:0,  ai:'shooter', fire:2.0 },
  absolute: { hp:420, speed:2.2, dmg:16, size:2.8, color:0x881111, armor:0.25, ai:'shooter', fire:1.8 },
};
const WAVES = [
  { name:'НАПАДИ НА БОССА',      spawn:['grunt'] },
  { name:'ВТОРОЙ БОСС',          spawn:['fast'] },
  { name:'РЕЗНЯ НА 3 БОССА',     spawn:['grunt','grunt','fast'] },
  { name:'БОСС 5: ДИСКОТЕКА',    spawn:['disco'] },
  { name:'БОСС 6: БУНКЕР',       spawn:['tank'] },
  { name:'БОСС 7: КОРОЛЬ ВАЗ',   spawn:['king'] },
  { name:'БОСС 8: КЛОУН В ТЦ',   spawn:['clown'] },
  { name:'БОСС 9: ДВОЙНИК',      spawn:['twin','twin'] },
  { name:'БОСС 10: АБСОЛЮТНЫЙ',  spawn:['absolute'] },
  { name:'ФИНАЛ: КАЗНЬ ВСЕХ',    spawn:['grunt','fast','shooter','tank','clown'] },
];

let bosses = [], projectiles = [], waveIdx = -1, waveTimer = 0, running = false, flipped = false;

function makeBossMesh(type) {
  const t = TYPES[type], g = new THREE.Group();
  const body = new THREE.Mesh(
    type === 'king' ? new THREE.CylinderGeometry(t.size * 0.7, t.size, t.size * 1.6, 12)
      : type === 'fast' || type === 'twin' ? new THREE.SphereGeometry(t.size, 18, 14)
      : new THREE.BoxGeometry(t.size * 1.6, t.size * 1.6, t.size * 1.6),
    new THREE.MeshLambertMaterial({ color:t.color })
  );
  body.position.y = t.size;
  g.add(body);
  for (const sx of [-1, 1]) { // глаза
    const eye = new THREE.Mesh(new THREE.SphereGeometry(t.size * 0.18, 8, 8),
      new THREE.MeshBasicMaterial({ color:0xffffff }));
    eye.position.set(sx * t.size * 0.35, t.size * 1.25, t.size * 0.75);
    g.add(eye);
  }
  if (type === 'king') { // корона
    const crown = new THREE.Mesh(new THREE.ConeGeometry(t.size * 0.6, t.size * 0.7, 5),
      new THREE.MeshLambertMaterial({ color:0xffee00 }));
    crown.position.y = t.size * 2;
    g.add(crown);
  }
  return g;
}

function spawnWave(i) {
  waveIdx = i;
  const w = WAVES[i];
  $('waveInfo').textContent = `БОСС ${i + 1}/10: ${w.name}`;
  $('bossOuter').style.display = 'block';
  w.spawn.forEach((type, k) => {
    const t = TYPES[type];
    const a = (k / w.spawn.length) * Math.PI * 2;
    const m = makeBossMesh(type);
    m.position.set(Math.cos(a) * 26, 0, Math.sin(a) * 26);
    scene.add(m);
    bosses.push({ mesh:m, type, hp:t.hp, maxHp:t.hp, cd:0, fireCd:1 + Math.random(), hurtCd:0, phase:Math.random() * 6 });
  });
  beep(220, .3, 'sawtooth', .1);
}

function removeBoss(b) {
  scene.remove(b.mesh);
  bosses.splice(bosses.indexOf(b), 1);
  beep(90, .25, 'sawtooth', .12);
}

function spawnProjectile(from, target, speed, dmg, friendly) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(friendly ? 0.22 : 0.35, 8, 8),
    new THREE.MeshBasicMaterial({ color:friendly ? 0xffff00 : 0xff2200 }));
  m.position.copy(from);
  scene.add(m);
  const dir = target.clone().sub(from).normalize();
  projectiles.push({ mesh:m, vel:dir.multiplyScalar(speed), dmg, friendly, life:3 });
}

// ---------- ввод ----------
const keys = {};
addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; if (e.key === ' ') e.preventDefault(); });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') shooting = true; });
addEventListener('pointerup', () => shooting = false);

let joy = { x:0, y:0 }, shooting = false;
const base = $('stickBase'), knob = $('stickKnob');
let stickId = null;
function stickMove(e) {
  const r = base.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const max = r.width * 0.32, len = Math.hypot(dx, dy);
  if (len > max) { dx = dx / len * max; dy = dy / len * max; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  joy.x = dx / max; joy.y = dy / max;
}
base.addEventListener('pointerdown', e => { stickId = e.pointerId; base.setPointerCapture(stickId); stickMove(e); });
base.addEventListener('pointermove', e => { if (e.pointerId === stickId) stickMove(e); });
base.addEventListener('pointerup', e => { if (e.pointerId === stickId) { stickId = null; joy = { x:0, y:0 }; knob.style.transform = ''; } });

const shootBtn = $('btnShoot');
shootBtn.addEventListener('pointerdown', e => { e.preventDefault(); shooting = true; shootBtn.classList.add('on'); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave'])
  shootBtn.addEventListener(ev, () => { shooting = false; shootBtn.classList.remove('on'); });

$('btnFlip').addEventListener('click', () => {
  flipped = !flipped;
  gameEl.classList.toggle('flipped', flipped);
});
$('btnFull').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});

// ---------- экран ----------
function showScreen(html, btnLabel, btnFn) {
  const s = $('screen');
  s.innerHTML = `<h1>BOSS RUSH 3D</h1><p>${html}</p><button id="btnStart">${btnLabel}</button>`;
  s.classList.remove('hidden');
  $('btnStart').onclick = btnFn;
}
function startGame() {
  bosses.forEach(b => scene.remove(b.mesh));
  projectiles.forEach(p => scene.remove(p.mesh));
  bosses = []; projectiles = [];
  player.hp = 100; player.mesh.position.set(0, 1.1, 0);
  waveIdx = -1; waveTimer = 1; running = true;
  $('screen').classList.add('hidden');
  $('waveInfo').textContent = '';
  $('bossOuter').style.display = 'none';
}
$('btnStart').onclick = startGame;

function gameOver(win) {
  running = false;
  showScreen(win
    ? '🏆 ВСЕ 10 БОССОВ ПОБЕЖДЕНЫ! КАЗНЬ ВСЕХ СОСТОЯЛАСЬ!<br>Ты — абсолютный чемпион.'
    : `💀 Ты погиб. Волна ${waveIdx + 1}/10: ${WAVES[waveIdx] ? WAVES[waveIdx].name : ''}<br>Попробуй ещё раз.`,
    win ? 'ЕЩЁ РАЗ' : 'ЗАНОВО', startGame);
}

// ---------- игровой цикл ----------
const clock = new THREE.Clock();
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

function update(dt) {
  player.fireCd -= dt; player.hurtCd -= dt;

  // движение
  let mx = joy.x + (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
  let mz = joy.y + (keys['s'] || keys['arrowdown'] ? 1 : 0) - (keys['w'] || keys['arrowup'] ? 1 : 0);
  if (flipped) { mx = -mx; mz = -mz; }
  const len = Math.hypot(mx, mz);
  if (len > 0.01) {
    mx /= Math.max(1, len); mz /= Math.max(1, len);
    player.mesh.position.x = clamp(player.mesh.position.x + mx * player.speed * dt, -ARENA, ARENA);
    player.mesh.position.z = clamp(player.mesh.position.z + mz * player.speed * dt, -ARENA, ARENA);
  }

  // огонь: автоприцел на ближайшего босса
  if ((shooting || keys[' ']) && player.fireCd <= 0 && bosses.length) {
    let best = null, bd = 1e9;
    for (const b of bosses) {
      const d = b.mesh.position.distanceTo(player.mesh.position);
      if (d < bd) { bd = d; best = b; }
    }
    const from = player.mesh.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    const target = best.mesh.position.clone().add(new THREE.Vector3(0, TYPES[best.type].size, 0));
    spawnProjectile(from, target, 45, 12, true);
    player.fireCd = 0.22;
    beep(660, .07, 'square', .04);
  }

  // боссы
  for (const b of [...bosses]) {
    const t = TYPES[b.type];
    b.cd -= dt; b.fireCd -= dt; b.hurtCd -= dt; b.phase += dt;
    const toP = player.mesh.position.clone().sub(b.mesh.position); toP.y = 0;
    const dist = toP.length();
    const dir = dist > 0.01 ? toP.clone().normalize() : new THREE.Vector3();

    if (t.ai === 'shooter') {
      const want = 12;
      const move = dist > want + 2 ? 1 : dist < want - 2 ? -1 : 0;
      b.mesh.position.addScaledVector(dir, move * t.speed * dt);
      if (b.fireCd <= 0 && dist < 30) {
        spawnProjectile(b.mesh.position.clone().add(new THREE.Vector3(0, t.size, 0)),
          player.mesh.position.clone().add(new THREE.Vector3(0, 1, 0)), 14, t.dmg, false);
        b.fireCd = t.fire;
        beep(160, .12, 'sawtooth', .05);
      }
    } else if (t.ai === 'bounce') {
      const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(Math.sin(b.phase * 3) * 0.8);
      b.mesh.position.addScaledVector(dir, t.speed * dt).addScaledVector(strafe, dt);
    } else {
      b.mesh.position.addScaledVector(dir, t.speed * dt);
    }
    b.mesh.position.x = clamp(b.mesh.position.x, -ARENA, ARENA);
    b.mesh.position.z = clamp(b.mesh.position.z, -ARENA, ARENA);
    b.mesh.rotation.y += dt * (b.type === 'disco' ? 6 : 1.5);
    if (b.type === 'clown') b.mesh.children[0].material.color.setHSL((b.phase * 0.4) % 1, 0.9, 0.55);

    // контактный урон
    if (dist < t.size + 0.9 && b.hurtCd <= 0) {
      if (player.hurtCd <= 0) {
        player.hp -= t.dmg;
        player.hurtCd = 0.7;
        beep(70, .2, 'square', .1);
      }
      b.hurtCd = 1;
    }
  }

  // снаряды
  for (const p of [...projectiles]) {
    p.life -= dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    let hit = false;
    if (p.friendly) {
      for (const b of bosses) {
        const r = TYPES[b.type].size * 0.9 + 0.3;
        if (p.mesh.position.distanceTo(b.mesh.position.clone().add(new THREE.Vector3(0, TYPES[b.type].size, 0))) < r) {
          b.hp -= p.dmg * (1 - TYPES[b.type].armor);
          hit = true;
          beep(300, .05, 'square', .03);
          if (b.hp <= 0) removeBoss(b);
          break;
        }
      }
    } else if (p.mesh.position.distanceTo(player.mesh.position.clone().add(new THREE.Vector3(0, 1, 0))) < 1.1) {
      if (player.hurtCd <= 0) { player.hp -= p.dmg; player.hurtCd = 0.5; beep(70, .2, 'square', .1); }
      hit = true;
    }
    if (hit || p.life <= 0) {
      scene.remove(p.mesh);
      projectiles.splice(projectiles.indexOf(p), 1);
    }
  }

  // смена волн
  if (bosses.length === 0 && waveIdx < WAVES.length - 1) {
    waveTimer -= dt;
    if (waveTimer <= 0) { spawnWave(waveIdx + 1); waveTimer = 2.5; }
  } else if (bosses.length === 0 && waveIdx === WAVES.length - 1 && running) {
    gameOver(true);
  }
  if (player.hp <= 0 && running) { player.hp = 0; gameOver(false); }

  // HUD
  $('hpFill').style.width = Math.max(0, player.hp) + '%';
  if (bosses.length) {
    const hp = bosses.reduce((s, b) => s + Math.max(0, b.hp), 0);
    const max = bosses.reduce((s, b) => s + b.maxHp, 0);
    $('bossFill').style.width = (hp / max * 100) + '%';
  }

  // камера
  const camTarget = player.mesh.position.clone().add(new THREE.Vector3(0, 17, 17));
  camera.position.lerp(camTarget, 1 - Math.pow(0.001, dt));
  camera.lookAt(player.mesh.position);
}

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (running) update(dt);
  renderer.render(scene, camera);
}
loop();
