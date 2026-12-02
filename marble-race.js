export const TRACK_WIDTH = 440;
export const FINISH_APPROACH_Y = 2176;
export const FINISH_GATE_Y = 2358;
export const FINISH_LEFT = 196;
export const FINISH_RIGHT = TRACK_WIDTH - FINISH_LEFT;
export const FINISH_LINE = 2488;
// Each row defines the left and right edges at a given height on the course.
export const COURSE_EDGES = [
  [0, 0, TRACK_WIDTH],
  [510, 0, TRACK_WIDTH],
  [660, 12, 272],
  [1110, 178, 438],
  [1230, 148, TRACK_WIDTH],
  [1510, 0, TRACK_WIDTH],
  [FINISH_APPROACH_Y, 0, TRACK_WIDTH],
  [FINISH_GATE_Y, FINISH_LEFT, FINISH_RIGHT],
  [FINISH_LINE + 100, FINISH_LEFT, FINISH_RIGHT],
];
export const MAX_RACE_BALLS = 240;
export const BARRIER_WIDTH = 8;
export const GATE_BAR_WIDTH = 10;
const COLLISION_SECONDS = 40;
export const RACE_SETTLE_TIME = COLLISION_SECONDS + 12;
const OBSTACLE_SPEED = .68;
const SWING_RATE = 1.8 * OBSTACLE_SPEED;
const rails = [
  [-24, 148, 154, 224], [464, 169, 306, 235],
  [167, 322, 223, 263], [223, 263, 287, 326],
  [-24, 368, 152, 436], [464, 390, 300, 453],
  [94, 534, 162, 578], [259, 537, 202, 566],
  [113, 697, 148, 736], [245, 768, 215, 804],
  [160, 861, 197, 906], [324, 947, 287, 983],
  [222, 1039, 252, 1081], [370, 1107, 338, 1149],
  [207, 1221, 249, 1264], [465, 1224, 363, 1298],
  [156, 1331, 205, 1378], [326, 1397, 279, 1441],
  [178, 1518, 260, 1574, .2, 3.3],
  [-24, 1618, 145, 1715], [464, 1648, 294, 1739],
  [69, 1770, 113, 1813], [222, 1758, 195, 1797], [348, 1775, 380, 1816],
  [130, 1856, 169, 1892], [267, 1855, 301, 1901],
  [48, 1955, 92, 1998], [202, 1961, 239, 2008], [380, 1951, 343, 1992],
  [115, 2081, 161, 2128], [320, 2078, 278, 2125],
];
const staggeredRamps = [
  [-22, 443, 68, 488], [113, 487, 147, 462], [204, 470, 242, 497],
  [288, 490, 326, 462], [415, 470, 376, 496],
  [41, 1556, 84, 1586], [124, 1596, 155, 1572],
  [283, 1591, 321, 1566], [413, 1547, 371, 1577],
];
const rotors = [
  [97, 344, 38, 1.5, .3], [338, 352, 36, -1.4, 1.1],
  [216, 1658, 38, 1.5, 0],
];
const courseRails = [...rails, ...staggeredRamps];
const finishRails = [
  [0, FINISH_APPROACH_Y, FINISH_LEFT, FINISH_GATE_Y],
  [TRACK_WIDTH, FINISH_APPROACH_Y, FINISH_RIGHT, FINISH_GATE_Y],
  [FINISH_LEFT, FINISH_GATE_Y, FINISH_LEFT, FINISH_LINE + 58],
  [FINISH_RIGHT, FINISH_GATE_Y, FINISH_RIGHT, FINISH_LINE + 58],
];
const RADIUS = 11;
const STEP = 1 / 100;

export function randomIndex(total) {
  const range = 2 ** 53;
  const limit = range - range % total;
  const words = new Uint32Array(2);
  let value;
  do {
    crypto.getRandomValues(words);
    value = (words[0] >>> 11) * 2 ** 32 + words[1];
  } while (value >= limit);
  return value % total;
}

export function pickMarbles(entries, total) {
  // Sample individual tickets without replacement, even for very large weights.
  const chosen = new Set();
  for (let end = total - Math.min(total, MAX_RACE_BALLS); end < total; end++) {
    const ticket = randomIndex(end + 1);
    chosen.add(chosen.has(ticket) ? end : ticket);
  }
  let group = 0;
  let end = entries[0].count;
  const names = [...chosen].sort((a, b) => a - b).map((ticket) => {
    while (ticket >= end) end += entries[++group].count;
    return entries[group].name;
  });
  for (let i = names.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [names[i], names[j]] = [names[j], names[i]];
  }
  return names;
}

