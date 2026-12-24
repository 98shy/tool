const API = "https://tool-land-records.lol-champion-tracker.workers.dev/pubg";
const TYPES = { funding: "펀딩 킬내기", factory: "공장", bingo: "빙고미션 킬내기" };
const RESULTS = { win: "승", draw: "무", loss: "패" };
const PAGE_SIZE = 10;
const BALANCE_SIZE = 6;
const byId = (id) => document.getElementById(id);

const dialog = byId("pubgDialog");
const passwordForm = byId("pubgPasswordForm");
const editor = byId("pubgEditor");
const fields = editor.elements;
const status = byId("pubgDialogStatus");
const loadStatus = byId("pubgLoadStatus");
const month = byId("pubgMonth");
const ownTeam = byId("pubgOwnTeam");
const opponents = byId("pubgOpponents");
const listMore = byId("pubgListMore");
const balanceMore = byId("pubgBalanceMore");

let records = null;
let credential = "";
let recordId = "";
let busy = false;
let requestVersion = 0;
let listLimit = PAGE_SIZE;
let balanceLimit = BALANCE_SIZE;

for (const [container, name, label] of [[ownTeam, "team", "우리 팀"], [opponents, "opponents", "상대 팀"]]) {
  for (let index = 1; index <= 4; index += 1) {
    const input = document.createElement("input");
    input.name = name;
    input.required = true;
    input.maxLength = 40;
    input.autocomplete = "off";
    input.placeholder = `멤버 ${index}`;
    input.setAttribute("aria-label", `${label} 멤버 ${index}`);
    container.append(input);
  }
}

function monthLabel(value) {
  const [year, number] = value.split("-");
  return `${year}년 ${Number(number)}월`;
}

function render() {
  const selectedMonth = month.value;
  const months = [...new Set((records ?? []).map(({ date }) => date.slice(0, 7)))].sort().reverse();
  month.replaceChildren(new Option("전체 기간", ""), ...months.map((value) => new Option(monthLabel(value), value)));
  month.value = months.includes(selectedMonth) ? selectedMonth : "";
  month.disabled = !months.length;
  const filtered = (records ?? []).filter(({ date }) => !month.value || date.startsWith(month.value));
  byId("pubgList").replaceChildren(...filtered.slice(0, listLimit).map(recordRow));
  byId("pubgListEmpty").hidden = records === null || filtered.length > 0;
  listMore.hidden = filtered.length <= listLimit;
  renderBalances(filtered);
}

function recordRow(record) {
  const row = document.createElement("article");
  row.className = "pubg-record-row";
  const isFactory = record.type === "factory";
  const values = [
    ["날짜", record.date],
    ["구분", TYPES[record.type]],
    ["멤버", ""],
    ["밸런스", record.balance || "—"],
    ["점수", isFactory ? String(record.score) : `${record.score} : ${record.opponentScore}`],
    ["등수", record.surrendered ? "서렌" : record.rank ? `${record.rank}위` : "—"],
    ["승패", RESULTS[record.result]],
  ];
  for (const [label, value] of values) {
    const cell = document.createElement("div");
    const mobileLabel = document.createElement("span");
    mobileLabel.className = "history-cell__label";
    mobileLabel.textContent = label;
    cell.append(mobileLabel);
    if (label === "멤버") {
      cell.className = "pubg-record-members";
      cell.append(teamLine("우리 팀", record.team));
      if (!isFactory) cell.append(teamLine("상대 팀", record.opponents));
    } else {
      const text = document.createElement("span");
      text.textContent = value;
      if (label === "승패") text.className = `pubg-record-result is-${record.result}`;
      cell.append(text);
    }
    row.append(cell);
  }
  return row;
}

function teamLine(label, team) {
  const line = document.createElement("span");
  line.className = "pubg-record-team";
  const tag = document.createElement("span");
  tag.textContent = label;
  line.append(tag, team.join(" · "));
  return line;
}

function renderBalances(filtered) {
  const grouped = new Map();
  for (const record of filtered) {
    if (!record.balance) continue;
    if (!grouped.has(record.balance)) grouped.set(record.balance, []);
    grouped.get(record.balance).push(record);
  }
  const groups = [...grouped.entries()].sort(([nameA, a], [nameB, b]) => b.length - a.length || nameA.localeCompare(nameB, "ko"));
  byId("pubgBalancesEmpty").hidden = records === null || !!groups.length;
  balanceMore.hidden = groups.length <= balanceLimit;
  byId("pubgBalances").replaceChildren(...groups.slice(0, balanceLimit).map(([name, matches]) => {
    const counts = { win: 0, draw: 0, loss: 0 };
    const details = document.createElement("details");
    details.className = "pubg-balance";
    const summary = document.createElement("summary");
    const title = document.createElement("strong");
    title.textContent = name;
    const score = document.createElement("span");
    const list = document.createElement("ul");
    for (const match of matches) {
      counts[match.result] += 1;
      const item = document.createElement("li");
      for (const value of [match.date, TYPES[match.type], `${match.score} : ${match.opponentScore}`, RESULTS[match.result]]) {
        const text = document.createElement("span");
        text.textContent = value;
        item.append(text);
      }
      list.append(item);
    }
    score.textContent = `${matches.length}전 ${counts.win}승 ${counts.draw}무 ${counts.loss}패`;
    summary.append(title, score);
    details.append(summary, list);
    return details;
  }));
}

