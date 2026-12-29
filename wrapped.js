// 2026 Wrapped 연말결산: 걷기 → 휴대폰 → (결산 자리) → 걸어서 퇴장 → 불꽃놀이
// 그림은 도형으로 그린 뒤 작은 글자 칸으로 바꿔 아스키 아트로 보여준다.
const byId = (id) => document.getElementById(id);
const dialog = byId("wrappedDialog");
const canvas = byId("wrappedCanvas");
const context = canvas.getContext("2d");
const card = byId("wrappedCard");
const endActions = byId("wrappedEnd");
const FONT = 'ui-monospace, Menlo, Consolas, "Apple SD Gothic Neo", monospace';
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const TAU = Math.PI * 2;
const WALK_IN = 6500;   // 걸어 들어오는 시간
const TALK_AT = 7200;   // 첫 말풍선
const PHONE_AT = 11800; // 휴대폰을 꺼내 본다
const ZOOM_AT = 13800;
const ZOOM_TIME = 2200;
const LEAVE_AT = 5600;  // 두 번째 말풍선 뒤 걸어 나간다

let width = 0, height = 0, ratio = 1, panelWidth = 0;
let scene = "walk", sceneStart = 0, frame = 0, lastTime = 0, leaveTime = 6000;
let stars = [], shells = [], sparks = [], glow = [0, 0, 0], nextShell = 0, shellCount = 0;
let light, dotW = 5, dotH = 6, dotColumns = 0, dotRows = 0;
let street, scenery, tinted;

const hash = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 1000 / 1000;
const rgb = ([r, g, b], scale = 1) => `rgb(${r * scale | 0},${g * scale | 0},${b * scale | 0})`;

// painter가 그린 도형을 cell 크기의 색 글자로 바꾼 캔버스를 돌려준다.
function toAscii(w, h, cell, painter, target = {}) {
  const columns = Math.ceil(w / cell), rowHeight = cell * 1.3, rows = Math.ceil(h / rowHeight);
  target.source ??= document.createElement("canvas");
  target.output ??= document.createElement("canvas");
  const { source, output } = target;
  source.width = columns;
  source.height = rows;
  const paint = source.getContext("2d", { willReadFrequently: true });
  paint.scale(1 / cell, 1 / rowHeight);
  painter(paint);
  const pixels = paint.getImageData(0, 0, columns, rows).data;
  output.width = Math.ceil(w * ratio);
  output.height = Math.ceil(h * ratio);
  const draw = output.getContext("2d");
  draw.scale(ratio, ratio);
  draw.font = `700 ${cell * 1.65}px ${FONT}`;
  draw.textAlign = "center";
  draw.textBaseline = "middle";
  const ramp = "::-=++*#%%@@";
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const at = (row * columns + column) * 4;
      if (pixels[at + 3] < 110) continue;
      const color = [pixels[at], pixels[at + 1], pixels[at + 2]];
      const lum = (color[0] * 0.3 + color[1] * 0.59 + color[2] * 0.11) / 255;
      const pick = Math.max(0, Math.min(ramp.length - 1, ((lum + (hash(column, row) - 0.5) * 0.18) * ramp.length) | 0));
      draw.fillStyle = rgb(color, 0.5);
      draw.fillRect(column * cell, row * rowHeight, cell + 0.5, rowHeight + 0.5);
      draw.fillStyle = rgb(color, 1.18);
      draw.fillText(ramp[pick], (column + 0.5) * cell, (row + 0.5) * rowHeight);
    }
  }
  return output;
}

function shape(paint, color, path) {
  paint.fillStyle = color;
  paint.beginPath();
  path(paint);
  paint.fill();
}

function line(paint, color, size, points) {
  paint.strokeStyle = color;
  paint.lineWidth = size;
  paint.lineCap = paint.lineJoin = "round";
  paint.beginPath();
  points.forEach(([x, y], index) => (index ? paint.lineTo(x, y) : paint.moveTo(x, y)));
  paint.stroke();
}