export function makeRace(names) {
  const hues = new Map();
  const balls = names.map((name, index) => {
    if (!hues.has(name)) hues.set(name, (32 + hues.size * 137.5) % 360);
    return {
      name, hue: hues.get(name), x: 46 + (index % 10) * 38,
      y: 44 - Math.floor(index / 10) * 4, vx: (Math.random() - .5) * 76, vy: 0,
      launch: Math.floor(index / 10) * .13, rank: 0,
    };
  });
  return { balls, barriers: barrierPositions(0), finishers: [], elapsed: 0, remainder: 0, camera: 0 };
}

function segment(x1, y1, x2, y2, angularVelocity, kind) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return {
    x1, y1, x2, y2, dx, dy, angularVelocity, kind,
    centerX: (x1 + x2) / 2, centerY: (y1 + y2) / 2,
    minY: Math.min(y1, y2), maxY: Math.max(y1, y2),
    minX: Math.min(x1, x2), maxX: Math.max(x1, x2),
    lengthSquared: dx * dx + dy * dy,
  };
}

function barrierPositions(elapsed) {
  const barriers = courseRails.map(([x1, y1, x2, y2, swing = 0, phase = 0]) => {
    if (!swing) return segment(x1, y1, x2, y2, 0, "rail");
    const centerX = (x1 + x2) / 2;
    const centerY = (y1 + y2) / 2;
    const time = elapsed * SWING_RATE + phase;
    const angle = Math.sin(time) * swing;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dx = x1 - centerX;
    const dy = y1 - centerY;
    const x = centerX + dx * cos - dy * sin;
    const y = centerY + dx * sin + dy * cos;
    return segment(x, y, 2 * centerX - x, 2 * centerY - y, Math.cos(time) * swing * SWING_RATE, "swing");
  });
  for (const [x, y, reach, baseSpeed, phase] of rotors) {
    const speed = baseSpeed * OBSTACLE_SPEED;
    const angle = elapsed * speed + phase;
    const dx = Math.cos(angle) * reach;
    const dy = Math.sin(angle) * reach;
    barriers.push(
      segment(x - dx, y - dy, x + dx, y + dy, speed, "rotor"),
      segment(x + dy, y - dx, x - dy, y + dx, speed, "rotor"),
    );
  }
  const gateSpeed = -1.25 * OBSTACLE_SPEED;
  const gateAngle = elapsed * gateSpeed + .12;
  const gateReach = 105;
  const gateCenterX = FINISH_LEFT - 58;
  const gateDX = Math.cos(gateAngle) * gateReach;
  const gateDY = Math.sin(gateAngle) * gateReach;
  barriers.push(segment(
    gateCenterX - gateDX, FINISH_GATE_Y - gateDY,
    gateCenterX + gateDX, FINISH_GATE_Y + gateDY,
    gateSpeed, "gate",
  ));
  for (const [x1, y1, x2, y2] of finishRails) {
    barriers.push(segment(x1, y1, x2, y2, 0, "finish"));
  }
  return barriers;
}

