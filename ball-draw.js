const dialog = document.getElementById("ballDrawDialog");
const form = document.getElementById("ballDrawForm");
const input = document.getElementById("ballDrawNames");
const start = document.getElementById("ballDrawStart");
const status = document.getElementById("ballDrawStatus");
const stage = document.getElementById("ballDrawStage");
const machine = document.getElementById("ballDrawMachine");
const balls = document.getElementById("ballDrawBalls");
const result = document.getElementById("ballDrawResult");
const winnerName = document.getElementById("ballDrawWinner");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const pinRows = Array.from({ length: 6 }, (_, row) => ({
  y: 16 + row * 10.5,
  lanes: row % 2 === 0 ? [20, 35, 50, 65, 80] : [13, 28, 43, 58, 73, 88],
}));
let timer;

const pins = document.getElementById("ballDrawPins");
for (const { y, lanes } of pinRows) {
  for (const x of lanes) {
    const pin = document.createElement("span");
    pin.style.left = `${x}%`;
    pin.style.top = `${y}%`;
    pins.append(pin);
  }
}

function parseTickets(text) {
  const entries = [];
  let total = 0;
  for (const item of text.split(",")) {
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

function drawTicket({ entries, total }) {
  // Reject the remainder of the random integer range so every ticket has the same odds.
  const range = 2 ** 53;
  const limit = range - range % total;
  const words = new Uint32Array(2);
  let random;
  do {
    crypto.getRandomValues(words);
    random = (words[0] >>> 11) * 2 ** 32 + words[1];
  } while (random >= limit);
  let ticket = random % total;
  return entries.find(({ count }) => (ticket -= count) < 0).name;
}

function pinballPath(index) {
  let x = 35 + (index * 17) % 31;
  const frame = (left, top, offset, easing = "ease-in") => ({
    left: `${left}%`, top: `${top}%`, offset, easing,
  });
  const path = [frame(x, 3, 0)];
  for (const [row, { y, lanes }] of pinRows.entries()) {
    const peg = lanes.reduce((nearest, lane) => Math.abs(lane - x) < Math.abs(nearest - x) ? lane : nearest);
    const direction = Math.random() < .5 ? -1 : 1;
    const time = .09 + row * .122;
    path.push(frame(peg, y - 3.7, time, "ease-out"));
    x = Math.max(9, Math.min(91, peg + direction * 12));
    path.push(frame(x, y + 3.6, time + .055));
  }
  path.push(frame(50, 92, 1));
  return path;
}

function showBalls(total) {
  const preview = Array.from({ length: Math.min(total, 16) }, (_, index) => {
    const ball = document.createElement("span");
    ball.className = "ball-draw-ball";
    ball.style.setProperty("--ball-hue", String([42, 198, 152, 10, 273][index % 5]));
    return ball;
  });
  balls.replaceChildren(...preview);
  balls.hidden = false;
  if (reduceMotion.matches) return;
  for (const [index, ball] of preview.entries()) {
    ball.animate(pinballPath(index), {
      duration: 3050 + (index * 113) % 470,
      delay: index * 32,
      fill: "both",
    });
  }
}

function clearDraw() {
  clearTimeout(timer);
  timer = undefined;
  start.disabled = false;
  input.readOnly = false;
  stage.hidden = true;
  machine.hidden = true;
  balls.hidden = true;
  balls.replaceChildren();
  result.hidden = true;
  winnerName.textContent = "";
  status.textContent = "";
  status.classList.remove("is-error", "sr-only");
}

document.getElementById("openBallDraw").addEventListener("click", () => dialog.showModal());
dialog.addEventListener("close", clearDraw);
input.addEventListener("input", clearDraw);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (timer !== undefined) return;
  clearDraw();
  let tickets;
  try {
    tickets = parseTickets(input.value);
  } catch (error) {
    status.textContent = error.message;
    status.classList.add("is-error");
    input.focus();
    return;
  }
  const winner = drawTicket(tickets);
  input.readOnly = true;
  start.disabled = true;
  stage.hidden = false;
  machine.hidden = false;
  showBalls(tickets.total);
  stage.scrollIntoView({ block: "nearest", behavior: "instant" });
  status.textContent = `공 ${tickets.total.toLocaleString("ko-KR")}개가 핀볼판을 내려가는 중…`;
  timer = setTimeout(() => {
    timer = undefined;
    if (!dialog.open) return;
    balls.hidden = true;
    winnerName.textContent = winner;
    winnerName.title = winner;
    result.hidden = false;
    const lineLength = Math.ceil(Array.from(winner).length / 4);
    const size = Math.max(10, Math.min(20, (result.clientWidth - 32) / lineLength));
    winnerName.style.fontSize = `${size}px`;
    status.classList.add("sr-only");
    status.textContent = `당첨 · ${winner}`;
    start.disabled = false;
    input.readOnly = false;
  }, reduceMotion.matches ? 100 : 4200);
});
