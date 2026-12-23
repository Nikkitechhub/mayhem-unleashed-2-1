
"use strict";

/* =========================================
   MAYHEM UNLEASHED
   Main game engine
========================================= */

const $ = id => document.getElementById(id);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const rand = (a, b) => a + Math.random() * (b - a);

const screens = [
  "home", "worlds", "garage", "gameScreen",
  "pauseScreen", "gameOverScreen", "settingsScreen"
];

const worlds = {
  forest: {
    name: "GREEN HILLS", sky: ["#4c91b7", "#c4d7b0"],
    ground: "#456b3b", dirt: "#795239", accent: "#7fcf68",
    difficulty: 1, grip: 1, cost: 0
  },
  desert: {
    name: "DESERT STORM", sky: ["#d77a42", "#f2c27b"],
    ground: "#bd8548", dirt: "#79502f", accent: "#f5bb55",
    difficulty: 1.2, grip: .95, cost: 500
  },
  snow: {
    name: "FROZEN PEAK", sky: ["#6093b6", "#d7e8f0"],
    ground: "#c5dce1", dirt: "#7596a1", accent: "#8de5ff",
    difficulty: 1.5, grip: .78, cost: 1000
  },
  volcano: {
    name: "VOLCANO RUN", sky: ["#33334b", "#b34c36"],
    ground: "#514047", dirt: "#29252b", accent: "#ff6a36",
    difficulty: 1.9, grip: .9, cost: 1800
  }
};

const vehicles = [
  { name: "IRON BEAST", desc: "A powerful all-rounder.", color: "#e65b26", power: 1, grip: 1, armor: 1 },
  { name: "THUNDER X", desc: "Built for speed and acceleration.", color: "#348bd2", power: 1.2, grip: .95, armor: .85 },
  { name: "MUD REAPER", desc: "Heavy-duty off-road monster.", color: "#63a65c", power: .95, grip: 1.2, armor: 1.3 },
  { name: "NIGHT FURY", desc: "A lightweight stunt machine.", color: "#a36bd5", power: 1.12, grip: 1.08, armor: .9 }
];

const defaultSave = {
  coins: 0,
  best: 0,
  selectedCar: 0,
  selectedWorld: "forest",
  unlockedCars: [true, false, false, false],
  unlockedWorlds: ["forest"],
  upgrades: { engine: 0, suspension: 0, tires: 0, armor: 0 },
  missions: { distance: false, flips: false, coins: false },
  sound: true,
  music: true,
  shake: true,
  volume: 65,
  quality: "high"
};

let save;
try {
  const stored = JSON.parse(localStorage.getItem("mayhemUnleashedSave"));
  save = { ...defaultSave, ...(stored || {}) };
  save.upgrades = { ...defaultSave.upgrades, ...(stored?.upgrades || {}) };
  save.missions = { ...defaultSave.missions, ...(stored?.missions || {}) };
  save.unlockedCars = Array.isArray(stored?.unlockedCars) ? stored.unlockedCars : [true,false,false,false];
  save.unlockedWorlds = Array.isArray(stored?.unlockedWorlds) ? stored.unlockedWorlds : ["forest"];
} catch {
  save = structuredClone(defaultSave);
}

function persist() {
  localStorage.setItem("mayhemUnleashedSave", JSON.stringify(save));
  updateMenus();
}

function setText(id, value) {
  const el = $(id);
  if (el) el.textContent = value;
}

function showScreen(id) {
  screens.forEach(name => $(name)?.classList.toggle("active", name === id));
  const playing = ["gameScreen", "pauseScreen", "gameOverScreen"].includes(id);
  $("gameCanvas").style.display = playing ? "block" : "none";
  if (id !== "gameScreen") clearControls();
}

function updateMenus() {
  ["menuCoins", "garageCoins"].forEach(id => setText(id, save.coins));
  setText("homeBest", Math.floor(save.best) + " m");
  setText("homeMissions", Object.values(save.missions).filter(Boolean).length + " / 3");
  setText("forestStatus", "AVAILABLE");

  for (const key of ["desert", "snow", "volcano"]) {
    setText(key + "Status", save.unlockedWorlds.includes(key) ? "UNLOCKED" :
      "UNLOCK: " + worlds[key].cost + " COINS");
  }

  updateGarage();
}

function notify(message) {
  const el = $("raceNotification");
  if (!el) return;
  el.textContent = message;
  el.style.opacity = "1";
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => el.style.opacity = "0", 1600);
}

/* =========================================
   AUDIO ENGINE
========================================= */

let audioContext = null;
let engineOsc = null;
let engineGain = null;
let musicTimer = null;

function audioReady() {
  if (!audioContext) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    audioContext = new AC();
  }
  if (audioContext.state === "suspended") audioContext.resume();
  return true;
}

function tone(freq, duration = .12, type = "sine", volume = .08) {
  if (!save.sound || !audioReady()) return;
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioContext.currentTime);
  gain.gain.setValueAtTime(volume * save.volume / 100, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioContext.destination);
  osc.start();
  osc.stop(audioContext.currentTime + duration);
}

