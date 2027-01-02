const DDRAGON_ROOT = "https://ddragon.leagueoflegends.com";
const FALLBACK_VERSION = "16.18.1";
const RECORDS_ENDPOINT = "https://tool-land-records.lol-champion-tracker.workers.dev";
const HISTORY_PAGE_SIZE = 10;
const LAND_RESULT_LABELS = { win: "승", draw: "무", loss: "패" };
const BALANCE_PAGE_SIZE = 6;
const CHAMPION_STATS_ROW_STEP = 4;
const MAX_STAKE = 10_000_000;
const LAND_RECORDS_STORAGE_KEY = "lol-champion-tracker:land-records-v1";

const ui = {
  list: document.querySelector("#historyList"),
  listMore: document.querySelector("#historyListMore"),
  empty: document.querySelector("#historyEmpty"),
  emptyTitle: document.querySelector("#historyEmptyTitle"),
  emptyGuide: document.querySelector("#historyEmptyGuide"),
  year: document.querySelector("#historyYear"),
  month: document.querySelector("#historyMonth"),
  kind: document.querySelector("#historyKindFilter"),
  listTotals: document.querySelector("#historyListTotals"),
  resultChart: document.querySelector("#historyResultChart"),
  totalScore: document.querySelector("#historyTotalScore"),
  totalRate: document.querySelector("#historyTotalRate"),
  totalSettlement: document.querySelector("#historyTotalSettlement"),
  overallRecord: document.querySelector("#historyOverallRecord"),
  topBalances: document.querySelector("#historyTopBalances"),
  topBalancesEmpty: document.querySelector("#historyTopBalancesEmpty"),
  topChampions: document.querySelector("#historyTopChampions"),
  topChampionsEmpty: document.querySelector("#historyTopChampionsEmpty"),
  balanceSummary: document.querySelector("#historyBalanceSummary"),
  balanceMore: document.querySelector("#historyBalanceMore"),
  championStats: document.querySelector("#historyChampionStats"),
  championStatsSearch: document.querySelector("#historyChampionStatsSearch"),
  championStatsToggle: document.querySelector("#historyChampionStatsToggle"),
  championStatsEmpty: document.querySelector("#historyChampionStatsEmpty"),
  updatedAt: document.querySelector("#historyUpdatedAt"),
  loadStatus: document.querySelector("#historyLoadStatus"),
};

let ddragonVersion = FALLBACK_VERSION;
let championData = new Map();
let championDataLoaded = false;
let championStatsRows = CHAMPION_STATS_ROW_STEP;
let historyListLimit = HISTORY_PAGE_SIZE;
let balanceListLimit = BALANCE_PAGE_SIZE;
let sharedRecords = null;
let refreshSequence = 0;

function readLandRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAND_RECORDS_STORAGE_KEY));
    if (!Array.isArray(saved)) return [];
    return saved.filter((record) => record && Number.isFinite(Number(record.createdAt)));
  } catch {
    return [];
  }
}

function recordKey(record) {
  return `${String(record.id ?? "record")}:${String(record.createdAt)}`;
}

