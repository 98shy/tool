import {
  bingoLineIndices, completedLines, hasDuplicateLabel, hasMission, isCellDone,
  labelLimit, makeBoard, MAX_BALLOONS, MAX_CHICKENS, MISSION_SIZE, updateCell, validBoard,
} from "./bingo-model.js?v=11";

const api = document.querySelector('meta[name="bingo-api"]')?.content.replace(/\/$/, "") ?? "";
const storageKey = "tool:bingo-v1";
const $ = (id) => document.getElementById(id);
const boardColumn = $("bingoBoardColumn");
const settingsPanels = $("bingoSettingsPanels");
const grid = $("bingoGrid");
const playfield = $("bingoPlayfield");
const lineResetGroups = [
  { element: $("bingoColumnResets"), dimension: "columns", direction: "column", label: "열" },
  { element: $("bingoRowResets"), dimension: "rows", direction: "row", label: "행" },
];
const lineLayer = document.createElement("div");
lineLayer.className = "bingo-line-layer";
lineLayer.setAttribute("aria-hidden", "true");
const editor = $("cellEditor");
const missionDialog = $("bingoMissionDialog");
const missionFields = $("bingoMissionFields");
const missionTitle = $("bingoMissionTitle");
const missionList = $("bingoMissionList");
const missionEmpty = $("bingoMissionEmpty");
const setup = $("boardSetup");
const setupForm = $("setupForm");
const share = $("shareBoard");
const shareDialog = $("bingoShareDialog");
const shareForm = $("bingoShareForm");
const sharePassword = $("bingoSharePassword");
const shareError = $("bingoShareError");
const shareSubmit = $("bingoShareSubmit");
const shareCancel = $("bingoShareCancel");
const reset = $("resetBingoCells");
const sizeGroup = $("setupSizes");
const chickenPanel = $("bingoChickenPanel");
const extraMissionPanel = $("bingoMissionPanel");
const completedMissions = $("completedMissions");
const chickenCount = $("chickenCount");
const chickenMinus = $("chickenMinus");
const chickenPlus = $("chickenPlus");
const chickenMarkers = $("chickenMarkers");
const chickenHint = $("chickenHint");
const recordedChickens = $("recordedChickens");
const mainReturn = $("bingoMainReturn");
const status = $("bingoStatus");
const roomPattern = /^[a-f0-9]{48}$/;
const linkParams = new URLSearchParams(location.hash.slice(1));
const requestedRoom = linkParams.get("room");
const requestedRival = linkParams.get("rival");
const teamGroup = $("bingoTeams");
// 공유 링크 하나에 두 팀의 방을 담는다. 공유 전이나 예전 링크는 null이다.
let teams = null;
mainReturn.hidden = Boolean(requestedRoom);
const textDrafts = new Map();
const composingInputs = new WeakSet();
let room = "";
let board = null;
let selectedChicken = 0;
const isMission = () => board?.mode === "mission";
let editorRows = [];
let tileElements = [];
let queue = Promise.resolve();
let pending = 0;
let connecting = false;
let polling = false;
let liveSocket = null;
let reconnectTimer;

function drawLines(lines) {
  const bounds = grid.getBoundingClientRect();
  const strokes = lines.map((path) => {
    const first = tileElements[path[0]].button.getBoundingClientRect();
    const last = tileElements[path.at(-1)].button.getBoundingClientRect();
    const dx = last.x + last.width / 2 - first.x - first.width / 2;
    const dy = last.y + last.height / 2 - first.y - first.height / 2;
    const stroke = document.createElement("span");
    stroke.className = "bingo-line";
    stroke.style.left = `${first.x - bounds.x + first.width / 2}px`;
    stroke.style.top = `${first.y - bounds.y + first.height / 2}px`;
    stroke.style.width = `${Math.hypot(dx, dy)}px`;
    stroke.style.rotate = `${Math.atan2(dy, dx)}rad`;
    return stroke;
  });
  lineLayer.replaceChildren(...strokes);
}

new ResizeObserver(() => {
  if (board) drawLines(completedLines(board));
}).observe(grid);

