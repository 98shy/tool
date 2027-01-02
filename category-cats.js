const layer = document.querySelector(".category-cats");
const landTitle = document.querySelector("[data-cat-title]");
const landToolbar = document.querySelector("[data-cat-toolbar]");
const recordPlatform = document.querySelector("[data-cat-record]");
const recordReturn = !landTitle && recordPlatform?.parentElement.querySelector(".main-return :is(a, button)");
const roamingPlatform = landToolbar ?? recordPlatform;
const yearTabs = document.querySelector(".history-year");  // 전적 페이지: 고양이는 이 탭과 첫 버튼 사이에서만 논다.
const isMixerRoute = recordPlatform?.hasAttribute("data-cat-mixer");
const platforms = landTitle
  ? [landTitle, landToolbar, recordPlatform]
  : recordPlatform ? [recordPlatform] : [...document.querySelectorAll(".category-card")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const catWidth = Number.parseFloat(getComputedStyle(layer).getPropertyValue("--cat-width"));
const catBaseline = catWidth * (75.5 / 96);
const restPositions = [0, .25, .5, .75, 1];
const walkSpeed = roamingPlatform ? 23 : 32;
const minNapTime = 7000;
const maxNapTime = 14000;
const minSleepTime = roamingPlatform ? 180000 : 45000;
const maxSleepTime = roamingPlatform ? 300000 : 90000;
const petFrameTime = 250;
const petDuration = 4 * petFrameTime;
let route = [];
let animationFrame = 0;

const cats = [...layer.querySelectorAll("[data-cat]")].map((node) => {
  const base = `assets/cat-walk/${node.dataset.cat}`;
  return {
    node,
    lastRest: new Map(),
    restSpot: null,
    images: {
      walk: `${base}.png?v=2`,
      doze: `${base}-sleep.png`,
      sleep: `${base}-deep-sleep.png`,
      jump: `${base}-jump.png`,
      pet: `${base}-pet.png`,
      sit: `${base}-pet.png`,
      still: `${base}-still.png`,
    },
  };
});

function pose(cat, action) {
  if (cat.node.dataset.action === action) return;
  cat.node.dataset.action = action;
  cat.node.disabled = action === "sleep";
  if (action !== "transfer") cat.node.style.backgroundImage = `url("${cat.images[action]}")`;
}

function setSpriteFrame(cat, frame) {
  cat.node.style.setProperty("--sprite-frame", `${Math.min(3, Math.max(0, frame)) / 3 * 100}%`);
}

function petCat(cat) {
  if (cat.node.disabled) return;
  const now = performance.now();
  const pausedAt = cat.pet?.pausedAt ?? now;
  clearTimeout(cat.pet?.timer);
  cat.pet = { start: now, pausedAt };
  pose(cat, "pet");
  setSpriteFrame(cat, reducedMotion.matches ? 3 : 0);
  if (reducedMotion.matches) {
    cat.pet.timer = setTimeout(() => endPet(cat, performance.now()), petDuration);
  }
}

function endPet(cat, now) {
  if (!cat.pet) return;
  clearTimeout(cat.pet.timer);
  if (cat.motion) cat.motion.start += now - cat.pet.pausedAt;
  cat.pet = null;
  pose(cat, cat.motion?.action ?? "still");
}

function place(cat, x, y) {
  cat.x = x;
  cat.y = y;
  cat.node.style.transform = `translate3d(${x - catWidth / 2}px, ${y - catBaseline}px, 0) scaleX(${cat.facing})`;
}

function move(cat, action, x, y, duration, after, now) {
  if (Math.abs(x - cat.x) > 1) cat.facing = Math.sign(x - cat.x);
  pose(cat, action);
  if (action === "jump") setSpriteFrame(cat, 0);
  cat.motion = { action, x, y, duration, after, fromX: cat.x, fromY: cat.y, start: now };
}

function walk(cat, x, after, now) {
  move(cat, "walk", x, cat.y, Math.max(150, Math.abs(x - cat.x) / walkSpeed * 1000), after, now);
}

function reserveRestSpot(cat, stop, preferred) {
  const others = cats.filter((other) => other !== cat && other.restSpot?.platform === stop.platform);
  const available = restPositions.map((position) => ({
    platform: stop.platform,
    position,
    x: stop.left + (stop.right - stop.left) * position,
  })).filter((spot) => others.every((other) => Math.abs(other.restSpot.x - spot.x) >= catWidth));
  if (!available.length) return null;

  if (preferred !== undefined) {
    available.sort((a, b) => Math.abs(a.position - preferred) - Math.abs(b.position - preferred));
    cat.restSpot = available[0];
  } else {
    const previous = cat.lastRest.get(stop.platform);
    const newSpots = available.filter((spot) => previous === undefined ||
      Math.abs(spot.position - previous) * (stop.right - stop.left) >= 1);
    if (!newSpots.length) return null;
    cat.restSpot = newSpots[Math.floor(Math.random() * newSpots.length)];
  }
  return cat.restSpot;
}

function walkToEdge(cat, now) {
  cat.restSpot = null;
  const stop = route[cat.stop];
  const walksRight = landTitle ? !!route[cat.stop + cat.direction] : cat.direction > 0;
  walk(cat, walksRight ? stop.right : stop.left, "cross", now);
}

function roamAboveRecord(cat, now) {
  const stop = route[cat.stop];
  cat.restSpot = null;
  if (landTitle && route.length > 1 && cat.searchWalks-- === 0) {
    cat.direction = -1;
    walkToEdge(cat, now);
    return;
  }

  const choice = Math.random();
  const nap = choice < .65 ? reserveRestSpot(cat, stop) : null;
  if (nap) {
    walk(cat, nap.x, "nap", now);
    return;
  }

  const waypoints = restPositions.map((point) => stop.left + (stop.right - stop.left) * point)
    .filter((x) => Math.abs(x - cat.x) >= 28);
  const direction = Math.random() < .55 ? -cat.facing : cat.facing;
  const ahead = waypoints.filter((x) => Math.sign(x - cat.x) === direction);
  const options = ahead.length ? ahead : waypoints;
  const x = options[Math.floor(Math.random() * options.length)] ?? (stop.left + stop.right) / 2;
  if (isMixerRoute && Math.abs(x - cat.x) >= 80 && Math.random() < .65) {
    const midpoint = cat.x + (x - cat.x) * (.2 + Math.random() * .3);
    walk(cat, midpoint, Math.random() < .5 ? "pause" : "turn", now);
    return;
  }
  walk(cat, x, choice < .85 ? "pause" : "walk", now);
}

function arrive(cat, now) {
  const stop = route[cat.stop];
  if (stop.platform === roamingPlatform || (landTitle && route.length === 1)) {
    if (landTitle) cat.searchWalks = 3 + Math.floor(Math.random() * 3);
    roamAboveRecord(cat, now);
    return;
  }
  if (landTitle) {
    walkToEdge(cat, now);
    return;
  }

  const canTurn = cat.mayTurnEarly && cat.crossingsSinceTurn >= 2 &&
    cat.stop > 0 && cat.stop < route.length - 1;
  const turnsHere = canTurn && Math.random() < .45;
  if (turnsHere) {
    cat.mayTurnEarly = false;
    cat.direction *= -1;
    cat.crossingsSinceTurn = 0;
  }

  const choice = Math.random();
  const rest = choice < .25 ? "nap" : choice < .45 ? "pause" : null;
  const spot = rest ? reserveRestSpot(cat, stop) : null;
  if (spot) {
    walk(cat, spot.x, rest, now);
  } else if (turnsHere) {
    walk(cat, (stop.left + stop.right) / 2, "walk", now);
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
  const x = landTitle || cat.direction < 0 ? next.right : next.left;
  const distance = Math.hypot(x - cat.x, next.y - cat.y);
  const lift = Math.min(58, 12 + distance * .2);
  if (landTitle && (!next.hasJumpGap || jumpCrossesTitle(cat.x, cat.y, x, next.y, lift))) {
    // The title and record stack at narrow widths, so there is no side gap to jump across.
    move(cat, "transfer", x, next.y, 180, "arrive", now);
    return;
  }
  const duration = Math.min(1250, Math.max(650, distance * 5)) * (landTitle ? 1.25 : 1);
  move(cat, "jump", x, next.y, duration, "arrive", now);
  cat.motion.lift = lift;
}

function advance(now) {
  for (const cat of cats) {
    if (cat.pet) {
      const elapsed = now - cat.pet.start;
      if (elapsed < petDuration) {
        setSpriteFrame(cat, Math.floor(elapsed / petFrameTime));
        continue;
      }
      endPet(cat, now);
    }
    const { action, start, duration, fromX, fromY, x, y, lift, after } = cat.motion;
    const progress = Math.min(1, (now - start) / duration);
    const arc = action === "jump" ? 4 * lift * progress * (1 - progress) : 0;
    if (action === "jump") {
      setSpriteFrame(cat, Math.floor(progress * 4));
    }
    place(cat, fromX + (x - fromX) * progress, fromY + (y - fromY) * progress - arc);
    if (progress < 1) continue;
    if (after === "nap") {
      cat.lastRest.set(cat.restSpot.platform, cat.restSpot.position);
      const napTime = minNapTime + Math.random() * (maxNapTime - minNapTime);
      move(cat, "doze", x, y, napTime, "sleep", now);
    } else if (after === "sleep") {
      const sleepTime = minSleepTime + Math.random() * (maxSleepTime - minSleepTime);
      move(cat, "sleep", x, y, sleepTime, "walk", now);
    } else if (after === "pause") {
      if (cat.restSpot) cat.lastRest.set(cat.restSpot.platform, cat.restSpot.position);
      move(cat, "sit", x, y, 1500 + Math.random() * 2500, "walk", now);
    } else if (after === "turn") {
      walk(cat, fromX, "walk", now);
    } else if (after === "walk") {
      if (route[cat.stop].platform === roamingPlatform || (landTitle && route.length === 1)) roamAboveRecord(cat, now);
      else walkToEdge(cat, now);
    } else if (after === "arrive") arrive(cat, now);
    else cross(cat, now);
  }
  animationFrame = requestAnimationFrame(advance);
}

function landRoute(origin) {
  const title = landTitle.getBoundingClientRect();
  const record = recordPlatform.getBoundingClientRect();
  const toolbar = landToolbar.getBoundingClientRect();
  const halfCat = catWidth / 2;
  const hasJumpGap = record.left >= title.right + 8;
  // The usable part of the PNG starts after the R and ends before the paw.
  const titleLeft = title.left + title.width * .105;
  const titleRight = title.left + title.width * .927;
  const searchRight = hasJumpGap ? record.left : toolbar.right;
  const toolbarY = landToolbar.parentElement.getBoundingClientRect().top - origin.top;
  // 검색창 위를 걷는 고양이의 머리가 타이틀 높이까지 닿으면 타이틀 오른쪽에서만 움직인다.
  const underTitle = toolbarY - catBaseline < title.bottom - origin.top;
  const toolbarLeft = Math.max(toolbar.left + 4, underTitle ? title.right : 0) - origin.left + halfCat;
  const toolbarRight = searchRight - origin.left - halfCat - 4;
  const titleStop = { platform: landTitle, left: titleLeft - origin.left + halfCat, right: titleRight - origin.left - halfCat,
    y: title.top - origin.top, hasJumpGap };

  // 자리가 없으면 아래로는 내려가지 않는다.
  return toolbarRight < toolbarLeft ? [titleStop]
    : [titleStop, { platform: landToolbar, left: toolbarLeft, right: toolbarRight, y: toolbarY, hasJumpGap }];
}

// 점프하는 동안 고양이가 타이틀 이미지를 지나가는지 확인한다.
function jumpCrossesTitle(fromX, fromY, x, y, lift) {
  const origin = layer.getBoundingClientRect();
  const title = landTitle.getBoundingClientRect();
  return Array.from({ length: 21 }, (_, index) => index / 20).some((p) => {
    const left = fromX + (x - fromX) * p - catWidth / 2 + origin.left;
    const feet = fromY + (y - fromY) * p - 4 * lift * p * (1 - p) + origin.top;
    return left < title.right && left + catWidth > title.left &&
      feet > title.top + 1 && feet - catBaseline < title.bottom;
  });
}

function updateRoute() {
  const origin = layer.getBoundingClientRect();
  const nextRoute = landTitle ? landRoute(origin) : platforms.flatMap((platform) => {
    const rect = platform.getBoundingClientRect();
    if (!rect.width) return [];
    const rightEdge = platform === recordPlatform && recordReturn
      ? Math.min(rect.right, recordReturn.getBoundingClientRect().left - 14)
      : rect.right;
    const tabs = platform === recordPlatform ? yearTabs?.getBoundingClientRect() : null;
    // 탭이 첫 버튼과 같은 줄에 있을 때만 그 사이로 좁힌다.
    const beside = tabs?.width && recordReturn && tabs.bottom > recordReturn.getBoundingClientRect().top;
    const leftEdge = beside ? Math.min(rightEdge, tabs.right + 8) : rect.left;
    const availableWidth = rightEdge - leftEdge;
    const padding = isMixerRoute ? 16 + Math.max(0, (availableWidth - 600) / 2) : 7;
    const inset = Math.min(availableWidth / 2, catWidth / 2 + padding);
    const rim = rect.top - origin.top;
    const y = isMixerRoute ? Math.max(catBaseline, rim - 3) : rim;
    return [{ platform, left: leftEdge - origin.left + inset, right: rightEdge - origin.left - inset, y }];
  }).sort((a, b) => a.y - b.y || a.left - b.left);

  if (nextRoute.length === route.length && nextRoute.every((stop, index) => {
    const old = route[index];
    return stop.platform === old.platform && stop.left === old.left && stop.right === old.right && stop.y === old.y && stop.hasJumpGap === old.hasJumpGap;
  }) && cats.every((cat) => (cat.motion === null) === reducedMotion.matches)) return;

  cancelAnimationFrame(animationFrame);
  if (!nextRoute.length) return;
  const previousRoute = route;
  route = nextRoute;
  const now = performance.now();
  for (const cat of cats) endPet(cat, now);
  const states = cats.map((cat, index) => ({
    cat,
    index,
    rest: cat.restSpot && ["doze", "sleep", "sit"].includes(cat.motion?.action) ? cat.motion : null,
    previousSpot: cat.restSpot,
    previousPlatform: previousRoute[cat.stop]?.platform,
  }));
  for (const cat of cats) cat.restSpot = null;
  // Keep space for cats that are already asleep before planning new stops.
  states.sort((a, b) => Number(!!b.rest) - Number(!!a.rest));
  for (const { cat, index, rest, previousSpot, previousPlatform } of states) {
    const restStop = rest ? route.findIndex((stop) => stop.platform === previousPlatform) : -1;
    const firstStop = landTitle ? route.length - 1 : Math.round(index * (route.length - 1) / Math.max(1, cats.length - 1));
    cat.stop = restStop >= 0 ? restStop : firstStop;
    if (rest && !reducedMotion.matches) {
      const preferred = route[cat.stop];
      const options = [preferred, ...route.filter((stop) => stop !== preferred)];
      for (const stop of options) {
        if (reserveRestSpot(cat, stop, previousSpot?.position ?? .5)) {
          cat.stop = route.indexOf(stop);
          break;
        }
      }
    }
    if (cat.stop === 0) cat.direction = 1;
    else if (cat.stop === route.length - 1) cat.direction = -1;
    else cat.direction = Math.random() < .5 ? -1 : 1;
    cat.facing = cat.direction;
    cat.lastEndpoint = cat.stop;
    cat.mayTurnEarly = true;
    cat.crossingsSinceTurn = 0;
    const stop = route[cat.stop];
    const center = (stop.left + stop.right) / 2;
    if (reducedMotion.matches) {
      cat.motion = null;
      pose(cat, "still");
      place(cat, center, stop.y);
    } else if (rest && cat.restSpot) {
      const x = cat.restSpot.x;
      cat.lastRest.set(stop.platform, cat.restSpot.position);
      place(cat, x, stop.y);
      move(cat, rest.action, x, stop.y, rest.duration, rest.after, rest.start);
    } else {
      const edge = cat.direction > 0 ? stop.left : stop.right;
      const start = isMixerRoute ? Math.max(stop.left, Math.min(stop.right, cat.x ?? center)) : edge;
      place(cat, start, stop.y);
      arrive(cat, now);
    }
  }
  if (!reducedMotion.matches) animationFrame = requestAnimationFrame(advance);
}

function prepareSprites() {
  const actions = reducedMotion.matches ? ["pet"] : ["doze", "sleep", "jump", "pet"];
  for (const cat of cats) {
    for (const action of actions) {
      const image = new Image();
      image.src = cat.images[action];
    }
  }
  updateRoute();
}

for (const cat of cats) cat.node.addEventListener("click", () => petCat(cat));

layer.hidden = false;
prepareSprites();
const layoutObserver = new ResizeObserver(updateRoute);
for (const platform of platforms) layoutObserver.observe(platform);
if (recordReturn) layoutObserver.observe(recordReturn);
if (yearTabs) layoutObserver.observe(yearTabs);
if (isMixerRoute) layoutObserver.observe(recordPlatform.parentElement);
layoutObserver.observe(layer.parentElement);
window.addEventListener("resize", updateRoute);
reducedMotion.addEventListener("change", prepareSprites);