function displayDate(record) {
  const date = new Date(`${selectedDate(record)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "날짜 미상";
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  return `${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${weekdays[date.getUTCDay()]})`;
}

function formatSettlement(value) {
  return `${value > 0 ? "+" : ""}${value.toLocaleString("ko-KR")}개`;
}

function recordTotals(record) {
  const wins = Math.max(0, Number.parseInt(record.wins, 10) || 0);
  const losses = Math.max(0, Number.parseInt(record.losses, 10) || 0);
  const stake = Math.max(0, Number.parseInt(record.stake, 10) || 0);
  const storedSettlement = Number(record.settlement);
  const settlement = Number.isFinite(storedSettlement) ? storedSettlement : (wins - losses) * stake;
  return { wins, losses, settlement };
}

function getLandResult(wins, losses) {
  return wins > losses ? "win" : wins < losses ? "loss" : "draw";
}

function createCell(label, content, className = "") {
  const cell = document.createElement("div");
  cell.className = `history-cell ${className}`.trim();
  const labelElement = document.createElement("span");
  labelElement.className = "history-cell__label";
  labelElement.textContent = label;
  cell.append(labelElement, content);
  return cell;
}

function createTextValue(text, className = "") {
  const value = document.createElement("strong");
  value.className = className;
  value.textContent = text;
  return value;
}

function normalizedChampions(record) {
  const champions = Array.isArray(record.champions) ? record.champions : [];
  return champions.map((champion) => typeof champion === "string"
    ? { id: champion, result: null }
    : champion
  ).filter((champion) => champion?.id);
}

function createChampionPortrait(id) {
  const champion = championData.get(id);
  const image = document.createElement("img");
  image.src = `${DDRAGON_ROOT}/cdn/${ddragonVersion}/img/champion/${champion?.image.full ?? `${id}.png`}`;
  image.alt = champion?.name ?? "챔피언 이름 미상";
  image.title = image.alt;
  image.width = 36;
  image.height = 36;
  image.loading = "lazy";
  image.className = "history-champion";
  return image;
}

function rankedChampionStats(records) {
  const stats = new Map();
  for (const record of records) {
    for (const { id, result } of normalizedChampions(record)) {
      if (!stats.has(id)) stats.set(id, { id, games: 0, wins: 0, losses: 0 });
      const entry = stats.get(id);
      entry.games += 1;
      if (result === "win") entry.wins += 1;
      if (result === "loss") entry.losses += 1;
    }
  }

  return [...stats.values()].sort((a, b) =>
    b.games - a.games || b.wins - a.wins || (championData.get(a.id)?.name ?? String(a.id)).localeCompare(championData.get(b.id)?.name ?? String(b.id), "ko-KR"));
}

function createChampionStatsItem({ id, games, wins, losses }) {
  const item = document.createElement("li");
  item.className = "history-champion-stats__item";
  const image = createChampionPortrait(id);
  const details = document.createElement("div");
  const name = createTextValue(image.alt, "history-champion-stats__name");
  image.alt = "";
  const summary = document.createElement("p");
  const decided = wins + losses;
  const unknown = games - decided;
  summary.textContent = `${wins}승 ${losses}패${unknown ? ` · 결과 미기록 ${unknown}회` : ""}`;
  details.append(name, summary);
  const rate = document.createElement("div");
  rate.className = "history-champion-stats__rate";
  const rateLabel = document.createElement("span");
  rateLabel.textContent = "승률";
  const value = createTextValue(decided ? `${Math.round(wins / decided * 100)}%` : "—");
  // 배틀그라운드 전적의 궁합 색: 이긴 쪽이 많으면 초록, 진 쪽이 많으면 빨강.
  if (wins !== losses) value.classList.add(wins > losses ? "is-win" : "is-loss");
  rate.append(rateLabel, value);
  item.append(image, details, rate);
  return item;
}

function renderChampionStats(records) {
  const query = normalizeSearchText(ui.championStatsSearch.value);
  const items = rankedChampionStats(records)
    .filter(({ id }) => matchesChampionSearch(championData.get(id) ?? { id, name: id }, query))
    .map(createChampionStatsItem);
  ui.championStats.replaceChildren(...items);
  ui.championStats.hidden = !items.length;
  ui.championStatsEmpty.hidden = sharedRecords === null || !!items.length;
  ui.championStatsEmpty.textContent = query ? "검색 조건에 맞는 챔피언 기록이 없습니다." : "저장된 챔피언 기록이 없습니다.";
  updateChampionStatsPreview();
}

function updateChampionStatsPreview() {
  const { children } = ui.championStats;
  // auto-fill keeps the column count stable when the remaining cards are hidden.
  const columns = getComputedStyle(ui.championStats).gridTemplateColumns.trim().split(/\s+/).length;
  const previewCount = columns * CHAMPION_STATS_ROW_STEP;
  const visibleCount = columns * championStatsRows;
  for (let index = 0; index < children.length; index += 1) {
    children[index].hidden = index >= visibleCount;
  }
  ui.championStatsToggle.hidden = children.length <= previewCount;
  ui.championStatsToggle.textContent = visibleCount >= children.length ? "접기" : "더보기";
  ui.championStatsToggle.setAttribute("aria-expanded", String(championStatsRows > CHAMPION_STATS_ROW_STEP));
}

ui.championStatsSearch.addEventListener("input", () => {
  championStatsRows = CHAMPION_STATS_ROW_STEP;
  renderChampionStats(yearRecords());
});

ui.championStatsToggle.addEventListener("click", () => {
  championStatsRows = ui.championStats.lastElementChild?.hidden
    ? championStatsRows + CHAMPION_STATS_ROW_STEP
    : CHAMPION_STATS_ROW_STEP;
  updateChampionStatsPreview();
});
new ResizeObserver(updateChampionStatsPreview).observe(ui.championStats);

function getBalance(record) {
  if (typeof record.balance === "string") return record.balance;
  return typeof record.opponent === "string" ? record.opponent : "";
}

function createBalanceText(value) {
  const balanceText = document.createElement("strong");
  balanceText.className = "history-balance__text";
  balanceText.textContent = value;
  return balanceText;
}

function renderLatestSavedAt(records) {
  const latestSavedAt = records.reduce((latest, record) => {
    const timestamp = Number(record.updatedAt ?? record.createdAt);
    return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest;
  }, 0);
  ui.updatedAt.textContent = latestSavedAt
    ? `최근 저장 ${new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit" }).format(new Date(latestSavedAt))}`
    : "최근 저장 기록 없음";
}

function rankedBalanceGroups(records) {
  const groups = new Map();
  records.forEach((record) => {
    const balance = getBalance(record).trim() || "미입력";
    if (!groups.has(balance)) groups.set(balance, {
      balance,
      landWins: 0,
      landDraws: 0,
      landLosses: 0,
      settlement: 0,
      records: [],
    });
    const group = groups.get(balance);
    const { wins, losses, settlement } = recordTotals(record);
    const landResult = getLandResult(wins, losses);
    if (landResult === "win") group.landWins += 1;
    else if (landResult === "loss") group.landLosses += 1;
    else group.landDraws += 1;
    group.settlement += settlement;
    group.records.push({ kind: record.kind, date: record.date, createdAt: record.createdAt, wins, losses, settlement, landResult });
  });

  return [...groups.values()].sort((a, b) => {
    const countDifference = b.records.length - a.records.length;
    if (countDifference) return countDifference;
    if (a.balance === "미입력") return 1;
    if (b.balance === "미입력") return -1;
    return a.balance.localeCompare(b.balance, "ko");
  });
}

function renderBalanceSummary(records) {
  const groups = rankedBalanceGroups(records);
  const fragment = document.createDocumentFragment();
  groups.slice(0, balanceListLimit).forEach((group, groupIndex) => {
    const summaryGroup = document.createElement("div");
    summaryGroup.className = "history-summary__group";
    const row = document.createElement("div");
    row.className = "history-summary__row";
    const balance = document.createElement("button");
    balance.type = "button";
    balance.className = "history-summary__balance";
    balance.dataset.action = "toggle-balance-results";
    balance.setAttribute("aria-expanded", "false");
    const detailId = `balance-results-${groupIndex}`;
    balance.setAttribute("aria-controls", detailId);
    const arrow = document.createElement("span");
    arrow.className = "history-summary__arrow";
    arrow.setAttribute("aria-hidden", "true");
    const balanceName = createTextValue(group.balance);
    balance.append(arrow, balanceName);
    const lands = createTextValue(`${group.landWins}승 ${group.landDraws}무 ${group.landLosses}패`);
    const settlementClass = group.settlement > 0 ? "is-positive" : group.settlement < 0 ? "is-negative" : "";
    const settlement = createTextValue(formatSettlement(group.settlement), settlementClass);
    const payout = document.createElement("div");
    payout.className = "history-summary__payout";
    const payoutLabel = document.createElement("span");
    payoutLabel.textContent = "누적 결산";
    payout.append(payoutLabel, settlement);
    row.append(balance, lands, payout);

    const details = document.createElement("div");
    details.id = detailId;
    details.className = "history-summary__details";
    details.hidden = true;
    details.tabIndex = 0;
    details.setAttribute("role", "region");
    details.setAttribute("aria-label", `${group.balance} 상세 전적`);
    group.records.slice().sort(compareRecordDates).forEach((item) => {
      const detail = document.createElement("div");
      detail.className = "history-summary__detail";
      const date = document.createElement("span");
      date.textContent = displayDate(item);
      const score = createTextValue(`${item.wins}승 ${item.losses}패`, "history-summary__detail-score");
      const result = document.createElement("strong");
      result.className = `history-summary__result history-summary__result--${item.landResult}`;
      result.textContent = LAND_RESULT_LABELS[item.landResult];
      const detailSettlementClass = item.settlement > 0 ? "is-positive" : item.settlement < 0 ? "is-negative" : "";
      const detailSettlement = createTextValue(item.kind === "ck" ? "—" : formatSettlement(item.settlement), `history-summary__detail-settlement ${detailSettlementClass}`.trim());
      detail.append(date, score, result, detailSettlement);
      details.append(detail);
    });
    summaryGroup.append(row, details);
    fragment.append(summaryGroup);
  });

  if (!groups.length) {
    const empty = document.createElement("p");
    empty.className = "history-summary__empty";
    empty.textContent = "저장된 밸런스 전적이 없습니다.";
    fragment.append(empty);
  }
  ui.balanceSummary.replaceChildren(fragment);
  const complete = balanceListLimit >= groups.length;
  ui.balanceMore.hidden = groups.length <= BALANCE_PAGE_SIZE;
  ui.balanceMore.textContent = complete ? "접기" : "더보기";
  ui.balanceMore.dataset.action = complete ? "collapse" : "expand";
  ui.balanceMore.setAttribute("aria-expanded", String(balanceListLimit > BALANCE_PAGE_SIZE));
}

ui.balanceMore.addEventListener("click", () => {
  const collapse = ui.balanceMore.dataset.action === "collapse";
  const nextGroupIndex = balanceListLimit;
  balanceListLimit = collapse ? BALANCE_PAGE_SIZE : balanceListLimit + BALANCE_PAGE_SIZE;
  renderBalanceSummary(yearRecords());
  if (!collapse) ui.balanceSummary.children[nextGroupIndex]?.querySelector(".history-summary__balance").focus();
});

function setBalanceDetails(group, expanded) {
  group.classList.toggle("is-open", expanded);
  group.querySelector(".history-summary__details").hidden = !expanded;
  group.querySelector(".history-summary__balance").setAttribute("aria-expanded", String(expanded));
}

document.addEventListener("click", (event) => {
  const button = event.target.closest(".history-summary__balance");
  const openGroup = ui.balanceSummary.querySelector(".is-open");
  const group = button?.closest(".history-summary__group");
  if (openGroup && (button || !openGroup.contains(event.target))) setBalanceDetails(openGroup, false);
  if (group && group !== openGroup) setBalanceDetails(group, true);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const group = ui.balanceSummary.querySelector(".is-open");
  if (!group) return;
  if (group.contains(document.activeElement)) group.querySelector(".history-summary__balance").focus();
  setBalanceDetails(group, false);
});

function recordMonth(record) {
  return selectedDate(record).slice(0, 7);
}

function renderMonthOptions(records) {
  const selected = ui.month.value;
  const months = new Set(records.map(recordMonth));
  if (selected && selected.startsWith(ui.year.value)) months.add(selected);
  const options = [...months].sort().reverse().map((month) => {
    const [year, number] = month.split("-");
    return new Option(`${year}년 ${Number(number)}월`, month);
  });
  ui.month.replaceChildren(new Option("전체 기간", ""), ...options);
  ui.month.value = months.has(selected) ? selected : "";
  ui.month.disabled = !months.size;
}

// 연도를 고르면 화면의 모든 통계와 목록이 그 해의 기록만 쓴다.
function yearRecords() {
  return (sharedRecords ?? []).filter((record) => selectedDate(record).startsWith(ui.year.value));
}

function renderYearOptions() {
  // 처음 채울 때는 올해를 고른 채로 시작한다. 주소에 ?year=가 있으면 그 연도다.
  const selected = ui.year.options.length > 1 ? ui.year.value
    : new URLSearchParams(location.search).get("year") ?? String(new Date().getFullYear());
  const years = new Set((sharedRecords ?? []).map(selectedDate).map((date) => date.slice(0, 4)));
  years.add(String(new Date().getFullYear()));
  if (/^\d{4}$/.test(selected)) years.add(selected);  // 전적을 읽기 전에도 고른 연도가 남게 한다.
  ui.year.replaceChildren(new Option("전체 연도", ""), ...[...years].sort().reverse().map((value) => new Option(`${value}년`, value)));
  ui.year.value = selected;
}

function renderHistory() {
  renderYearOptions();
  const records = yearRecords();
  renderMonthOptions(records);
  renderHistoryList(records);
  if (sharedRecords) renderBalanceSummary(records);
  renderChampionStats(records);
}

function renderHistoryListTotals(records, showRecent) {
  const groups = rankedBalanceGroups(records);
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let settlement = 0;
  for (const group of groups) {
    wins += group.landWins;
    draws += group.landDraws;
    losses += group.landLosses;
    settlement += group.settlement;
  }

  const matches = records.length;
  const decided = wins + losses;
  ui.listTotals.hidden = sharedRecords === null;
  const breakdown = [["win", wins], ["draw", draws], ["loss", losses]].map(([result, count]) =>
    createTextValue(` ${count}${LAND_RESULT_LABELS[result]}`, `is-${result}`));
  ui.totalScore.replaceChildren(`${showRecent ? "최근 " : ""}${matches}전`, ...breakdown);
  ui.totalRate.textContent = decided ? `${Math.round(wins / decided * 100)}%` : "—";
  ui.resultChart.style.setProperty("--win-end", `${matches ? wins / matches * 100 : 0}%`);
  ui.resultChart.style.setProperty("--draw-end", `${matches ? (wins + draws) / matches * 100 : 0}%`);
  ui.resultChart.classList.toggle("is-empty", !matches);
  ui.totalSettlement.textContent = formatSettlement(settlement);
  ui.totalSettlement.classList.toggle("is-positive", settlement > 0);
  ui.totalSettlement.classList.toggle("is-negative", settlement < 0);

  const items = groups.filter(({ balance }) => balance !== "미입력").slice(0, 3).map((group) => {
    const item = document.createElement("li");
    const score = document.createElement("span");
    score.textContent = `${group.records.length}전 ${group.landWins}승 ${group.landDraws}무 ${group.landLosses}패`;
    item.append(createBalanceText(group.balance), score);
    return item;
  });
  ui.topBalances.replaceChildren(...items);
  ui.topBalancesEmpty.hidden = !!items.length;

  const champions = rankedChampionStats(records).slice(0, 3).map(createChampionStatsItem);
  ui.topChampions.replaceChildren(...champions);
  ui.topChampionsEmpty.hidden = !!champions.length;
}

function renderHistoryList(records) {
  const month = ui.month.value;
  const kind = ui.kind.value;
  const visibleRecords = records.filter((record) => (!month || recordMonth(record) === month)
    && (!kind || (record.kind === "ck" ? "ck" : "land") === kind));
  const fragment = document.createDocumentFragment();

  visibleRecords.sort(compareRecordDates);
  renderHistoryListTotals(month ? visibleRecords : visibleRecords.slice(0, HISTORY_PAGE_SIZE), !month);
  const overall = { win: 0, draw: 0, loss: 0 };
  for (const record of visibleRecords) {
    const { wins, losses } = recordTotals(record);
    overall[getLandResult(wins, losses)] += 1;
  }
  const decided = overall.win + overall.loss;
  const rate = decided ? `${Math.round(overall.win / decided * 100)}%` : "—";
  ui.overallRecord.textContent = `총 ${visibleRecords.length}전 · ${overall.win}승 ${overall.draw}무 ${overall.loss}패 · 승률 ${rate}`;

  visibleRecords.slice(0, historyListLimit).forEach((record) => {
    const { wins, losses, settlement } = recordTotals(record);
    const row = document.createElement("article");
    row.className = "history-row";
    row.dataset.recordId = record.id;
    const champions = document.createElement("div");
    champions.className = "history-champions";

    let matchedWins = 0;
    let matchedLosses = 0;
    normalizedChampions(record).forEach((savedChampion) => {
      if (savedChampion.result === "win") matchedWins += 1;
      if (savedChampion.result === "loss") matchedLosses += 1;
      const image = createChampionPortrait(savedChampion.id);
      if (savedChampion.result === "win" || savedChampion.result === "loss") {
        image.classList.add(`history-champion--${savedChampion.result}`);
      }
      champions.append(image);
    });

    for (const [result, count] of [["win", wins - matchedWins], ["loss", losses - matchedLosses]]) {
      for (let index = 0; index < count; index += 1) {
        const slot = document.createElement("span");
        slot.className = `history-champion history-champion--${result} history-champion--unassigned`;
        slot.title = `${result === "win" ? "승리" : "패배"} · 챔피언 미선택`;
        slot.setAttribute("role", "img");
        slot.setAttribute("aria-label", slot.title);
        champions.append(slot);
      }
    }

    if (!champions.childElementCount) {
      const emptyChampions = document.createElement("span");
      emptyChampions.className = "history-champions__empty";
      emptyChampions.textContent = "저장된 챔피언 없음";
      champions.append(emptyChampions);
    }

    const settlementClass = settlement > 0
      ? "history-settlement is-positive"
      : settlement < 0 ? "history-settlement is-negative" : "history-settlement";

    const kind = document.createElement("span");
    kind.className = `history-kind history-kind--${record.kind === "ck" ? "ck" : "land"}`;
    kind.textContent = record.kind === "ck" ? "CK" : "랜드";

    const balanceField = document.createElement("div");
    balanceField.className = "history-balance";
    balanceField.append(createBalanceText(getBalance(record) || "미입력"));

    const actions = document.createElement("div");
    actions.className = "history-actions";
    const balanceButton = document.createElement("button");
    balanceButton.type = "button";
    balanceButton.className = "history-balance-action";
    balanceButton.dataset.action = "edit";
    balanceButton.textContent = "수정";

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "history-delete";
    deleteButton.dataset.action = "delete";
    deleteButton.textContent = "삭제";
    actions.append(balanceButton, deleteButton);

    row.append(
      createCell("날짜", createTextValue(displayDate(record), "history-date")),
      createCell("구분", kind),
      createCell("밸런스", balanceField),
      createCell("승패 전적", createTextValue(`${wins}승 ${losses}패`, "history-record-score")),
      createCell("사용 챔피언", champions),
      createCell("승패", createTextValue(LAND_RESULT_LABELS[getLandResult(wins, losses)],
        `history-record-result is-${getLandResult(wins, losses)}`)),
      createCell("최종 결산", createTextValue(record.kind === "ck" ? "—" : formatSettlement(settlement), settlementClass)),
      createCell("관리", actions, "history-cell--actions")
    );
    fragment.append(row);
  });

  ui.list.replaceChildren(fragment);
  ui.listMore.hidden = visibleRecords.length <= historyListLimit;
  ui.empty.hidden = sharedRecords === null || visibleRecords.length !== 0;
  ui.emptyTitle.textContent = kind ? "선택한 구분에 저장된 전적이 없습니다."
    : month ? "이 달에 저장된 전적이 없습니다."
    : ui.year.value ? "선택한 연도에 저장된 전적이 없습니다." : "아직 저장된 전적이 없습니다.";
  ui.emptyGuide.hidden = !!(kind || month || ui.year.value);
  renderLatestSavedAt(visibleRecords);
}

ui.listMore.addEventListener("click", () => {
  const nextRowIndex = historyListLimit;
  historyListLimit += HISTORY_PAGE_SIZE;
  renderHistoryList(yearRecords());
  const nextRow = ui.list.children[nextRowIndex];
  if (nextRow) {
    nextRow.tabIndex = -1;
    nextRow.focus();
  }
});

ui.year.addEventListener("change", () => {
  ui.month.value = "";
  historyListLimit = HISTORY_PAGE_SIZE;
  balanceListLimit = BALANCE_PAGE_SIZE;
  championStatsRows = CHAMPION_STATS_ROW_STEP;
  renderHistory();
});

ui.kind.addEventListener("change", () => {
  historyListLimit = HISTORY_PAGE_SIZE;
  renderHistoryList(yearRecords());
});

ui.month.addEventListener("change", () => {
  historyListLimit = HISTORY_PAGE_SIZE;
  const records = yearRecords();
  renderMonthOptions(records);
  renderHistoryList(records);
});

ui.list.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const row = button.closest(".history-row");
  const record = sharedRecords?.find((item) => item.id === row?.dataset.recordId);
  if (record) openManage(button.dataset.action, record);
});

