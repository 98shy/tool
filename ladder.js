const byId = (id) => document.getElementById(id);
const dialog = byId("ladderDialog");
const setup = byId("ladderSetup");
const play = byId("ladderPlay");
const entries = byId("ladderEntries");
const board = byId("ladderBoard");
const fewer = byId("ladderFewer");
const more = byId("ladderMore");
const start = byId("ladderStart");
const starts = byId("ladderStarts");
const ends = byId("ladderEnds");
const canvas = byId("ladderCanvas");
const context = canvas.getContext("2d");
const status = byId("ladderStatus");
const resultsDialog = byId("ladderResultsDialog");
const resultList = byId("ladderResults");
const minPlayers = 2;
const maxPlayers = 24;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let count = 4;
const entryPairs = [];
let game;
let activePath;
let progress = 1;
let animation = 0;

function makeEntryInput(field, index) {
  const input = document.createElement("input");
  input.type = "text";
  input.required = true;
  input.maxLength = 24;
  input.autocomplete = "off";
  const label = field === "name" ? "참가자 이름" : "결과 항목";
  input.setAttribute("aria-label", `${index + 1}번 ${label}`);
  input.addEventListener("input", () => input.setCustomValidity(""));
  let composing = false;
  let pendingFocus;
  let focusFallback;
  function finishComposing() {
    composing = false;
    clearTimeout(focusFallback);
    if (!pendingFocus) return;
    const next = pendingFocus;
    pendingFocus = null;
    requestAnimationFrame(() => {
      if (!setup.hidden && dialog.open &&
          [input, dialog, document.body].includes(document.activeElement)) next.focus();
    });
  }
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", finishComposing);
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
    const nextIndex = index + (event.shiftKey ? -1 : 1);
    let next;
    if (nextIndex >= 0 && nextIndex < count) next = entryPairs[nextIndex][field];
    else if (field === "name" && !event.shiftKey) next = entryPairs[0].outcome;
    else if (field === "outcome" && event.shiftKey) next = entryPairs[count - 1].name;
    else next = event.shiftKey ? (more.disabled ? fewer : more) : start;
    event.preventDefault();
    if (composing || event.isComposing || event.keyCode === 229) {
      pendingFocus = next;
      // Commit the IME text in this input before the next one receives focus.
      focusFallback = setTimeout(finishComposing, 120);
      input.blur();
    } else {
      next.focus();
    }
  });
  return input;
}

function updateEntries() {
  while (entryPairs.length < count) {
    const index = entryPairs.length;
    const name = makeEntryInput("name", index);
    const outcome = makeEntryInput("outcome", index);
    const pair = document.createElement("div");
    pair.className = "ladder-input-pair";
    const track = document.createElement("span");
    track.className = "ladder-setup-track";
    track.setAttribute("aria-hidden", "true");
    pair.append(name, track, outcome);
    entryPairs.push({ name, outcome, pair });
    entries.append(pair);
  }
  entryPairs.forEach(({ pair, name, outcome }, index) => {
    pair.hidden = name.disabled = outcome.disabled = index >= count;
  });
  dialog.style.setProperty("--ladder-preferred-width", `${774 + Math.max(0, count - 5) * 70}px`);
  byId("ladderCount").textContent = `${count}명`;
  fewer.disabled = count <= minPlayers;
  more.disabled = count >= maxPlayers;
}

function makeLadder(size) {
  const ordering = Array.from({ length: size }, (_, index) => index);
  const target = [...ordering];
  for (let index = size - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [target[index], target[swap]] = [target[swap], target[index]];
  }

  const rank = target.map((_, index) => target.indexOf(index));
  const rows = [];
  function addRow(parity, shouldSwap) {
    const rungs = [];
    for (let column = parity; column + 1 < size; column += 2) {
      if (!shouldSwap(ordering[column], ordering[column + 1])) continue;
      [ordering[column], ordering[column + 1]] = [ordering[column + 1], ordering[column]];
      rungs.push(column);
    }
    if (rungs.length) rows.push(rungs);
  }

  for (let row = 0; row < 4; row++) {
    addRow(size === 2 ? 0 : row % 2, () => size === 2 || Math.random() < 0.5);
  }
  // Adjacent swaps make the paths reach the uniformly shuffled destination order.
  for (let pass = 0; pass < size; pass++) {
    addRow(pass % 2, (left, right) => rank[left] > rank[right]);
  }

  const paths = target.map((_, index) => {
    let column = index;
    const points = [[column, 0]];
    rows.forEach((rungs, row) => {
      const rung = (row + 1) / (rows.length + 1);
      if (rungs.includes(column)) {
        points.push([column, rung], [++column, rung]);
      } else if (rungs.includes(column - 1)) {
        points.push([column, rung], [--column, rung]);
      }
    });
    points.push([column, 1]);
    return points;
  });
  return { rows, paths, destinations: paths.map((path) => path.at(-1)[0]) };
}

