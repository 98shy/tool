const layer = document.querySelector(".category-cats");
const platforms = [...document.querySelectorAll(".category-card, .tool-video")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const catWidth = 96;
const walkSpeed = 32;
const minNapTime = 7000;
const maxNapTime = 14000;
const minSleepTime = 30000;
const maxSleepTime = 60000;
let route = [];
let animationFrame = 0;

const cats = [...layer.querySelectorAll("[data-cat]")].map((node) => {
  const base = `assets/cat-walk/${node.dataset.cat}`;
  return {
    node,
    images: {
      walk: `${base}.png?v=2`,
      doze: `${base}-sleep.png`,
      sleep: `${base}-deep-sleep.png`,
      jump: `${base}-jump.png`,
      still: `${base}-still.png`,
    },
  };
});

function pose(cat, action) {
  if (cat.node.dataset.action === action) return;
  cat.node.dataset.action = action;
  cat.node.style.backgroundImage = `url("${cat.images[action]}")`;
}

function place(cat, x, y) {
  cat.x = x;
  cat.y = y;
  cat.node.style.transform = `translate3d(${x - catWidth / 2}px, ${y - 75.5}px, 0) scaleX(${cat.facing})`;
}

function move(cat, action, x, y, duration, after, now) {
  if (Math.abs(x - cat.x) > 1) cat.facing = Math.sign(x - cat.x);
  pose(cat, action);
  cat.motion = { action, x, y, duration, after, fromX: cat.x, fromY: cat.y, start: now };
}

function walk(cat, x, after, now) {
  move(cat, "walk", x, cat.y, Math.max(150, Math.abs(x - cat.x) / walkSpeed * 1000), after, now);
}

function walkToEdge(cat, now) {
  const stop = route[cat.stop];
  walk(cat, cat.direction > 0 ? stop.right : stop.left, "cross", now);
}

function arrive(cat, now) {
  const stop = route[cat.stop];
  const canTurn = cat.mayTurnEarly && cat.crossingsSinceTurn >= 2 &&
    cat.stop > 0 && cat.stop < route.length - 1;
  const turnsHere = canTurn && Math.random() < .45;
  if (turnsHere) {
    cat.mayTurnEarly = false;
    cat.direction *= -1;
    cat.crossingsSinceTurn = 0;
  }

  const napsHere = cat.visits++ % 2 === 0;
  if (napsHere || turnsHere) {
    walk(cat, (stop.left + stop.right) / 2, napsHere ? "nap" : "walk", now);
  } else {
    walkToEdge(cat, now);
  }
}

function cross(cat, now) {
  const next = route[cat.stop + cat.direction];
  if (!next) {
    // After an early turn, reach the opposite end before taking another detour.
    if (cat.stop !== cat.lastEndpoint) {
      cat.lastEndpoint = cat.stop;
      cat.mayTurnEarly = true;
    }
    cat.direction *= -1;
    cat.crossingsSinceTurn = 0;
    walkToEdge(cat, now);
    return;
  }
  cat.stop += cat.direction;
  cat.crossingsSinceTurn++;
  const x = cat.direction > 0 ? next.left : next.right;
  const distance = Math.hypot(x - cat.x, next.y - cat.y);
  const duration = Math.min(1250, Math.max(650, distance * 5));
  move(cat, "jump", x, next.y, duration, "arrive", now);
  cat.motion.lift = Math.min(58, 12 + distance * .2);
}

function advance(now) {
  for (const cat of cats) {
    const { action, start, duration, fromX, fromY, x, y, lift, after } = cat.motion;
    const progress = Math.min(1, (now - start) / duration);
    const arc = action === "jump" ? 4 * lift * progress * (1 - progress) : 0;
    if (action === "jump") {
      cat.node.style.setProperty("--jump-frame", `${Math.min(3, Math.floor(progress * 4)) / 3 * 100}%`);
    }
    place(cat, fromX + (x - fromX) * progress, fromY + (y - fromY) * progress - arc);
    if (progress < 1) continue;
    if (after === "nap") {
      const napTime = minNapTime + Math.random() * (maxNapTime - minNapTime);
      move(cat, "doze", x, y, napTime, "finish-dozing", now);
    } else if (after === "finish-dozing" && Math.random() < .5) {
      const sleepTime = minSleepTime + Math.random() * (maxSleepTime - minSleepTime);
      move(cat, "sleep", x, y, sleepTime, "walk", now);
    } else if (after === "walk" || after === "finish-dozing") walkToEdge(cat, now);
    else if (after === "arrive") arrive(cat, now);
    else cross(cat, now);
  }
  animationFrame = requestAnimationFrame(advance);
}

function updateRoute() {
  const origin = layer.getBoundingClientRect();
  const nextRoute = platforms.flatMap((platform) => {
    const rect = platform.getBoundingClientRect();
    if (!rect.width) return [];
    const inset = Math.min(rect.width / 2, catWidth / 2 + 7);
    return [{ platform, left: rect.left - origin.left + inset, right: rect.right - origin.left - inset, y: rect.top - origin.top }];
  }).sort((a, b) => a.y - b.y || a.left - b.left);

  if (nextRoute.length === route.length && nextRoute.every((stop, index) => {
    const old = route[index];
    return stop.platform === old.platform && stop.left === old.left && stop.right === old.right && stop.y === old.y;
  }) && cats.every((cat) => (cat.node.dataset.action === "still") === reducedMotion.matches)) return;

  cancelAnimationFrame(animationFrame);
  if (!nextRoute.length) return;
  const previousRoute = route;
  route = nextRoute;
  const now = performance.now();
  for (const [index, cat] of cats.entries()) {
    const rest = cat.motion?.action === "doze" || cat.motion?.action === "sleep" ? cat.motion : null;
    const previousPlatform = previousRoute[cat.stop]?.platform;
    const restStop = rest ? route.findIndex((stop) => stop.platform === previousPlatform) : -1;
    cat.stop = restStop >= 0 ? restStop : Math.round(index * (route.length - 1) / (cats.length - 1));
    if (cat.stop === 0) cat.direction = 1;
    else if (cat.stop === route.length - 1) cat.direction = -1;
    else cat.direction = Math.random() < .5 ? -1 : 1;
    cat.facing = cat.direction;
    cat.visits = 0;
    cat.lastEndpoint = cat.stop;
    cat.mayTurnEarly = true;
    cat.crossingsSinceTurn = 0;
    const stop = route[cat.stop];
    const center = (stop.left + stop.right) / 2;
    if (reducedMotion.matches) {
      cat.motion = null;
      pose(cat, "still");
      place(cat, center, stop.y);
    } else if (rest) {
      place(cat, center, stop.y);
      move(cat, rest.action, center, stop.y, rest.duration, rest.after, rest.start);
    } else {
      place(cat, cat.direction > 0 ? stop.left : stop.right, stop.y);
      arrive(cat, now);
    }
  }
  if (!reducedMotion.matches) animationFrame = requestAnimationFrame(advance);
}

function prepareSprites() {
  if (!reducedMotion.matches) {
    for (const cat of cats) {
      for (const action of ["doze", "sleep", "jump"]) {
        const image = new Image();
        image.src = cat.images[action];
      }
    }
  }
  updateRoute();
}

layer.hidden = false;
prepareSprites();
const layoutObserver = new ResizeObserver(updateRoute);
for (const platform of platforms) layoutObserver.observe(platform);
layoutObserver.observe(document.querySelector(".category-home__shell"));
window.addEventListener("resize", updateRoute);
reducedMotion.addEventListener("change", prepareSprites);