async function loadChampionData() {
  try {
    const versionsResponse = await fetch(`${DDRAGON_ROOT}/api/versions.json`);
    if (versionsResponse.ok) {
      const versions = await versionsResponse.json();
      if (versions[0]) ddragonVersion = versions[0];
    }
    const championsResponse = await fetch(`${DDRAGON_ROOT}/cdn/${ddragonVersion}/data/ko_KR/champion.json`);
    if (!championsResponse.ok) return;
    const payload = await championsResponse.json();
    const champions = Object.values(payload.data).sort((a, b) => a.name.localeCompare(b.name, "ko-KR"));
    championData = new Map(champions.map((champion) => [champion.id, champion]));
  } catch {
    // 네트워크가 끊겨도 저장된 챔피언 ID를 사용해 기록을 표시합니다.
  }
}

function localRecordDate(timestamp = Date.now()) {
  const date = new Date(Number(timestamp));
  const digits = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${digits(date.getMonth() + 1)}-${digits(date.getDate())}`;
}

function selectedDate(record) {
  return record.date || localRecordDate(record.createdAt);
}

function compareRecordDates(a, b) {
  return selectedDate(b).localeCompare(selectedDate(a)) || Number(b.createdAt) - Number(a.createdAt);
}

async function refreshHistory() {
  if (managing) return;
  const request = ++refreshSequence;
  try {
    const response = await fetch(`${RECORDS_ENDPOINT}/records`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error("Could not read Land Records");
    const records = await response.json();
    if (!Array.isArray(records)) throw new Error("Invalid Land Records");
    if (request !== refreshSequence) return;
    sharedRecords = records;
    ui.loadStatus.hidden = true;
    renderHistory();
  } catch {
    if (request !== refreshSequence) return;
    ui.loadStatus.textContent = "공유 전적을 불러오지 못했습니다. 페이지를 새로고침해 주세요.";
    ui.loadStatus.hidden = false;
  }
}

const dialog = document.querySelector("#historyManageDialog");
const manageTitle = document.querySelector("#historyManageTitle");
const passwordForm = document.querySelector("#historyPasswordForm");
const passwordInput = document.querySelector("#historyPassword");
const editor = document.querySelector("#historyEditorForm");
const deleteForm = document.querySelector("#historyDeleteForm");
const manageStatus = document.querySelector("#historyManageStatus");
const stakeButtons = editor.querySelectorAll("[data-history-stake-delta]");
const stakeOutput = document.querySelector("#historyEditorStake");
const championInput = document.querySelector("#historyChampionInput");
const championResults = document.querySelector("#historyChampionResults");
const championResult = editor.elements.championResult;
const championPicks = document.querySelector("#historyEditorChampions");
const importButton = document.querySelector("#historyImport");
let managing = false;
let operation;
let editingChampions = [];
let unassignedWins = 0;
let unassignedLosses = 0;
let editingStake = 100;

function openManage(action, record) {
  if (dialog.open) return;
  operation = { action, record, id: record?.id ?? crypto.randomUUID() };
  manageTitle.textContent = { add: "전적 추가", edit: "전적 수정", delete: "전적 삭제" }[action];
  passwordForm.hidden = false;
  editor.hidden = true;
  deleteForm.hidden = true;
  dialog.showModal();
  if (recordsAuth.get()) unlocked();  // 이미 확인한 브라우저는 바로 넘어간다.
  else passwordInput.focus();
}

function unlocked() {
  passwordForm.hidden = true;
  if (operation.action === "delete") {
    deleteForm.hidden = false;
    deleteForm.querySelector("[data-close-history]").focus();
  } else {
    openEditor(operation.record);
  }
}

function setBusy(value) {
  managing = value;
  for (const button of dialog.querySelectorAll("button")) button.disabled = value;
  if (!value && dialog.open && !editor.hidden) renderEditorTotals();
}

async function requestManage(path, payload) {
  const response = await fetch(`${RECORDS_ENDPOINT}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const messages = {
      400: "날짜, 판당 별풍선과 챔피언 기록을 확인해 주세요.",
      401: "비밀번호가 올바르지 않습니다.",
      409: "다른 곳에서 전적이 변경됐습니다. 페이지를 새로고침해 주세요.",
      429: "입력 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
    };
    manageStatus.textContent = messages[response.status] ?? "전적 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    if (response.status === 401 && payload.token) {
      recordsAuth.set("");
      passwordForm.hidden = false;
      editor.hidden = true;
      deleteForm.hidden = true;
      manageStatus.textContent = "확인이 만료됐습니다. 비밀번호를 다시 입력해 주세요.";
    }
    return null;
  }
  return response;
}

