// 2026 Wrapped 연말결산: 걷기 → 휴대폰 → (결산 자리) → 뒷모습과 불꽃놀이
const byId = (id) => document.getElementById(id);
const dialog = byId("wrappedDialog");
const canvas = byId("wrappedCanvas");
const context = canvas.getContext("2d");
const card = byId("wrappedCard");
const endActions = byId("wrappedEnd");
const FONT = 'ui-monospace, Menlo, Consolas, "Apple SD Gothic Neo", monospace';
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const WALK = [
  String.raw`
    .-"""-.
   /  .--. \
  |  / o  o |
  | |    ‿  |
  ||\  '--' /
  ||/'-..-'\
  //  |  |\ \
 //   |  | \_)
      |__|
      /  \
     /    \
   _/      \_`,
  String.raw`
    .-"""-.
   /  .--. \
  |  / o  o |
  | |    ‿  |
  ||\  '--' /
  ||/'-..-'\
   /  |  | \
  (_/ |  |\_)
      |__|
       ||
       ||
      _||_`,
];
const PHONE_POSE = String.raw`
    .-"""-.
   /  .--. \
  |  / -  - |
  | |    o  |
  ||\  '--' /  __
  ||/'-..-'\  |▓▓|
  //  |  |\ \_|▓▓|
 //   |  | \___)
      |__|
      /  \
      |  |
     _|  |_`;
const BACK = String.raw`
      .-""""-.
    .'  ||||  '.
   /   ||||||   \
  |   ||||||||   |
  |  ||||||||||  |
  | |||||||||||| |
  /\||||||||||||/\
 /  '||||||||||'  \
(_/|  ''''''''  |\_)
   |            |
   '---.____.---'
       ||  ||
      _||  ||_`;

let width = 0, height = 0, cw = 8, ch = 14, columns = 0, rows = 0;
// 불꽃은 더 촘촘한 글자 칸에 그린다.
let dotW = 5, dotH = 6, dotColumns = 0, dotRows = 0;
let scene = "walk", sceneStart = 0, frame = 0, lastTime = 0;
let stars = [], shells = [], sparks = [], light, ridge = [], nextShell = 0, shellCount = 0, glow = [0, 0, 0];

function resize() {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  width = dialog.clientWidth;
  height = dialog.clientHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  cw = Math.max(6, Math.min(10, width / 110));
  ch = cw * 1.5;
  columns = Math.ceil(width / cw);
  rows = Math.ceil(height / ch);
  dotW = Math.max(4, cw * 0.6);
  dotH = dotW * 1.15;
  dotColumns = Math.ceil(width / dotW);
  dotRows = Math.ceil(height / dotH);
  light = new Float32Array(dotColumns * dotRows * 3);
  stars = Array.from({ length: Math.round(columns * rows / 70) }, () =>
    ({ x: Math.random() * width, y: Math.random() * height * 0.6, phase: Math.random() * 7 }));
  // 산 능선: 양쪽이 높고 가운데가 낮다.
  ridge = Array.from({ length: columns }, (_, column) => {
    const x = column / columns;
    return height * (0.66 - 0.14 * Math.abs(x - 0.5) * 2 - 0.025 * Math.sin(x * 23) - 0.015 * Math.sin(x * 61 + 2));
  });
}

function write(text, x, y, color, size = ch, align = "left") {
  context.font = `${size}px ${FONT}`;
  context.textAlign = align;
  context.textBaseline = "top";
  context.fillStyle = color;
  context.fillText(text, x, y);
}

// 여러 줄 아스키 그림을 (가운데 x, 바닥 y) 기준으로 그린다.
function sprite(art, centerX, bottom, size, color) {
  const lines = art.replace(/^\n/, "").split("\n");
  context.font = `700 ${size}px ${FONT}`;
  const unit = context.measureText("0").width;
  const spriteWidth = Math.max(...lines.map((line) => line.length)) * unit;
  const top = bottom - lines.length * size;
  context.textAlign = "left";
  context.textBaseline = "top";
  lines.forEach((line, index) => {
    [...line].forEach((letter, column) => {
      if (letter === " ") return;
      context.fillStyle = color;
      context.fillText(letter, centerX - spriteWidth / 2 + column * unit, top + index * size);
    });
  });
  return { left: centerX - spriteWidth / 2, top, width: spriteWidth, height: lines.length * size };
}

