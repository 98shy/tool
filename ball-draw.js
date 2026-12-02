import { advanceRace, FINISH_LINE, makeRace, MAX_RACE_BALLS, pegX, pickMarbles, TRACK_WIDTH } from "./marble-race.js?v=1";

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
const stage = byId("ballDrawStage");
const canvas = byId("ballDrawCanvas");
const context = canvas.getContext("2d");
const ranks = byId("ballDrawRanks");
const raceProgress = byId("ballDrawProgress");
const result = byId("ballDrawResult");
const winnerName = byId("ballDrawWinner");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let race;
let frame = 0;
let previousTime;
let targetRank = 1;
let running = false;
let shownRanks = 0;

function parseTickets(text) {
  const entries = [];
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
    entries.push({ name, count });
  }
  if (!total) throw new Error("닉네임을 한 개 이상 입력해 주세요.");
  return { entries, total };
}

function setStatus(text, error = false) {
  status.textContent = text;
  status.classList.toggle("is-error", error);
}

function prepareRace() {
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
    stage.hidden = false;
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
  stage.hidden = true;
  result.hidden = true;
  ranks.replaceChildren();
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

function renderRace() {
  const size = canvas.getBoundingClientRect();
  const density = Math.min(devicePixelRatio || 1, 2);
  const pixelWidth = Math.max(1, Math.round(size.width * density));
  const pixelHeight = Math.max(1, Math.round(size.height * density));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const scale = pixelWidth / TRACK_WIDTH;
  const viewHeight = pixelHeight / scale;
  const furthest = race.balls.reduce((y, ball) => ball.rank ? y : Math.max(y, ball.y), 44);
  const focus = race.finishers.length === race.balls.length ? FINISH_LINE : furthest;
  const camera = Math.max(0, Math.min(FINISH_LINE + 100 - viewHeight, focus - viewHeight * .63));
  race.camera += (camera - race.camera) * (running && !reducedMotion.matches ? .14 : 1);

  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = "#101f30";
  context.fillRect(0, 0, TRACK_WIDTH, viewHeight);
  context.save();
  context.translate(0, -race.camera);
  const ice = context.createLinearGradient(0, 0, TRACK_WIDTH, 0);
  ice.addColorStop(0, "#14293a");
  ice.addColorStop(.5, "#213e51");
  ice.addColorStop(1, "#14293a");
  context.fillStyle = ice;
  context.fillRect(9, race.camera, TRACK_WIDTH - 18, viewHeight);
  context.fillStyle = "#abc5d4";
  context.fillRect(8, race.camera, 2, viewHeight);
  context.fillRect(TRACK_WIDTH - 10, race.camera, 2, viewHeight);

  for (let y = Math.ceil(race.camera / 120) * 120; y < race.camera + viewHeight; y += 120) {
    context.fillStyle = "#cee3f212";
    context.fillRect(10, y, TRACK_WIDTH - 20, 2);
  }
  for (const peg of race.pegs) {
    if (peg.y < race.camera - 20 || peg.y > race.camera + viewHeight + 20) continue;
    const x = pegX(peg, race.elapsed);
    drawCircle(x, peg.y, peg.radius, peg.drift ? "#ad774d" : "#7fa9bd", peg.drift ? "#f0c786" : "#d5e9f1");
    drawCircle(x - 2, peg.y - 2, peg.radius * .28, "#f6faffb0");
  }

  for (let x = 10; x < TRACK_WIDTH - 10; x += 14) {
    context.fillStyle = ((x - 10) / 14) % 2 ? "#22374b" : "#e6ce94";
    context.fillRect(x, FINISH_LINE, 14, 8);
    context.fillStyle = ((x - 10) / 14) % 2 ? "#e6ce94" : "#22374b";
    context.fillRect(x, FINISH_LINE + 8, 14, 8);
  }

  context.font = '700 12px "Noto Sans KR", sans-serif';
  context.textAlign = "center";
  for (const ball of race.balls) {
    if (ball.rank || ball.y < race.camera - 20 || ball.y > race.camera + viewHeight + 20) continue;
    drawCircle(ball.x, ball.y, 11, `hsl(${ball.hue} 74% 63%)`, `hsl(${ball.hue} 81% 85%)`);
    context.lineWidth = 3;
    context.strokeStyle = "#122131";
    context.fillStyle = "#fff";
    context.strokeText(ball.name, ball.x, ball.y - 15, 68);
    context.fillText(ball.name, ball.x, ball.y - 15, 68);
    context.lineWidth = 1;
  }
  context.restore();
}

function showNewRanks() {
  if (shownRanks === race.finishers.length) return;
  for (const ball of race.finishers.slice(shownRanks)) {
    const line = document.createElement("li");
    line.textContent = ball.name;
    if (ball.rank === targetRank) line.className = "is-winner";
    ranks.append(line);
  }
  shownRanks = race.finishers.length;
  raceProgress.textContent = `${shownRanks} / ${race.balls.length}`;
}

function finishRace() {
  running = false;
  updateControls();
  const winner = race.finishers[targetRank - 1].name;
  winnerName.textContent = winner;
  winnerName.title = winner;
  result.hidden = false;
  const winnerRow = ranks.querySelector(".is-winner");
  ranks.scrollTop += winnerRow.getBoundingClientRect().top - ranks.getBoundingClientRect().top
    - (ranks.clientHeight - winnerRow.clientHeight) / 2;
  const lineLength = Math.ceil(Array.from(winner).length / 4);
  winnerName.style.fontSize = `${Math.max(10, Math.min(20, (result.clientWidth - 32) / lineLength))}px`;
  setStatus(`${targetRank}등 · ${winner}`);
}

function tick(time) {
  if (!running || !dialog.open) return;
  const delta = previousTime === undefined ? 0 : Math.min(.05, (time - previousTime) / 1000);
  previousTime = time;
  advanceRace(race, delta * Number(speed.value));
  showNewRanks();
  renderRace();
  if (race.finishers.length === race.balls.length) finishRace();
  else frame = requestAnimationFrame(tick);
}

function beginRace() {
  running = true;
  updateControls();
  stage.scrollIntoView({ block: "nearest", behavior: "instant" });
  if (reducedMotion.matches) {
    advanceRace(race, 34);
    showNewRanks();
    renderRace();
    finishRace();
  } else {
    frame = requestAnimationFrame(tick);
  }
}

byId("openBallDraw").addEventListener("click", () => dialog.showModal());
dialog.addEventListener("close", clearRace);
input.addEventListener("input", clearRace);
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
  if (race && !running && dialog.open) renderRace();
}).observe(canvas);