function renderChampionResults() {
  const query = normalizeSearchText(championInput.value);
  championResults.replaceChildren();
  championResults.hidden = !query;
  if (!query) return;

  const matches = [...championData.values()].filter((champion) => matchesChampionSearch(champion, query));
  if (!matches.length) {
    championResults.textContent = !championDataLoaded ? "챔피언 목록을 불러오는 중입니다."
      : championData.size ? "검색 결과가 없습니다." : "챔피언 목록을 불러오지 못했습니다.";
    return;
  }
  for (const { id, name } of matches) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mixer-button mixer-button--secondary";
    button.dataset.champion = id;
    button.textContent = name;
    championResults.append(button);
  }
}

function renderChampionPicks() {
  championPicks.hidden = !editingChampions.length;
  championPicks.replaceChildren(...editingChampions.map(({ id, result }, index) => {
    const item = document.createElement("li");
    const name = championData.get(id)?.name ?? "챔피언 이름 미상";
    const resultLabel = { win: "승", loss: "패" }[result];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mixer-button mixer-button--secondary";
    button.textContent = `${name}${resultLabel ? ` · ${resultLabel}` : ""} ×`;
    button.setAttribute("aria-label", `${name} 제거`);
    button.addEventListener("click", () => {
      if (justDragged) return;
      editingChampions.splice(index, 1);
      renderChampionPicks();
      renderEditorTotals();
    });
    // 끌지 못할 때는 좌우 화살표로 옮긴다.
    button.addEventListener("keydown", (event) => {
      const to = index + ({ ArrowLeft: -1, ArrowRight: 1 }[event.key] ?? 0);
      if (to === index || !editingChampions[to] || managing) return;
      event.preventDefault();
      [editingChampions[index], editingChampions[to]] = [editingChampions[to], editingChampions[index]];
      renderChampionPicks();
      championPicks.children[to].firstChild.focus();
    });
    item.champion = editingChampions[index];
    item.append(button);
    return item;
  }));
}