function updateEditor() {
  const isFactory = fields.type.value === "factory";
  opponents.hidden = isFactory;
  for (const input of opponents.querySelectorAll("input")) input.disabled = isFactory;
  byId("pubgPairingHint").hidden = isFactory;
  byId("pubgOpponentScore").hidden = isFactory;
  fields.opponentScore.disabled = isFactory;
  byId("pubgFactoryFields").hidden = !isFactory;
  fields.surrendered.disabled = !isFactory;
  const usePlacement = isFactory && !fields.surrendered.checked;
  fields.rank.disabled = !usePlacement;
  const resultGroup = byId("pubgFactoryResult");
  resultGroup.disabled = !usePlacement;
  resultGroup.hidden = !usePlacement;
}

async function refresh() {
  const version = ++requestVersion;
  try {
    const response = await fetch(`${API}/records`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (version !== requestVersion) return;
    records = data;
    loadStatus.hidden = true;
    render();
  } catch {
    if (version !== requestVersion) return;
    loadStatus.hidden = false;
    loadStatus.textContent = "전적을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
  }
}

function setBusy(isBusy) {
  busy = isBusy;
  dialog.querySelectorAll("button").forEach((button) => { button.disabled = isBusy; });
}

async function request(path, payload) {
  setBusy(true);
  status.textContent = "";
  try {
    const response = await fetch(`${API}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, password: credential }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) return response;
    const messages = {
      400: "이름, 점수, 등수 입력을 확인해 주세요.",
      401: "관리자 비밀번호가 맞지 않습니다.",
      429: "잠시 후 다시 시도해 주세요.",
    };
    status.textContent = messages[response.status] ?? "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  } catch {
    status.textContent = "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  } finally {
    setBusy(false);
  }
  return null;
}

byId("pubgAdd").addEventListener("click", () => {
  passwordForm.reset();
  passwordForm.hidden = false;
  editor.reset();
  editor.hidden = true;
  status.textContent = "";
  const now = new Date();
  fields.date.value = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((value) => String(value).padStart(2, "0")).join("-");
  recordId = crypto.randomUUID();
  updateEditor();
  dialog.showModal();
  passwordForm.elements.password.focus();
});

passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  credential = passwordForm.elements.password.value;
  passwordForm.reset();
  if (await request("authorize", {})) {
    passwordForm.hidden = true;
    editor.hidden = false;
    fields.date.focus();
  } else {
    credential = "";
    passwordForm.elements.password.focus();
  }
});

editor.addEventListener("change", (event) => {
  if (event.target.name === "type" || event.target.name === "surrendered") updateEditor();
});
editor.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const data = new FormData(editor);
  const isFactory = data.get("type") === "factory";
  const team = data.getAll("team").map((name) => name.trim());
  const otherTeam = data.getAll("opponents").map((name) => name.trim());
  if ([...team, ...otherTeam].some((name) => !name)) {
    status.textContent = "멤버 이름을 모두 입력해 주세요.";
    return;
  }
  const record = {
    date: data.get("date"), type: data.get("type"), team, opponents: otherTeam,
    score: Number(data.get("score")), opponentScore: isFactory ? null : Number(data.get("opponentScore")),
    rank: data.has("rank") ? Number(data.get("rank")) : null,
    surrendered: data.has("surrendered"), result: data.get("result"),
  };
  const response = await request("records", { action: "add", id: recordId, record });
  if (!response) return;
  try {
    const data = await response.json();
    ++requestVersion;
    records = data;
    month.value = "";
    listLimit = PAGE_SIZE;
    loadStatus.hidden = true;
    render();
    dialog.close();
  } catch {
    status.textContent = "저장 결과를 확인하지 못했습니다. 다시 시도해 주세요.";
  }
});

dialog.addEventListener("cancel", (event) => { if (busy) event.preventDefault(); });
dialog.addEventListener("close", () => { credential = ""; });
dialog.querySelectorAll("[data-close-pubg]").forEach((button) => button.addEventListener("click", () => dialog.close()));
month.addEventListener("change", () => {
  listLimit = PAGE_SIZE;
  balanceLimit = BALANCE_SIZE;
  render();
});
listMore.addEventListener("click", () => { listLimit += PAGE_SIZE; render(); });
balanceMore.addEventListener("click", () => { balanceLimit += BALANCE_SIZE; renderBalances(records.filter(({ date }) => !month.value || date.startsWith(month.value))); });
window.addEventListener("focus", () => { if (!dialog.open) refresh(); });
refresh();