// ---------- 캐릭터 ---------- (키 200 단위, 발바닥이 y=200)
const HAIR = "#80513a", HAIR_DARK = "#59362a", HAIR_LIGHT = "#b07a55";
const SKIN = "#ffdcc8", KNIT = "#a9a8b0", KNIT_DARK = "#7f7e88", PANTS = "#4a5478";

function paintGirl(paint, { step, moving, phone }) {
  const swing = moving ? Math.sin(step) : 0;
  const sway = moving ? Math.sin(step * 0.5) * 3 : 0;
  // 묶은 긴 머리
  shape(paint, HAIR_DARK, (p) => {
    p.moveTo(40, 14);
    p.bezierCurveTo(10, 18, 14 - sway, 62, 16 - sway, 92);
    p.bezierCurveTo(14 - sway, 108, 8 - sway * 2, 116, 12 - sway * 2, 124);
    p.bezierCurveTo(30 - sway, 112, 34 - sway, 80, 34, 55);
    p.bezierCurveTo(36, 40, 42, 30, 46, 22);
  });
  line(paint, HAIR_LIGHT, 2.5, [[30, 26], [22, 56], [22 - sway, 100]]);
  // 다리와 신발
  for (const [side, tone] of [[-1, "#39415f"], [1, PANTS]]) {
    const hip = 50 + side * 4, knee = hip + swing * side * 9, foot = hip + swing * side * 19;
    const lift = moving ? Math.max(0, Math.cos(step) * side) * 6 : 0;
    line(paint, tone, 8.5, [[hip, 112], [knee, 150], [foot, 189 - lift]]);
    line(paint, "#e8e4ee", 6.5, [[foot - 1, 195 - lift], [foot + 7, 195 - lift]]);
  }
  // 목과 드러난 어깨
  shape(paint, SKIN, (p) => { p.moveTo(46, 46); p.lineTo(56, 46); p.lineTo(57, 57); p.quadraticCurveTo(68, 60, 70, 70);
    p.lineTo(32, 70); p.quadraticCurveTo(34, 60, 45, 57); });
  // 뒤쪽 팔
  line(paint, KNIT_DARK, 7.5, [[37, 70], [34 - swing * 6, 94], [34 - swing * 13, 115]]);
  // 오프숄더 니트
  shape(paint, KNIT, (p) => { p.moveTo(32, 68); p.quadraticCurveTo(50, 80, 70, 68); p.quadraticCurveTo(64, 90, 61, 100);
    p.quadraticCurveTo(64, 110, 66, 119); p.lineTo(35, 119); p.quadraticCurveTo(38, 108, 40, 99); p.quadraticCurveTo(36, 86, 32, 68); });
  line(paint, "#dedde4", 2, [[33, 69], [42, 74], [51, 76], [60, 74], [69, 69]]);
  for (let y = 86; y < 118; y += 8) line(paint, KNIT_DARK, 1.2, [[41, y], [60, y + 2]]);
  // 목걸이
  line(paint, "#e9c98a", 1.2, [[47, 55], [52, 66], [56, 55]]);
  shape(paint, "#ffffff", (p) => { p.moveTo(52, 65); p.lineTo(55.5, 70); p.lineTo(48.5, 70); });
  // 앞쪽 팔: 휴대폰을 보면 팔을 올린다.
  if (phone) {
    line(paint, KNIT, 8, [[66, 72], [70, 95], [78, 82]]);
    shape(paint, SKIN, (p) => p.arc(78, 79, 4.2, 0, TAU));
    shape(paint, "#262a3c", (p) => p.rect(74, 60, 10, 19));
    shape(paint, "#9fe8ff", (p) => p.rect(75.5, 62, 7, 15));
  } else {
    const hand = 66 + swing * 13;
    line(paint, KNIT, 8, [[66, 72], [68 + swing * 6, 95], [hand, 114]]);
    shape(paint, SKIN, (p) => p.arc(hand, 118, 4, 0, TAU));
  }
  // 얼굴
  shape(paint, HAIR, (p) => p.ellipse(50, 27, 21, 23, 0, 0, TAU));
  shape(paint, SKIN, (p) => { p.moveTo(36, 24); p.bezierCurveTo(36, 42, 46, 50, 53, 50); p.bezierCurveTo(62, 49, 69, 40, 69, 24);
    p.quadraticCurveTo(54, 8, 36, 24); });
  // 눈(휴대폰을 볼 때는 아래로), 볼, 입술
  const eyeY = phone ? 33 : 31;
  for (const x of [46.5, 61]) {
    shape(paint, "#2c1712", (p) => p.ellipse(x, eyeY, 3.3, phone ? 1.8 : 3.4, 0, 0, TAU));
    if (!phone) shape(paint, "#ffffff", (p) => p.arc(x + 1, eyeY - 1, 1, 0, TAU));
    shape(paint, "#f5a3a8", (p) => p.ellipse(x - 1, 39, 3.6, 2, 0, 0, TAU));
  }
  shape(paint, "#c9323f", (p) => p.ellipse(54.5, 43.5, 4, 2.1, 0, 0, TAU));
  // 시스루 앞머리와 옆머리
  shape(paint, HAIR, (p) => { p.moveTo(33, 30); p.quadraticCurveTo(30, 3, 52, 3); p.quadraticCurveTo(74, 4, 71, 30);
    p.quadraticCurveTo(66, 15, 55, 15); p.quadraticCurveTo(40, 15, 33, 30); });
  for (const [x, y] of [[41, 25], [47, 26], [53, 25], [59, 26], [65, 25]]) line(paint, HAIR, 2.4, [[x + 1, 12], [x, y]]);
  line(paint, HAIR, 3.5, [[35, 24], [34, 46], [37 - sway, 60]]);
  line(paint, HAIR, 2.6, [[69, 24], [71, 42], [68, 55]]);
  line(paint, HAIR_LIGHT, 2, [[40, 9], [52, 6], [63, 10]]);
}