function startEngineAudio() {
  if (!audioReady() || !save.sound) return;
  stopEngineAudio();
  engineOsc = audioContext.createOscillator();
  engineGain = audioContext.createGain();
  engineOsc.type = "sawtooth";
  engineOsc.frequency.value = 65;
  engineGain.gain.value = .012 * save.volume / 100;
  engineOsc.connect(engineGain);
  engineGain.connect(audioContext.destination);
  engineOsc.start();
}

function updateEngineAudio(speed) {
  if (!engineOsc || !audioContext) return;
  engineOsc.frequency.setTargetAtTime(55 + speed * 2.3, audioContext.currentTime, .08);
}

function stopEngineAudio() {
  if (engineOsc) {
    try { engineOsc.stop(); } catch {}
  }
  engineOsc = null;
  engineGain = null;
}

function startMusic() {
  stopMusic();
  if (!save.music) return;
  const notes = [110, 130.8, 164.8, 146.8, 98, 130.8, 164.8, 196];
  let i = 0;
  musicTimer = setInterval(() => {
    if (save.music && audioReady()) {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.type = "triangle";
      osc.frequency.value = notes[i++ % notes.length];
      gain.gain.value = .012 * save.volume / 100;
      gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .35);
      osc.connect(gain);
      gain.connect(audioContext.destination);
      osc.start();
      osc.stop(audioContext.currentTime + .36);
    }
  }, 420);
}

function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
}

/* =========================================
   CANVAS AND GRAPHICS
========================================= */

const canvas = $("gameCanvas");
const ctx = canvas.getContext("2d");
const showcase = $("showcaseCanvas");
const showCtx = showcase.getContext("2d");
const garageCanvas = $("garageCanvas");
const garageCtx = garageCanvas.getContext("2d");

let W = 900, H = 560, dpr = 1;
let cameraX = 0;
let cameraY = 0;
let shakeX = 0;
let shakeY = 0;
let frame = 0;
let lastTime = 0;

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const quality = save.quality === "low" ? .8 : save.quality === "medium" ? 1 : 1.5;
  dpr = Math.min(window.devicePixelRatio || 1, quality);
  W = rect.width;
  H = rect.height;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resizeCanvas);

function drawSky(g, width, height, world) {
  const grad = g.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, world.sky[0]);
  grad.addColorStop(1, world.sky[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, width, height);
}

function hillLayer(g, offset, base, amplitude, color, speed, width, height) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, height);
  for (let x = 0; x <= width + 12; x += 12) {
    const wx = x + offset * speed;
    const y = base + Math.sin(wx * .002) * amplitude +
      Math.sin(wx * .006) * amplitude * .3;
    g.lineTo(x, y);
  }
  g.lineTo(width, height);
  g.closePath();
  g.fill();
}

function terrainHeight(x) {
  const u = x / 100;
  let h = 0;
  h += Math.sin(u * .65) * 32;
  h += Math.sin(u * 1.45) * 17;
  h += Math.sin(u * .19) * 26;
  h += Math.sin(u * .045) * 30;
  h += Math.sin(u * 2.8) * 5;

  const segment = Math.floor(x / 100);
  const r = Math.sin(segment * 91.73) * 43758.5453;
  const variation = (r - Math.floor(r)) * 13 - 6;
  h += variation;

  return H * .77 + h;
}

function drawTerrain(g, cam, world) {
  const start = Math.floor((cam - 100) / 40) * 40;
  const end = cam + W + 120;

  g.beginPath();
  g.moveTo(-100, H + 100);
  for (let x = start; x <= end; x += 20) {
    const y = terrainHeight(x) - cameraY;
    g.lineTo(x - cam, y);
  }
  g.lineTo(W + 150, H + 100);
  g.closePath();
  g.fillStyle = world.ground;
  g.fill();

  g.beginPath();
  for (let x = start; x <= end; x += 20) {
    const y = terrainHeight(x) - cameraY;
    if (x === start) g.moveTo(x - cam, y);
    else g.lineTo(x - cam, y);
  }
  g.strokeStyle = world.accent;
  g.lineWidth = 5;
  g.stroke();

  g.save();
  g.beginPath();
  for (let x = start; x <= end; x += 20) {
    const y = terrainHeight(x) - cameraY;
    if (x === start) g.moveTo(x - cam, y + 9);
    else g.lineTo(x - cam, y + 9);
  }
  g.lineTo(W + 150, H + 100);
  g.lineTo(-100, H + 100);
  g.closePath();
  g.clip();

  g.strokeStyle = world.dirt;
  g.lineWidth = 2;
  for (let x = start; x < end; x += 33) {
    const sx = x - cam;
    const sy = terrainHeight(x) - cameraY + 25;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + 12, sy + 7);
    g.stroke();
  }
  g.restore();
}