function bubble(message, shown, centerX, bottom) {
  const size = Math.max(14, Math.min(20, width / 28));
  context.font = `700 ${size}px ${FONT}`;
  const inner = context.measureText(message).width + size * 1.6;
  const unit = context.measureText("-").width;
  const bar = "-".repeat(Math.ceil(inner / unit));
  const boxWidth = context.measureText(`.${bar}.`).width;
  const left = Math.max(8, Math.min(width - boxWidth - 8, centerX - boxWidth / 2));
  const top = bottom - size * 4;
  context.fillStyle = "#05060d";
  context.fillRect(left, top, boxWidth, size * 3);
  write(`.${bar}.`, left, top, "#cfd3ff", size);
  write("|", left, top + size, "#cfd3ff", size);
  write("|", left + boxWidth - unit, top + size, "#cfd3ff", size);
  write(`'${bar}'`, left, top + size * 2, "#cfd3ff", size);
  write([...message].slice(0, shown).join(""), left + boxWidth / 2, top + size, "#fff", size, "center");
  write("\\/", centerX, top + size * 2.9, "#cfd3ff", size, "center");
}

function drawStars(now) {
  for (const { x, y, phase } of stars) {
    const bright = 0.25 + 0.35 * (1 + Math.sin(now / 700 + phase)) / 2;
    write(phase > 6 ? "+" : ".", x, y, `rgba(200,210,255,${bright})`);
  }
}

const figureSize = () => Math.max(9, Math.min(18, height / 40, width / 30));

function drawStreet(now) {
  const ground = height * 0.78;
  drawStars(now);
  write("_".repeat(columns), 0, ground - ch, "#6b6f95");
  for (let x = 20; x < width; x += 90) write("- - -", x, ground + ch, "#3d4066");
  sprite(String.raw`
 ___
(_*_)
  |
  |
  |
  |
  |
  |
  |
 _|_`, width * 0.84, ground, figureSize(), "#ffd98a");
  return ground;
}

function drawWalk(elapsed, now) {
  const ground = drawStreet(now);
  const walkTime = 3200;
  const progress = Math.min(1, elapsed / walkTime);
  const x = width * (-0.1 + 0.55 * progress);
  const size = figureSize();
  const looking = elapsed > 6200;
  const art = looking ? PHONE_POSE : progress < 1 ? WALK[Math.floor(elapsed / 220) % 2] : WALK[0];
  const box = sprite(art, x, ground, size, "#f4eefe");
  write("수힛", x, ground + 4, "#ffb3d1", 14, "center");
  if (elapsed > walkTime + 300) {
    const message = "벌써 12월 31일이네..";
    bubble(message, Math.floor((elapsed - walkTime - 300) / 90), x, box.top - 6);
  }
  if (elapsed > 7600) setScene("zoom");
}

function drawPhone(progress, now) {
  const ease = progress * progress * (3 - 2 * progress);
  const size = figureSize();
  const from = { x: width * 0.45 + size * 4, y: height * 0.78 - size * 7, w: size * 2.4, h: size * 2 };
  const w = Math.min(380, width * 0.88);
  const h = Math.min(600, height * 0.82);
  const mix = (a, b) => a + (b - a) * ease;
  const x = mix(from.x, (width - w) / 2);
  const y = mix(from.y, (height - h) / 2);
  const boxWidth = mix(from.w, w);
  const boxHeight = mix(from.h, h);
  context.fillStyle = "#0c0a1c";
  context.fillRect(x, y, boxWidth, boxHeight);
  const across = Math.max(2, Math.floor(boxWidth / cw) - 2);
  write(`.${"=".repeat(across)}.`, x, y, "#cfd3ff");
  write(`'${"=".repeat(across)}'`, x, y + boxHeight - ch, "#cfd3ff");
  for (let line = y + ch; line < y + boxHeight - ch * 1.5; line += ch) {
    write("|", x, line, "#cfd3ff");
    write("|", x + (across + 1) * context.measureText("0").width, line, "#cfd3ff");
  }
  if (progress === 1) {
    for (let index = 0; index < 18; index += 1) {
      const drift = (now / 40 + index * 97) % (h - 60);
      write("*·+"[index % 3], x + 20 + ((index * 71) % (w - 40)), y + 30 + drift, `hsla(${index * 47},90%,70%,.45)`);
    }
  }
}

function launch(now) {
  const palette = [[255, 150, 140], [255, 222, 140], [130, 190, 255], [200, 150, 255], [150, 255, 190], [255, 120, 190]];
  const big = shellCount % 5 === 4;
  shells.push({
    x: width * (0.15 + Math.random() * 0.7),
    y: height * 0.68,
    targetY: height * (big ? 0.24 : 0.12 + Math.random() * 0.26),
    color: palette[shellCount % palette.length],
    radius: Math.min(width, height) * (big ? 0.34 : 0.14 + Math.random() * 0.1),
    born: now,
  });
  shellCount += 1;
  nextShell = now + (calm.matches ? 2400 : 450 + Math.random() * 900);
}

