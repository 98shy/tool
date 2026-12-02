export const TRACK_WIDTH = 440;
export const FINISH_LINE = 1920;
export const MAX_RACE_BALLS = 240;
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
  const pegs = Array.from({ length: 13 }, (_, row) => {
    const y = 165 + row * 124;
    const columns = row % 2 ? 5 : 6;
    return Array.from({ length: columns }, (_, column) => ({
      x: TRACK_WIDTH * (column + 1) / (columns + 1), y,
      radius: row % 3 === 1 ? 14 : 8, drift: row % 3 === 1 ? 32 : 0,
      phase: row * 1.4 + column * 1.7,
    }));
  }).flat();
  return { balls, pegs, finishers: [], elapsed: 0, remainder: 0, camera: 0 };
}

export function pegX(peg, elapsed) {
  return peg.x + Math.sin(elapsed * 2 + peg.phase) * peg.drift;
}

function hitPeg(ball, peg, elapsed) {
  const dx = ball.x - pegX(peg, elapsed);
  const dy = ball.y - peg.y;
  const reach = RADIUS + peg.radius;
  const distance = Math.hypot(dx, dy);
  if (distance >= reach) return;
  const nx = distance ? dx / distance : 1;
  const ny = distance ? dy / distance : 0;
  ball.x += (reach - distance) * nx;
  ball.y += (reach - distance) * ny;
  const pegVX = Math.cos(elapsed * 2 + peg.phase) * peg.drift * 2;
  const toward = (ball.vx - pegVX) * nx + ball.vy * ny;
  if (toward < 0) {
    ball.vx -= toward * 1.64 * nx;
    ball.vy -= toward * 1.46 * ny;
    if (Math.abs(ball.vx) < 11) ball.vx += nx < 0 ? -26 : 26;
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
  const { elapsed, balls, pegs } = race;
  const withCollisions = elapsed < 22;
  const buckets = new Map();
  const arrivals = [];
  for (const ball of balls) {
    if (ball.rank || elapsed < ball.launch) continue;
    const previousY = ball.y;
    ball.vy = Math.min(580, ball.vy + 440 * STEP);
    if (!withCollisions) ball.vy = Math.max(ball.vy, 240);
    ball.vx *= .996;
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    if (withCollisions) {
      for (const peg of pegs) {
        if (Math.abs(ball.y - peg.y) <= RADIUS + peg.radius) hitPeg(ball, peg, elapsed);
      }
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
    if (ball.x < RADIUS || ball.x > TRACK_WIDTH - RADIUS) {
      ball.vx = ball.x < RADIUS ? Math.abs(ball.vx) * .7 : -Math.abs(ball.vx) * .7;
      ball.x = Math.max(RADIUS, Math.min(TRACK_WIDTH - RADIUS, ball.x));
    }
    if (ball.y < RADIUS) {
      ball.y = RADIUS;
      ball.vy = Math.abs(ball.vy) * .4;
    }
    if (ball.y >= FINISH_LINE) {
      arrivals.push({ ball, fraction: (FINISH_LINE - previousY) / Math.max(1, ball.y - previousY) });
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