function drawBackground(g, cam, world) {
  drawSky(g, W, H, world);

  const sunX = W * .78 - (cam * .025 % (W + 100));
  const sunY = H * .2;
  const glow = g.createRadialGradient(sunX, sunY, 5, sunX, sunY, 90);
  glow.addColorStop(0, "#fff8d5bb");
  glow.addColorStop(1, "#fff4c000");
  g.fillStyle = glow;
  g.fillRect(sunX - 100, sunY - 100, 200, 200);

  g.fillStyle = "#fff1bd";
  g.beginPath();
  g.arc(sunX, sunY, 27, 0, Math.PI * 2);
  g.fill();

  if (world === worlds.snow) {
    hillLayer(g, cam, H * .59, 65, "#a9c8d8", .12, W, H);
    hillLayer(g, cam, H * .68, 45, "#d6e6ec", .24, W, H);
  } else if (world === worlds.volcano) {
    hillLayer(g, cam, H * .59, 75, "#403441", .12, W, H);
    hillLayer(g, cam, H * .68, 45, "#63403c", .25, W, H);
  } else if (world === worlds.desert) {
    hillLayer(g, cam, H * .61, 55, "#d9a36b", .12, W, H);
    hillLayer(g, cam, H * .70, 45, "#bd7e4c", .25, W, H);
  } else {
    hillLayer(g, cam, H * .58, 70, "#426b61", .12, W, H);
    hillLayer(g, cam, H * .69, 48, "#557a48", .25, W, H);
  }

  if (world === worlds.forest) {
    for (let i = 0; i < 13; i++) {
      const x = ((i * 180 - cam * .38) % (W + 180) + W + 180) % (W + 180);
      const y = H * .58 + Math.sin(i * 2) * 20;
      g.fillStyle = "#344c3e";
      g.fillRect(x - 4, y, 9, 55);
      g.fillStyle = "#294b3b";
      g.beginPath();
      g.moveTo(x, y - 45);
      g.lineTo(x - 30, y + 15);
      g.lineTo(x + 30, y + 15);
      g.closePath();
      g.fill();
    }
  }
}

function drawTruck(g, x, y, angle, vehicle, wheelAngle, scale = 1, damaged = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);

  // Ground shadow
  g.fillStyle = "#0006";
  g.beginPath();
  g.ellipse(0, 31, 83, 12, 0, 0, Math.PI * 2);
  g.fill();

  // Suspension
  g.strokeStyle = "#252a30";
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(-48, 8);
  g.lineTo(-42, 29);
  g.moveTo(48, 8);
  g.lineTo(42, 29);
  g.stroke();

  // Wheels
  for (const wx of [-48, 48]) {
    g.save();
    g.translate(wx, 25);
    g.rotate(wheelAngle);
    g.fillStyle = "#111519";
    g.beginPath();
    g.arc(0, 0, 27, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = "#555d66";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, 21, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = "#222a31";
    g.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      g.rotate(Math.PI / 4);
      g.beginPath();
      g.moveTo(0, -22);
      g.lineTo(0, -26);
      g.stroke();
    }

    g.fillStyle = "#9ca7b0";
    g.beginPath();
    g.arc(0, 0, 8, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // Chassis
  g.fillStyle = "#242b32";
  g.fillRect(-61, -7, 122, 16);

  // Body shape
  g.fillStyle = vehicle.color;
  g.beginPath();
  g.moveTo(-66, -12);
  g.lineTo(-58, -43);
  g.lineTo(-35, -54);
  g.lineTo(35, -54);
  g.lineTo(57, -35);
  g.lineTo(69, -12);
  g.lineTo(58, 4);
  g.lineTo(-58, 4);
  g.closePath();
  g.fill();

  g.strokeStyle = "#14191e";
  g.lineWidth = 4;
  g.stroke();

  // Cab window
  g.fillStyle = "#172c3c";
  g.beginPath();
  g.moveTo(-24, -48);
  g.lineTo(27, -48);
  g.lineTo(43, -29);
  g.lineTo(-34, -29);
  g.closePath();
  g.fill();

  g.strokeStyle = "#c4d0d8";
  g.lineWidth = 2;
  g.stroke();

  // Hood and lights
  g.fillStyle = "#f5a23c";
  g.fillRect(43, -23, 15, 7);
  g.fillStyle = "#fff1c7";
  g.fillRect(59, -22, 7, 7);

  // Grill
  g.fillStyle = "#14191d";
  g.fillRect(58, -10, 10, 13);
  g.strokeStyle = "#aeb7bd";
  g.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(60, -8 + i * 4);
    g.lineTo(67, -8 + i * 4);
    g.stroke();
  }

  // Side stripe
  g.fillStyle = "#f7d28c";
  g.fillRect(-43, -22, 72, 5);

  // Damage marks
  if (damaged > 25) {
    g.strokeStyle = "#252020";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-20, -50);
    g.lineTo(-9, -37);
    g.lineTo(-15, -25);
    g.stroke();
  }
  g.restore();
}

/* =========================================
   PARTICLES
========================================= */

let particles = [];

function particle(x, y, color, amount = 5, power = 1) {
  if (save.quality === "low") amount = Math.ceil(amount * .4);
  if (particles.length > 350) particles.splice(0, 80);
  for (let i = 0; i < amount; i++) {
    particles.push({
      x, y,
      vx: rand(-2, 2) * power,
      vy: rand(-3, 0) * power,
      size: rand(2, 6),
      life: rand(20, 45),
      max: 45,
      color
    });
  }
}