const girlCache = {};
// 키에 맞춰 캐릭터를 글자로 바꿔 (가운데 x, 바닥 y)에 그린다.
function girl(x, ground, tall, pose) {
  const scale = tall / 200, wide = 100 * scale;
  const art = toAscii(wide, tall, Math.max(1.8, tall / 90), (paint) => { paint.scale(scale, scale); paintGirl(paint, pose); }, girlCache);
  context.drawImage(art, x - wide / 2, ground - tall, wide, tall);
  return ground - tall;
}

// ---------- 거리 ----------
const groundY = () => height - Math.max(46, height * 0.08);
const lampHeight = () => Math.min(height * 0.58, width * 1.1);
const girlHeight = () => lampHeight() * 0.5;
const stopX = () => width * (width > 700 ? 0.28 : 0.42);

function paintStreet(paint) {
  const ground = groundY(), lamp = lampHeight(), x = width * 0.82, top = ground - lamp;
  const halo = paint.createRadialGradient(x - lamp * 0.11, top + lamp * 0.09, 0, x - lamp * 0.11, top + lamp * 0.09, lamp * 0.1);
  halo.addColorStop(0, "rgba(255,226,150,1)");
  halo.addColorStop(1, "rgba(255,190,90,0)");
  shape(paint, halo, (p) => p.arc(x - lamp * 0.11, top + lamp * 0.09, lamp * 0.1, 0, TAU));
  line(paint, "#6d7194", lamp * 0.018, [[x, ground], [x, top + lamp * 0.05], [x - lamp * 0.03, top + lamp * 0.01], [x - lamp * 0.11, top + lamp * 0.04]]);
  shape(paint, "#ffe2a0", (p) => p.ellipse(x - lamp * 0.11, top + lamp * 0.075, lamp * 0.04, lamp * 0.03, 0, 0, TAU));
  line(paint, "#54587c", lamp * 0.03, [[x - lamp * 0.02, ground], [x + lamp * 0.02, ground]]);
  line(paint, "#474b70", 5, [[0, ground + 4], [width, ground + 4]]);
  for (let dash = 20; dash < width; dash += 90) line(paint, "#333757", 4, [[dash, ground + 28], [dash + 34, ground + 28]]);
}

