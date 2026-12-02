import {
  advanceRace, BARRIER_WIDTH, COURSE_EDGES, FINISH_APPROACH_Y, FINISH_GATE_Y, FINISH_LEFT, FINISH_LINE,
  FINISH_RIGHT, makeRace, MAX_RACE_BALLS, pickMarbles, RACE_SETTLE_TIME, TRACK_WIDTH,
} from "./marble-race.js?v=10";

const byId = (id) => document.getElementById(id);
const dialog = byId("ballDrawDialog");
const form = byId("ballDrawForm");
const input = byId("ballDrawNames");
const start = byId("ballDrawStart");
const shuffle = byId("ballDrawShuffle");
const restart = byId("ballDrawRestart");
const speed = byId("ballDrawSpeed");
const rule = byId("ballDrawRule");
const rankInput = byId("ballDrawRank");
const rankField = byId("ballDrawRankField");
const status = byId("ballDrawStatus");
const settings = byId("ballDrawSettings");
const settingsToggle = byId("ballDrawSettingsToggle");
const participants = byId("ballDrawParticipants");
const ticketCount = byId("ballDrawTicketCount");
const bulkButtons = [...form.querySelectorAll("[data-ball-bulk]")];
const canvas = byId("ballDrawCanvas");
const context = canvas.getContext("2d");
const map = byId("ballDrawMap");
const mapContext = map.getContext("2d");
const follow = byId("ballDrawFollow");
const zoomLevel = byId("ballDrawZoomLevel");
const zoomOut = byId("ballDrawZoomOut");
const zoomIn = byId("ballDrawZoomIn");
const copyRanks = byId("ballDrawCopyRanks");
const ranks = byId("ballDrawRanks");
const itemRanks = byId("ballDrawItemRanks");
const arrivalView = byId("ballDrawArrivalView");
const itemView = byId("ballDrawItemView");
const raceProgress = byId("ballDrawProgress");
const celebration = byId("ballDrawCelebration");
const confetti = celebration.querySelector(".ball-draw-confetti");
const winnerName = byId("ballDrawWinnerName");
const BASE_PLAYBACK_RATE = .70;
const FINISH_SLOW_RATE = .10;
const FINISH_SLOW_START = FINISH_LINE - 42;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let race;
let frame = 0;
let celebrationTimer;
let previousTime;
let targetRank = 1;
let running = false;
let shownRanks = 0;
let zoom = 1;
let fixedPosition = null;
let entries = [];
const emptyCourse = makeRace([]);

function parseTickets(text) {
  const counts = new Map();
  let total = 0;
  for (const item of text.split(/[,\n]/)) {
    const entry = item.trim();
    if (!entry) continue;
    const parts = entry.split("*");
    const name = parts[0].trim();
    const weight = parts[1]?.trim();
    const count = parts.length === 1 ? 1 : Number(weight);
    if (!name || parts.length > 2 || (weight !== undefined && !/^\d+$/.test(weight)) ||
        !Number.isSafeInteger(count) || count < 1) {
      throw new Error("별표 뒤에는 1 이상의 정수를 입력해 주세요.");
    }
    total += count;
    if (!Number.isSafeInteger(total)) throw new Error("공 개수가 너무 많습니다. 개수를 줄여 주세요.");
    counts.set(name, (counts.get(name) ?? 0) + count);
  }
  if (!total) throw new Error("닉네임을 한 개 이상 입력해 주세요.");
  return { entries: [...counts].map(([name, count]) => ({ name, count })), total };
}

function setStatus(text, error = false) {
  status.textContent = text;
  status.classList.toggle("is-error", error);
}

