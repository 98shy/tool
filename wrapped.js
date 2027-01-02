// 2026 Wrapped 연말결산: 걷기 → 휴대폰 → (결산 자리) → 걸어서 퇴장 → 불꽃놀이, 그리고 해돋이
// 그림은 도형으로 그린 뒤 작은 글자 칸으로 바꿔 아스키 아트로 보여준다.
import { openStory, preloadStory } from "./wrapped-story.js?v=18";
import { unlockAudio, playTrack } from "./wrapped-audio.js?v=5";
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
const ZOOM_TIME = 1400;
const LEAVE_AT = 5600;  // 두 번째 말풍선 뒤 걸어 나간다
const VIEW = 1.12;      // 1보다 크면 시야가 좁아져 거리와 풍경이 크게 보인다

let width = 0, height = 0, ratio = 1, panelWidth = 0, panelGap = 0;
let scene = "walk", sceneStart = 0, frame = 0, leaveTime = 6000;
let stars = [];
let street, snow, scenery, tinted;

const hash = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 1000 / 1000;
const rgb = ([r, g, b], scale = 1) => `rgb(${r * scale | 0},${g * scale | 0},${b * scale | 0})`;

// painter가 그린 도형을 cell 크기의 색 글자로 바꾼 캔버스를 돌려준다.
function toAscii(w, h, cell, painter, target = {}, back = 0.5, front = 1.18) {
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
      draw.fillStyle = rgb(color, back);
      draw.fillRect(column * cell, row * rowHeight, cell + 0.5, rowHeight + 0.5);
      draw.fillStyle = rgb(color, front);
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

// ---------- 캐릭터 ---------- 큰 픽셀의 도트 캐릭터
const COLORS = { h: "#8a5740", H: "#5f3a2d", l: "#bd8660", s: "#ffdcc6", e: "#33190f", w: "#ffffff",
  p: "#ff9fa6", r: "#d13545", g: "#f4f1ea", G: "#cfc8bd", k: "#34333f", K: "#54526a", t: "#d9a98f",
  o: "#8a5a3c", O: "#5c3b29", c: "#8fe3ff" };
const LIGHT_CELLS = "gG"; // 흰 옷 위에는 어두운 질감을 얹는다
const HEAD = [
  "........hhhhhhhh......",
  "......hhllllllhhh.....",
  ".....hhllhhhhhhhhh....",
  "....hhhhhhhhhhhhhhh...",
  "...HhhhhhhhhhhhhhhhH..",
  "..HHhhhhhhhhhhhhhhhH..",
  "..HHhhhshhhshhshhshH..",
  ".HHHhhsshsshsshsshh...",
];
const EYES_OPEN = [".HHHhhsweesssseewsh...", ".HHHhhseeesssseeesh..."];
const EYES_DOWN = [".HHHhhssssssssssssh...", ".HHHhhseeesssseeesh..."];
const NECK = [
  "....hhsppsssssppssh...",
  ".....hhssssrrsssssh...",
  "......hhsssssssssh....",
  ".......h..ssssss..h...",
  "..........ssss........",
  ".......gggGssGgg......",
  "......ggggGGGGgggg....",
];
const ARMS_DOWN = [
  ".....gggggggggggg.....",
  "....ggggggggggggg.....",
  "....ggGggggggggGgg....",
  "....ggGggggggggGgg....",
  "....GGGggggggggGGG....",
  "....ss.gGgGgGgG.ss....",
];
// 걸을 때 앞뒤로 흔드는 팔
const ARMS_SWING_OUT = [
  ".....gggggggggggg.....",
  "....ggggggggggggg.....",
  "...ggGGgggggggggg.....",
  "...ggG.ggggggggGgg....",
  "...GG..ggggggggGGGg...",
  "...ss..gGgGgGgG..ss...",
];
const ARMS_SWING_IN = [
  ".....gggggggggggg.....",
  "....ggggggggggggg.....",
  "....ggGggggggggGg.....",
  ".....ggGgggggggGg.....",
  "......GGGggggggGG.....",
  ".......ssGgGgGss......",
];
const ARMS_PHONE = [
  ".....gggggggggggg.....",
  "....ggggggggggggg.cc..",
  "....ggGgggggggg...cc..",
  "....ggGgggggggg.sscc..",
  "....GGGggggggggggg....",
  "....ss.gGgGgGgG.......",
];
const SKIRT = [
  ".......kkkkkkkk.......",
  "......kkKkkkkKkk......",
  ".....kkKkkKKkkKkk.....",
];
// 디딤(contact)은 한 줄 낮춰 몸이 살짝 내려가고, 넘김(pass)은 뒷발이 들린다. t·O는 먼 쪽 다리
const LEGS = {
  stand: [".......ss...ss........", ".......ss...ss........", ".......ooo..ooo......."],
  contactA: ["......tt....ss........", ".....OOO.....ooo......"],
  passA: ["........ttss..........", ".......OOOss..........", "..........ooo........."],
  contactB: ["......ss....tt........", ".....ooo.....OOO......"],
  passB: ["........sstt..........", ".......ooott..........", "..........OOO........."],
};
const GAIT = [["contactA", ARMS_SWING_OUT], ["passA", ARMS_DOWN], ["contactB", ARMS_SWING_IN], ["passB", ARMS_DOWN]];

// 걷는 동안에는 눈·볼·입을 한 칸 옮겨 가는 쪽(오른쪽)을 보게 한다.
function turnFace(lines) {
  return lines.map((text) => {
    const row = [...text];
    for (let column = row.length - 2; column >= 0; column -= 1) {
      if (!"ewpr".includes(row[column])) continue;
      row[column + 1] = row[column];
      row[column] = "s";
    }
    return row.join("");
  });
}

// 얼굴 양옆으로 물결치며 가슴까지 내려오는 머리를 덧그린다.
const WAVE = [0, 1, 1, 0, -1, -1];
function addWaves(lines) {
  const rows = lines.map((text) => [...text.padEnd(22, ".")]);
  // 6번째 줄부터 그려야 머리 윗부분 밖으로 삐져나오지 않는다.
  for (let row = 6; row <= 20; row += 1) {
    const shift = WAVE[row % WAVE.length];
    const thick = row > 18 ? 2 : row > 9 ? 4 : 3;
    for (const [start, outer] of [[(row < 10 ? 4 : 3) + shift, 0], [(row < 10 ? 18 : 17) - shift, thick - 1]]) {
      for (let index = 0; index < thick; index += 1) {
        const column = start + index;
        if (!".hH".includes(rows[row][column])) continue;
        rows[row][column] = index === outer ? "H" : shift === 1 && index === 1 ? "l" : "h";
      }
    }
  }
  for (let row = 12; row <= 14; row += 1) {
    for (let column = 6; column <= 16; column += 1) if (rows[row][column] === ".") rows[row][column] = "H";
  }
  // 머리카락과 옷 사이에 생기는 한 칸 구멍을 메운다.
  for (let row = 14; row <= 20; row += 1) {
    for (let column = 1; column < 21; column += 1) {
      if (rows[row][column] === "." && rows[row][column - 1] !== "." && rows[row][column + 1] !== ".") rows[row][column] = "H";
    }
  }
  return rows.map((row) => row.join(""));
}

const spriteCache = new Map();
function pixelSprite(cell, pose, phone) {
  const key = `${cell}/${pose}/${phone}/${ratio}`;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const moving = pose >= 0;
  const [legs, swing] = moving ? GAIT[pose] : ["stand", ARMS_DOWN];
  let face = [...(phone ? EYES_DOWN : EYES_OPEN), ...NECK.slice(0, 2)];
  if (moving) face = turnFace(face);
  const lines = addWaves([...HEAD, ...face, ...NECK.slice(2), ...(phone ? ARMS_PHONE : swing), ...SKIRT, ...LEGS[legs]]);
  const art = document.createElement("canvas");
  art.width = Math.ceil(22 * cell * ratio);
  art.height = Math.ceil(lines.length * cell * ratio);
  const paint = art.getContext("2d");
  paint.scale(ratio, ratio);
  paint.font = `700 ${cell * 1.1}px ${FONT}`;
  paint.textAlign = "center";
  paint.textBaseline = "middle";
  lines.forEach((text, row) => [...text].forEach((letter, column) => {
    const color = COLORS[letter];
    if (!color) return;
    paint.fillStyle = color;
    paint.fillRect(column * cell, row * cell, cell + 0.6, cell + 0.6);
    // 아스키 질감
    paint.fillStyle = LIGHT_CELLS.includes(letter) ? "rgba(120,100,80,.2)" : "rgba(255,255,255,.2)";
    paint.fillText("+", (column + 0.5) * cell, (row + 0.5) * cell);
  }));
  spriteCache.set(key, art);
  return art;
}

// 키에 맞춰 (가운데 x, 바닥 y)에 그리고 머리 위 y를 돌려준다. 걸음은 이동 거리에 맞춘다.
function girl(x, ground, tall, { distance = 0, moving, phone }) {
  const cell = Math.max(3, Math.round(tall / 29 * 2) / 2);
  const pose = moving ? Math.floor(distance / (cell * 3.5)) % GAIT.length : -1;
  const art = pixelSprite(cell, pose, phone);
  const w = art.width / ratio, h = art.height / ratio;
  context.drawImage(art, Math.round(x - w / 2), Math.round(ground - h), w, h);
  return ground - h;
}

// ---------- 거리 ----------
const groundY = () => height - Math.max(46, height * 0.08);
const lampHeight = () => Math.min(height * 0.58, width * 1.1) * VIEW;
const girlHeight = () => lampHeight() * 0.36;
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
}