function updateParticles() {
  for (const p of particles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += .12;
    p.life--;
    p.size *= .985;
  }
  particles = particles.filter(p => p.life > 0);
}

function drawParticles(g) {
  for (const p of particles) {
    g.globalAlpha = clamp(p.life / p.max, 0, 1);
    g.fillStyle = p.color;
    g.beginPath();
    g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

/* =========================================
   GAME STATE AND PHYSICS
========================================= */

const state = {
  running: false,
  paused: false,
  ended: false,
  world: "forest",
  x: 150,
  y: 0,
  vx: 0,
  vy: 0,
  angle: 0,
  angularVelocity: 0,
  wheelAngle: 0,
  grounded: false,
  speed: 0,
  fuel: 100,
  nitro: 100,
  damage: 0,
  distance: 0,
  runCoins: 0,
  totalCoins: 0,
  flips: 0,
  checkpoints: 0,
  combo: 1,
  airTime: 0,
  previousAngle: 0,
  flipRotation: 0,
  stuntTimer: 0,
  invulnerable: 0
};

const input = {
  gas: false,
  brake: false,
  jump: false,
  nitro: false
};

let selectedCarIndex = save.selectedCar || 0;
let garageCarIndex = selectedCarIndex;
let worldSelected = save.selectedWorld || "forest";
let collected = new Set();
let obstacles = [];
let coins = [];
let checkpoints = [];
let nextObstacleX = 600;
let nextCoinX = 400;
let nextCheckpointX = 1500;

function carStats() {
  const car = vehicles[selectedCarIndex];
  const u = save.upgrades;
  return {
    power: car.power * (1 + u.engine * .13),
    grip: car.grip * (1 + u.tires * .1),
    suspension: 1 + u.suspension * .13,
    armor: car.armor * (1 + u.armor * .15)
  };
}

function resetRace() {
  state.x = 150;
  state.y = terrainHeight(state.x) - 42;
  state.vx = 0;
  state.vy = 0;
  state.angle = 0;
  state.angularVelocity = 0;
  state.wheelAngle = 0;
  state.grounded = true;
  state.speed = 0;
  state.fuel = 100;
  state.nitro = 100;
  state.damage = 0;
  state.distance = 0;
  state.runCoins = 0;
  state.flips = 0;
  state.checkpoints = 0;
  state.combo = 1;
  state.airTime = 0;
  state.previousAngle = 0;
  state.flipRotation = 0;
  state.stuntTimer = 0;
  state.invulnerable = 0;

  particles = [];
  collected = new Set();
  obstacles = [];
  coins = [];
  checkpoints = [];
  nextObstacleX = 650;
  nextCoinX = 400;
  nextCheckpointX = 1500;
  cameraX = 0;
  cameraY = 0;
}

function startGame() {
  if (!save.unlockedWorlds.includes(worldSelected)) {
    notify("WORLD LOCKED!");
    showScreen("worlds");
    return;
  }
  selectedCarIndex = save.selectedCar;
  state.world = worldSelected;
  resetRace();
  state.running = true;
  state.paused = false;
  state.ended = false;
  setText("raceWorld", worlds[state.world].name);
  showScreen("gameScreen");
  resizeCanvas();
  startEngineAudio();
  tone(440, .15, "square");
}

function pauseGame() {
  if (!state.running || state.ended) return;
  state.paused = true;
  showScreen("pauseScreen");
  stopEngineAudio();
}

function resumeGame() {
  if (!state.running || state.ended) return;
  state.paused = false;
  showScreen("gameScreen");
  startEngineAudio();
}

function endGame(reason = "RUN OVER") {
  if (state.ended) return;
  state.running = false;
  state.ended = true;
  state.paused = false;
  stopEngineAudio();

  const distance = Math.floor(state.distance);
  const score = distance + state.runCoins * 20 + state.flips * 250;

  save.coins += state.runCoins;
  save.best = Math.max(save.best, distance);

  if (!save.missions.distance && distance >= 1000) {
    save.missions.distance = true;
    save.coins += 150;
    notify("MISSION COMPLETE: DISTANCE!");
  }
  if (!save.missions.flips && state.flips >= 3) {
    save.missions.flips = true;
    save.coins += 200;
  }
  if (!save.missions.coins && state.runCoins >= 30) {
    save.missions.coins = true;
    save.coins += 150;
  }

  persist();
  setText("resultTitle", reason);
  setText("finalDistance", distance + " m");
  setText("finalCoins", state.runCoins);
  setText("finalScore", score);
  setText("finalStunts", state.flips);
  showScreen("gameOverScreen");
  tone(180, .5, "sawtooth", .1);
}

function jump() {
  if (!state.running || state.paused || state.ended || !state.grounded) return;
  state.vy = -10.5 * carStats().suspension;
  state.grounded = false;
  state.angularVelocity -= .025;
  particle(state.x, state.y + 25, "#b7a28a", 12, 1.5);
  tone(220, .14, "triangle");
}

function applyControls(dt) {
  const stats = carStats();
  const world = worlds[state.world];

  if (input.gas && state.fuel > 0) {
    state.vx += .22 * stats.power * dt;
    state.fuel -= .018 * dt;
  }

  if (input.brake) {
    state.vx -= .32 * dt;
    state.vx *= Math.pow(.986, dt);
  }

  if (input.nitro && state.nitro > 0 && input.gas) {
    state.vx += .38 * stats.power * dt;
    state.nitro -= .18 * dt;
    if (frame % 3 === 0) {
      particle(state.x - 55, state.y + 5, "#43d9ff", 2, 2);
    }
  }

  if (!input.nitro && state.nitro < 100) state.nitro += .012 * dt;
  state.fuel = clamp(state.fuel, 0, 100);
  state.nitro = clamp(state.nitro, 0, 100);

  state.vx *= Math.pow(.997, dt);
  state.vx = clamp(state.vx, -5, 17 + stats.power * 2);
  state.speed = Math.abs(state.vx) * 8;

  if (!state.grounded) {
    if (input.gas) state.angularVelocity += .0009 * dt;
    if (input.brake) state.angularVelocity -= .0009 * dt;
    state.vy += .36 * dt / stats.suspension;
    state.airTime += dt;
  } else {
    const slope = Math.atan2(
      terrainHeight(state.x + 12) - terrainHeight(state.x - 12), 24
    );
    const angleDiff = Math.atan2(Math.sin(slope - state.angle), Math.cos(slope - state.angle));
    state.angularVelocity += angleDiff * .045 * stats.grip * dt;
    state.angularVelocity *= Math.pow(.83, dt);
  }

  state.angularVelocity = clamp(state.angularVelocity, -.12, .12);
  state.angle += state.angularVelocity * dt;
  state.angle = ((state.angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.wheelAngle += state.vx * .045 * dt;

  const floor = terrainHeight(state.x) - 42;
  if (state.y >= floor) {
    if (!state.grounded && state.vy > 4) {
      const impact = state.vy;
      particle(state.x, floor + 30, "#b69a7a", 18, 2);
      if (impact > 8) {
        state.damage += impact * .7 / stats.armor;
        tone(90, .2, "sawtooth", .12);
        if (impact > 11) cameraShake(8);
      } else {
        tone(150, .08, "triangle", .04);
      }
    }

    state.y = floor;
    state.vy = 0;
    state.grounded = true;
    state.angle *= .93;
    state.angularVelocity *= .5;
    state.airTime = 0;
  } else {
    state.grounded = false;
  }

  state.damage = clamp(state.damage, 0, 100);

  if (state.damage >= 100) {
    endGame("VEHICLE WRECKED");
    return;
  }

  if (state.fuel <= 0 && Math.abs(state.vx) < .3) {
    endGame("OUT OF FUEL");
    return;
  }

  if (state.x < 0) state.x = 0;
  state.distance = Math.max(0, (state.x - 150) / 10);
  state.invulnerable = Math.max(0, state.invulnerable - dt);

  updateWorldObjects();
  checkFlip();
  updateEngineAudio(state.speed);
}

function cameraShake(amount) {
  if (!save.shake) return;
  shakeX = rand(-amount, amount);
  shakeY = rand(-amount, amount);
}

/* =========================================
   WORLD OBJECTS AND COLLISIONS
========================================= */

function updateWorldObjects() {
  while (nextCoinX < state.x + W + 300) {
    const base = terrainHeight(nextCoinX);
    const group = Math.random() > .45 ? 5 : 1;
    for (let i = 0; i < group; i++) {
      coins.push({
        x: nextCoinX + i * 34,
        y: base - 85 - Math.sin(i / Math.max(1, group) * Math.PI) * 30,
        id: nextCoinX + i
      });
    }
    nextCoinX += rand(260, 520);
  }

  while (nextObstacleX < state.x + W + 300) {
    const type = Math.random() > .5 ? "rock" : "crate";
    obstacles.push({
      x: nextObstacleX,
      y: terrainHeight(nextObstacleX),
      type,
      size: rand(18, 30),
      hit: false
    });
    nextObstacleX += rand(420, 850) / worlds[state.world].difficulty;
  }

  while (nextCheckpointX < state.x + W + 300) {
    checkpoints.push({ x: nextCheckpointX, hit: false });
    nextCheckpointX += 1800;
  }

  for (const c of coins) {
    if (collected.has(c.id)) continue;
    if (Math.abs(c.x - state.x) < 55 && Math.abs(c.y - state.y) < 70) {
      collected.add(c.id);
      state.runCoins++;
      tone(760, .1, "sine");
      particle(c.x, c.y, "#ffd45b", 8, 1.2);
    }
  }

  for (const o of obstacles) {
    if (o.hit || Math.abs(o.x - state.x) > 65) continue;
    if (Math.abs(o.x - state.x) < 55 && Math.abs(o.y - state.y) < 65) {
      o.hit = true;
      state.vx *= .68;
      state.vy = -4;
      state.grounded = false;
      state.damage += 12 / carStats().armor;
      particle(o.x, o.y - 20, "#b7b7b7", 16, 2);
      particle(o.x, o.y - 20, "#ff9b3d", 8, 2);
      cameraShake(7);
      tone(75, .25, "sawtooth", .12);
    }
  }

  for (const c of checkpoints) {
    if (!c.hit && state.x >= c.x) {
      c.hit = true;
      state.checkpoints++;
      state.runCoins += 10;
      notify("CHECKPOINT +10 COINS");
      tone(600, .18, "sine");
    }
  }

  coins = coins.filter(c => c.x > state.x - 500);
  obstacles = obstacles.filter(o => o.x > state.x - 500);
  checkpoints = checkpoints.filter(c => c.x > state.x - 500);
}

function checkFlip() {
  if (!state.grounded) {
    let delta = state.angle - state.previousAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    state.flipRotation += delta;
  } else if (Math.abs(state.flipRotation) > Math.PI * 1.75) {
    state.flips++;
    state.runCoins += 5 * state.combo;
    state.combo = Math.min(5, state.combo + 1);
    setText("comboValue", state.combo);
    $("comboDisplay").style.display = "block";
    notify("FLIP! + STUNT BONUS");
    tone(850, .2, "square");
    state.flipRotation = 0;
    state.stuntTimer = 100;
  } else {
    state.flipRotation = 0;
  }

  state.previousAngle = state.angle;
  if (state.stuntTimer > 0) {
    state.stuntTimer--;
    if (state.stuntTimer === 0) {
      $("comboDisplay").style.display = "none";
      state.combo = 1;
    }
  }
}

/* =========================================
   DRAW GAME
========================================= */

function drawWorldObjects(g) {
  for (const c of coins) {
    if (collected.has(c.id)) continue;
    const x = c.x - cameraX;
    const y = c.y - cameraY;
    if (x < -30 || x > W + 30) continue;
    const pulse = 1 + Math.sin(frame * .08 + c.x) * .12;
    g.save();
    g.translate(x, y);
    g.scale(pulse, pulse);
    g.fillStyle = "#ffcf49";
    g.beginPath();
    g.arc(0, 0, 10, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#fff1a4";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = "#8b541a";
    g.font = "bold 12px sans-serif";
    g.textAlign = "center";
    g.fillText("C", 0, 4);
    g.restore();
  }

  for (const o of obstacles) {
    const x = o.x - cameraX;
    const y = o.y - cameraY;
    if (x < -80 || x > W + 80) continue;
    g.fillStyle = o.type === "rock" ? "#54565a" : "#81532d";
    g.beginPath();
    if (o.type === "rock") {
      g.moveTo(x - o.size, y);
      g.lineTo(x - o.size * .7, y - o.size);
      g.lineTo(x + o.size * .5, y - o.size * .8);
      g.lineTo(x + o.size, y);
    } else {
      g.rect(x - o.size / 2, y - o.size, o.size, o.size);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = "#242a2e";
    g.lineWidth = 3;
    g.stroke();
  }

  for (const c of checkpoints) {
    if (c.hit) continue;
    const x = c.x - cameraX;
    const y = terrainHeight(c.x) - cameraY;
    g.fillStyle = "#dce9f2";
    g.fillRect(x, y - 105, 5, 105);
    g.fillStyle = "#ff7735";
    g.beginPath();
    g.moveTo(x + 5, y - 100);
    g.lineTo(x + 48, y - 88);
    g.lineTo(x + 5, y - 76);
    g.closePath();
    g.fill();
  }
}

function drawGame() {
  const world = worlds[state.world];
  ctx.save();
  ctx.translate(shakeX, shakeY);
  shakeX *= .75;
  shakeY *= .75;

  drawBackground(ctx, cameraX, world);
  drawTerrain(ctx, cameraX, world);
  drawWorldObjects(ctx);

  const screenX = state.x - cameraX;
  const screenY = state.y - cameraY;
  const vehicle = vehicles[selectedCarIndex];

  if (input.nitro && state.nitro > 0 && input.gas) {
    ctx.save();
    ctx.translate(screenX - 55, screenY + 3);
    ctx.rotate(state.angle);
    const flame = ctx.createLinearGradient(-35, 0, 0, 0);
    flame.addColorStop(0, "#278cff00");
    flame.addColorStop(.4, "#3dd9ff");
    flame.addColorStop(1, "#fff3a0");
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-5, -8);
    ctx.lineTo(-48 - Math.random() * 15, 0);
    ctx.lineTo(-5, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if (state.grounded && Math.abs(state.vx) > 4 && frame % 5 === 0) {
    particle(screenX - 40, screenY + 32, "#c0a38b", 1, .6);
  }

  drawTruck(ctx, screenX, screenY, state.angle, vehicle, state.wheelAngle, 1, state.damage);

  drawParticles(ctx);

  if (state.speed > 85) {
    ctx.strokeStyle = "#ffffff30";
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const y = (i * 73 + frame * 9) % H;
      ctx.beginPath();
      ctx.moveTo(W - 100, y);
      ctx.lineTo(W - 25, y);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function updateHUD() {
  setText("speedValue", Math.round(state.speed));
  setText("distanceValue", Math.floor(state.distance));
  setText("coinValue", state.runCoins);
  $("fuelBar").style.width = state.fuel + "%";
  $("nitroBar").style.width = state.nitro + "%";
  $("damageBar").style.width = state.damage + "%";
  $("rpmBar").style.width = clamp(state.speed * 1.1, 0, 100) + "%";
  $("damageOverlay").style.opacity = state.damage / 180;
}

/* =========================================
   MAIN LOOP
========================================= */

function loop(timestamp) {
  const dt = lastTime ? clamp((timestamp - lastTime) / 16.67, .2, 2.5) : 1;
  lastTime = timestamp;
  frame++;

  if (state.running && !state.paused && !state.ended) {
    applyControls(dt);
    updateParticles();
    cameraX += (state.x - W * .32 - cameraX) * .075 * dt;
    cameraY += ((state.y - H * .57) - cameraY) * .045 * dt;
    drawGame();
    updateHUD();
  } else if (state.paused || state.ended) {
    drawGame();
  }

  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* =========================================
   SHOWCASE AND GARAGE DRAWING
========================================= */

function drawPreview(g, width, height, car, time) {
  const gradient = g.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#42647b");
  gradient.addColorStop(1, "#d28b51");
  g.fillStyle = gradient;
  g.fillRect(0, 0, width, height);

  g.fillStyle = "#3d5946";
  g.beginPath();
  g.moveTo(0, height * .8);
  g.quadraticCurveTo(width * .3, height * .42, width * .55, height * .77);
  g.quadraticCurveTo(width * .8, height * .5, width, height * .76);
  g.lineTo(width, height);
  g.lineTo(0, height);
  g.fill();

  drawTruck(g, width * .5, height * .67 + Math.sin(time * .003) * 4,
    Math.sin(time * .002) * .035, car, time * .003, 1.45);
}

function updateGarage() {
  setText("garageCoins", save.coins);
  const car = vehicles[garageCarIndex];
  setText("carName", car.name);
  setText("carDescription", car.desc);
  setText("carCounter", (garageCarIndex + 1) + " / " + vehicles.length);

  const u = save.upgrades;
  ["engine", "suspension", "tires", "armor"].forEach(key => {
    const el = $(key + "Level");
    if (el) el.style.width = (20 + u[key] * 20) + "%";
    const button = $(key + "UpgradeBtn");
    if (button) button.textContent = u[key] >= 4 ? "MAX LEVEL" : "UPGRADE " + (100 + u[key] * 100) + " ◆";
  });

  const owned = save.unlockedCars[garageCarIndex];
  $("selectCarBtn").textContent = owned ?
    (save.selectedCar === garageCarIndex ? "SELECTED" : "SELECT VEHICLE") :
    "UNLOCK — " + (500 + garageCarIndex * 500) + " ◆";
}

function upgrade(key) {
  const level = save.upgrades[key];
  if (level >= 4) return;
  const cost = 100 + level * 100;
  if (save.coins < cost) {
    notify("NOT ENOUGH COINS");
    tone(110, .15);
    return;
  }
  save.coins -= cost;
  save.upgrades[key]++;
  persist();
  updateGarage();
  tone(550, .12, "triangle");
  notify(key.toUpperCase() + " UPGRADED!");
}

function drawShowcase(timestamp = 0) {
  drawPreview(showCtx, showcase.width, showcase.height, vehicles[0], timestamp);
  drawPreview(garageCtx, garageCanvas.width, garageCanvas.height,
    vehicles[garageCarIndex], timestamp);
  requestAnimationFrame(drawShowcase);
}
requestAnimationFrame(drawShowcase);

/* =========================================
   MENU AND BUTTON EVENTS
========================================= */

$("playBtn").addEventListener("click", () => {
  audioReady();
  startGame();
});

$("garageBtn").addEventListener("click", () => {
  garageCarIndex = save.selectedCar;
  updateGarage();
  showScreen("garage");
});

$("worldsBtn").addEventListener("click", () => {
  updateMenus();
  showScreen("worlds");
});

$("settingsBtn").addEventListener("click", () => showScreen("settingsScreen"));

document.querySelectorAll(".backBtn").forEach(btn => {
  btn.addEventListener("click", () => showScreen("home"));
});

document.querySelectorAll(".world-card").forEach(card => {
  card.addEventListener("click", () => {
    const key = card.dataset.world;
    worldSelected = key;
    document.querySelectorAll(".world-card").forEach(c => c.classList.remove("selected"));
    card.classList.add("selected");
    if (!save.unlockedWorlds.includes(key)) {
      const cost = worlds[key].cost;
      if (save.coins < cost) {
        notify("YOU NEED " + cost + " COINS");
        return;
      }
      save.coins -= cost;
      save.unlockedWorlds.push(key);
      persist();
      notify("WORLD UNLOCKED!");
    }
  });
});

$("worldStartBtn").addEventListener("click", () => startGame());

$("pauseBtn").addEventListener("click", pauseGame);
$("resumeBtn").addEventListener("click", resumeGame);
$("restartBtn").addEventListener("click", startGame);
$("retryBtn").addEventListener("click", startGame);
$("exitBtn").addEventListener("click", () => {
  state.running = false;
  state.ended = false;
  stopEngineAudio();
  showScreen("home");
});
$("resultHomeBtn").addEventListener("click", () => {
  state.ended = false;
  showScreen("home");
});

$("prevCar").addEventListener("click", () => {
  garageCarIndex = (garageCarIndex + vehicles.length - 1) % vehicles.length;
  updateGarage();
});

$("nextCar").addEventListener("click", () => {
  garageCarIndex = (garageCarIndex + 1) % vehicles.length;
  updateGarage();
});

$("selectCarBtn").addEventListener("click", () => {
  if (!save.unlockedCars[garageCarIndex]) {
    const cost = 500 + garageCarIndex * 500;
    if (save.coins < cost) {
      notify("NOT ENOUGH COINS");
      return;
    }
    save.coins -= cost;
    save.unlockedCars[garageCarIndex] = true;
    notify("VEHICLE UNLOCKED!");
  } else {
    save.selectedCar = garageCarIndex;
    selectedCarIndex = garageCarIndex;
    notify("VEHICLE SELECTED!");
  }
  persist();
  updateGarage();
  tone(520, .12, "triangle");
});

["engine", "suspension", "tires", "armor"].forEach(key => {
  $(key + "UpgradeBtn").addEventListener("click", () => upgrade(key));
});

$("repairBtn").addEventListener("click", () => {
  if (save.coins < 100) {
    notify("NEED 100 COINS");
    return;
  }
  save.coins -= 100;
  state.damage = 0;
  persist();
  notify("VEHICLE REPAIRED!");
  tone(480, .15);
});

/* =========================================
   INPUTS: KEYBOARD + TOUCH
========================================= */

function clearControls() {
  input.gas = false;
  input.brake = false;
  input.jump = false;
  input.nitro = false;
  document.querySelectorAll(".control-btn").forEach(b => b.classList.remove("pressed"));
}

const keyMap = {
  ArrowRight: "gas",
  KeyD: "gas",
  ArrowLeft: "brake",
  KeyA: "brake",
  Space: "jump",
  ArrowUp: "jump",
  ShiftLeft: "nitro",
  ShiftRight: "nitro",
  KeyW: "nitro"
};

window.addEventListener("keydown", e => {
  if (keyMap[e.code]) {
    e.preventDefault();
    const action = keyMap[e.code];
    if (action === "jump") {
      if (!e.repeat) jump();
    } else {
      input[action] = true;
    }
  }
  if (e.code === "Escape") {
    if (state.running && !state.paused) pauseGame();
    else if (state.paused) resumeGame();
  }
});

window.addEventListener("keyup", e => {
  const action = keyMap[e.code];
  if (action && action !== "jump") input[action] = false;
});

function bindHold(id, action) {
  const button = $(id);
  const down = e => {
    e.preventDefault();
    button.classList.add("pressed");
    if (action === "jump") jump();
    else input[action] = true;
  };
  const up = e => {
    e.preventDefault();
    button.classList.remove("pressed");
    if (action !== "jump") input[action] = false;
  };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("pointerleave", up);
}

bindHold("gasBtn", "gas");
bindHold("brakeBtn", "brake");
bindHold("jumpBtn", "jump");
bindHold("nitroBtn", "nitro");

window.addEventListener("blur", clearControls);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearControls();
    if (state.running && !state.paused) pauseGame();
  }
});

/* =========================================
   SETTINGS
========================================= */

function loadSettings() {
  $("soundToggle").checked = save.sound;
  $("musicToggle").checked = save.music;
  $("shakeToggle").checked = save.shake;
  $("volumeSlider").value = save.volume;
  $("qualitySelect").value = save.quality;
}

$("soundToggle").addEventListener("change", e => {
  save.sound = e.target.checked;
  if (!save.sound) stopEngineAudio();
  else if (state.running && !state.paused) startEngineAudio();
  persist();
});

$("musicToggle").addEventListener("change", e => {
  save.music = e.target.checked;
  if (save.music) startMusic();
  else stopMusic();
  persist();
});

$("shakeToggle").addEventListener("change", e => {
  save.shake = e.target.checked;
  persist();
});

$("volumeSlider").addEventListener("input", e => {
  save.volume = Number(e.target.value);
  persist();
});

$("qualitySelect").addEventListener("change", e => {
  save.quality = e.target.value;
  resizeCanvas();
  persist();
});

/* =========================================
   STARTUP
========================================= */

function initialise() {
  if (!save.unlockedWorlds.includes("forest")) {
    save.unlockedWorlds.unshift("forest");
  }
  save.selectedCar = clamp(save.selectedCar, 0, vehicles.length - 1);
  if (!save.unlockedCars[save.selectedCar]) save.selectedCar = 0;

  selectedCarIndex = save.selectedCar;
  garageCarIndex = selectedCarIndex;
  worldSelected = save.selectedWorld || "forest";

  loadSettings();
  updateMenus();
  updateGarage();
  showScreen("home");
  resizeCanvas();

  // Make the world selection reflect the saved world.
  document.querySelectorAll(".world-card").forEach(card => {
    card.classList.toggle("selected", card.dataset.world === worldSelected);
  });

  startMusic();
}

initialise();