function updateEntries() {
  try {
    const parsed = parseTickets(input.value);
    entries = parsed.entries;
    ticketCount.textContent = `${parsed.total.toLocaleString("ko-KR")}개`;
  } catch {
    entries = [];
    ticketCount.textContent = "0개";
  }
  participants.replaceChildren(...entries.map(({ name, count }, index) => {
    const row = document.createElement("div");
    row.className = "ball-draw-participant";
    const label = document.createElement("span");
    label.textContent = name;
    const actions = document.createElement("div");
    actions.className = "ball-draw-actions";
    const number = document.createElement("output");
    number.textContent = count.toLocaleString("ko-KR");
    const button = (delta) => {
      const control = document.createElement("button");
      control.type = "button";
      control.textContent = delta < 0 ? "−" : "+";
      control.dataset.participant = String(index);
      control.dataset.delta = String(delta);
      control.setAttribute("aria-label", `${name} 구슬 1개 ${delta < 0 ? "줄이기" : "늘리기"}`);
      control.disabled = running || (delta < 0 && count === 1);
      return control;
    };
    actions.append(button(-1), number, button(1));
    row.append(label, actions);
    return row;
  }));
  bulkButtons.forEach((button) => { button.disabled = !entries.length || running; });
}

function changeCounts(delta, index) {
  const next = entries.map(({ name, count }, position) => ({
    name, count: index === undefined || index === position ? Math.max(1, count + delta) : count,
  }));
  if (!Number.isSafeInteger(next.reduce((total, entry) => total + entry.count, 0))) {
    setStatus("구슬 개수가 너무 많습니다. 개수를 줄여 주세요.", true);
    return;
  }
  input.value = next.map(({ name, count }) => count === 1 ? name : `${name}*${count}`).join("\n");
  clearRace();
  updateEntries();
}

function showSettings(open) {
  settings.hidden = !open;
  settingsToggle.setAttribute("aria-expanded", String(open));
  settingsToggle.textContent = open ? "설정 접기" : "설정 열기";
}

function prepareRace() {
  hideCelebration();
  try {
    const { entries, total } = parseTickets(input.value);
    const names = pickMarbles(entries, total);
    rankInput.max = names.length;
    const rank = Number(rankInput.value);
    if (rule.value === "rank" && (!Number.isInteger(rank) || rank < 1 || rank > names.length)) {
      throw new Error(`당첨 순위는 1등부터 ${names.length}등까지 입력할 수 있어요.`);
    }
    clearRace();
    race = makeRace(names);
    targetRank = rule.value === "last" ? names.length : rule.value === "rank" ? rank : 1;
    setStatus(total > MAX_RACE_BALLS
      ? `전체 ${total.toLocaleString("ko-KR")}개 중 무작위로 고른 ${names.length}개가 출발해요.`
      : `구슬 ${names.length}개`);
    raceProgress.textContent = `0 / ${names.length}`;
    renderRace();
    return true;
  } catch (error) {
    setStatus(error.message, true);
    return false;
  }
}

function clearRace() {
  cancelAnimationFrame(frame);
  frame = 0;
  previousTime = undefined;
  race = undefined;
  running = false;
  shownRanks = 0;
  hideCelebration();
  ranks.replaceChildren();
  itemRanks.replaceChildren();
  raceProgress.textContent = "0 / 0";
  copyRanks.disabled = true;
  resetView();
  setStatus("");
  updateControls();
}

function updateControls() {
  input.readOnly = running;
  rule.disabled = running;
  rankInput.disabled = running || rule.value !== "rank";
  start.disabled = running;
  shuffle.disabled = running;
  restart.hidden = !race;
  byId("ballDrawReset").disabled = running;
  participants.querySelectorAll("button").forEach((button) => {
    button.disabled = running || (Number(button.dataset.delta) < 0 && entries[Number(button.dataset.participant)].count === 1);
  });
  bulkButtons.forEach((button) => { button.disabled = !entries.length || running; });
}

function drawCircle(x, y, r, fill, stroke) {
  context.beginPath();
  context.arc(x, y, r, 0, Math.PI * 2);
  context.fillStyle = fill;
  context.fill();
  if (stroke) {
    context.strokeStyle = stroke;
    context.stroke();
  }
}

const BARRIER_COLORS = {
  rail: ["#587a91", "#bddce8"],
  swing: ["#a36a36", "#f2c47c"],
  rotor: ["#25817b", "#a7f2d9"],
  finish: ["#a36a36", "#f2c47c"],
};