// 고른 챔피언을 끌어서 순서를 바꾼다. 끄는 항목은 DOM에서 옮기지 않고 나머지를 옮겨야 터치가 끊기지 않는다.
let pickDrag = null;
let justDragged = false;  // 끌고 놓은 직후의 클릭은 삭제로 보지 않는다.

championPicks.addEventListener("pointerdown", (event) => {
  const item = event.target.closest("li");
  if (item && !managing && !event.button) pickDrag = { item, x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
});

window.addEventListener("pointermove", (event) => {
  if (pickDrag?.id !== event.pointerId) return;
  const { item } = pickDrag;
  if (!pickDrag.moved && Math.hypot(event.clientX - pickDrag.x, event.clientY - pickDrag.y) < 6) return;
  pickDrag.moved = true;
  item.classList.add("is-dragging");
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("li");
  if (!target || target === item || target.parentElement !== championPicks) return;
  const items = [...championPicks.children];
  const from = items.indexOf(item);
  const to = items.indexOf(target);
  if (to > from) for (const other of items.slice(from + 1, to + 1)) championPicks.insertBefore(other, item);
  else item.after(...items.slice(to, from));
});

function dropPick(event) {
  if (pickDrag?.id !== event.pointerId) return;
  const { moved } = pickDrag;
  pickDrag = null;
  if (!moved) return;
  editingChampions = [...championPicks.children].map((item) => item.champion);
  renderChampionPicks();
  justDragged = true;
  setTimeout(() => { justDragged = false; });
}
window.addEventListener("pointerup", dropPick);
window.addEventListener("pointercancel", dropPick);

function addEditorChampion(button) {
  if (!button || managing) return;
  if (editingChampions.length >= 300) {
    manageStatus.textContent = "전적 하나에 챔피언을 최대 300개까지 추가할 수 있습니다.";
    return;
  }
  editingChampions.push({ id: button.dataset.champion, result: championResult.value });
  championInput.value = "";
  championInput.setCustomValidity("");
  manageStatus.textContent = "";
  renderChampionResults();
  renderChampionPicks();
  renderEditorTotals();
  championInput.focus();
}

function countChampionResults() {
  return {
    wins: editingChampions.filter(({ result }) => result === "win").length,
    losses: editingChampions.filter(({ result }) => result === "loss").length,
  };
}

function editorScore() {
  const { wins, losses } = countChampionResults();
  return { wins: wins + unassignedWins, losses: losses + unassignedLosses };
}

function renderEditorTotals() {
  const { wins, losses } = editorScore();
  stakeOutput.textContent = `${editingStake.toLocaleString("ko-KR")}개`;
  for (const button of stakeButtons) {
    const delta = Number(button.dataset.historyStakeDelta);
    button.disabled = managing || (delta < 0 ? editingStake === 0 : editingStake === MAX_STAKE);
  }
  document.querySelector("#historyEditorScore").textContent = `${wins}승 ${losses}패`;
  document.querySelector("#historyStakeField").hidden = editor.elements.kind.value === "ck";  // CK는 별풍선 정산이 없다.
}

function openEditor(record) {
  editor.elements.date.value = record ? selectedDate(record) : localRecordDate();
  editor.elements.balance.value = record ? getBalance(record) : "";
  editor.elements.kind.value = record?.kind === "ck" ? "ck" : "land";
  editingStake = record && record.kind !== "ck" ? record.stake ?? 100 : 100;
  championInput.value = "";
  championInput.setCustomValidity("");
  championResult.value = "win";
  editingChampions = record ? normalizedChampions(record) : [];
  const { wins, losses } = countChampionResults();
  unassignedWins = Math.max(0, (record?.wins ?? 0) - wins);
  unassignedLosses = Math.max(0, (record?.losses ?? 0) - losses);
  const unassigned = document.querySelector("#historyEditorUnassigned");
  unassigned.hidden = unassignedWins + unassignedLosses === 0;
  unassigned.textContent = `기존 전적에 저장된 챔피언 미선택 경기 ${unassignedWins}승 ${unassignedLosses}패 포함`;
  renderChampionResults();
  renderChampionPicks();
  renderEditorTotals();
  importButton.hidden = !!record || !readLandRecords().length;
  editor.hidden = false;
  editor.elements[record ? "date" : "balance"].focus();
}

async function saveManaged(payload) {
  if (managing || !recordsAuth.get()) return;
  manageStatus.textContent = "";
  setBusy(true);
  ++refreshSequence;
  try {
    const response = await requestManage("records", { token: recordsAuth.get(), ...payload });
    if (!response) return;
    sharedRecords = await response.json();
    ui.loadStatus.hidden = true;
    if (payload.action === "add") ui.year.value = payload.record.date.slice(0, 4);  // 방금 추가한 기록이 보이게 한다.
    renderHistory();
    closeManage();
  } catch {
    manageStatus.textContent = "전적을 반영하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  } finally {
    setBusy(false);
  }
}

document.querySelector("#historyAdd").addEventListener("click", () => openManage("add"));
for (const button of dialog.querySelectorAll("[data-close-history]")) {
  button.addEventListener("click", closeManage);
}
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  if (!managing) closeManage();
});