// 눈 덮인 길과 가로등에 쌓인 눈
function paintSnow(paint) {
  const ground = groundY(), lamp = lampHeight(), x = width * 0.82, top = ground - lamp;
  const cover = paint.createLinearGradient(0, ground, 0, height);
  cover.addColorStop(0, "#e6eeff");
  cover.addColorStop(0.35, "#a9b9e2");
  cover.addColorStop(1, "#56669b");
  shape(paint, cover, (p) => {
    p.moveTo(0, height);
    for (let at_ = 0; at_ <= width + 12; at_ += 12) p.lineTo(at_, ground - 1);
    p.lineTo(width, height);
  });
  // 가로등 아래 따뜻한 불빛, 길에 남은 눈 자국
  const pool = paint.createRadialGradient(x - lamp * 0.11, ground + 8, 0, x - lamp * 0.11, ground + 8, lamp * 0.36);
  pool.addColorStop(0, "rgba(255,214,150,.75)");
  pool.addColorStop(1, "rgba(255,214,150,0)");
  shape(paint, pool, (p) => p.ellipse(x - lamp * 0.11, ground + 14, lamp * 0.36, 14, 0, 0, TAU));
  for (let index = 0; index < width / 26; index += 1) {
    const depth = hash(index, 3);
    shape(paint, "rgba(70,86,140,.6)", (p) => p.ellipse(hash(index, 5) * width, ground + 14 + depth * (height - ground - 18), 7 + depth * 16, 2.5 + depth * 2, 0, 0, TAU));
  }
  shape(paint, "#eef4ff", (p) => p.ellipse(x, ground + 2, lamp * 0.05, lamp * 0.018, 0, 0, TAU));
  shape(paint, "#eef4ff", (p) => p.ellipse(x - lamp * 0.11, top + lamp * 0.04, lamp * 0.045, lamp * 0.014, 0, 0, TAU));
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
  context.drawImage(snow, 0, 0, width, height);
}

function drawWalk(elapsed, now) {
  const ground = groundY();
  drawStreet(now);
  const progress = Math.min(1, elapsed / WALK_IN);
  const from = -girlHeight() * 0.3;
  const x = from + (stopX() - from) * progress;
  const top = girl(x, ground, girlHeight(), { distance: x - from, moving: progress < 1, phone: elapsed > PHONE_AT });
  if (elapsed > TALK_AT && elapsed < PHONE_AT) bubble("벌써 12월 31일이네..", elapsed - TALK_AT, x, top - 4);
  if (elapsed > ZOOM_AT) setScene("zoom");
}

// 휴대폰 화면이 오른쪽 전체로 커진다.
function drawZoom(elapsed, now) {
  drawStreet(now);
  const ground = groundY(), tall = girlHeight();
  girl(stopX(), ground, tall, { moving: false, phone: true });
  const progress = Math.min(1, elapsed / ZOOM_TIME);
  const ease = progress * progress * (3 - 2 * progress);
  const mix = (a, b) => a + (b - a) * ease;
  const x = mix(stopX() + tall * 0.25, width - panelWidth - panelGap);
  const y = mix(ground - tall * 0.4, 0);
  context.fillStyle = "#0c0a1c";
  context.fillRect(x, y, mix(tall * 0.05, panelWidth), mix(tall * 0.1, height));
  if (progress >= 1 && card.hidden) {
    card.hidden = false;
    // 카드가 열린 동안에는 음량 조절을 카드 아래쪽에 둔다.
    storyNav.insertBefore(musicControl, byId("wrappedDone"));
    musicControl.hidden = false;
    openStory();
  }
}