function traceCourse(target, xOffset, xScale, yScale) {
  target.beginPath();
  target.moveTo(xOffset, 0);
  for (const [y, left] of COURSE_EDGES) target.lineTo(xOffset + left * xScale, y * yScale);
  for (let index = COURSE_EDGES.length - 1; index >= 0; index--) {
    const [y, , right] = COURSE_EDGES[index];
    target.lineTo(xOffset + right * xScale, y * yScale);
  }
  target.closePath();
}

function traceBarrier(target, barrier, xOffset = 0, xScale = 1, yScale = 1) {
  target.beginPath();
  target.moveTo(xOffset + barrier.x1 * xScale, barrier.y1 * yScale);
  target.lineTo(xOffset + barrier.x2 * xScale, barrier.y2 * yScale);
}

function drawBarrier(barrier, [edge, stripe]) {
  traceBarrier(context, barrier);
  context.lineCap = "round";
  context.strokeStyle = edge;
  context.lineWidth = BARRIER_WIDTH;
  context.stroke();
  context.strokeStyle = stripe;
  context.lineWidth = 2;
  context.stroke();
}

function renderMap(board, gate, viewHeight, camera) {
  const density = Math.min(devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(map.clientWidth * density));
  const height = Math.max(1, Math.round(map.clientHeight * density));
  if (map.width !== width || map.height !== height) {
    map.width = width;
    map.height = height;
  }
  const progressScale = height / (FINISH_LINE + 100);
  mapContext.clearRect(0, 0, width, height);
  mapContext.save();
  traceCourse(mapContext, width * .24, width * .52 / TRACK_WIDTH, progressScale);
  mapContext.fillStyle = "#233c50";
  mapContext.fill();
  mapContext.clip();
  mapContext.lineWidth = density;
  for (const barrier of board.barriers) {
    if (barrier.kind === "gate") continue;
    traceBarrier(mapContext, barrier, width * .24, width * .52 / TRACK_WIDTH, progressScale);
    mapContext.strokeStyle = BARRIER_COLORS[barrier.kind][1];
    mapContext.stroke();
  }
  mapContext.beginPath();
  mapContext.moveTo(width * (.24 + FINISH_LEFT / TRACK_WIDTH * .52), FINISH_LINE * progressScale);
  mapContext.lineTo(width * (.24 + FINISH_RIGHT / TRACK_WIDTH * .52), FINISH_LINE * progressScale);
  mapContext.strokeStyle = "#ffe098";
  mapContext.stroke();
  mapContext.restore();
  mapContext.lineWidth = density;
  traceBarrier(mapContext, gate, width * .24, width * .52 / TRACK_WIDTH, progressScale);
  mapContext.strokeStyle = BARRIER_COLORS.rotor[1];
  mapContext.stroke();
  mapContext.fillStyle = "#f0c66d";
  for (const ball of board.balls) {
    if (!ball.rank && ball.y >= 0) {
      mapContext.fillRect(width * (.24 + ball.x / TRACK_WIDTH * .52), ball.y * progressScale, 2 * density, 2 * density);
    }
  }
  mapContext.fillStyle = "#ffdf8a2b";
  mapContext.strokeStyle = "#ffe098";
  const visible = Math.min(height - 1, viewHeight * progressScale);
  mapContext.fillRect(.5, camera * progressScale, width - 1, visible);
  mapContext.strokeRect(.5, camera * progressScale, width - 1, visible);
}

function setZoom(value) {
  zoom = Math.max(.7, Math.min(2.5, value));
  zoomLevel.textContent = `${Math.round(zoom * 100)}%`;
  zoomOut.disabled = zoom <= .7;
  zoomIn.disabled = zoom >= 2.5;
  if (dialog.open) renderRace();
}

function seekCourse(y) {
  fixedPosition = Math.max(0, Math.min(FINISH_LINE + 100, y));
  follow.setAttribute("aria-pressed", "false");
  renderRace();
}

function resetView() {
  fixedPosition = null;
  follow.setAttribute("aria-pressed", "true");
  setZoom(1);
}