function burst({ x, y, color, radius }) {
  const rays = Math.round(Math.max(30, Math.min(80, radius * 0.3)));
  const speed = radius * 2.3;
  // 바깥·중간·안쪽 세 겹의 빛줄기로 둥근 국화 모양을 만든다.
  for (const [reach, share, tint] of [[1, 1, color], [0.68, 0.6, color], [0.3, 0.3, [255, 245, 200]]]) {
    const count = Math.round(rays * share);
    for (let index = 0; index < count; index += 1) {
      const angle = ((index + reach) / count) * Math.PI * 2;
      const push = speed * reach * (0.93 + Math.random() * 0.14);
      sparks.push({ x, y, vx: Math.cos(angle) * push, vy: Math.sin(angle) * push,
        age: 0, life: 1.5 + Math.random() * 0.8, color: tint });
    }
  }
}

function deposit(x, y, [r, g, b], amount) {
  const column = Math.floor(x / dotW), row = Math.floor(y / dotH);
  if (column < 0 || row < 0 || column >= dotColumns || row >= dotRows) return;
  const at = (row * dotColumns + column) * 3;
  light[at] = Math.max(light[at], r * amount);
  light[at + 1] = Math.max(light[at + 1], g * amount);
  light[at + 2] = Math.max(light[at + 2], b * amount);
}

function drawFireworks(now, delta) {
  if (now >= nextShell) launch(now);
  const fade = Math.exp(-delta * 5);
  for (let index = 0; index < light.length; index += 1) light[index] *= fade;
  glow = glow.map((value) => value * Math.exp(-delta * 1.8));

  shells = shells.filter((shell) => {
    shell.y -= height * 0.55 * delta;
    deposit(shell.x + Math.sin(shell.y / 14) * 2, shell.y, [255, 220, 170], 0.8);
    if (shell.y > shell.targetY) return true;
    burst(shell);
    glow = glow.map((value, index) => Math.min(255, value + shell.color[index] * 0.45));
    return false;
  });
  const drag = Math.exp(-delta * 2.2);
  sparks = sparks.filter((spark) => {
    spark.age += delta;
    if (spark.age >= spark.life) return false;
    spark.vx *= drag;
    spark.vy = spark.vy * drag + 38 * delta;
    spark.x += spark.vx * delta;
    spark.y += spark.vy * delta;
    const left = 1 - spark.age / spark.life;
    const twinkle = left < 0.4 ? 0.5 + Math.random() * 0.5 : 1;
    deposit(spark.x, spark.y, spark.color, Math.min(1, left * 1.6) * twinkle);
    // 끝에 밝은 점이 맺히도록 머리를 한 칸 더 밝힌다.
    if (left > 0.2) deposit(spark.x + dotW, spark.y, spark.color, left * 0.7 * twinkle);
    return true;
  });

  drawStars(now);
  const water = Math.floor(height * 0.72 / ch);
  const [gr, gg, gb] = glow;
  // 산과 탑
  const pagodaColumn = Math.floor(columns * 0.12);
  for (let column = 0; column < columns; column += 1) {
    for (let row = Math.floor(ridge[column] / ch); row < water; row += 1) {
      context.fillStyle = "#070813";
      context.fillRect(column * cw, row * ch, cw + 1, ch + 1);
      const depth = row - Math.floor(ridge[column] / ch);
      if (depth > 1 && (column * 7 + row * 13) % 5) continue;
      const strength = depth ? 0.4 : 0.85;
      write(depth ? ":" : "^", column * cw, row * ch,
        `rgb(${34 + gr * strength},${36 + gg * strength},${66 + gb * strength})`);
    }
  }
  ["_|_", "__/_\\__", "|#|", "__/___\\__", "|###|", "__/_____\\__", "|#####|"].forEach((line, index, all) =>
    write(line, pagodaColumn * cw, (water - all.length + index) * ch,
      `rgb(${90 + gr * 0.4},${60 + gg * 0.3},${50 + gb * 0.2})`, ch, "center"));

  // 불꽃과 물에 비친 반영
  const ramp = "...:::++**";
  const dotWater = Math.floor(water * ch / dotH);
  context.font = `700 ${dotH * 1.5}px ${FONT}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let row = 0; row < dotRows; row += 1) {
    const reflected = row >= dotWater;
    const source = reflected ? dotWater - 1 - (row - dotWater) * 2 : row;
    if (source < 0 || (reflected && row % 2)) continue;
    const ripple = reflected ? Math.round(Math.sin(now / 420 + row * 1.7) * 2) : 0;
    for (let column = 0; column < dotColumns; column += 1) {
      const from = column + ripple;
      if (from < 0 || from >= dotColumns) continue;
      const at = (source * dotColumns + from) * 3;
      const r = light[at], g = light[at + 1], b = light[at + 2];
      const level = Math.max(r, g, b) / 255;
      const x = (column + 0.5) * dotW, y = (row + 0.5) * dotH;
      if (level > 0.08) {
        context.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${reflected ? level * 0.7 : Math.min(1, level + 0.3)})`;
        context.fillText(reflected ? "~" : ramp[Math.min(ramp.length - 1, (level * ramp.length) | 0)], x, y);
      } else if (reflected && ((column * 73856093 ^ row * 19349663) >>> 0) % 41 === Math.floor(now / 600 + row) % 3) {
        context.fillStyle = `rgb(${30 + gr * 0.4},${38 + gg * 0.4},${72 + gb * 0.4})`;
        context.fillText("~", x, y);
      }
    }
  }

  // 언덕 위에서 바라보는 뒷모습
  const size = figureSize();
  const floor = height - Math.max(84, size * 3);
  const box = sprite(BACK, width / 2, floor, size, "#05060d");
  context.fillStyle = "#05060d";
  context.fillRect(box.left + box.width * 0.2, box.top + size * 2, box.width * 0.6, box.height - size * 4);
  sprite(BACK, width / 2, floor, size, `rgb(${170 + gr * 0.33},${165 + gg * 0.33},${190 + gb * 0.25})`);
  write("▔".repeat(Math.ceil(box.width * 2 / cw)), width / 2, floor, "#3a3d63", ch, "center");
}