function closeManage() {
  passwordForm.reset();
  editor.reset();
  manageStatus.textContent = "";
  operation = null;
  dialog.close();
}

passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (managing) return;
  manageStatus.textContent = "";
  const password = passwordInput.value;
  setBusy(true);
  try {
    const response = await requestManage("authorize", { password });
    if (!response) {
      passwordInput.select();
      return;
    }
    recordsAuth.set((await response.json()).token);
    passwordForm.reset();
    unlocked();
  } catch {
    manageStatus.textContent = "비밀번호를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  } finally {
    setBusy(false);
  }
});

for (const button of stakeButtons) {
  button.addEventListener("click", () => {
    editingStake = Math.min(MAX_STAKE, Math.max(0, editingStake + Number(button.dataset.historyStakeDelta)));
    renderEditorTotals();
  });
}
for (const radio of editor.querySelectorAll('[name="kind"]')) radio.addEventListener("change", renderEditorTotals);
championInput.addEventListener("input", () => {
  championInput.setCustomValidity("");
  renderChampionResults();
});
championInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  addEditorChampion(championResults.querySelector("button"));
});
championResults.addEventListener("click", (event) => addEditorChampion(event.target.closest("button")));
editor.addEventListener("submit", (event) => {
  event.preventDefault();
  if (championInput.value.trim()) {
    championInput.setCustomValidity("입력한 챔피언을 추가하거나 입력칸을 비워 주세요.");
    championInput.reportValidity();
    return;
  }
  const data = new FormData(editor);
  const ck = data.get("kind") === "ck";
  const record = {
    date: data.get("date"), balance: data.get("balance").trim(), ...(ck && { kind: "ck" }),
    ...editorScore(), stake: ck ? 0 : editingStake,
    champions: editingChampions,
  };
  if (operation.action === "add" && record.wins + record.losses === 0) {
    manageStatus.textContent = "사용 챔피언과 경기 결과를 한 경기 이상 추가해 주세요.";
    return;
  }
  saveManaged({ action: operation.action, id: operation.id, updatedAt: operation.record?.updatedAt, record });
});