function hitBarrier(ball, barrier) {
  const reach = RADIUS + (barrier.kind === "gate" ? GATE_BAR_WIDTH : BARRIER_WIDTH) / 2;
  if (ball.y < barrier.minY - reach || ball.y > barrier.maxY + reach ||
      ball.x < barrier.minX - reach || ball.x > barrier.maxX + reach) return;

  // Find the closest point on the segment, including its two tips.
  const fraction = ((ball.x - barrier.x1) * barrier.dx + (ball.y - barrier.y1) * barrier.dy) / barrier.lengthSquared;
  const along = Math.max(0, Math.min(1, fraction));
  const x = barrier.x1 + along * barrier.dx;
  const y = barrier.y1 + along * barrier.dy;
  const dx = ball.x - x;
  const dy = ball.y - y;
  const distance = Math.hypot(dx, dy);
  if (distance >= reach) return;

  const length = Math.sqrt(barrier.lengthSquared);
  let nx = distance ? dx / distance : -barrier.dy / length;
  let ny = distance ? dy / distance : barrier.dx / length;
  const relativeVX = ball.vx + (y - barrier.centerY) * barrier.angularVelocity;
  const relativeVY = ball.vy - (x - barrier.centerX) * barrier.angularVelocity;
  if (!distance && relativeVX * nx + relativeVY * ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const inward = relativeVX * nx + relativeVY * ny;
  ball.x += (reach - distance) * nx;
  ball.y += (reach - distance) * ny;
  if (inward < 0) {
    const bounce = barrier.kind === "rotor" || barrier.kind === "gate" ? 1.66 : 1.46;
    ball.vx -= inward * bounce * nx;
    ball.vy -= inward * bounce * ny;
  }
}

function hitBall(ball, other) {
  const dx = ball.x - other.x;
  const dy = ball.y - other.y;
  const reach = RADIUS * 2;
  const squared = dx * dx + dy * dy;
  if (squared >= reach * reach) return;
  const distance = Math.sqrt(squared);
  const nx = distance ? dx / distance : 1;
  const ny = distance ? dy / distance : 0;
  const push = (reach - distance) / 2;
  ball.x += nx * push;
  other.x -= nx * push;
  ball.y += ny * push;
  other.y -= ny * push;
  const toward = (ball.vx - other.vx) * nx + (ball.vy - other.vy) * ny;
  if (toward < 0) {
    const impulse = toward * .64;
    ball.vx -= impulse * nx;
    other.vx += impulse * nx;
    ball.vy -= impulse * ny;
    other.vy += impulse * ny;
  }
}

function stepRace(race) {
  race.elapsed += STEP;
  const { elapsed, balls } = race;
  race.barriers = barrierPositions(elapsed);
  const withCollisions = elapsed < COLLISION_SECONDS;
  const buckets = new Map();
  const arrivals = [];
  for (const ball of balls) {
    if (ball.rank || elapsed < ball.launch) continue;
    ball.previousY = ball.y;
    ball.vy = Math.min(580, ball.vy + 440 * STEP);
    if (!withCollisions) ball.vy = Math.max(ball.vy, 240);
    ball.vx *= .996;
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    for (const barrier of race.barriers) {
      if (withCollisions || barrier.kind === "finish") hitBarrier(ball, barrier);
    }
    if (withCollisions) {
      const column = Math.floor(ball.x / 24);
      const row = Math.floor(ball.y / 24);
      for (let y = row - 1; y <= row + 1; y++) {
        for (let x = column - 1; x <= column + 1; x++) {
          for (const other of buckets.get(y * 32 + x) ?? []) hitBall(ball, other);
        }
      }
      const key = row * 32 + column;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(ball);
    }
  }
  for (const ball of balls) {
    if (ball.rank || elapsed < ball.launch) continue;
    const edgeIndex = COURSE_EDGES.findIndex(([y], index) => index > 0 && y >= ball.y);
    const [top, topLeft, topRight] = COURSE_EDGES[edgeIndex - 1];
    const [bottom, bottomLeft, bottomRight] = COURSE_EDGES[edgeIndex];
    const fraction = Math.max(0, (ball.y - top) / (bottom - top));
    const finishPadding = BARRIER_WIDTH / 2 * Math.max(0, Math.min(1,
      (ball.y - FINISH_APPROACH_Y) / (FINISH_GATE_Y - FINISH_APPROACH_Y)));
    const left = topLeft + (bottomLeft - topLeft) * fraction + RADIUS + finishPadding;
    const right = topRight + (bottomRight - topRight) * fraction - RADIUS - finishPadding;
    if (ball.x < left || ball.x > right) {
      ball.vx = ball.x < left ? Math.abs(ball.vx) * .7 : -Math.abs(ball.vx) * .7;
      ball.x = Math.max(left, Math.min(right, ball.x));
    }
    if (ball.y < RADIUS) {
      ball.y = RADIUS;
      ball.vy = Math.abs(ball.vy) * .4;
    }
    if (ball.y >= FINISH_LINE) {
      arrivals.push({ ball, fraction: (FINISH_LINE - ball.previousY) / Math.max(1, ball.y - ball.previousY) });
    }
  }
  for (const { ball } of arrivals.sort((a, b) => a.fraction - b.fraction)) {
    ball.rank = race.finishers.length + 1;
    race.finishers.push(ball);
  }
}

// Check the playback rate before each physics step so fast playback can't skip the finish approach.
export function advanceRace(race, seconds, getRate = () => 1) {
  race.remainder += seconds;
  while (race.finishers.length < race.balls.length) {
    const duration = STEP / getRate();
    if (race.remainder < duration) break;
    stepRace(race);
    race.remainder -= duration;
  }
}