function storedBoard() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return validBoard(saved) ? saved : null;
  } catch {
    return null;
  }
}

function saveLocalBoard() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(board));
    status.textContent = "";
  } catch {
    status.textContent = "이 브라우저에 저장할 수 없습니다.";
  }
}

function setRoom(token) {
  clearTimeout(reconnectTimer);
  const previousSocket = liveSocket;
  liveSocket = null;
  previousSocket?.close();
  for (const draft of textDrafts.values()) clearTimeout(draft.timer);
  textDrafts.clear();
  room = token;
  if (!token) teams = null;
  mainReturn.hidden = Boolean(room);
  const url = new URL(location.href);
  url.hash = token ? roomHash(token) : "";
  history.replaceState(null, "", url);
  drawTeams();
}

function teamHash(pair, viewing) {
  const params = new URLSearchParams({ room: pair.ours, rival: pair.theirs });
  if (viewing === pair.theirs) params.set("view", "rival");
  return params.toString();
}

function roomHash(token) {
  return teams ? teamHash(teams, token) : new URLSearchParams({ room: token }).toString();
}

function drawTeams() {
  teamGroup.hidden = !teams;
  document.body.classList.toggle("bingo-has-teams", Boolean(teams));
  for (const button of teamGroup.children) {
    button.setAttribute("aria-pressed", String(teams?.[button.dataset.team] === room));
  }
}

async function showTeam(side) {
  if (!teams || connecting || teams[side] === room) return;
  const token = teams[side];
  connecting = true;
  boardColumn.inert = settingsPanels.inert = true;
  // 입력하던 내용을 지금 팀의 방에 먼저 저장한 뒤에 옮긴다.
  for (const input of [...textDrafts.keys()]) flushTextDraft(input);
  try {
    await queue;
    const next = await request("/room", "GET", undefined, token);
    if (!validBoard(next)) throw new Error("Invalid board");
    setRoom(token);
    mount(next);
    status.textContent = "공유 중 · 이 링크를 가진 사람이 함께 편집할 수 있습니다.";
    connectLive();
  } catch {
    status.textContent = "빙고판을 불러오지 못했습니다. 다시 눌러 주세요.";
  } finally {
    connecting = false;
    boardColumn.inert = settingsPanels.inert = false;
  }
}