deleteForm.addEventListener("submit", (event) => {
  event.preventDefault();
  saveManaged({ action: "delete", id: operation.id, updatedAt: operation.record.updatedAt });
});

importButton.addEventListener("click", async () => {
  if (!window.confirm("이 브라우저에 저장된 기존 전적을 공개 목록에 추가할까요?")) return;
  const priorRecords = readLandRecords();
  if (!priorRecords.length || managing) return;
  manageStatus.textContent = "";
  setBusy(true);
  ++refreshSequence;
  try {
    const encoder = new TextEncoder();
    const records = await Promise.all(priorRecords.map(async (record) => {
      const digest = await crypto.subtle.digest("SHA-256", encoder.encode(recordKey(record)));
      return {
        id: "legacy-" + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""),
        record: {
          date: selectedDate(record),
          balance: getBalance(record).trim().slice(0, 40),
          wins: Number(record.wins) || 0, losses: Number(record.losses) || 0, stake: Number(record.stake) || 0,
          champions: normalizedChampions(record).map(({ id, result }) => ({
            id, result: result === "win" || result === "loss" ? result : null,
          })),
        },
      };
    }));
    for (let index = 0; index < records.length; index += 50) {
      const response = await requestManage("records", { action: "import", token: recordsAuth.get(), records: records.slice(index, index + 50) });
      if (!response) return;
      sharedRecords = await response.json();
      renderHistory();
    }
    ui.loadStatus.hidden = true;
    closeManage();
  } catch {
    manageStatus.textContent = "기존 전적을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.";
  } finally {
    setBusy(false);
  }
});

window.addEventListener("focus", refreshHistory);
renderHistory();
refreshHistory();
loadChampionData().then(() => {
  championDataLoaded = true;
  renderChampionResults();
  renderChampionPicks();
  renderHistory();
});