function write(text, x, y, color, size, align = "left") {
  context.font = `${size}px ${FONT}`;
  context.textAlign = align;
  context.textBaseline = "top";
  context.fillStyle = color;
  context.fillText(text, x, y);
}

function bubble(message, elapsed, centerX, bottom) {
  const shown = Math.max(0, Math.floor(elapsed / 170));
  const size = Math.max(14, Math.min(20, width / 28));
  context.font = `${size}px ${FONT}`;
  const unit = context.measureText("-").width;
  const bar = "-".repeat(Math.ceil((context.measureText(message).width + size * 1.6) / unit));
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

function drawStars(now, limit) {
  for (const { x, y, phase } of stars) {
    if (y > limit) continue;
    const bright = 0.25 + 0.35 * (1 + Math.sin(now / 900 + phase)) / 2;
    write(phase > 6 ? "+" : ".", x, y, `rgba(200,210,255,${bright})`, 12);
  }
}

function drawStreet(now) {
  drawStars(now, groundY() - 30);
  context.drawImage(street, 0, 0, width, height);
}

function drawWalk(elapsed, now) {
  const ground = groundY();
  drawStreet(now);
  const progress = Math.min(1, elapsed / WALK_IN);
  const from = -girlHeight() * 0.3;
  const x = from + (stopX() - from) * progress;
  const top = girl(x, ground, girlHeight(), { step: elapsed / 190, moving: progress < 1, phone: elapsed > PHONE_AT });
  if (elapsed > TALK_AT && elapsed < PHONE_AT) bubble("벌써 12월 31일이네..", elapsed - TALK_AT, x, top - 4);
  if (elapsed > ZOOM_AT) setScene("zoom");
}

// 휴대폰 화면이 오른쪽 전체로 커진다.
function drawZoom(elapsed, now) {
  drawStreet(now);
  const ground = groundY(), tall = girlHeight();
  girl(stopX(), ground, tall, { step: 0, moving: false, phone: true });
  const progress = Math.min(1, elapsed / ZOOM_TIME);
  const ease = progress * progress * (3 - 2 * progress);
  const mix = (a, b) => a + (b - a) * ease;
  const x = mix(stopX() + tall * 0.12, width - panelWidth);
  const y = mix(ground - tall * 0.7, 0);
  context.fillStyle = "#0c0a1c";
  context.fillRect(x, y, mix(tall * 0.05, panelWidth), mix(tall * 0.1, height));
  card.hidden = progress < 1;
}

function drawLeave(elapsed, now) {
  const ground = groundY(), tall = girlHeight(), start = stopX();
  drawStreet(now);
  const walked = Math.max(0, elapsed - LEAVE_AT);
  const x = start + (width + tall * 0.4 - start) * Math.min(1, walked / leaveTime);
  const top = girl(x, ground, tall, { step: walked / 190, moving: walked > 0, phone: elapsed < LEAVE_AT - 900 });
  if (elapsed > 900 && elapsed < LEAVE_AT) bubble("올해도 고생했다...", elapsed - 900, x, top - 4);
  const fade = (walked - leaveTime) / 1200;
  if (fade > 0) {
    context.fillStyle = `rgba(5,6,13,${Math.min(1, fade)})`;
    context.fillRect(0, 0, width, height);
  }
  if (fade > 1.2) setScene("fireworks");
}

// ---------- 풍경: 산과 오사카성 ----------
const waterY = () => Math.round(height * 0.8);

function paintScenery(paint) {
  const water = waterY();
  const ridge = (baseY, swing, seed, top, bottom) => {
    const fill = paint.createLinearGradient(0, baseY - swing, 0, water);
    fill.addColorStop(0, top);
    fill.addColorStop(1, bottom);
    shape(paint, fill, (p) => {
      p.moveTo(0, water);
      for (let x = 0; x <= width + 6; x += 6) {
        const t = x / width;
        p.lineTo(x, baseY - swing * (0.6 * Math.abs(Math.sin(t * 3.1 + seed)) + 0.28 * Math.sin(t * 8.7 + seed * 2) + 0.1 * Math.sin(t * 31 + seed)) +
          hash(x, seed) * 4);
      }
      p.lineTo(width, water);
    });
  };
  ridge(height * 0.55, height * 0.25, 1, "#4a5288", "#1d2344");
  ridge(height * 0.66, height * 0.18, 4, "#31485c", "#121e2c");

  const u = Math.min(height * 0.5, width * 0.82);
  const cx = width * (width > 700 ? 0.42 : 0.5);
  const box = (x, y, w, h, color) => shape(paint, color, (p) => p.rect(x, y, w, h));
  // 성 주위의 나무
  const tree = (x, y, r, tone) => {
    shape(paint, tone, (p) => p.arc(x, y, r, 0, TAU));
    shape(paint, "#3f6a50", (p) => p.arc(x - r * 0.25, y - r * 0.3, r * 0.55, 0, TAU));
  };
  for (let x = 0; x < width; x += u * 0.05) tree(x, water - u * (0.05 + hash(x | 0, 3) * 0.09), u * (0.04 + hash(x | 0, 9) * 0.035), "#1f3d34");

  // 돌담(이시가키)
  const wallTop = water - u * 0.26;
  shape(paint, "#6d6a78", (p) => { p.moveTo(cx - u * 0.63, water); p.quadraticCurveTo(cx - u * 0.5, water - u * 0.08, cx - u * 0.47, wallTop);
    p.lineTo(cx + u * 0.47, wallTop); p.quadraticCurveTo(cx + u * 0.5, water - u * 0.08, cx + u * 0.63, water); });
  paint.save();
  paint.globalCompositeOperation = "source-atop";
  const stone = u * 0.034;
  for (let row = 0; row * stone < u * 0.26; row += 1) {
    for (let column = 0; column * stone * 1.7 < u * 1.3; column += 1) {
      const x = cx - u * 0.65 + column * stone * 1.7 + (row % 2) * stone * 0.8;
      const y = wallTop + row * stone;
      if (y > water || x > cx + u * 0.64) continue;
      const shade = 70 + hash(column, row) * 90 | 0;
      paint.globalCompositeOperation = "source-over";
      const inset = u * 0.63 - (u * 0.16) * Math.min(1, (water - y) / (u * 0.2));
      if (Math.abs(x + stone * 0.7 - cx) < inset) box(x, y, stone * 1.45, stone * 0.8, `rgb(${shade},${shade - 6},${shade + 8})`);
    }
  }
  paint.restore();

  // 천수각
  let y = wallTop;
  const widths = [0.8, 0.67, 0.55, 0.43, 0.3];
  widths.forEach((ratioWidth, tier) => {
    const w = u * ratioWidth, wall = u * 0.092, roof = u * 0.062, top = tier === 4;
    const wallY = y - wall;
    box(cx - w / 2, wallY, w, wall, top ? "#2b2a33" : "#ded5c4");
    box(cx - w / 2, y - wall * 0.2, w, wall * 0.2, top ? "#8a6b2c" : "#a89f98");
    if (top) {
      for (const offset of [-0.3, 0.3]) shape(paint, "#f2c14e", (p) => p.ellipse(cx + offset * w, wallY + wall * 0.45, w * 0.13, wall * 0.25, 0, 0, TAU));
      box(cx - w * 0.62, y - wall * 0.28, w * 1.24, wall * 0.09, "#f2c14e");
      for (let x = -0.6; x <= 0.6; x += 0.12) box(cx + x * w, y - wall * 0.28, u * 0.006, wall * 0.28, "#d9a83e");
    } else {
      const count = 9 - tier * 2;
      for (let index = 0; index < count; index += 1) {
        const x = cx - w * 0.42 + (w * 0.84 * (index + 0.5)) / count;
        box(x - u * 0.011, wallY + wall * 0.28, u * 0.022, wall * 0.42, "#ffcf77");
        box(x - u * 0.002, wallY + wall * 0.28, u * 0.004, wall * 0.42, "#4a3b33");
      }
    }
    // 끝이 들린 청록색 지붕
    const eave = w / 2 + u * 0.065, lift = u * 0.02, upper = (widths[tier + 1] ?? 0.16) * u / 2 + u * 0.02;
    shape(paint, "#3f9a86", (p) => { p.moveTo(cx - eave, wallY - lift); p.quadraticCurveTo(cx - eave * 0.6, wallY + u * 0.006, cx, wallY + u * 0.004);
      p.quadraticCurveTo(cx + eave * 0.6, wallY + u * 0.006, cx + eave, wallY - lift); p.quadraticCurveTo(cx + upper + u * 0.04, wallY - u * 0.022, cx + upper, wallY - roof);
      p.lineTo(cx - upper, wallY - roof); p.quadraticCurveTo(cx - upper - u * 0.04, wallY - u * 0.022, cx - eave, wallY - lift); });
    for (let x = -eave * 0.8; x <= eave * 0.8; x += u * 0.032) line(paint, "#2a6b60", u * 0.006, [[cx + x * 0.72, wallY - roof * 0.9], [cx + x, wallY - u * 0.006]]);
    line(paint, "#f4d27a", u * 0.007, [[cx - eave, wallY - lift], [cx - eave * 0.6, wallY - u * 0.001], [cx, wallY + u * 0.004], [cx + eave * 0.6, wallY - u * 0.001], [cx + eave, wallY - lift]]);
    line(paint, "#8fd6bd", u * 0.006, [[cx - upper, wallY - roof], [cx + upper, wallY - roof]]);
    // 삼각 지붕(치도리하후)
    if (tier === 0 || tier === 2) {
      for (const offset of tier === 0 ? [-0.24, 0.24] : [0]) {
        const gx = cx + offset * w, gw = u * 0.11, gh = u * 0.078;
        shape(paint, "#3f9a86", (p) => { p.moveTo(gx - gw, wallY); p.lineTo(gx, wallY - gh); p.lineTo(gx + gw, wallY); });
        shape(paint, "#e8dfcc", (p) => { p.moveTo(gx - gw * 0.6, wallY - u * 0.004); p.lineTo(gx, wallY - gh * 0.62); p.lineTo(gx + gw * 0.6, wallY - u * 0.004); });
        shape(paint, "#f2c14e", (p) => p.arc(gx, wallY - gh * 0.28, u * 0.012, 0, TAU));
        line(paint, "#f4d27a", u * 0.007, [[gx - gw, wallY], [gx, wallY - gh], [gx + gw, wallY]]);
      }
    }
    y = wallY - roof;
  });
  // 지붕 위 금빛 장식(샤치호코)
  for (const side of [-1, 1]) line(paint, "#ffd35c", u * 0.017, [[cx + side * u * 0.075, y], [cx + side * u * 0.1, y - u * 0.03], [cx + side * u * 0.07, y - u * 0.058]]);
  // 앞쪽 나무와 석축
  for (let x = 0; x < width; x += u * 0.085) {
    if (Math.abs(x - cx) > u * 0.52) tree(x, water - u * 0.035, u * (0.05 + hash(x | 0, 5) * 0.03), "#18302b");
  }
  box(0, water - u * 0.03, width, u * 0.03, "#3b3a4a");
}

function resize() {
  ratio = Math.min(devicePixelRatio || 1, 2);
  width = dialog.clientWidth;
  height = dialog.clientHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  panelWidth = width > 700 ? Math.min(560, width * 0.46) : width;
  card.style.width = `${panelWidth}px`;
  dotW = Math.max(4, Math.min(5.5, width / 220));
  dotH = dotW * 1.15;
  dotColumns = Math.ceil(width / dotW);
  dotRows = Math.ceil(height / dotH);
  light = new Float32Array(dotColumns * dotRows * 3);
  stars = Array.from({ length: Math.round(width * height / 7000) }, () =>
    ({ x: Math.random() * width, y: Math.random() * height, phase: Math.random() * 7 }));
  street = toAscii(width, height, 3.6, paintStreet);
  scenery = toAscii(width, height, Math.max(2.6, Math.min(4, width / 340)), paintScenery);
  tinted = document.createElement("canvas");
  tinted.width = scenery.width;
  tinted.height = scenery.height;
  leaveTime = Math.max(3500, (width - stopX()) / (girlHeight() * 0.0005));
}

// ---------- 불꽃놀이 ----------
function launch(now) {
  const palette = [[255, 150, 140], [255, 222, 140], [130, 190, 255], [200, 150, 255], [150, 255, 190], [255, 120, 190]];
  const big = shellCount % 4 === 2;
  shells.push({
    x: width * (0.12 + Math.random() * 0.76),
    y: waterY() - height * 0.1,
    targetY: height * (big ? 0.24 : 0.12 + Math.random() * 0.22),
    color: palette[shellCount % palette.length],
    radius: Math.min(width, height) * (big ? 0.34 : 0.15 + Math.random() * 0.1),
  });
  shellCount += 1;
  nextShell = now + (calm.matches ? 3000 : 900 + Math.random() * 1100);
}

function burst({ x, y, color, radius }) {
  const rays = Math.round(Math.max(34, Math.min(90, radius * 0.32)));
  const speed = radius * 1.75;
  // 바깥·중간·안쪽 세 겹의 빛줄기로 둥근 국화 모양을 만든다.
  for (const [reach, share, tint] of [[1, 1, color], [0.68, 0.6, color], [0.3, 0.3, [255, 245, 200]]]) {
    const count = Math.round(rays * share);
    for (let index = 0; index < count; index += 1) {
      const angle = ((index + reach) / count) * TAU;
      const push = speed * reach * (0.93 + Math.random() * 0.14);
      sparks.push({ x, y, vx: Math.cos(angle) * push, vy: Math.sin(angle) * push,
        age: 0, life: 2.3 + Math.random(), color: tint });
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

function drawLights(now, from, to, mirror) {
  const ramp = "...:::++**";
  context.font = `700 ${dotH * 1.5}px ${FONT}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let row = from; row < to; row += mirror ? 2 : 1) {
    const source = mirror ? from - 1 - (row - from) * 2 : row;
    if (source < 0) break;
    const ripple = mirror ? Math.round(Math.sin(now / 520 + row * 1.7) * 2) : 0;
    for (let column = 0; column < dotColumns; column += 1) {
      const shifted = column + ripple;
      if (shifted < 0 || shifted >= dotColumns) continue;
      const at = (source * dotColumns + shifted) * 3;
      const r = light[at], g = light[at + 1], b = light[at + 2];
      const level = Math.max(r, g, b) / 255;
      if (level <= 0.08) continue;
      context.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${mirror ? level * 0.7 : Math.min(1, level + 0.3)})`;
      context.fillText(mirror ? "~" : ramp[Math.min(ramp.length - 1, (level * ramp.length) | 0)], (column + 0.5) * dotW, (row + 0.5) * dotH);
    }
  }
}

function drawFireworks(elapsed, now, delta) {
  if (now >= nextShell) launch(now);
  const fade = Math.exp(-delta * 4);
  for (let index = 0; index < light.length; index += 1) light[index] *= fade;
  glow = glow.map((value) => value * Math.exp(-delta * 1.1));
  shells = shells.filter((shell) => {
    shell.y -= height * 0.36 * delta;
    deposit(shell.x + Math.sin(shell.y / 14) * 2, shell.y, [255, 220, 170], 0.8);
    if (shell.y > shell.targetY) return true;
    burst(shell);
    glow = glow.map((value, index) => Math.min(255, value + shell.color[index] * 0.45));
    return false;
  });
  const drag = Math.exp(-delta * 1.7);
  sparks = sparks.filter((spark) => {
    spark.age += delta;
    if (spark.age >= spark.life) return false;
    spark.vx *= drag;
    spark.vy = spark.vy * drag + 24 * delta;
    spark.x += spark.vx * delta;
    spark.y += spark.vy * delta;
    const left = 1 - spark.age / spark.life;
    const twinkle = left < 0.4 ? 0.5 + Math.random() * 0.5 : 1;
    deposit(spark.x, spark.y, spark.color, Math.min(1, left * 1.6) * twinkle);
    if (left > 0.2) deposit(spark.x + dotW, spark.y, spark.color, left * 0.7 * twinkle);
    return true;
  });

  const water = waterY();
  const sky = context.createLinearGradient(0, 0, 0, water);
  const [r, g, b] = glow;
  sky.addColorStop(0, "#05060d");
  sky.addColorStop(1, `rgb(${16 + r * 0.14},${18 + g * 0.12},${42 + b * 0.14})`);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, water);
  drawStars(now, height * 0.45);
  // 불꽃은 산과 성 뒤에서 터진다.
  const dotWater = Math.floor(water / dotH);
  drawLights(now, 0, dotWater, false);

  // 불꽃 색이 풍경에 비친다.
  const tint = tinted.getContext("2d");
  tint.globalCompositeOperation = "copy";
  tint.drawImage(scenery, 0, 0);
  tint.globalCompositeOperation = "source-atop";
  const strength = Math.max(r, g, b) / 255;
  tint.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${strength * 0.3})`;
  tint.fillRect(0, 0, tinted.width, tinted.height);
  context.drawImage(tinted, 0, 0, width, height);

  // 호수에 비친 풍경과 불꽃
  context.fillStyle = "#04050c";
  context.fillRect(0, water, width, height - water);
  context.globalAlpha = 0.42;
  for (let y = water, index = 0; y < height; y += 4, index += 1) {
    const source = water - (y - water) * 1.6 - 4;
    if (source < 0) break;
    const ripple = Math.sin(now / 520 + index * 0.9) * (1 + index * 0.12);
    context.drawImage(tinted, 0, source * ratio, tinted.width, 4 * ratio, ripple, y, width, 3);
  }
  context.globalAlpha = 1;
  drawLights(now, dotWater, dotRows, true);

  if (elapsed < 2500) {
    context.fillStyle = `rgba(5,6,13,${1 - elapsed / 2500})`;
    context.fillRect(0, 0, width, height);
  }
  endActions.hidden = elapsed < 6000;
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
  else if (scene === "zoom") drawZoom(elapsed, now);
  else if (scene === "leave") drawLeave(elapsed, now);
  else drawFireworks(elapsed, now, delta);
}

function setScene(next) {
  scene = next;
  sceneStart = 0;
  card.hidden = true;
  endActions.hidden = true;
  if (next === "fireworks") {
    shells = [];
    sparks = [];
    glow = [0, 0, 0];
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
byId("wrappedDone").addEventListener("click", () => setScene("leave"));
byId("wrappedReplay").addEventListener("click", start);
dialog.querySelectorAll("[data-close-wrapped]").forEach((button) => button.addEventListener("click", () => dialog.close()));
dialog.addEventListener("close", () => cancelAnimationFrame(frame));
addEventListener("resize", () => { if (dialog.open) resize(); });