function renderRace() {
  const size = canvas.getBoundingClientRect();
  const density = Math.min(devicePixelRatio || 1, 2);
  const pixelWidth = Math.max(1, Math.round(size.width * density));
  const pixelHeight = Math.max(1, Math.round(size.height * density));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const board = race ?? emptyCourse;
  const furthest = board.balls.reduce((y, ball) => ball.rank ? y : Math.max(y, ball.y), 44);
  const finished = board.balls.length && board.finishers.length === board.balls.length;
  const focus = finished ? FINISH_LINE : furthest;
  const finishFocus = fixedPosition === null && !reducedMotion.matches
    ? Math.max(0, Math.min(1, (focus - FINISH_APPROACH_Y) / (FINISH_GATE_Y - FINISH_APPROACH_Y))) : 0;
  const scale = Math.min(pixelWidth / TRACK_WIDTH, pixelHeight / 620) * Math.min(2.5, zoom * (1 + finishFocus * .65));
  const viewHeight = pixelHeight / scale;
  const camera = Math.max(0, Math.min(FINISH_LINE + 100 - viewHeight, (fixedPosition ?? focus) - viewHeight * .55));
  board.camera += (camera - board.camera) * (fixedPosition === null && running && !reducedMotion.matches ? .16 : 1);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = "#101f30";
  context.fillRect(0, 0, pixelWidth, pixelHeight);
  context.setTransform(scale, 0, 0, scale, (pixelWidth - TRACK_WIDTH * scale) / 2, 0);
  context.save();
  context.translate(0, -board.camera);
  const ice = context.createLinearGradient(0, 0, TRACK_WIDTH, 0);
  ice.addColorStop(0, "#14293a");
  ice.addColorStop(.5, "#213e51");
  ice.addColorStop(1, "#14293a");
  traceCourse(context, 0, 1, 1);
  context.fillStyle = ice;
  context.fill();
  context.strokeStyle = "#abc5d4";
  context.lineWidth = 2;
  context.stroke();
  context.save();
  context.clip();
  context.fillStyle = "#cee3f212";
  for (let y = Math.ceil(board.camera / 120) * 120; y < board.camera + viewHeight; y += 120) {
    context.fillRect(0, y, TRACK_WIDTH, 2);
  }
  for (const barrier of board.barriers) {
    if (barrier.kind === "gate" || barrier.maxY < board.camera - 10 ||
        barrier.minY > board.camera + viewHeight + 10) continue;
    drawBarrier(barrier, BARRIER_COLORS[barrier.kind]);
  }
  context.beginPath();
  context.moveTo(FINISH_LEFT, FINISH_LINE);
  context.lineTo(FINISH_RIGHT, FINISH_LINE);
  context.lineWidth = 3;
  context.setLineDash([7, 5]);
  context.strokeStyle = "#ffe098";
  context.stroke();
  context.restore();

  const gate = board.barriers.find((barrier) => barrier.kind === "gate");
  if (gate.maxY + BARRIER_WIDTH >= board.camera &&
      gate.minY - BARRIER_WIDTH <= board.camera + viewHeight) {
    context.save();
    drawBarrier(gate, BARRIER_COLORS.rotor);
    context.restore();
  }

  context.font = '700 12px "Noto Sans KR", sans-serif';
  context.textAlign = "center";
  for (const ball of board.balls) {
    if (ball.rank || ball.y < board.camera - 20 || ball.y > board.camera + viewHeight + 20) continue;
    drawCircle(ball.x, ball.y, 11, `hsl(${ball.hue} 74% 63%)`, `hsl(${ball.hue} 81% 85%)`);
    context.lineWidth = 3;
    context.strokeStyle = "#122131";
    context.fillStyle = "#fff";
    context.strokeText(ball.name, ball.x, ball.y - 15, 68);
    context.fillText(ball.name, ball.x, ball.y - 15, 68);
    context.lineWidth = 1;
  }
  context.restore();
  renderMap(board, gate, viewHeight, board.camera);
}

function hideCelebration() {
  if (celebration.hidden) return;
  clearTimeout(celebrationTimer);
  celebration.hidden = true;
  confetti.replaceChildren();
}