function drawLeave(elapsed, now) {
  const ground = groundY(), tall = girlHeight(), start = stopX();
  drawStreet(now);
  const walked = Math.max(0, elapsed - LEAVE_AT);
  const x = start + (width + tall * 0.4 - start) * Math.min(1, walked / leaveTime);
  const top = girl(x, ground, tall, { distance: x - start, moving: walked > 0, phone: elapsed < LEAVE_AT - 900 });
  if (elapsed > 900 && elapsed < LEAVE_AT) bubble("올해도 고생했다..", elapsed - 900, x, top - 4);
  const fade = (walked - leaveTime) / 1200;
  if (fade > 0) {
    context.fillStyle = `rgba(5,6,13,${Math.min(1, fade)})`;
    context.fillRect(0, 0, width, height);
  }
  if (fade > 1.2) setScene("farewell");
}

// 불꽃놀이 앞의 작별 인사: 한 글자씩 적었다가 다시 지운다.
const FAREWELL = [..."안녕..2026년.."];
const TYPE_STEP = 220, ERASE_STEP = 120, FAREWELL_HOLD = 1600, FAREWELL_REST = 600;
const TYPED_AT = FAREWELL.length * TYPE_STEP;                   // 다 적은 때
const ERASE_AT = TYPED_AT + FAREWELL_HOLD;                      // 지우기 시작하는 때
const ERASED_AT = ERASE_AT + FAREWELL.length * ERASE_STEP;      // 다 지운 때
function drawFarewell(elapsed) {
  const shown = elapsed < ERASE_AT ? Math.min(FAREWELL.length, Math.floor(elapsed / TYPE_STEP))
    : Math.max(0, FAREWELL.length - Math.floor((elapsed - ERASE_AT) / ERASE_STEP));
  const size = Math.max(24, Math.min(44, width / 14));
  context.font = `${size}px ${FONT}`;
  const left = (width - context.measureText(FAREWELL.join("")).width) / 2;  // 글자가 밀리지 않게 왼쪽 끝을 고정한다.
  const text = FAREWELL.slice(0, shown).join("");
  const cursor = elapsed < ERASED_AT && Math.floor(elapsed / 400) % 2 === 0 ? "_" : "";
  write(text + cursor, left, height * 0.45, "#fff", size);
  if (elapsed > ERASED_AT + FAREWELL_REST) setScene("fireworks");
}

// ---------- 풍경: 푸른 능선, 탑, 호수 ----------
const waterY = () => Math.round(height * 0.84);
// 세로 화면에서는 폭에 맞춰 줄인다. 가로가 넓으면 좌우로 풍경을 잇는다.
const skyUnit = () => Math.min(height, width * 1.2); // 불꽃은 화면 위로 잘리지 않게 확대하지 않는다
const unit = () => skyUnit() * VIEW;
const at = (offset) => width / 2 + offset * unit();

// 가운데 구도의 능선 높이(수면에서 위로, unit 기준). 바깥은 물결치며 이어진다.
const RIDGE = [[-1.5, .2], [-1.2, .29], [-.95, .17], [-.72, .27], [-.55, .2], [-.45, .25], [-.36, .27], [-.28, .22], [-.2, .2],
  [-.1, .165], [0, .15], [.07, .175], [.15, .19], [.23, .24], [.31, .29], [.37, .275], [.45, .225], [.55, .23], [.72, .3],
  [.95, .19], [1.2, .28], [1.5, .2]];

function ridgeHeight(x) {
  const offset = (x - width / 2) / unit();
  const next = RIDGE.findIndex(([position]) => position > offset);
  if (next < 1) return 0.2;
  const [a, ha] = RIDGE[next - 1], [b, hb] = RIDGE[next];
  return ha + (hb - ha) * (offset - a) / (b - a);
}