function draw(now) {
  frame = requestAnimationFrame(draw);
  const delta = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  sceneStart ||= now;
  const elapsed = now - sceneStart;
  context.fillStyle = "#05060d";
  context.fillRect(0, 0, width, height);

  if (scene === "walk") drawWalk(elapsed, now);
  else if (scene === "zoom") {
    const progress = Math.min(1, elapsed / 1400);
    drawStreet(now);
    sprite(PHONE_POSE, width * 0.45, height * 0.78, figureSize(), "#f4eefe");
    drawPhone(progress, now);
    card.hidden = progress < 1;
  } else if (scene === "back") {
    const ground = drawStreet(now);
    const box = sprite(PHONE_POSE, width * 0.45, ground, figureSize(), "#f4eefe");
    const message = "올해도 고생했다...";
    bubble(message, Math.floor((elapsed - 400) / 120), width * 0.45, box.top - 6);
    if (elapsed > 4200) setScene("fireworks");
  } else {
    drawFireworks(now, delta);
    // 말풍선에서 불꽃놀이로 넘어갈 때 어둠에서 서서히 밝아진다.
    if (elapsed < 1500) {
      context.fillStyle = `rgba(5,6,13,${1 - elapsed / 1500})`;
      context.fillRect(0, 0, width, height);
    }
    if (elapsed > 2500) write("2026, 고생했어", width / 2, height * 0.045, `rgba(255,230,184,${Math.min(0.9, (elapsed - 2500) / 2000)})`, Math.min(26, width / 16), "center");
    endActions.hidden = elapsed < 5000;
  }
}

function setScene(next) {
  scene = next;
  sceneStart = 0;
  card.hidden = true;
  endActions.hidden = true;
  if (next === "fireworks") {
    shells = [];
    sparks = [];
    light.fill(0);
    nextShell = 0;
    shellCount = 0;
  }
}

function start() {
  if (!dialog.open) dialog.showModal();
  resize();
  setScene("walk");
  cancelAnimationFrame(frame);
  lastTime = performance.now();
  frame = requestAnimationFrame(draw);
}

byId("openWrapped").addEventListener("click", start);
byId("wrappedDone").addEventListener("click", () => setScene("back"));
byId("wrappedReplay").addEventListener("click", start);
dialog.querySelectorAll("[data-close-wrapped]").forEach((button) => button.addEventListener("click", () => dialog.close()));
dialog.addEventListener("close", () => cancelAnimationFrame(frame));
addEventListener("resize", () => { if (dialog.open) resize(); });