async function request(path, method = "GET", payload, token = room) {
  const response = await fetch(api + path, {
    method,
    cache: "no-store",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(payload ? { "Content-Type": "application/json" } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const error = new Error(`빙고 서버 ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function applySnapshot(next) {
  if (validBoard(next) && next.revision > board.revision) {
    board = next;
    draw();
  }
}

function connectLive(openStatus = "실시간 공유 중") {
  if (!room || liveSocket) return;
  const url = new URL(api + "/room/live");
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(url, ["bingo-v1", room]);
  liveSocket = socket;
  socket.addEventListener("open", () => {
    if (liveSocket === socket) status.textContent = openStatus;
  });
  socket.addEventListener("message", ({ data }) => {
    if (liveSocket !== socket) return;
    try {
      applySnapshot(JSON.parse(data));
    } catch {
      socket.close();
    }
  });
  socket.addEventListener("close", () => {
    if (liveSocket !== socket) return;
    liveSocket = null;
    status.textContent = "실시간 연결을 다시 시도하는 중…";
    sync();
    reconnectTimer = setTimeout(connectLive, 3000);
  });
}

function drawChickenMarkers(count) {
  if (selectedChicken > count) selectedChicken = 0;
  while (chickenMarkers.childElementCount > count) chickenMarkers.lastElementChild.remove();
  while (chickenMarkers.childElementCount < count) {
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "bingo-chicken-marker";
    marker.dataset.chicken = String(chickenMarkers.childElementCount + 1);
    chickenMarkers.append(marker);
  }
  const assignments = new Map();
  board.cells.forEach((cell, index) => {
    if (cell.chickenNumber) assignments.set(cell.chickenNumber, index + 1);
  });
  for (const [index, marker] of Array.from(chickenMarkers.children).entries()) {
    const number = index + 1;
    const cell = assignments.get(number);
    const label = cell ? `치킨 ${number}회 · ${cell}번 칸` : `치킨 ${number}회 · 미배정`;
    marker.setAttribute("aria-label", label);
    marker.title = label;
    marker.setAttribute("aria-pressed", String(number === selectedChicken));
    marker.classList.toggle("is-assigned", !!cell);
    marker.textContent = cell ? "X" : "";
  }
  grid.classList.toggle("is-placing-chicken", !!selectedChicken);
  chickenHint.textContent = selectedChicken
    ? `치킨 ${selectedChicken}회 · 성공 처리할 칸을 선택하세요.`
    : count ? "치킨 네모를 선택한 뒤 빙고칸을 누르세요." : "";
}

function drawMissionList() {
  const items = [];
  for (const [index, cell] of board.cells.entries()) {
    if (!hasMission(cell)) continue;
    const item = document.createElement("li");
    const heading = document.createElement("strong");
    heading.textContent = `${index + 1}번 칸${cell.label ? ` · ${cell.label}` : ""}`;
    item.append(heading);
    const balloons = Number(cell.missionBalloons || 0);
    const metadata = [cell.missionName, balloons && `별풍선 ${balloons.toLocaleString("ko-KR")}개`].filter(Boolean);
    if (metadata.length) {
      const summary = document.createElement("span");
      summary.textContent = metadata.join(" · ");
      item.append(summary);
    }
    if (cell.mission) {
      const content = document.createElement("p");
      content.textContent = cell.mission;
      item.append(content);
    }
    items.push(item);
  }
  missionList.replaceChildren(...items);
  missionList.hidden = !items.length;
  missionEmpty.hidden = !!items.length;
}

function mountLineResets() {
  for (const { element, dimension, direction, label } of lineResetGroups) {
    const buttons = Array.from({ length: board[dimension] }, (_, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "bingo-button bingo-line-reset";
      button.textContent = "↺";
      button.title = `${index + 1}${label} 리셋`;
      button.setAttribute("aria-label", button.title);
      button.addEventListener("click", () => applyEdit({ index, field: "resetLine", value: direction }));
      return button;
    });
    element.replaceChildren(...buttons);
  }
}

function draw() {
  const lines = completedLines(board);
  const highlighted = new Set(lines.flat());
  const chickens = board.chickenCount ?? 0;
  chickenCount.textContent = String(chickens);
  chickenMinus.disabled = chickens === 0;
  chickenPlus.disabled = chickens === MAX_CHICKENS;
  recordedChickens.textContent = `치킨 ${chickens.toLocaleString("ko-KR")}회`;
  drawChickenMarkers(chickens);
  $("completedLines").textContent = `${lines.length}줄 빙고`;
  // 미션 빙고판의 "미션 성공" 버튼은 칸 성공이므로, 현황에는 칸 성공 수를 보여 준다.
  completedMissions.textContent = isMission()
    ? `칸 성공 ${board.cells.filter(isCellDone).length}/${board.cells.filter((cell) => cell.label).length}`
    : `미션 성공 ${board.cells.filter((cell) => cell.missionDone).length}/${board.cells.filter(hasMission).length}`;
  reset.disabled = !chickens && !board.cells.some((cell) => cell.done);
  for (const { element, direction } of lineResetGroups) {
    Array.from(element.children).forEach((button, index) => {
      button.disabled = !bingoLineIndices(board, direction, index).some((cellIndex) => isCellDone(board.cells[cellIndex]));
    });
  }
  board.cells.forEach((cell, index) => {
    const tile = tileElements[index];
    const row = editorRows[index];
    const done = isCellDone(cell);
    tile.label.textContent = cell.label || "—";
    const labelLength = [...cell.label].length;
    const scale = isMission()
      ? (labelLength <= 8 ? 15 : labelLength <= 20 ? 12 : labelLength <= 45 ? 9.5 : 7.5)
      : Math.max(23, Math.min(56, 110 / Math.max(1, labelLength)));
    tile.label.style.setProperty("--label-scale", String(scale));
    const missionExists = hasMission(cell);
    tile.mission.hidden = !missionExists;
    tile.missionText.textContent = cell.missionDone ? "성공" : "미션";
    tile.button.classList.toggle("bingo-cell--done", done);
    tile.button.classList.toggle("bingo-cell--empty", !cell.label);
    tile.button.classList.toggle("bingo-cell--mission", missionExists);
    tile.button.classList.toggle("bingo-cell--mission-done", !!cell.missionDone);
    tile.button.classList.toggle("bingo-cell--line", highlighted.has(index));
    const description = [
      `${index + 1}번 칸`, cell.label || "미입력", cell.missionName,
      cell.missionBalloons && `별풍선 ${Number(cell.missionBalloons).toLocaleString("ko-KR")}개`, cell.mission,
      cell.chickenNumber && `치킨 ${cell.chickenNumber}회 배정`,
      done && (isMission() ? "미션 성공" : "칸 성공"), cell.missionDone && "미션 성공", highlighted.has(index) && "빙고 완성",
    ].filter(Boolean).join(" · ");
    tile.button.title = description;
    tile.button.setAttribute("aria-label", description);
    for (const [field, input] of Object.entries(row.inputs)) {
      const value = cell[field] ?? "";
      if (!textDrafts.has(input) && !composingInputs.has(input) &&
          (document.activeElement !== input || (room && input.value.trim() !== value))) input.value = value;
    }
    row.done.disabled = !row.inputs.label.value.trim() || !!cell.chickenNumber;
    row.done.setAttribute("aria-pressed", String(done));
    if (isMission()) return;
    const balloons = Number(row.inputs.missionBalloons.value || 0);
    row.balloons.minus.disabled = balloons === 0;
    row.balloons.plus.disabled = balloons > MAX_BALLOONS - 100;
    row.missionDone.disabled = !balloons && !row.inputs.missionName.value.trim() && !row.inputs.mission.value.trim();
    row.missionDone.setAttribute("aria-pressed", String(!!cell.missionDone));
  });
  drawMissionList();
  drawLines(lines);
}

function mount(next) {
  board = next;
  selectedChicken = 0;
  boardColumn.hidden = false;
  settingsPanels.hidden = false;
  share.hidden = !api;
  const missionBoard = isMission();
  document.body.classList.toggle("bingo-mission-board", missionBoard);
  for (const element of [reset, chickenPanel, extraMissionPanel, recordedChickens]) {
    element.hidden = missionBoard;
  }
  playfield.style.setProperty("--bingo-columns", board.columns);
  playfield.style.setProperty("--bingo-rows", board.rows);
  if (missionBoard) for (const { element } of lineResetGroups) element.replaceChildren();
  else mountLineResets();
  grid.replaceChildren(lineLayer);
  editor.style.setProperty("--bingo-columns", board.columns);
  editor.replaceChildren();
  missionFields.replaceChildren();
  editorRows = [];
  tileElements = [];

  board.cells.forEach((_, index) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "bingo-cell";
    const label = document.createElement("span");
    label.className = "bingo-cell__label";
    const mission = document.createElement("span");
    mission.className = "bingo-cell__stamp bingo-cell__mission";
    mission.setAttribute("aria-hidden", "true");
    const icon = document.createElement("img");
    icon.src = "assets/favicon.png?v=1";
    icon.alt = "";
    const missionText = document.createElement("span");
    mission.append(icon, missionText);
    tile.append(label, mission);
    grid.append(tile);
    tileElements.push({ button: tile, label, mission, missionText });

    const row = document.createElement("div");
    row.className = "bingo-editor-row";
    const inputs = {};
    function addField(parent, field, title, maxLength) {
      const wrapper = document.createElement("label");
      wrapper.dataset.field = field;
      const heading = document.createElement("span");
      heading.textContent = field === "label" ? `${index + 1}번 칸` : title;
      wrapper.append(heading);
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = maxLength;
      input.required = field === "label";
      if (field === "label") input.placeholder = title;
      input.setAttribute("aria-label", `${index + 1}번 칸 ${title}`);
      bindTextInput(input, index, field);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) input.blur();
      });
      wrapper.append(input);
      parent.append(wrapper);
      inputs[field] = input;
      return input;
    }
    const labelInput = addField(row, "label", missionBoard ? "미션 입력" : "숫자 입력", labelLimit(board));
    tile.addEventListener("click", () => {
      if (!selectedChicken) {
        labelInput.focus();
        return;
      }
      if (!board.cells[index].label.trim()) {
        chickenHint.textContent = "숫자나 글자가 입력된 빙고칸을 선택하세요.";
        return;
      }
      const value = selectedChicken;
      selectedChicken = 0;
      drawChickenMarkers(board.chickenCount ?? 0);
      applyEdit({ index, field: "assignChicken", value });
    });
    const missionButton = document.createElement("button");
    missionButton.type = "button";
    missionButton.className = "bingo-button";
    missionButton.textContent = "미션 입력";
    missionButton.setAttribute("aria-label", `${index + 1}번 칸 미션 입력`);
    missionButton.setAttribute("aria-haspopup", "dialog");
    missionButton.setAttribute("aria-controls", missionDialog.id);
    if (!missionBoard) row.append(missionButton);

    function addSuccess(parent, field, title, relatedInputs) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `bingo-button bingo-button--${field}`;
      button.textContent = title;
      button.setAttribute("aria-label", `${index + 1}번 칸 ${title}`);
      for (const input of relatedInputs) {
        input.addEventListener("input", () => {
          button.disabled = !relatedInputs.some((item) => item.value.trim()) &&
            !(field === "missionDone" && Number(board.cells[index].missionBalloons));
          const cell = board.cells[index];
          if (field === "done" && cell.chickenNumber) button.disabled = true;
        });
      }
      button.addEventListener("click", () => {
        for (const input of relatedInputs) flushTextDraft(input);
        applyEdit({ index, field, value: !board.cells[index][field] });
      });
      parent.append(button);
      return button;
    }
    const done = addSuccess(row, "done", missionBoard ? "미션 성공" : "킬 성공", [labelInput]);
    if (missionBoard) {
      editor.append(row);
      editorRows.push({ inputs, done });
      return;
    }
    const missionGroup = document.createElement("div");
    missionGroup.className = "bingo-mission-group";
    const missionNameInput = addField(missionGroup, "missionName", "닉네임", 40);

    const balloonField = document.createElement("div");
    balloonField.className = "bingo-balloon-field";
    balloonField.textContent = "별풍선 개수";
    const balloonControls = document.createElement("div");
    balloonControls.className = "bingo-balloon-controls";
    balloonControls.setAttribute("role", "group");
    balloonControls.setAttribute("aria-label", `${index + 1}번 칸 미션 별풍선 개수`);
    const balloonValue = document.createElement("div");
    balloonValue.className = "bingo-balloon-value";
    const balloonInput = document.createElement("input");
    balloonInput.type = "text";
    balloonInput.inputMode = "numeric";
    balloonInput.maxLength = 9;
    balloonInput.placeholder = "0";
    balloonInput.setAttribute("aria-label", "별풍선 개수 직접 입력");
    const balloonUnit = document.createElement("span");
    balloonUnit.textContent = "개";
    balloonValue.append(balloonInput, balloonUnit);
    inputs.missionBalloons = balloonInput;
    function balloonButton(delta) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "bingo-button";
      button.textContent = delta > 0 ? "+" : "−";
      button.setAttribute("aria-label", `별풍선 100개 ${delta > 0 ? "올리기" : "내리기"}`);
      button.addEventListener("click", () => {
        flushTextDraft(balloonInput);
        applyEdit({ index, field: "missionBalloonsDelta", value: delta });
      });
      return button;
    }
    const minus = balloonButton(-100);
    const plus = balloonButton(100);
    balloonInput.addEventListener("input", () => {
      balloonInput.value = balloonInput.value.replace(/\D/g, "");
      const count = Number(balloonInput.value || 0);
      minus.disabled = count === 0;
      plus.disabled = count > MAX_BALLOONS - 100;
    });
    bindTextInput(balloonInput, index, "missionBalloons");
    balloonInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) balloonInput.blur();
    });
    balloonControls.append(minus, balloonValue, plus);
    balloonField.append(balloonControls);
    missionGroup.append(balloonField);

    const missionInput = addField(missionGroup, "mission", "내용", 180);
    const missionDone = addSuccess(row, "missionDone", "미션 성공", [missionNameInput, missionInput]);
    missionButton.addEventListener("click", () => {
      missionTitle.textContent = `${index + 1}번 칸 미션 입력`;
      missionFields.replaceChildren(missionGroup);
      missionDialog.showModal();
      missionNameInput.focus();
    });
    editor.append(row);
    editorRows.push({ inputs, done, missionDone, balloons: { minus, plus } });
  });
  draw();
}

function flushTextDraft(input) {
  const draft = textDrafts.get(input);
  if (!draft || draft.sending || composingInputs.has(input)) return;
  clearTimeout(draft.timer);
  draft.sending = true;
  applyEdit(draft.patch).finally(() => {
    if (textDrafts.get(input) !== draft) return;
    textDrafts.delete(input);
    draw();
  });
}

function bindTextInput(input, index, field) {
  function readValue() {
    if (field !== "missionBalloons") return input.value;
    const count = Number(input.value);
    return count ? String(count) : "";
  }

  function schedule() {
    const previous = textDrafts.get(input);
    clearTimeout(previous?.timer);
    const value = readValue();
    const draft = { patch: { index, field, value }, sending: false };
    textDrafts.set(input, draft);
    if (document.activeElement !== input) flushTextDraft(input);
    else if (value.trim()) draft.timer = setTimeout(() => flushTextDraft(input), 280);
  }

  input.addEventListener("compositionstart", () => {
    composingInputs.add(input);
    clearTimeout(textDrafts.get(input)?.timer);
  });
  input.addEventListener("compositionend", () => {
    composingInputs.delete(input);
    if (room) schedule();
  });
  input.addEventListener("input", (event) => {
    if (room && !event.isComposing && !composingInputs.has(input)) schedule();
  });
  input.addEventListener("change", () => {
    if (room) flushTextDraft(input);
    else applyEdit({ index, field, value: readValue() });
  });
  input.addEventListener("blur", () => flushTextDraft(input));
}

function showDuplicateLabel({ index, value }) {
  const input = editorRows[index].inputs.label;
  if (input.value === value) input.value = board.cells[index].label;
  status.textContent = `${index + 1}번 칸 · 이미 사용 중인 숫자나 글자입니다.`;
}

function applyEdit(patch) {
  if (!room) {
    if (patch.field === "label" && hasDuplicateLabel(board, patch.index, patch.value)) {
      showDuplicateLabel(patch);
    } else if (updateCell(board, patch)) {
      saveLocalBoard();
      draw();
    }
    return;
  }
  const targetRoom = room;
  pending += 1;
  const edit = queue.then(async () => {
    if (room !== targetRoom) return;
    const { index, field, value } = patch;
    if (typeof value === "string" && board.cells[index]?.[field] === value.trim()) return;
    const next = await request("/room", "PATCH", patch);
    if (room === targetRoom) {
      applySnapshot(next);
      status.textContent = liveSocket?.readyState === WebSocket.OPEN
        ? "실시간 공유 중" : "공유 중 · 변경사항 저장됨";
    }
  }).catch((error) => {
    if (room === targetRoom) {
      if (patch.field === "label" && error.status === 409) {
        showDuplicateLabel(patch);
        return;
      }
      draw();
      status.textContent = "변경사항을 저장하지 못했습니다. 해당 칸을 다시 입력해 주세요.";
    }
  }).finally(() => { pending -= 1; });
  queue = edit;
  return edit;
}

async function sync() {
  if (!room || !board || polling || document.hidden || liveSocket?.readyState === WebSocket.OPEN) return;
  const targetRoom = room;
  polling = true;
  try {
    const next = await request("/room");
    if (room === targetRoom) applySnapshot(next);
  } catch {
    // The next visible polling cycle retries a temporary connection failure.
  } finally {
    polling = false;
  }
}

function syncSetupSizes() {
  sizeGroup.hidden = setupForm.elements.boardType.value !== "normal";
}

function openSetup() {
  $("cancelSetup").hidden = !board;
  setupForm.reset();
  // 유형은 고르지 않은 상태로 열어 두 선택지만 보이게 하고, 크기는 현재 판에 맞춰 둔다.
  if (board && !isMission() && board.rows === board.columns && board.rows >= 4 && board.rows <= 6) {
    setupForm.elements.boardSize.value = String(board.rows);
  }
  syncSetupSizes();
  setup.showModal();
}

setupForm.addEventListener("change", syncSetupSizes);
$("newBoard").addEventListener("click", () => {
  if (connecting || pending) return;
  if (board && !room && (board.chickenCount || board.cells.some((cell) => cell.label || hasMission(cell))) &&
      !confirm("현재 빙고판을 새 판으로 바꿀까요?")) return;
  openSetup();
});
teamGroup.addEventListener("click", (event) => {
  const button = event.target.closest("[data-team]");
  if (button) showTeam(button.dataset.team);
});
reset.addEventListener("click", () => applyEdit({ field: "resetDone", value: true }));
chickenMinus.addEventListener("click", () => applyEdit({ field: "chickenDelta", value: -1 }));
chickenPlus.addEventListener("click", () => applyEdit({ field: "chickenDelta", value: 1 }));
chickenMarkers.addEventListener("click", (event) => {
  const marker = event.target.closest(".bingo-chicken-marker");
  if (!marker) return;
  const number = Number(marker.dataset.chicken);
  selectedChicken = selectedChicken === number ? 0 : number;
  drawChickenMarkers(board.chickenCount ?? 0);
});
$("cancelSetup").addEventListener("click", () => setup.close());
setup.addEventListener("cancel", (event) => { if (!board) event.preventDefault(); });
setupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const type = setupForm.elements.boardType.value;
  const size = type === "mission" ? MISSION_SIZE : Number(setupForm.elements.boardSize.value);
  if (type !== "mission" && (type !== "normal" || !Number.isInteger(size) || size < 4 || size > 6)) return;
  setRoom("");
  mount(makeBoard(size, size, type));
  saveLocalBoard();
  setup.close();
});

function shareNotice(copied) {
  return copied
    ? "공유 링크를 복사했습니다. 링크를 받은 사람은 함께 편집할 수 있습니다."
    : "공유 방이 열렸습니다. 주소창의 링크를 복사해 주세요.";
}

share.addEventListener("click", () => {
  if (!api || !board || connecting || pending) return;
  shareForm.reset();
  shareError.textContent = "";
  shareDialog.showModal();
});

shareCancel.addEventListener("click", () => shareDialog.close());

shareDialog.addEventListener("cancel", (event) => {
  if (connecting) event.preventDefault();
});

shareForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (connecting) return;
  connecting = true;
  shareSubmit.disabled = true;
  shareCancel.disabled = true;
  shareError.textContent = "";
  let tab;
  let opened = false;
  try {
    const invite = new URL(location.pathname, location.origin);
    const password = sharePassword.value;
    const link = (async () => {
      let pair = teams;
      if (pair) {
        await request("/room/share", "POST", { password });
      } else {
        const createRoom = async (next) => {
          const { token } = await request("/rooms", "POST", { password, board: next });
          if (!roomPattern.test(token)) throw new Error("Invalid room token");
          return token;
        };
        const shared = room;
        const ours = shared || await createRoom(board);
        // 상대팀 판은 같은 종류와 크기의 빈 판으로 시작한다.
        const theirs = await createRoom(makeBoard(board.rows, board.columns, board.mode));
        pair = { ours, theirs };
        // 이미 공유 중이던 판은 이 탭에도 팀 버튼을 붙인다.
        if (shared) {
          teams = pair;
          setRoom(shared);
          connectLive();
        }
      }
      invite.hash = teamHash(pair);
      return invite.href;
    })();

    // Keep the submit gesture active while the server verifies the password.
    const clipboard = navigator.clipboard;
    let copy = Promise.resolve(false);
    if (clipboard?.write && typeof ClipboardItem === "function") {
      try {
        const text = link.then((url) => new Blob([url], { type: "text/plain" }));
        void text.catch(() => {});
        copy = clipboard.write([new ClipboardItem({ "text/plain": text })]).then(() => true, () => false);
      } catch {
        // Browsers without ClipboardItem support can still use writeText.
      }
    }
    // Reserve a tab before awaiting verification so the browser sees a user gesture.
    tab = window.open("", "_blank");
    if (tab) {
      tab.opener = null;
      tab.document.title = "빙고판";
      tab.document.body.textContent = "비밀번호를 확인하는 중입니다.";
    }

    const url = await link;
    let copied = await copy;
    if (!copied) {
      // Opening the tab can move focus away from the original page.
      const activeClipboard = tab && !tab.closed ? tab.navigator.clipboard : clipboard;
      if (activeClipboard?.writeText) {
        copied = await activeClipboard.writeText(url).then(() => true, () => false);
      }
    }
    if (tab && !tab.closed) {
      invite.searchParams.set("share-copy", copied ? "1" : "0");
      tab.location.replace(invite);
      opened = true;
      status.textContent = copied
        ? shareNotice(true)
        : "새 탭에서 공유 방을 열었습니다. 새 탭의 주소를 복사해 주세요.";
    } else {
      const openLink = document.createElement("a");
      openLink.href = url;
      openLink.target = "_blank";
      openLink.rel = "noopener noreferrer";
      openLink.textContent = "공유 빙고판 열기";
      status.replaceChildren(copied ? "공유 링크를 복사했습니다. " : "", openLink);
    }
    shareDialog.close();
    shareForm.reset();
  } catch (error) {
    if (error.status === 401) {
      shareError.textContent = "비밀번호가 올바르지 않습니다.";
      sharePassword.select();
    } else if (error.status === 429) {
      shareError.textContent = "입력 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.";
    } else {
      shareError.textContent = "공유 링크를 준비하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    }
  } finally {
    if (!opened) tab?.close();
    connecting = false;
    shareSubmit.disabled = false;
    shareCancel.disabled = false;
  }
});

if (requestedRoom) {
  const url = new URL(location.href);
  const copyResult = url.searchParams.get("share-copy");
  if (copyResult !== null) {
    url.searchParams.delete("share-copy");
    history.replaceState(null, "", url);
  }
  const notice = copyResult === null ? "" : shareNotice(copyResult === "1");
  connecting = true;
  status.textContent = "공유 빙고판을 여는 중…";
  try {
    if (!api || !roomPattern.test(requestedRoom)) throw new Error("Invalid room");
    if (roomPattern.test(requestedRival ?? "")) teams = { ours: requestedRoom, theirs: requestedRival };
    room = teams && linkParams.get("view") === "rival" ? teams.theirs : requestedRoom;
    const next = await request("/room");
    if (!validBoard(next)) throw new Error("Invalid board");
    mount(next);
    drawTeams();
    status.textContent = notice || "공유 중 · 이 링크를 가진 사람이 함께 편집할 수 있습니다.";
    connectLive(notice || undefined);
  } catch {
    room = "";
    teams = null;
    status.textContent = "공유 빙고판을 열 수 없습니다. 링크를 확인하거나 새 판을 만들어 주세요.";
  } finally {
    connecting = false;
  }
} else {
  const url = new URL(location.href);
  const createNew = url.searchParams.get("new") === "1";
  if (createNew) {
    url.searchParams.delete("new");
    history.replaceState(null, "", url);
  }
  const saved = storedBoard();
  if (saved) mount(saved);
  if (createNew || !saved) openSetup();
}
if (api) setInterval(sync, 2500);