// rise는 산 높이의 배율이다. 낮춰서 하늘을 넓게 보여준다.
function paintScenery(rise = 1) {
  const layer = document.createElement("canvas");
  layer.width = width * ratio;
  layer.height = height * ratio;
  const paint = layer.getContext("2d");
  paint.scale(ratio, ratio);
  const water = waterY(), u = unit(), step = 3;
  const dot = (x, y, color, size = 2) => { paint.fillStyle = color; paint.fillRect(x, y, size, size); };

  // 부드러운 잡음: 산등성이의 들쭉날쭉함과 골짜기를 만든다.
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const top = hash(xi, yi) + (hash(xi + 1, yi) - hash(xi, yi)) * sx;
    const bottom = hash(xi, yi + 1) + (hash(xi + 1, yi + 1) - hash(xi, yi + 1)) * sx;
    return top + (bottom - top) * sy;
  };
  const rough = (x, seed) => noise(x / (u * 0.09), seed) * 0.62 + noise(x / (u * 0.028), seed + 9) * 0.28 + noise(x / (u * 0.01), seed + 17) * 0.1 - 0.5;
  // 뒤에서 앞으로 세 겹: 흐린 먼 산, 푸른빛을 받는 주 능선, 나무가 선 앞산
  const layers = [
    { height: (x) => ridgeHeight(x * 0.8 + width * 0.23) * 1.16 + rough(x, 3) * 0.035, lit: [70, 88, 150], dark: [14, 19, 44], trees: 0 },
    { height: (x) => ridgeHeight(x) + rough(x, 31) * 0.055, lit: [112, 140, 232], dark: [9, 13, 32], trees: 0.008 },
    { height: (x) => ridgeHeight(x * 1.3 - width * 0.1) * 0.47 + rough(x, 57) * 0.05, lit: [48, 68, 122], dark: [3, 6, 15], trees: 0.022 },
  ];
  layers.forEach(({ height: ridge, lit, dark, trees }, layerIndex) => {
    for (let x = 0, column = 0; x < width; x += step, column += 1) {
      const tree = trees * u * hash(column, layerIndex + 40) * (column % 3 === 1 ? 1.7 : 0.6);
      const top = water - u * ridge(x) * rise - tree;
      // 오른쪽으로 내려가는 비탈은 빛을 더 받는다.
      const slope = (ridge(x + 9) - ridge(x - 9)) * u / 18;
      const face = Math.max(0.45, Math.min(1.35, 0.9 + slope * 0.9));
      paint.fillStyle = rgb(dark);
      paint.fillRect(x, top + 1, step, water - top);
      for (let y = top, row = 0; y < water; y += step, row += 1) {
        const depth = (y - top) / u;
        // 봉우리에서 비스듬히 뻗는 지능선과 골짜기
        const lean = noise(x / (u * 0.16), layerIndex + 71) < 0.5 ? 1 : -1;
        const spur = noise((x + (y - top) * 0.75 * lean) / (u * 0.022), y / (u * 0.09) + layerIndex * 5);
        const rim = Math.max(0, 1 - depth / 0.022);
        const body = Math.max(0, 1 - depth / 0.2) * Math.pow(spur, 2.2) * 1.15;
        const amount = Math.min(1, (rim * 0.95 + body) * face * (0.75 + hash(column, row + layerIndex) * 0.45));
        if (amount < 0.06) continue;
        dot(x, y, rgb(dark.map((value, index) => value + (lit[index] - value) * amount)), rim > 0.5 ? 2 : 1.6);
      }
    }
    // 산자락의 옅은 안개
    if (layerIndex < 2) {
      const mist = paint.createLinearGradient(0, water - u * 0.12, 0, water);
      mist.addColorStop(0, "rgba(60,80,140,0)");
      mist.addColorStop(1, "rgba(60,80,140,.22)");
      paint.globalCompositeOperation = "source-atop";
      paint.fillStyle = mist;
      paint.fillRect(0, water - u * 0.12, width, u * 0.12);
      paint.globalCompositeOperation = "source-over";
    }
  });

  // 오층탑
  const cx = Math.max(u * 0.055, at(-0.335)), tier = u * 0.027;
  let y = water - u * 0.035;
  const line = (from, to, at_, color) => { for (let x = from; x <= to; x += 3) dot(x, at_, color); };
  paint.fillStyle = "#05060d";
  paint.fillRect(cx - u * 0.022, y - tier * 5, u * 0.044, water - y + tier * 5);
  for (let index = 0; index < 5; index += 1) {
    const half = u * (0.042 - index * 0.0042);
    line(cx - half, cx + half, y - tier * 0.62, "#e8a24e");
    dot(cx - half - 3, y - tier * 0.62 - 3, "#ffc46b");
    dot(cx + half + 3, y - tier * 0.62 - 3, "#ffc46b");
    line(cx - half * 0.55, cx + half * 0.55, y - tier * 0.3, "#a8602c");
    line(cx - half * 0.55, cx + half * 0.55, y - 1, "#6d3b22");
    for (const side of [-0.45, 0, 0.45]) dot(cx + half * side, y - tier * 0.34, "#ffd58a");
    y -= tier;
  }
  for (let spire = 0; spire < u * 0.045; spire += 3) dot(cx, y - spire, "#d69a55");

  // 물가의 불빛
  for (let x = 0, index = 0; x < width; x += 5, index += 1) {
    if (hash(index, 11) < 0.35) dot(x, water - 3 - hash(index, 12) * 5, hash(index, 13) < 0.75 ? "#e0a256" : "#cfe0ff", hash(index, 14) < 0.15 ? 3 : 2);
  }
  return layer;
}

function resize() {
  ratio = Math.min(devicePixelRatio || 1, 2);
  width = dialog.clientWidth;
  height = dialog.clientHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  panelWidth = width > 700 ? Math.min(560, width * 0.46) : width;
  // 좁은 화면에서는 캐릭터를 가리지 않는 만큼만 왼쪽으로 옮긴다.
  panelGap = width > 700 ? Math.max(0, Math.min(width * 0.15, width - panelWidth - stopX() - girlHeight() * 0.45)) : 0;
  card.style.width = `${panelWidth}px`;
  card.style.right = `${panelGap}px`;
  stars = Array.from({ length: Math.round(width * height / 7000) }, () =>
    ({ x: Math.random() * width, y: Math.random() * height, phase: Math.random() * 7 }));
  street = toAscii(width, height, 3.6, paintStreet);
  snow = toAscii(width, height, 3.6, paintSnow, {}, 0.84, 1.08);
  scenery = paintScenery(0.6);
  paintSun();
  tinted = document.createElement("canvas");
  tinted.width = scenery.width;
  tinted.height = scenery.height;
  spriteCache.clear();
  leaveTime = width > 700 ? 9000 : 5500;
}

// ---------- 불꽃놀이 ----------
const BLUE = [110, 165, 255], PINK = [255, 150, 125], GOLD = [255, 212, 110], TEAL = [90, 225, 235], VIOLET = [190, 150, 255];
// [터지는 시각(초), 가로 위치, 세로 위치(수면에서 위로), 반지름, 색] 모두 unit 기준. 참고 영상의 구도를 반복한다.
const SHOW = [
  [0.6, -0.3, 0.42, 0.15, PINK], [1.5, 0.3, 0.44, 0.115, GOLD], [2.3, 0, 0.53, 0.33, BLUE], [3.0, -0.08, 0.48, 0.095, TEAL],
  [3.6, -0.78, 0.5, 0.17, GOLD], [4.1, 0.8, 0.52, 0.19, PINK], [5.4, 0.22, 0.6, 0.13, VIOLET], [5.9, -0.3, 0.45, 0.14, PINK],
  [6.4, 0.3, 0.43, 0.1, GOLD], [6.9, -1.05, 0.42, 0.12, TEAL], [7.4, 1.08, 0.44, 0.13, BLUE],
];
const SHOW_LENGTH = 8.4, RISE = 1.1, DRAG = 1.9;
let bursts = [], showClock = 0;
const glows = new Map();

function glowSprite(color) {
  if (!glows.has(color)) {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 32;
    const paint = sprite.getContext("2d");
    const fill = paint.createRadialGradient(16, 16, 0, 16, 16, 16);
    fill.addColorStop(0, `rgba(${color},.55)`);
    fill.addColorStop(1, `rgba(${color},0)`);
    paint.fillStyle = fill;
    paint.fillRect(0, 0, 32, 32);
    glows.set(color, sprite);
  }
  return glows.get(color);
}

function makeBurst([time, offsetX, lift, size, color], born) {
  const radius = size * skyUnit();
  const rays = Math.round(Math.max(44, Math.min(120, radius * 0.46)));
  const points = [];
  // 바깥 테두리의 빛줄기와 안쪽에 흩어진 불티
  for (let index = 0; index < rays * 2; index += 1) {
    const outer = index < rays;
    points.push({ angle: ((index % rays) + Math.random() * 0.7) / rays * TAU,
      reach: outer ? 0.9 + Math.random() * 0.14 : 0.2 + Math.random() * 0.65, phase: Math.random() * 7 });
  }
  return { x: width / 2 + offsetX * skyUnit(), y: waterY() - lift * skyUnit(), radius, color, born, life: 2.6 + size * 4, points };
}