function celebrateWinner(ball) {
  winnerName.textContent = ball.name;
  winnerName.title = ball.name;
  setStatus(`${ball.rank}등 · ${ball.name}`);
  celebration.hidden = false;
  if (!reducedMotion.matches) {
    const colors = ["#f1c766", "#90ecd8", "#fff0cf", "#f09d86", "#a9c6ff"];
    const ribbons = Array.from({ length: 40 }, (_, index) => {
      const piece = document.createElement("i");
      piece.style.setProperty("--left", `${3 + (index * 31) % 95}%`);
      piece.style.setProperty("--drift", `${(index * 19) % 111 - 55}px`);
      piece.style.setProperty("--delay", `${(index * 71) % 1150}ms`);
      piece.style.setProperty("--duration", `${1700 + (index * 129) % 1150}ms`);
      piece.style.setProperty("--spin", `${index % 2 ? 435 : -450}deg`);
      piece.style.background = colors[index % colors.length];
      return piece;
    });
    const sparks = Array.from({ length: 24 }, (_, index) => {
      const piece = document.createElement("i");
      const side = Math.floor(index / 12);
      const angle = index % 12 * Math.PI / 6;
      const distance = index % 2 ? 64 : 104;
      piece.className = "ball-draw-spark";
      piece.style.setProperty("--left", side ? "76%" : "24%");
      piece.style.setProperty("--delay", side ? "560ms" : "200ms");
      piece.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
      piece.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
      piece.style.color = colors[index % colors.length];
      return piece;
    });
    confetti.replaceChildren(...ribbons, ...sparks);
  }
  celebrationTimer = setTimeout(hideCelebration, 15_000);
}

function rankRow(ball) {
  const line = document.createElement("li");
  line.textContent = ball.name;
  line.classList.toggle("is-winner", ball.rank === targetRank);
  return line;
}

function getItemRanking(finishers, mode, winnerRank) {
  if (mode !== "first" && finishers.length < winnerRank) return [];
  let ordered = finishers;
  if (mode === "last") ordered = [...finishers].reverse();
  if (mode === "rank") {
    ordered = [...finishers].sort((a, b) =>
      Math.abs(a.rank - winnerRank) - Math.abs(b.rank - winnerRank) || a.rank - b.rank);
  }
  const seen = new Set();
  return ordered.filter(({ name }) => {
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}

function updateRankView() {
  if (!itemRanks.hidden) {
    itemRanks.replaceChildren(...getItemRanking(race?.finishers ?? [], rule.value, targetRank).map(rankRow));
  }
  copyRanks.disabled = !(ranks.hidden ? itemRanks : ranks).children.length;
}

function selectRankView(showItems) {
  ranks.hidden = showItems;
  itemRanks.hidden = !showItems;
  arrivalView.setAttribute("aria-pressed", String(!showItems));
  itemView.setAttribute("aria-pressed", String(showItems));
  updateRankView();
}

function showNewRanks() {
  if (shownRanks === race.finishers.length) return;
  for (const ball of race.finishers.slice(shownRanks)) {
    ranks.append(rankRow(ball));
    if (ball.rank === targetRank) celebrateWinner(ball);
  }
  shownRanks = race.finishers.length;
  updateRankView();
  raceProgress.textContent = `${shownRanks} / ${race.balls.length}`;
}

function finishRace() {
  running = false;
  updateControls();
  const activeRanks = ranks.hidden ? itemRanks : ranks;
  const winnerRow = activeRanks.querySelector(".is-winner");
  activeRanks.scrollTop += winnerRow.getBoundingClientRect().top - activeRanks.getBoundingClientRect().top
    - (activeRanks.clientHeight - winnerRow.clientHeight) / 2;
}

function useFinishSlowMotion() {
  let placesToWinner = targetRank - race.finishers.length;
  if (placesToWinner <= 0) return false;
  for (const ball of race.balls) {
    if (!ball.rank && ball.y >= FINISH_SLOW_START && --placesToWinner === 0) return true;
  }
  return false;
}

function tick(time) {
  if (!running || !dialog.open) return;
  const delta = previousTime === undefined ? 0 : Math.min(.05, (time - previousTime) / 1000);
  previousTime = time;
  const playbackRate = Number(speed.value) * BASE_PLAYBACK_RATE;
  advanceRace(race, delta, () => useFinishSlowMotion() ? FINISH_SLOW_RATE : playbackRate);
  showNewRanks();
  renderRace();
  if (race.finishers.length === race.balls.length) finishRace();
  else frame = requestAnimationFrame(tick);
}

function beginRace() {
  running = true;
  updateControls();
  if (matchMedia("(max-width: 800px)").matches) showSettings(false);
  if (reducedMotion.matches) {
    advanceRace(race, RACE_SETTLE_TIME);
    showNewRanks();
    renderRace();
    finishRace();
  } else {
    frame = requestAnimationFrame(tick);
  }
}

byId("openBallDraw").addEventListener("click", () => {
  showSettings(true);
  dialog.showModal();
  renderRace();
});
dialog.addEventListener("close", clearRace);
settingsToggle.addEventListener("click", () => {
  showSettings(settings.hidden);
  renderRace();
});
input.addEventListener("input", () => {
  clearRace();
  updateEntries();
});
participants.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-participant]");
  if (!button || running) return;
  changeCounts(Number(button.dataset.delta), Number(button.dataset.participant));
});
bulkButtons.forEach((button) => button.addEventListener("click", () => changeCounts(Number(button.dataset.ballBulk))));
byId("ballDrawReset").addEventListener("click", () => {
  input.value = "";
  clearRace();
  updateEntries();
  input.focus();
});
arrivalView.addEventListener("click", () => selectRankView(false));
itemView.addEventListener("click", () => selectRankView(true));
copyRanks.addEventListener("click", async () => {
  const activeRanks = ranks.hidden ? itemRanks : ranks;
  const rows = Array.from(activeRanks.children, (row, index) => `${index + 1}등 ${row.textContent}`);
  try {
    await navigator.clipboard.writeText(rows.join("\n"));
    setStatus("순위를 복사했습니다.");
  } catch {
    setStatus("순위를 복사할 수 없습니다. 브라우저의 클립보드 권한을 확인해 주세요.", true);
  }
});
zoomOut.addEventListener("click", () => setZoom(zoom - .15));
zoomIn.addEventListener("click", () => setZoom(zoom + .15));
byId("ballDrawZoomReset").addEventListener("click", resetView);
follow.addEventListener("click", () => {
  fixedPosition = null;
  follow.setAttribute("aria-pressed", "true");
  renderRace();
});

