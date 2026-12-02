export const TRACK_WIDTH = 440;
export const FINISH_APPROACH_Y = 1746;
export const FINISH_GATE_Y = 1928;
export const FINISH_LEFT = 196;
export const FINISH_RIGHT = TRACK_WIDTH - FINISH_LEFT;
export const FINISH_LINE = 1998;
export const MAX_RACE_BALLS = 240;
export const BARRIER_WIDTH = 8;
const SWING_RATE = 1.8;
const rails = [
  [-24, 148, 154, 224], [464, 169, 306, 235],
  [167, 322, 223, 263], [223, 263, 287, 326],
  [-24, 368, 152, 436], [464, 390, 300, 453],
  [105, 514, 174, 581], [174, 581, 130, 667],
  [335, 519, 270, 588], [270, 588, 311, 670],
  [155, 707, 254, 769, .2, 0], [373, 720, 301, 769, .16, 2],
  [-24, 830, 154, 896], [464, 844, 298, 907],
  [197, 923, 267, 1003], [267, 1003, 202, 1077],
  [41, 1018, 124, 1078, .18, 2.3], [388, 1042, 311, 1096, .18, .8],
  [-24, 1164, 208, 1245], [464, 1224, 263, 1306],
  [86, 1340, 169, 1415], [169, 1415, 115, 1490],
  [351, 1358, 280, 1420], [280, 1420, 326, 1500],
  [178, 1518, 260, 1574, .2, 3.3],
  [-24, 1618, 145, 1715], [464, 1648, 294, 1739],
];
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

function barrierPositions(elapsed) {
  return [...rails, ...finishRails].map(([x1, y1, x2, y2, swing = 0, phase = 0], index) => {
    const centerX = (x1 + x2) / 2;
    const centerY = (y1 + y2) / 2;
    let angularVelocity = 0;
    if (swing) {
      const time = elapsed * SWING_RATE + phase;
      const angle = Math.sin(time) * swing;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const dx = x1 - centerX;
      const dy = y1 - centerY;
      x1 = centerX + dx * cos - dy * sin;
      y1 = centerY + dx * sin + dy * cos;
      x2 = 2 * centerX - x1;
      y2 = 2 * centerY - y1;
      angularVelocity = Math.cos(time) * swing * SWING_RATE;
    }
    const dx = x2 - x1;
    const dy = y2 - y1;
    return {
      x1, y1, x2, y2, dx, dy, centerX, centerY, angularVelocity, moving: !!swing, finish: index >= rails.length,
      minY: Math.min(y1, y2), maxY: Math.max(y1, y2),
      minX: Math.min(x1, x2), maxX: Math.max(x1, x2),
      lengthSquared: dx * dx + dy * dy,
    };
  });
}

function hitBarrier(ball, barrier) {
  const reach = RADIUS + BARRIER_WIDTH / 2;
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
    ball.vx -= inward * 1.46 * nx;
    ball.vy -= inward * 1.46 * ny;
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
  const withCollisions = elapsed < 26;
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
      if (withCollisions || barrier.finish) hitBarrier(ball, barrier);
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
    const funnel = Math.max(0, Math.min(1, (ball.y - FINISH_APPROACH_Y) / (FINISH_GATE_Y - FINISH_APPROACH_Y)));
    const left = RADIUS + (FINISH_LEFT + BARRIER_WIDTH / 2) * funnel;
    const right = TRACK_WIDTH - left;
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

export function advanceRace(race, seconds) {
  race.remainder += seconds;
  while (race.remainder >= STEP && race.finishers.length < race.balls.length) {
    stepRace(race);
    race.remainder -= STEP;
  }
}