function drawBurst(burst, age) {
  const { x, y, radius, color, life, points } = burst;
  const left = 1 - age / life;
  const alpha = Math.min(1, left * 1.7);
  const sprite = glowSprite(color);
  const fall = age * age * radius * 0.03;
  const bright = color.map((value) => Math.min(255, value + 90));
  for (const point of points) {
    const flicker = left < 0.45 ? 0.45 + 0.55 * Math.abs(Math.sin(age * 14 + point.phase)) : 1;
    const cos = Math.cos(point.angle), sin = Math.sin(point.angle);
    // 머리에서 중심 쪽으로 이어지는 빛줄기
    const travel = radius * point.reach * (1 - Math.exp(-age * DRAG * 1.3));
    const streak = Math.min(travel, radius * (0.2 + 0.1 * left));
    for (let trail = 6; trail >= 1; trail -= 1) {
      const distance = travel - (streak * trail) / 6;
      context.fillStyle = `rgba(${color},${alpha * flicker * (0.62 - trail * 0.085)})`;
      context.fillRect(x + cos * distance - 1, y + sin * distance + fall - 1, 2, 2);
    }
    const px = x + cos * travel, py = y + sin * travel + fall;
    context.globalAlpha = alpha * flicker;
    context.drawImage(sprite, px - 8, py - 8, 16, 16);
    context.fillStyle = `rgb(${bright})`;
    context.fillRect(px - 1.5, py - 1.5, 3, 3);
    context.globalAlpha = 1;
  }
}

const fireworkSpeed = () => (calm.matches ? 0.6 : 0.85);

// 정해진 순서대로 쏘아 올린다. from은 순서를 시작하는 때다.
function launch(clock, from = 0) {
  while (true) {
    const round = Math.floor(showClock / SHOW.length), item = SHOW[showClock % SHOW.length];
    const time = from + round * SHOW_LENGTH + item[0];
    if (clock < time) break;
    if (clock - time < 8) bursts.push(makeBurst(item, time + RISE));  // 이미 지나간 불꽃은 건너뛴다.
    showClock += 1;
  }
}

function drawRocket(burst, age) {
  const rise = burst.rise ?? RISE;
  if (age < -rise) return;
  const water = waterY(), y = water - (water - burst.y) * Math.sin((1 + age / rise) * Math.PI / 2);
  const thick = burst.rise ? 4 : 2;
  for (let trail = 0; trail < (burst.rise ? 14 : 9); trail += 1) {
    context.fillStyle = `rgba(255,214,150,${Math.max(0, (burst.rise ? 1 : 0.8) - trail * (burst.rise ? 0.068 : 0.085))})`;
    context.fillRect(burst.x - thick / 2, y + trail * 6, thick, 4);
  }
}