function mapPosition(event) {
  const rect = map.getBoundingClientRect();
  return (event.clientY - rect.top) / rect.height * (FINISH_LINE + 100);
}
map.addEventListener("pointerdown", (event) => {
  map.setPointerCapture(event.pointerId);
  seekCourse(mapPosition(event));
});
map.addEventListener("pointermove", (event) => {
  if (map.hasPointerCapture(event.pointerId)) seekCourse(mapPosition(event));
});
map.addEventListener("keydown", (event) => {
  const current = fixedPosition ?? (race ?? emptyCourse).camera;
  const positions = { ArrowUp: current - 120, ArrowDown: current + 120, Home: 0, End: FINISH_LINE + 100 };
  if (!Object.hasOwn(positions, event.key)) return;
  event.preventDefault();
  seekCourse(positions[event.key]);
});

const pointers = new Map();
let pinchDistance = 0;
canvas.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "touch") return;
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, event);
});
canvas.addEventListener("pointermove", (event) => {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, event);
  if (pointers.size !== 2) return;
  const [first, second] = pointers.values();
  const distance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
  if (pinchDistance && distance > 0) setZoom(zoom * distance / pinchDistance);
  pinchDistance = distance;
});
canvas.addEventListener("lostpointercapture", (event) => {
  pointers.delete(event.pointerId);
  pinchDistance = 0;
});

rule.addEventListener("change", () => {
  rankField.hidden = rule.value !== "rank";
  clearRace();
});
rankInput.addEventListener("input", clearRace);
shuffle.addEventListener("click", () => {
  if (prepareRace()) updateControls();
});
restart.addEventListener("click", () => {
  if (prepareRace()) beginRace();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (running) return;
  if ((!race || race.finishers.length) && !prepareRace()) return;
  beginRace();
});
new ResizeObserver(() => {
  if (!running && dialog.open) renderRace();
}).observe(canvas);
updateEntries();