function drawTrack() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!game || !context || !width || !height) return;
  const laneWidth = width / game.names.length;
  const compact = laneWidth < 68;
  board.classList.toggle("ladder-board--compact", compact);
  const scale = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  context.clearRect(0, 0, width, height);
  const x = (column) => (column + 0.5) * laneWidth;
  const inset = compact ? 18 : 6;
  const y = (position) => inset + position * (height - inset * 2);

  context.beginPath();
  for (let column = 0; column < game.names.length; column++) {
    context.moveTo(x(column), y(0));
    context.lineTo(x(column), y(1));
  }
  game.rows.forEach((rungs, row) => {
    const level = y((row + 1) / (game.rows.length + 1));
    for (const column of rungs) {
      context.moveTo(x(column), level);
      context.lineTo(x(column + 1), level);
    }
  });
  context.strokeStyle = "#867e70";
  context.lineWidth = 2;
  context.stroke();
  if (compact) {
    context.fillStyle = "#172027";
    context.font = `700 ${Math.min(12, Math.max(8, laneWidth / 2))}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (let column = 0; column < game.names.length; column++) {
      context.fillText(column + 1, x(column), inset / 2, laneWidth);
      context.fillText(column + 1, x(column), height - inset / 2, laneWidth);
    }
  }

  if (!activePath || progress === 0) return;
  const points = activePath.map(([column, position]) => [x(column), y(position)]);
  const distances = points.slice(1).map(([right, down], index) =>
    Math.hypot(right - points[index][0], down - points[index][1]));
  let remaining = distances.reduce((sum, length) => sum + length, 0) * progress;
  context.beginPath();
  context.moveTo(...points[0]);
  for (let index = 0; index < distances.length && remaining > 0; index++) {
    const fraction = Math.min(1, remaining / distances[index]);
    const [left, top] = points[index];
    const [right, bottom] = points[index + 1];
    context.lineTo(left + (right - left) * fraction, top + (bottom - top) * fraction);
    remaining -= distances[index];
  }
  context.strokeStyle = "#ba322e";
  context.lineWidth = 6;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.stroke();
  context.lineCap = "butt";
}

function stopAnimation() {
  cancelAnimationFrame(animation);
  animation = 0;
}

function revealPath(index, reverse) {
  stopAnimation();
  const destination = game.destinations[index];
  const name = starts.children[index];
  const outcome = ends.children[destination];
  const [from, to] = reverse ? [outcome, name] : [name, outcome];
  const path = game.paths[index];
  activePath = reverse ? [...path].reverse() : path;
  for (const button of [...starts.children, ...ends.children]) {
    button.setAttribute("aria-pressed", button === from);
  }
  function arrive() {
    to.setAttribute("aria-pressed", "true");
    status.textContent = `${from.textContent} → ${to.textContent}`;
  }
  if (reducedMotion.matches) {
    progress = 1;
    drawTrack();
    arrive();
    return;
  }
  status.textContent = "";
  progress = 0;
  drawTrack();
  const began = performance.now();
  function follow(now) {
    progress = Math.min(1, (now - began) / 1200);
    drawTrack();
    if (progress < 1) animation = requestAnimationFrame(follow);
    else {
      animation = 0;
      arrive();
    }
  }
  animation = requestAnimationFrame(follow);
}

function makeEndpoint(text, index, isResult) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.dataset.column = index + 1;
  button.title = text;
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => revealPath(isResult ? game.destinations.indexOf(index) : index, isResult));
  return button;
}

function startGame() {
  stopAnimation();
  const activeEntries = entryPairs.slice(0, count);
  game = {
    ...makeLadder(count),
    names: activeEntries.map(({ name }) => name.value.trim()),
    outcomes: activeEntries.map(({ outcome }) => outcome.value.trim()),
  };
  activePath = null;
  progress = 1;
  starts.replaceChildren(...game.names.map((name, index) => makeEndpoint(name, index, false)));
  ends.replaceChildren(...game.outcomes.map((outcome, index) => makeEndpoint(outcome, index, true)));
  board.style.setProperty("--ladder-columns", count);
  board.style.setProperty("--ladder-track-height", `${Math.min(425, Math.max(228, game.rows.length * 17 + 38))}px`);
  status.textContent = "";
  setup.hidden = true;
  play.hidden = false;
  dialog.scrollTop = 0;
  drawTrack();
  starts.firstElementChild.focus({ preventScroll: true });
}

function revealAll() {
  const results = game.names.map((name, index) => {
    const item = document.createElement("li");
    const person = document.createElement("strong");
    person.textContent = name;
    const arrow = document.createElement("span");
    arrow.textContent = "→";
    arrow.setAttribute("aria-hidden", "true");
    const outcome = document.createElement("b");
    outcome.textContent = game.outcomes[game.destinations[index]];
    item.append(person, arrow, outcome);
    return item;
  });
  resultList.replaceChildren(...results);
  resultsDialog.showModal();
  resultsDialog.scrollTop = 0;
}

byId("openLadder").addEventListener("click", () => dialog.showModal());
fewer.addEventListener("click", () => { count--; updateEntries(); });
more.addEventListener("click", () => { count++; updateEntries(); });
setup.addEventListener("submit", (event) => {
  event.preventDefault();
  const blank = entryPairs.slice(0, count).flatMap(({ name, outcome }) => [name, outcome])
    .find((input) => !input.value.trim());
  if (blank) {
    blank.setCustomValidity("이 칸을 입력해 주세요.");
    blank.reportValidity();
    return;
  }
  startGame();
});
byId("ladderRestart").addEventListener("click", startGame);
byId("ladderReveal").addEventListener("click", revealAll);
byId("ladderEdit").addEventListener("click", () => {
  stopAnimation();
  setup.reset();
  for (const { name, outcome } of entryPairs) {
    name.setCustomValidity("");
    outcome.setCustomValidity("");
  }
  play.hidden = true;
  setup.hidden = false;
  dialog.scrollTop = 0;
  entryPairs[0].name.focus({ preventScroll: true });
});
new ResizeObserver(drawTrack).observe(canvas);
updateEntries();