function paintShow(clock, now) {
  const water = waterY();
  bursts = bursts.filter((burst) => clock < burst.born + burst.life);
  const light = [0, 0, 0];
  for (const burst of bursts) {
    const age = clock - burst.born;
    if (age < 0) continue;
    const power = Math.max(0, 1 - age / burst.life) * burst.radius / skyUnit() * 2.4;
    burst.color.forEach((value, index) => { light[index] = Math.min(255, light[index] + value * power); });
  }

  const sky = context.createLinearGradient(0, 0, 0, water);
  const [r, g, b] = light;
  sky.addColorStop(0, "#020208");
  sky.addColorStop(1, `rgb(${7 + r * 0.07},${9 + g * 0.07},${24 + b * 0.1})`);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, water);
  drawStars(now, height * 0.55);

  context.globalCompositeOperation = "lighter";
  for (const burst of bursts) {
    const age = clock - burst.born;
    if (age >= 0) drawBurst(burst, age);
    else drawRocket(burst, age);
  }
  context.globalCompositeOperation = "source-over";

  // 불꽃 색이 능선에 비친다.
  const tint = tinted.getContext("2d");
  tint.globalCompositeOperation = "copy";
  tint.drawImage(scenery, 0, 0);
  tint.globalCompositeOperation = "source-atop";
  tint.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${Math.max(r, g, b) / 255 * 0.08})`;
  tint.fillRect(0, 0, tinted.width, tinted.height);
  context.drawImage(tinted, 0, 0, width, height);

  // 호수: 가로 물비늘에 불꽃 색이 비친다.
  context.fillStyle = "#02030a";
  context.fillRect(0, water, width, height - water);
  for (let y = water + 3, row = 0; y < height; y += 5, row += 1) {
    for (let x = (row % 2) * 4, column = 0; x < width; x += 9, column += 1) {
      const seed = hash(column, row);
      const wave = Math.sin(now / 430 + seed * 40 + row);
      if (seed < 0.55 && wave > -0.3) {
        context.fillStyle = `rgba(70,100,180,${0.1 + 0.16 * (wave + 1) / 2})`;
        context.fillRect(x + wave * 2, y, 3 + seed * 6, 1.5);
      }
    }
  }
  context.globalCompositeOperation = "lighter";
  for (const burst of bursts) {
    const age = clock - burst.born;
    if (age < 0) continue;
    const alpha = Math.min(1, (1 - age / burst.life) * 1.5);
    const count = Math.round(burst.radius * 0.9);
    for (let index = 0; index < count; index += 1) {
      const seed = hash(index, burst.radius | 0), depth = hash(index, 31);
      const x = burst.x + (seed - 0.5) * burst.radius * 1.7 + Math.sin(now / 350 + index) * 4;
      const y = water + 4 + depth * (height - water - 8);
      const twinkle = 0.5 + 0.5 * Math.sin(now / 260 + index * 2.3);
      context.fillStyle = `rgba(${burst.color},${alpha * twinkle * (1 - depth * 0.55)})`;
      context.fillRect(x, y, 4 + seed * 7, 1.5);
    }
  }
  context.globalCompositeOperation = "source-over";

}

function drawFireworks(elapsed, now) {
  const clock = elapsed / 1000 * fireworkSpeed();
  launch(clock);
  paintShow(clock, now);
  if (elapsed < 2000) {
    context.fillStyle = `rgba(5,6,13,${1 - elapsed / 2000})`;
    context.fillRect(0, 0, width, height);
  }
  endActions.hidden = elapsed < 6000;
}

// 0시의 불꽃놀이: 카운트다운 동안 큰 불꽃 하나가 올라가 0시 정각에 터지고, 이어서 연말결산의 순서를 쏜다.
const FINALE_RISE = 3, FINALE_PAUSE = 1.6;  // 큰 불꽃이 올라가는 시간(초), 터진 뒤 다음 불꽃까지의 사이
let finale = false;
function prepareFinale() {
  if (finale) return;
  finale = true;
  showClock = 0;
  bursts = [[0, 0, 0.5, 0.4, GOLD], [0, 0, 0.5, 0.25, PINK], [0, 0, 0.5, 0.12, BLUE]].map((item) => makeBurst(item, 0));
  bursts[0].rise = FINALE_RISE * fireworkSpeed();  // 올라가는 줄기는 하나만 그린다.
  bursts[1].rise = bursts[2].rise = 0.001;
}

function drawMidnight(since, now) {
  prepareFinale();
  const clock = since / 1000 * fireworkSpeed();
  launch(clock, FINALE_PAUSE);
  paintShow(clock, now);
  if (since < 700) {  // 터지는 순간의 섬광
    context.fillStyle = `rgba(255,236,200,${0.45 * (1 - since / 700)})`;
    context.fillRect(0, 0, width, height);
  }
}

// ---------- 해돋이 ---------- 불꽃놀이와 같은 풍경에서 해가 뜬다.
const SUNRISE_AT = Date.parse("2027-01-01T07:47:00+09:00");  // 서울의 2027년 첫 일출
const DAWN_STARTS = 30 * 60000, SUN_SETTLES = 10 * 60000;    // 일출 30분 전부터 밝아지고, 일출 곡은 10분 동안 나온다.
const RISING = 0.38;                                          // 일출 시각의 하늘 밝기
const MIDNIGHT = Date.parse("2027-01-01T00:00:00+09:00");   // 0시에는 카운트다운 뒤에 불꽃놀이가 터진다.
const MIDNIGHT_SHOW = 10 * 60000, COUNTDOWN = 10000;
const MIDNIGHT_LEAD = 7000, SUNRISE_LEAD = 4000;               // 곡을 먼저 시작하는 시간
const seoulClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" });
let sunMusic = null;

// [일출까지의 초, 해의 높이]
const SUN_PATH = [[-1800, 0], [-180, 0.15], [-60, 0.24], [-10, 0.285], [0, 0.3]];
function sunLift(seconds) {
  const next = SUN_PATH.findIndex(([when]) => when > seconds);
  if (next === 0) return 0;
  if (next < 0) return SUN_PATH.at(-1)[1];
  const [a, from] = SUN_PATH[next - 1], [b, to] = SUN_PATH[next];
  return from + (to - from) * (seconds - a) / (b - a);
}

// 0(해 뜨기 전 밤) ~ 1(해가 다 뜬 아침). 일출 시각을 따라간다.
function sunriseProgress(time) {
  const left = SUNRISE_AT - time;
  if (left >= 0) return RISING * Math.max(0, 1 - left / DAWN_STARTS);
  return 1;  // 카운트다운이 끝나면 곧바로 아침이다.
}

// 0시의 불꽃놀이와 실제 일출에는 각자의 곡, 그 밖에는 기다리는 곡. 두 때의 10초 전에 기다리는 곡을 서서히 끈다.
function sunTrack(time) {
  const near = (moment, lead, length) => time >= moment - lead && time < moment + length;
  if (near(MIDNIGHT, MIDNIGHT_LEAD, MIDNIGHT_SHOW)) return "serenade";
  if (near(SUNRISE_AT, SUNRISE_LEAD, SUN_SETTLES)) return "sunrise";
  const soon = (moment) => time >= moment - COUNTDOWN && time < moment;
  return soon(MIDNIGHT) || soon(SUNRISE_AT) ? null : "wait";
}
function setSunMusic(track) {
  if (track === sunMusic) return;
  sunMusic = track;
  playTrack(track, false);
}

// 화면 위쪽에 하얀 글씨를 쓴다.
function writeTop(text, offset, size) {
  context.shadowColor = "rgba(0,0,0,.8)";
  context.shadowBlur = 8;
  write(text, width / 2, height * 0.16 + offset, "#fff", size, "center");
  context.shadowBlur = 0;
}

// 0시와 일출의 직전 10초: 가까워질수록 어두워진다.
function drawCountdown(since) {
  context.fillStyle = `rgba(0,0,0,${(since + COUNTDOWN) / COUNTDOWN})`;
  context.fillRect(0, 0, width, height);
  const size = Math.max(56, Math.min(96, width * 0.18));
  writeTop(String(Math.ceil(-since / 1000)), 0, size);
}

// [진행, 하늘 위, 하늘 가운데, 지평선]
const DAWN = [
  [0, [2, 2, 8], [6, 8, 22], [14, 18, 44]],
  [0.3, [20, 6, 28], [78, 16, 48], [168, 34, 42]],
  [0.55, [52, 10, 44], [168, 30, 48], [255, 76, 36]],
  [0.75, [96, 20, 48], [216, 50, 42], [255, 122, 36]],
  [1, [146, 36, 48], [234, 76, 44], [255, 164, 58]],
];
const sunImage = {};
let sunRadius = 0;

const between = (from, to, amount) => from.map((value, index) => value + (to[index] - value) * amount);
function dawnColors(progress) {
  const next = Math.max(1, DAWN.findIndex(([at_]) => at_ >= progress));
  const [a, ...from] = DAWN[next - 1], [b, ...to] = DAWN[next];
  return from.map((color, index) => between(color, to[index], (progress - a) / (b - a)));
}

function paintSun() {
  sunRadius = skyUnit() * 0.13;
  const size = sunRadius * 2;
  toAscii(size, size, 3.6, (paint) => {
    const fill = paint.createRadialGradient(sunRadius, sunRadius, 0, sunRadius, sunRadius, sunRadius);
    fill.addColorStop(0, "#fff6d0");
    fill.addColorStop(0.55, "#ffc23c");
    fill.addColorStop(1, "#ff5a24");
    shape(paint, fill, (p) => p.arc(sunRadius, sunRadius, sunRadius, 0, TAU));
  }, sunImage, 0.95, 1.12);
}

function drawSunrise(elapsed, now) {
  const time = sunCycle ? Date.now() : sunTime(), since = time - MIDNIGHT, dawn = time - SUNRISE_AT;
  setSunMusic(sunCycle ? "wait" : sunTrack(time));
  // 0시 앞뒤로는 불꽃놀이가 화면을 맡고, 끝날 때는 어둠을 거쳐 새벽 화면으로 돌아간다.
  const edge = Math.abs(since - MIDNIGHT_SHOW);
  const shade = () => {
    if (elapsed < 1500) {
      context.fillStyle = `rgba(5,6,13,${1 - elapsed / 1500})`;
      context.fillRect(0, 0, width, height);
    }
    if (edge < 2000) {
      context.fillStyle = `rgba(5,6,13,${1 - edge / 2000})`;
      context.fillRect(0, 0, width, height);
    }
  };
  if (!sunCycle && since >= 0 && since < MIDNIGHT_SHOW) {
    drawMidnight(since, now);
    shade();
    return;
  }
  const day = sunCycle ? daylight(time) : null;
  const progress = day ? day.progress : sunriseProgress(time);
  const water = waterY(), u = unit();
  const [top, middle, horizon] = dawnColors(progress);
  // 해는 일출 전부터 카운트다운 내내 올라가 일출 시각의 높이에 천천히 닿고, 그 뒤에는 머문다.
  const lift = day ? day.lift : sunLift(dawn / 1000);  // 수면에서 해 중심까지
  const climb = Math.min(1, lift / 0.3);  // 0(아직 안 뜸) ~ 1(다 뜸)
  const sunX = width / 2, sunY = water - u * lift;
  const glow = Math.min(1, Math.max(0, (progress - 0.2) / 0.5));

  const sky = context.createLinearGradient(0, 0, 0, water);
  sky.addColorStop(0, rgb(top));
  sky.addColorStop(0.6, rgb(middle));
  sky.addColorStop(1, rgb(horizon));
  context.fillStyle = sky;
  context.fillRect(0, 0, width, water);

  context.globalAlpha = Math.max(0, 1 - progress / 0.55);
  drawStars(now, height * 0.55);
  context.globalAlpha = 1;

  const halo = context.createRadialGradient(sunX, sunY, 0, sunX, sunY, u * 0.55);
  halo.addColorStop(0, `rgba(255,180,70,${0.9 * glow})`);
  halo.addColorStop(0.3, `rgba(255,80,40,${0.5 * glow})`);
  halo.addColorStop(1, "rgba(220,30,40,0)");
  context.fillStyle = halo;
  context.fillRect(0, 0, width, water);
  if (climb > 0) context.drawImage(sunImage.output, sunX - sunRadius, sunY - sunRadius, sunRadius * 2, sunRadius * 2);

  // 천천히 흐르는 구름 띠
  const cloud = between([66, 24, 60], [255, 150, 96], glow);
  for (let index = 0; index < 46; index += 1) {
    const x = ((hash(index, 61) * (width + 200) + elapsed * 0.006 * (0.5 + hash(index, 62))) % (width + 200)) - 100;
    const y = water - u * (0.3 + hash(index, 63) * 0.3);
    write("~-=~-".slice(0, 2 + (hash(index, 64) * 4 | 0)), x, y, `rgba(${cloud.map(Math.round)},${0.12 + 0.35 * glow})`, 13);
  }

  // 능선에 아침빛이 번진다.
  const tint = tinted.getContext("2d");
  tint.globalCompositeOperation = "copy";
  tint.drawImage(scenery, 0, 0);
  tint.globalCompositeOperation = "source-atop";
  tint.fillStyle = `rgba(${horizon.map(Math.round)},${0.3 * glow})`;
  tint.fillRect(0, 0, tinted.width, tinted.height);
  context.drawImage(tinted, 0, 0, width, height);

  // 호수에는 하늘색과 해의 윤슬이 비친다.
  const lake = context.createLinearGradient(0, water, 0, height);
  lake.addColorStop(0, rgb(horizon, 0.42));
  lake.addColorStop(1, rgb(top, 0.35));
  context.fillStyle = lake;
  context.fillRect(0, water, width, height - water);
  for (let y = water + 3, row = 0; y < height; y += 5, row += 1) {
    for (let x = (row % 2) * 4, column = 0; x < width; x += 9, column += 1) {
      const seed = hash(column, row);
      const wave = Math.sin(now / 430 + seed * 40 + row);
      if (seed >= 0.55 || wave <= -0.3) continue;
      context.fillStyle = `rgba(${middle.map(Math.round)},${0.25 + 0.3 * (wave + 1) / 2})`;
      context.fillRect(x + wave * 2, y, 3 + seed * 6, 1.5);
    }
  }
  if (climb > 0) {
    for (let index = 0; index < 150; index += 1) {
      const depth = hash(index, 71);
      const spread = sunRadius * (0.8 + depth * 1.8);
      const x = sunX + (hash(index, 72) - 0.5) * spread * 2 + Math.sin(now / 350 + index) * 4;
      context.fillStyle = `rgba(255,152,70,${Math.min(1, climb * 2) * (0.35 + 0.55 * (0.5 + 0.5 * Math.sin(now / 260 + index * 2.3)))})`;
      context.fillRect(x, water + 4 + depth * (height - water - 8), 4 + hash(index, 73) * 9, 1.5);
    }
  }

  shade();
  if (sunCycle) {
    writeClock(time, "현재 시각", 0, Math.max(14, Math.min(20, width / 24)));
    return;
  }
  if (since >= -COUNTDOWN && since < 0) {
    drawCountdown(since);
    // 어두워지는 화면 위로 큰 불꽃이 올라간다.
    if (since >= -FINALE_RISE * 1000) {
      prepareFinale();
      context.globalCompositeOperation = "lighter";
      drawRocket(bursts[0], since / 1000 * fireworkSpeed());
      context.globalCompositeOperation = "source-over";
    }
    return;
  }
  if (dawn >= -COUNTDOWN && dawn < 0) {
    drawCountdown(dawn);
    return;
  }
  // 해가 뜨기 전에는 지금 시각(한국)을 초까지 보여준다.
  if (dawn < 0) {
    const size = Math.max(14, Math.min(20, width / 24));
    writeTop("일출 예정 시간 07:47", 0, size);
    writeClock(time, sunOffset || sunLapse ? "그날 시각" : "현재 시각", size * 1.7, size);
  }
}

// 시각은 화면 가운데 두고, 작은 이름표를 그 왼쪽에 아랫줄을 맞춰 붙인다.
function writeClock(time, name, offset, size) {
  const now = seoulClock.format(time), label = size * 0.8;
  writeTop(now, offset, size * 2);
  const left = width / 2 - context.measureText(now).width / 2;  // 방금 쓴 시각의 글꼴로 잰다.
  context.shadowColor = "rgba(0,0,0,.8)";
  context.shadowBlur = 8;
  write(name, left - label * 0.7, height * 0.16 + offset + (size * 2 - label) * 0.8, "#fff", label, "right");
  context.shadowBlur = 0;
}

// ---------- 배경음악 조절 ---------- 소리는 wrapped-audio.js가 낸다.
const musicControl = byId("wrappedMusic");
const storyNav = card.querySelector(".story-nav");

function draw(now) {
  frame = requestAnimationFrame(draw);
  sceneStart ||= now;
  const elapsed = now - sceneStart;
  context.fillStyle = "#05060d";
  context.fillRect(0, 0, width, height);

  if (scene === "walk") drawWalk(elapsed, now);
  else if (scene === "zoom") drawZoom(elapsed, now);
  else if (scene === "leave") drawLeave(elapsed, now);
  else if (scene === "farewell") drawFarewell(elapsed);
  else if (scene === "sunrise") drawSunrise(elapsed, now);
  else drawFireworks(elapsed, now);
}

function setScene(next) {
  scene = next;
  sceneStart = 0;
  // 결산 카드의 곡은 카드가 고른다. 여기서는 불꽃놀이 곡을 틀거나 끈다.
  playTrack(next === "fireworks" ? "fireworks" : null);
  sunMusic = null;
  musicControl.hidden = next !== "fireworks" && next !== "sunrise";
  dialog.append(musicControl);
  card.hidden = true;
  endActions.hidden = true;
  finale = false;
  if (next === "fireworks" || next === "sunrise") {
    bursts = [];
    showClock = 0;
  }
}

// 연말결산과 해돋이는 같은 창을 쓴다.
function open(first, label, description) {
  if (!dialog.open) dialog.showModal();
  dialog.setAttribute("aria-label", label);
  canvas.setAttribute("aria-label", description);
  resize();
  setScene(first);
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(draw);
}

function start() {
  open("walk", "2026 Wrapped 연말결산", "수힛이 걸어가다 12월 31일임을 알고 휴대폰을 본 뒤 걸어가고, 산과 탑, 호수 위로 불꽃놀이가 터지는 아스키 아트");
  preloadStory();
  unlockAudio();
}

const REPLAY_LEAD = 20_000;
let sunOffset = 0;

// 빨리 감기: 일출 30분 전부터 카운트다운 직전까지를 LAPSE 동안 보여준다. 해가 같은 속도로 오르도록 높이에서 시각을 거꾸로 구한다.
const LAPSE = 20_000;
let sunLapse = 0;  // 빨리 감기를 시작한 순간

function sunTime() {
  if (!sunLapse) return Date.now() + sunOffset;
  const passed = Date.now() - sunLapse;
  if (passed >= LAPSE) return SUNRISE_AT - COUNTDOWN + passed - LAPSE;
  const countdownFrom = -COUNTDOWN / 1000;
  const lift = sunLift(countdownFrom) * passed / LAPSE;
  const next = SUN_PATH.findIndex(([, height]) => height > lift);
  const [a, low] = SUN_PATH[next - 1], [b, high] = SUN_PATH[next];
  return SUNRISE_AT + (a + (b - a) * (lift - low) / (high - low)) * 1000;
}

// 아카이브의 해돋이: 카운트다운 없이 지금 시각(서울)을 따라 해가 뜨고 진다.
let sunCycle = false;

// 서울의 그날 일출·일몰(0시부터 센 초). NOAA의 근사식으로 1~2분 안에서 맞는다.
function seoulSun(time) {
  const date = new Date(time + 9 * 3600_000);
  const day = Math.floor((date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400_000);
  const g = TAU / 365 * day, latitude = 37.5665 * TAU / 360, longitude = 126.978;
  const equation = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const tilt = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const angle = Math.acos(Math.cos(90.833 * TAU / 360) / (Math.cos(latitude) * Math.cos(tilt)) - Math.tan(latitude) * Math.tan(tilt)) * 360 / TAU;
  const at = (side) => (720 - 4 * (longitude + side * angle) - equation + 540) * 60;
  return [at(1), at(-1)];
}

// 해의 높이와 하늘 밝기. 지평선 앞뒤 30분 동안 밝아지거나 어두워지고, 낮에는 해가 조금 더 올라간다.
function daylight(time) {
  const [rise, set] = seoulSun(time);
  const now = (time / 1000 + 9 * 3600) % 86400, edge = DAWN_STARTS / 1000;
  const above = Math.min(now - rise, set - now);  // 음수면 밤
  if (above <= 0) return { lift: sunLift(above), progress: RISING * Math.max(0, 1 + above / edge) };
  return {
    lift: 0.3 + 0.15 * Math.sin(TAU / 4 * Math.min(1, above / ((set - rise) / 2))),
    progress: Math.min(1, RISING + (1 - RISING) * above / edge),
  };
}

// from을 주면 카운트다운 주소다. 그 순간의 20초 전부터(lapse면 빨리 감아서) 다시 보여준다.
function startSunrise(from, lapse = false) {
  const now = Date.now();
  sunLapse = lapse ? now : 0;
  sunCycle = !from;
  sunOffset = from ? from - REPLAY_LEAD - now : 0;
  open("sunrise", "2027 방구석 해돋이", "산과 탑, 호수 위로 해가 떠오르는 아스키 아트");
  unlockAudio();  // 누른 순간에 깨워 두어야 0시와 일출 때 음악이 나온다.
}

byId("archiveToggle").addEventListener("click", ({ currentTarget }) => {
  currentTarget.setAttribute("aria-expanded", String(currentTarget.getAttribute("aria-expanded") !== "true"));
});
byId("openWrapped").addEventListener("click", start);
byId("wrappedDone").addEventListener("click", () => {
  setScene("leave");
  unlockAudio();
});
byId("openSunrise").addEventListener("click", () => startSunrise());
byId("wrappedReplay").addEventListener("click", start);

dialog.querySelectorAll("[data-close-wrapped]").forEach((button) => button.addEventListener("click", () => {
  dialog.close();
}));
dialog.addEventListener("close", () => {
  cancelAnimationFrame(frame);
  playTrack(null);
});
addEventListener("resize", () => { if (dialog.open) resize(); });

// 카운트다운만 바로 보는 주소: ?countdown=midnight 또는 ?countdown=sunrise
const countdownAt = { midnight: MIDNIGHT, sunrise: SUNRISE_AT }[new URLSearchParams(location.search).get("countdown")];
if (countdownAt) {
  // 소리는 사용자가 한 번 눌러야 나오므로 시작 버튼을 먼저 보여준다.
  const gate = document.createElement("dialog");
  gate.className = "countdown-gate";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "▶ 카운트다운 시작";
  button.addEventListener("click", () => {
    gate.close();
    startSunrise(countdownAt, countdownAt === SUNRISE_AT);  // 일출은 해가 오르는 과정을 빨리 감아 보여준다.
  });
  gate.append(button);
  document.body.append(gate);
  gate.showModal();
}
