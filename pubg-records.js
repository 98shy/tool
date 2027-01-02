const API = "https://tool-land-records.lol-champion-tracker.workers.dev/pubg";
const TYPES = { factory: "공장", funding: "펀딩", land: "랜드", bingo: "빙고" };
const isPlacementType = (type, landFormat, fundingFormat) =>
  type === "factory" || (type === "land" && landFormat !== "funding") || (type === "funding" && fundingFormat === "factory");
const RESULTS = { win: "승", draw: "무", loss: "패" };
const PAGE_SIZE = 10;
const BALANCE_SIZE = 6;
const RANK_PREVIEW = 3;
const RANK_POPUP = 10;
const BASE_TEAM_SIZE = 4;
const MAX_TEAM_SIZE = 8;
const MAX_OPPONENT_TEAMS = 4;
const RECORDS_REFRESH_INTERVAL = 15000;
const MIN_RANK_GAMES = 5;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const byId = (id) => document.getElementById(id);
const isHost = (name) => ["수힛", "수히"].includes(name.replace(/\s/g, ""));

const dialog = byId("pubgDialog");
const passwordForm = byId("pubgPasswordForm");
const deleteForm = byId("pubgDeleteForm");
const list = byId("pubgList");
const editor = byId("pubgEditor");
const fields = editor.elements;
const status = byId("pubgDialogStatus");
const loadStatus = byId("pubgLoadStatus");
const year = byId("pubgYear");
const month = byId("pubgMonth");
const typeFilter = byId("pubgTypeFilter");
const ownTeam = byId("pubgOwnTeam");
const opponents = byId("pubgOpponents");
// 상대 팀 1은 opponents, 파전의 2~4번째 팀은 opponents2~4를 쓴다.
const opponentTeamBoxes = [opponents, ...document.querySelectorAll(".pubg-extra-opponents")];
const opponentTeamName = (index) => index ? `opponents${index + 1}` : "opponents";
const opponentScoreName = (index) => index ? `opponentScore${index + 1}` : "opponentScore";
const listMore = byId("pubgListMore");
const balanceMore = byId("pubgBalanceMore");
const teammateSearch = byId("pubgTeammateSearch");
const teammateList = byId("pubgTeammates");
const teammateMore = byId("pubgTeammateMore");
const teammateSlot = byId("pubgTeammateSlot");
const rankDialog = byId("pubgRankDialog");
const rankSearch = byId("pubgRankSearch");
const rankResults = byId("pubgRankResults");
const rankings = new Map();
let openRanking = null;
const expandMembersButton = byId("pubgExpandMembers");
const recordsChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("pubg-record-updates") : null;
let teammateNames = [];
let extraMembersOpen = false;

let records = null;
let recordId = "";
let action = "add";
let editingRecord = null;
let busy = false;
let requestVersion = 0;
let listLimit = PAGE_SIZE;
let balanceLimit = BALANCE_SIZE;

for (const [container, name, label] of [[ownTeam, "team", "우리 팀"],
  ...opponentTeamBoxes.map((box, index) => [box, opponentTeamName(index), index ? `상대 팀 ${index + 1}` : "상대 팀"])]) {
  for (let index = 1; index <= MAX_TEAM_SIZE; index += 1) {
    const input = document.createElement("input");
    input.name = name;
    if (index > BASE_TEAM_SIZE) {
      input.dataset.extraMember = "";
      input.hidden = true;
      input.disabled = true;
    }
    input.maxLength = 40;
    input.lang = "ko";
    input.inputMode = "text";
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.placeholder = `멤버 ${index}`;
    input.setAttribute("aria-label", `${label} 멤버 ${index}`);
    container.append(input);
  }
}

function monthLabel(value) {
  const [year, number] = value.split("-");
  return `${year}년 ${Number(number)}월`;
}

function displayDate(value, { weekday = true } = {}) {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "날짜 미상";
  return `${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일${weekday ? ` (${WEEKDAYS[date.getUTCDay()]})` : ""}`;
}

// 연도를 고르면 화면의 모든 통계와 목록이 그 해의 기록만 쓴다.
function yearRecords() {
  return (records ?? []).filter(({ date }) => date.startsWith(year.value));
}

function renderYearOptions() {
  // 처음 채울 때는 올해를 고른 채로 시작한다. 주소에 ?year=가 있으면 그 연도다.
  const selected = year.options.length > 1 ? year.value
    : new URLSearchParams(location.search).get("year") ?? String(new Date().getFullYear());
  const years = new Set((records ?? []).map(({ date }) => date).map((date) => date.slice(0, 4)));
  years.add(String(new Date().getFullYear()));
  if (/^\d{4}$/.test(selected)) years.add(selected);  // 전적을 읽기 전에도 고른 연도가 남게 한다.
  year.replaceChildren(new Option("전체 연도", ""), ...[...years].sort().reverse().map((value) => new Option(`${value}년`, value)));
  year.value = selected;
}

function filteredRecords() {
  return yearRecords().filter(({ date }) => !month.value || date.slice(0, 7) === month.value);
}

function render() {
  const selectedMonth = month.value;
  const months = [...new Set(yearRecords().map(({ date }) => date.slice(0, 7)))].sort().reverse();
  month.replaceChildren(new Option("전체 기간", ""), ...months.map((value) => new Option(monthLabel(value), value)));
  month.value = months.includes(selectedMonth) ? selectedMonth : "";
  month.disabled = !months.length;
  const filtered = filteredRecords();
  const visible = typeFilter.value ? filtered.filter(({ type }) => type === typeFilter.value) : filtered;
  list.replaceChildren(...visible.slice(0, listLimit).map(recordRow));
  byId("pubgListEmpty").hidden = records === null || visible.length > 0;
  byId("pubgListEmpty").textContent = year.value || month.value || typeFilter.value
    ? "선택한 조건의 킬내기 전적이 없습니다."
    : "저장된 배틀그라운드 전적이 없습니다.";
  listMore.hidden = visible.length <= listLimit;
  const latestSavedAt = filtered.reduce((latest, record) => Math.max(latest, Number(record.updatedAt ?? record.createdAt) || 0), 0);
  byId("pubgUpdatedAt").textContent = latestSavedAt
    ? `최근 저장 ${new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit" }).format(new Date(latestSavedAt))}`
    : "최근 저장 기록 없음";
  renderTypeRecords(filtered);
}

function recordRow(record) {
  const row = document.createElement("article");
  row.className = "pubg-record-row";
  row.classList.toggle("is-multi", !!record.opponentTeams);
  row.dataset.recordId = record.id;
  const isPlacement = isPlacementType(record.type, record.landFormat, record.fundingFormat);
  const values = [
    ["날짜", displayDate(record.date)],
    ["구분", TYPES[record.type]],
    ["멤버", ""],
    ["밸런스", (record.balances?.filter(Boolean).join("\n") ?? record.balance) || "—"],
    ["점수", record.score ?? "—"],
    ["목표 점수", record.targetScore ?? "—"],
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
      if (!isPlacement) {
        for (const [index, side] of opponentSides(record).entries()) {
          cell.append(teamLine(record.opponentTeams ? `상대 팀 ${index + 1}` : "상대 팀", side.members));
        }
      }
    } else if (label === "점수" && !isPlacement) {
      cell.append(labeledLine("우리 팀", record.score ?? "—"), ...opponentSides(record).map((side, index) =>
        labeledLine(record.opponentTeams ? `상대 팀 ${index + 1}` : "상대 팀", side.score ?? "—")));
    } else {
      const text = document.createElement("span");
      text.textContent = value;
      if (label === "밸런스") text.className = "pubg-record-balance";
      if (label === "구분") text.className = `history-kind pubg-kind--${record.type}`;
      if (label === "승패") text.className = `pubg-record-result is-${record.result}`;
      cell.append(text);
    }
    row.append(cell);
  }
  const actions = document.createElement("div");
  actions.className = "history-actions pubg-record-actions";
  for (const [action, label, className] of [
    ["edit", "수정", "history-balance-action"],
    ["delete", "삭제", "history-delete"],
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.dataset.action = action;
    button.textContent = label;
    actions.append(button);
  }
  row.append(actions);
  return row;
}

// 상대 팀별 멤버·점수·우리 팀 기준 승패. 파전이 아니면 저장된 승패를 그대로 쓴다.
function opponentSides(record) {
  if (!record.opponentTeams) return [{ members: record.opponents, score: record.opponentScore, result: record.result }];
  return record.opponentTeams.map((members, index) => {
    const score = record.opponentScores[index];
    return { members, score, result: record.score > score ? "win" : record.score < score ? "loss" : "draw" };
  });
}

// 4명을 넘는 팀은 4명씩 줄을 나눈다.
function teamLine(label, members) {
  if (!members.length) return labeledLine(label, "—");
  const team = [...members.map((name) => name || "—"), ...Array(Math.max(0, BASE_TEAM_SIZE - members.length)).fill("—")];
  if (team.length <= BASE_TEAM_SIZE) return labeledLine(label, team.join(" · "));
  const line = labeledLine(label, "");
  line.classList.add("is-wrapped");
  for (let start = 0; start < team.length; start += BASE_TEAM_SIZE) {
    const names = document.createElement("div");
    names.textContent = team.slice(start, start + BASE_TEAM_SIZE).join(" · ");
    line.append(names);
  }
  return line;
}

function labeledLine(label, value) {
  const line = document.createElement("span");
  line.className = "pubg-record-team";
  const tag = document.createElement("span");
  tag.textContent = label;
  line.append(tag, String(value));
  return line;
}

function countResults(matches) {
  const counts = { win: 0, draw: 0, loss: 0 };
  for (const { result } of matches) counts[result] += 1;
  return counts;
}

function resultText({ win, draw, loss }) {
  return `${win}승 ${draw}무 ${loss}패`;
}

function renderBalances(filtered) {
  const grouped = new Map();
  for (const record of filtered) {
    if (record.type === "bingo" || !record.balance) continue;
    // 파전은 상대 팀마다의 밸런스 상대를 따로 집계한다.
    const entries = record.opponentTeams
      ? opponentSides(record).map((side, index) => [record.balances[index], { ...record, result: side.result, opponentScore: side.score }])
      : [[record.balance, record]];
    for (const [name, entry] of entries) {
      if (!name) continue;
      if (!grouped.has(name)) grouped.set(name, []);
      grouped.get(name).push(entry);
    }
  }
  const groups = [...grouped.entries()].sort(([nameA, a], [nameB, b]) => b.length - a.length || nameA.localeCompare(nameB, "ko"));
  byId("pubgBalancesEmpty").hidden = records === null || !!groups.length;
  const complete = balanceLimit >= groups.length;
  balanceMore.hidden = groups.length <= BALANCE_SIZE;
  balanceMore.textContent = complete ? "접기" : "더보기";
  balanceMore.dataset.action = complete ? "collapse" : "expand";
  balanceMore.setAttribute("aria-expanded", String(balanceLimit > BALANCE_SIZE));
  byId("pubgBalances").replaceChildren(...groups.slice(0, balanceLimit).map(([name, matches]) => {
    const group = document.createElement("details");
    group.className = "history-summary__group pubg-balance";
    group.name = "pubg-balance-records";
    const summary = document.createElement("summary");
    summary.className = "history-summary__row";
    const title = document.createElement("span");
    title.className = "history-summary__balance";
    const arrow = document.createElement("span");
    arrow.className = "history-summary__arrow";
    arrow.setAttribute("aria-hidden", "true");
    const nameLabel = document.createElement("strong");
    nameLabel.textContent = name;
    title.append(arrow, nameLabel);
    const score = document.createElement("strong");
    score.textContent = resultText(countResults(matches));
    summary.append(title, score);

    const details = document.createElement("div");
    details.className = "history-summary__details";
    details.tabIndex = 0;
    details.setAttribute("role", "region");
    details.setAttribute("aria-label", `${name} 상세 전적`);
    for (const match of matches) {
      const item = document.createElement("div");
      item.className = "history-summary__detail";
      const date = document.createElement("span");
      date.textContent = displayDate(match.date);
      const type = document.createElement("span");
      const kind = document.createElement("span");
      kind.className = `history-kind pubg-kind--${match.type}`;
      kind.textContent = TYPES[match.type];
      type.append(kind);
      const result = document.createElement("strong");
      result.className = `history-summary__result history-summary__result--${match.result}`;
      result.textContent = RESULTS[match.result];
      const score = document.createElement("strong");
      score.className = "history-summary__detail-score";
      score.textContent = `${match.score ?? "—"} : ${match.opponentScore ?? "—"}`;
      item.append(date, type, result, score);
      details.append(item);
    }
    group.append(summary, details);
    return group;
  }));
}

function renderChemistry(allRecords) {
  const teammates = new Map();
  const versusTeammates = new Map();
  const rivals = new Map();
  const reverse = { win: "loss", loss: "win", draw: "draw" };
  for (const record of allRecords) {
    const { type, landFormat, fundingFormat, team, result } = record;
    const sides = opponentSides(record);
    const hostOnOwnTeam = team.some(isHost);
    const hostSide = sides.find((side) => side.members.some(isHost));
    if (!hostOnOwnTeam && !hostSide) continue;
    const hostTeam = hostOnOwnTeam ? team : hostSide.members;
    const hostResult = hostOnOwnTeam ? result : reverse[hostSide.result];
    addChemistryResult(teammates, hostTeam, hostResult);

    if (isPlacementType(type, landFormat, fundingFormat)) continue;
    addChemistryResult(versusTeammates, hostTeam, hostResult);
    if (hostOnOwnTeam) {
      for (const side of sides) addChemistryResult(rivals, side.members, reverse[side.result]);
    } else {
      addChemistryResult(rivals, team, reverse[hostResult]);
    }
  }

  // 검색에서는 순위 조건과 상관없이 같은 팀이었던 모든 사람을 보여준다.
  const games = ({ win, draw, loss }) => win + draw + loss;
  const byGames = [...teammates].sort(([nameA, a], [nameB, b]) =>
    games(b) - games(a) || b.win - a.win || nameA.localeCompare(nameB, "ko"));
  const partners = byGames.map(([name, counts]) => ({
    name, wins: counts.win, games: counts.win + counts.loss,
  }));
  const partnerItem = ({ name, games, wins }) => partnerRow(name, `${games}전 ${wins}승 ${games - wins}패`,
    winRate({ win: wins, loss: games - wins }), `${wins / games}/${games}`);
  for (const [id, direction] of [["pubgBestPartners", -1], ["pubgWorstPartners", 1]]) {
    const ranked = partners.filter(({ wins, games }) => games >= MIN_RANK_GAMES && (direction === 1 || wins > 0))
      .sort((a, b) => direction * (a.wins / a.games - b.wins / b.games) ||
        b.games - a.games || direction * b.name.localeCompare(a.name, "ko"));
    renderRanking(id, ranked.map(partnerItem), partners.filter((partner) => !ranked.includes(partner)).map(partnerItem));
  }
  byId("pubgInsightsTitle").closest("section").hidden = records === null;
  byId("pubgPartnersEmpty").hidden = !!teammates.size;
  // 깐부는 같은 팀으로 가장 많이 뛴 사람. 판수 조건 없이 누적 전적을 보여준다.
  renderRanking("pubgBuddies", byGames.map(([name, counts]) => partnerRow(name,
    `${games(counts)}전 ${counts.win}승 ${counts.draw ? `${counts.draw}무 ` : ""}${counts.loss}패`, winRate(counts),
    `${games(counts)}/${counts.win}`)));
  renderChemistryCandidates(versusTeammates, rivals);
}

function partnerRow(name, record, percent, tie) {
  return { name, tie, build: () => {
    const item = document.createElement("li");
    const member = document.createElement("strong");
    member.textContent = name;
    const score = document.createElement("span");
    score.textContent = record;
    const rate = document.createElement("strong");
    rate.textContent = percent;
    item.append(member, score, rate);
    return item;
  } };
}

// 카드에는 상위 3명, 팝업에는 상위 10명. 검색은 순위 밖(others)까지 모두 찾는다.
function renderRanking(id, ranked, others = []) {
  // 기록이 똑같으면 같은 등수를 준다. 검색 결과에도 전체 등수가 그대로 보인다.
  let rank = 0;
  const rows = ranked.map((row, index) => {
    if (row.tie !== ranked[index - 1]?.tie) rank = index + 1;
    return { name: row.name, build: withRank(row.build, `${rank}위`) };
  });
  const all = [...rows, ...others.map((row) => ({ name: row.name, build: withRank(row.build, "—") }))];
  rankings.set(id, { rows, all });
  byId(id).replaceChildren(...rows.slice(0, RANK_PREVIEW).map((row) => row.build()));
  document.querySelector(`[data-rank="${id}"]`).hidden = !all.length;
  byId(`${id}Empty`).hidden = !!rows.length;
  if (openRanking?.dataset.rank === id) renderRankResults();
}

function withRank(build, rank) {
  return () => {
    const item = build();
    const number = document.createElement("span");
    number.className = "pubg-rank-number";
    number.textContent = rank;
    item.firstChild.prepend(number);
    return item;
  };
}

function renderRankResults() {
  const { rows = [], all = [] } = rankings.get(openRanking.dataset.rank) ?? {};
  const query = normalizeSearchText(rankSearch.value);
  const shown = query ? all.filter(({ name }) => matchesName(name, query)) : rows.slice(0, RANK_POPUP);
  rankResults.replaceChildren(...shown.map((row) => row.build()));
  byId("pubgRankEmpty").hidden = !!shown.length;
  byId("pubgRankEmpty").textContent = query ? `검색 결과가 없습니다. ${openRanking.dataset.note}` : "현재는 없습니다.";
}

function matchesName(name, query) {
  const normalized = normalizeSearchText(name);
  return normalized.includes(query) || (/^[ㄱ-ㅎ]+$/.test(query) && getKoreanInitials(normalized).includes(query));
}

for (const button of document.querySelectorAll("[data-rank]")) {
  button.addEventListener("click", () => {
    openRanking = button;
    byId("pubgRankTitle").textContent = button.parentElement.querySelector("h3").textContent;
    rankResults.className = byId(button.dataset.rank).className;
    rankSearch.value = "";
    renderRankResults();
    rankDialog.showModal();
    rankResults.scrollTop = 0;
  });
}
rankSearch.addEventListener("input", renderRankResults);
byId("pubgRankClose").addEventListener("click", () => rankDialog.close());
rankDialog.addEventListener("close", () => { openRanking = null; });
// 창 바깥(배경)을 누르면 닫는다.
rankDialog.addEventListener("click", (event) => {
  const box = rankDialog.getBoundingClientRect();
  if (event.target === rankDialog && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom)) rankDialog.close();
});

function addChemistryResult(groups, team, result) {
  for (const name of new Set(team)) {
    if (!name || isHost(name)) continue;
    if (!groups.has(name)) groups.set(name, { win: 0, draw: 0, loss: 0 });
    groups.get(name)[result] += 1;
  }
}

function renderChemistryCandidates(teammates, rivals) {
  const none = { win: 0, draw: 0, loss: 0 };
  const everyone = [...new Set([...teammates.keys(), ...rivals.keys()])].map((name) => {
    const together = teammates.get(name) ?? none;
    const against = rivals.get(name) ?? none;
    const teamGames = together.win + together.loss;
    const rivalGames = against.win + against.loss;
    return {
      name, together, against,
      gap: against.win / rivalGames - together.win / teamGames,
      games: teamGames + rivalGames,
      total: teamGames + rivalGames + together.draw + against.draw,
    };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ko"));
  const ranked = everyone.filter(({ together, against, total }) =>
    together.win < together.loss && against.win > against.loss && total >= MIN_RANK_GAMES)
    .sort((a, b) => b.gap - a.gap || b.games - a.games || a.name.localeCompare(b.name, "ko"));
  renderRanking("pubgCandidates", ranked.map(candidateRow),
    everyone.filter((person) => !ranked.includes(person)).map(candidateRow));
}

function candidateRow({ name, together, against, gap, games }) {
  return { name, tie: `${gap}/${games}`, build: () => {
    const item = document.createElement("li");
    const member = document.createElement("strong");
    member.textContent = name;
    const records = document.createElement("dl");
    for (const [label, counts] of [["같은 팀", together], ["상대 팀", against]]) {
      const record = document.createElement("div");
      const title = document.createElement("dt");
      title.textContent = label;
      const value = document.createElement("dd");
      const rate = document.createElement("strong");
      rate.textContent = winRate(counts);
      // 궁합 순위와 같은 색: 이긴 쪽이 많으면 초록, 진 쪽이 많으면 빨강.
      if (counts.win !== counts.loss) rate.className = counts.win > counts.loss ? "is-win" : "is-loss";
      value.append(`${resultText(counts)} · `, rate);
      record.append(title, value);
      records.append(record);
    }
    item.append(member, records);
    return item;
  } };
}

function renderLosingStreak(insightRecords) {
  let start = 0;
  let length = 0;
  let bestStart = 0;
  let bestLength = 0;
  for (const [index, record] of insightRecords.entries()) {
    if (record.result !== "loss") {
      length = 0;
      continue;
    }
    if (!length) start = index;
    length += 1;
    if (length > bestLength) {
      bestStart = start;
      bestLength = length;
    }
  }

  const streak = insightRecords.slice(bestStart, bestStart + bestLength);
  byId("pubgLosingStreakCount").textContent = bestLength ? `${bestLength}연패` : "연패 기록 없음";
  byId("pubgLosingStreakPeriod").textContent = bestLength
    ? `${displayDate(streak.at(-1).date, { weekday: false })} ~ ${displayDate(streak[0].date, { weekday: false })}`
    : "";

  const byType = new Map();
  for (const { type } of streak) byType.set(type, (byType.get(type) ?? 0) + 1);
  byId("pubgLosingStreakDetails").textContent = Object.entries(TYPES)
    .filter(([type]) => byType.has(type))
    .map(([type, name]) => `${name} ${byType.get(type)}전`)
    .join(" · ");
}

function renderAllTeammates(insightRecords) {
  const appearances = new Map();
  for (const record of insightRecords) {
    const hostSide = opponentSides(record).find((side) => side.members.some(isHost));
    const teammates = !record.team.some(isHost) && hostSide ? hostSide.members : record.team;
    for (const name of new Set(teammates)) {
      if (name && !isHost(name)) appearances.set(name, (appearances.get(name) ?? 0) + 1);
    }
  }
  teammateNames = [...appearances].sort(([a, aCount], [b, bCount]) =>
    bCount - aCount || a.localeCompare(b, "ko")).map(([name]) => name);
  teammateSearch.disabled = !teammateNames.length;
  renderTeammateSearchResults();
}

function renderTeammateSearchResults() {
  const query = normalizeSearchText(teammateSearch.value);
  const matches = teammateNames.filter((name) => matchesName(name, query));
  teammateList.replaceChildren(...matches.map((name) => {
    const item = document.createElement("li");
    const member = document.createElement("strong");
    member.textContent = name;
    item.append(member);
    return item;
  }));
  const empty = byId("pubgTeammatesEmpty");
  empty.hidden = !!matches.length;
  empty.textContent = teammateNames.length ? "검색 결과가 없습니다." : "함께한 멤버 기록이 없습니다.";
  updateTeammateMore();
}

// 접힌 상태에서는 더보기 버튼이 둘째 줄의 마지막 멤버 바로 뒤에 오도록 나머지를 숨긴다.
function updateTeammateMore() {
  const items = [...teammateList.children];
  for (const item of items) item.hidden = false;
  teammateMore.hidden = true;
  const rowTops = [...new Set(items.map((item) => item.offsetTop))];
  if (rowTops.length <= 2) {
    setTeammatesExpanded(false);
    return;
  }
  teammateMore.hidden = false;
  if (teammatesExpanded()) return;
  let visible = items.findIndex((item) => item.offsetTop === rowTops[2]);
  for (const item of items.slice(visible)) item.hidden = true;
  while (visible > 1 && teammateMore.offsetTop > rowTops[1]) items[--visible].hidden = true;
}

function setTeammatesExpanded(expanded) {
  const changed = teammatesExpanded() !== expanded;
  teammateSlot.classList.toggle("is-expanded", expanded);
  teammateMore.textContent = expanded ? "접기" : "더보기";
  teammateMore.setAttribute("aria-expanded", String(expanded));
  if (changed) updateTeammateMore();
}

const teammatesExpanded = () => teammateSlot.classList.contains("is-expanded");

new ResizeObserver(updateTeammateMore).observe(teammateSlot);
document.fonts.addEventListener("loadingdone", updateTeammateMore);
teammateMore.addEventListener("click", () => setTeammatesExpanded(!teammatesExpanded()));
document.addEventListener("click", (event) => {
  if (teammatesExpanded() && event.target !== teammateSearch && !teammateSlot.contains(event.target)) setTeammatesExpanded(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || dialog.open || !teammatesExpanded()) return;
  event.preventDefault();
  setTeammatesExpanded(false);
  teammateMore.focus();
});

function renderSharedRecords() {
  renderYearOptions();
  const scoped = yearRecords();
  renderBalances(scoped);
  const insightRecords = scoped.filter(({ type }) => type !== "bingo");
  renderChemistry(insightRecords);
  renderLosingStreak(insightRecords);
  renderAllTeammates(insightRecords);
  render();
}

function winRate({ win, loss }) {
  return win + loss ? `${Math.round(win / (win + loss) * 100)}%` : "—";
}

function renderTypeRecords(filtered) {
  const list = byId("pubgTypeRecords");
  list.hidden = records === null;
  list.replaceChildren(...Object.entries(TYPES).map(([type, label]) => {
    const matches = filtered.filter((record) => record.type === type);
    // 월을 고르면 최근 10전 자리에 그 달의 누적 전적을 보여준다.
    const monthly = !!month.value;
    const recent = monthly ? matches : matches.slice(0, PAGE_SIZE);
    const recentCounts = countResults(recent);
    const allCounts = countResults(matches);
    const current = matches[0]?.result;
    let streak = 0;
    if (current && current !== "draw") {
      for (const { result } of matches) {
        if (result !== current) break;
        streak += 1;
      }
    }

    const group = document.createElement("div");
    group.className = "pubg-type-record";
    const title = document.createElement("h3");
    title.textContent = label;

    const chart = document.createElement("div");
    chart.className = "history-result-chart";
    chart.classList.toggle("is-empty", !recent.length);
    chart.style.setProperty("--win-end", `${recent.length ? recentCounts.win / recent.length * 100 : 0}%`);
    chart.style.setProperty("--draw-end", `${recent.length ? (recentCounts.win + recentCounts.draw) / recent.length * 100 : 0}%`);
    const center = document.createElement("div");
    center.className = "history-result-chart__center";
    const caption = document.createElement("span");
    caption.textContent = monthly ? "승률" : "최근 승률";
    const rate = document.createElement("strong");
    rate.textContent = winRate(recentCounts);
    center.append(caption, rate);
    chart.append(center);

    const overview = document.createElement("div");
    overview.className = "pubg-type-record__overview";
    const details = document.createElement("div");
    const score = document.createElement("p");
    score.className = "pubg-type-record__recent";
    score.append(`${monthly ? "" : "최근 "}${recent.length}전`);
    for (const [result, count] of Object.entries(recentCounts)) {
      const value = document.createElement("span");
      value.className = `is-${result}`;
      value.textContent = ` ${count}${RESULTS[result]}`;
      score.append(value);
    }
    const badge = document.createElement("strong");
    badge.className = `pubg-record-result is-${current ?? "draw"}`;
    badge.textContent = streak ? `${streak}연${RESULTS[current]}` : recent.length ? "연승·연패 없음" : "기록 없음";
    details.append(score, badge);
    if (monthly) {
      const monthRate = document.createElement("p");
      monthRate.className = "pubg-type-record__rate";
      details.className = "pubg-type-record__month";
      monthRate.textContent = `승률 ${winRate(recentCounts)}`;
      details.append(monthRate);
    }
    overview.append(chart, details);

    const total = document.createElement("p");
    total.className = "pubg-type-record__total";
    const allScore = document.createElement("span");
    allScore.className = "pubg-type-record__all-score";
    allScore.textContent = resultText(allCounts);
    total.append(`${matches.length}전 · `, allScore, ` · 승률 ${winRate(allCounts)}`);
    group.append(title, overview);
    if (!monthly) group.append(total);
    return group;
  }));
}

function updateEditor() {
  const type = fields.type.value;
  const landFormat = fields.landFormat.value;
  const isLand = type === "land";
  const isFunding = type === "funding";
  const isPlacement = isPlacementType(type, landFormat, isFunding && fields.teamCount.value === "0" ? "factory" : null);
  const allowsTimeLimit = (isFunding && !isPlacement) || (isLand && landFormat === "funding");
  const isBingo = type === "bingo";
  byId("pubgBingoFormat").hidden = !isBingo;
  byId("pubgBingoFormat").disabled = !isBingo;
  byId("pubgBingoTarget").hidden = !isBingo;
  byId("pubgBingoTarget").disabled = !isBingo;
  for (const group of editor.querySelectorAll("[data-bingo]")) {
    group.hidden = group.dataset.bingo !== fields.bingoFormat.value;
    for (const input of group.querySelectorAll("input")) input.disabled = group.hidden;
  }
  fields.targetScore.parentElement.hidden = isBingo;
  fields.targetScore.disabled = isBingo;
  byId("pubgLandFormat").hidden = !isLand;
  byId("pubgLandFormat").disabled = !isLand;
  byId("pubgTimeLimit").hidden = !allowsTimeLimit;
  fields.timeLimited.disabled = !allowsTimeLimit;
  const teamCount = isFunding ? Number(fields.teamCount.value) : 1;  // 2팀부터가 파전, 0은 공장이다.
  const isMulti = teamCount > 1;
  byId("pubgFundingFormat").hidden = !isFunding;
  byId("pubgFundingFormat").disabled = !isFunding;
  byId("pubgScoreLabel").textContent = isPlacement ? "팀 점수" : "우리 팀 점수";
  opponentTeamBoxes.forEach((box, index) => {
    box.hidden = isPlacement || index >= teamCount;
  });
  opponents.querySelector("strong").textContent = isMulti ? "상대 팀 1" : "상대 팀";
  const canExpand = type !== "bingo"; // 미션빙고만 팀당 4명 고정
  const expanded = canExpand && extraMembersOpen;
  expandMembersButton.hidden = !canExpand;
  expandMembersButton.textContent = expanded ? "−" : "+";
  expandMembersButton.setAttribute("aria-expanded", String(expanded));
  expandMembersButton.setAttribute("aria-label", expanded ? "추가 멤버 입력 접기" : "멤버 입력 4칸씩 추가");
  for (const input of editor.querySelectorAll(".pubg-members input")) {
    const extra = input.hasAttribute("data-extra-member");
    input.hidden = extra && !expanded;
    input.disabled = input.hidden || input.parentElement.hidden;
  }
  byId("pubgOpponentScore").hidden = isPlacement;
  byId("pubgOpponentScore").firstChild.textContent = isMulti ? "상대 팀 1 점수" : "상대 팀 점수";
  for (let index = 0; index < MAX_OPPONENT_TEAMS; index += 1) {
    const input = fields[opponentScoreName(index)];
    input.disabled = isPlacement || index >= teamCount;
    if (index) input.parentElement.hidden = input.disabled;
  }
  byId("pubgFactoryFields").hidden = !isPlacement;
  fields.surrendered.disabled = !isPlacement;
  fields.rank.disabled = !isPlacement || fields.surrendered.checked;
  // 유형 칸은 접혀 있으므로 고른 유형을 구분 제목 옆에 적어 둔다.
  const picked = editor.querySelector(".pubg-subtype:not([hidden]) input:checked");
  const pickedText = picked?.nextElementSibling.textContent ?? "";
  byId("pubgSubtypeName").textContent = pickedText && `· 유형 ${isMulti ? "파전 " : ""}${pickedText}`;
}

// 유형 칸은 구분을 누를 때만 아래 항목 위에 펼치고, 고르거나 다른 곳으로 가면 접는다.
const kindRow = editor.querySelector(".pubg-kind-row");
const closeSubtype = () => kindRow.classList.remove("is-open");
kindRow.addEventListener("click", ({ target }) => {
  if (target.name === "type") kindRow.classList.add("is-open");
  else if (target.closest(".pubg-subtype") && target.matches("input")) closeSubtype();
});
for (const type of ["pointerdown", "focusin"]) {
  // 창 자체는 제외한다. 항목을 누르는 순간 초점이 창으로 가면서 메뉴가 먼저 닫히면 안 된다.
  dialog.addEventListener(type, ({ target }) => { if (target !== dialog && !kindRow.contains(target)) closeSubtype(); });
}
dialog.addEventListener("click", ({ target }) => { if (target === dialog) closeSubtype(); });
dialog.addEventListener("close", closeSubtype);

async function refresh() {
  const version = ++requestVersion;
  try {
    const response = await fetch(`${API}/records`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (version !== requestVersion) return;
    loadStatus.hidden = true;
    if (records && records.length === data.length && records.every((record, index) =>
      record.id === data[index].id && record.updatedAt === data[index].updatedAt)) return;
    records = data;
    renderSharedRecords();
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
      body: JSON.stringify(payload.password ? payload : { ...payload, token: recordsAuth.get() }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) return await response.json();
    const messages = {
      400: "이름, 점수, 등수 입력을 확인해 주세요.",
      401: "관리자 비밀번호가 맞지 않습니다.",
      409: "전적이 이미 변경됐습니다. 창을 닫은 뒤 다시 시도해 주세요.",
      429: "잠시 후 다시 시도해 주세요.",
    };
    if (response.status === 409) void refresh();
    status.textContent = messages[response.status] ?? "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    if (response.status === 401 && !payload.password) {
      recordsAuth.set("");
      passwordForm.hidden = false;
      editor.hidden = true;
      deleteForm.hidden = true;
      status.textContent = "확인이 만료됐습니다. 비밀번호를 다시 입력해 주세요.";
    }
  } catch {
    status.textContent = "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  } finally {
    setBusy(false);
  }
  return null;
}

function openManage(nextAction, record = null) {
  action = nextAction;
  editingRecord = record;
  extraMembersOpen = !!record && [record.team, ...(record.opponentTeams ?? [record.opponents])]
    .some((members) => members.length > BASE_TEAM_SIZE);
  recordId = record?.id ?? crypto.randomUUID();
  byId("pubgDialogTitle").textContent = { add: "전적 추가", edit: "전적 수정", delete: "전적 삭제" }[action];
  passwordForm.reset();
  passwordForm.hidden = false;
  editor.reset();
  editor.hidden = true;
  deleteForm.hidden = true;
  status.textContent = "";
  const now = new Date();
  fields.date.value = record?.date ??
    [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((value) => String(value).padStart(2, "0")).join("-");
  if (record && action === "edit") {
    fields.type.value = record.type;
    fields.landFormat.value = record.landFormat ?? "factory";
    fields.timeLimited.checked = record.timeLimited === true;
    if (record.fundingFormat === "factory") fields.teamCount.value = "0";
    if (record.type === "bingo") {
      fields.bingoFormat.value = record.bingoFormat ?? "mission";
      const target = editor.querySelector(`[name="bingoTarget"][value="${record.targetScore}"]`);
      if (target) target.checked = true;
    }
    const sides = opponentSides(record);
    if (record.opponentTeams) {
      fields.teamCount.value = String(sides.length);
    }
    for (const [name, members] of [["team", record.team],
      ...sides.map((side, index) => [opponentTeamName(index), side.members])]) {
      [...fields[name]].forEach((input, index) => { input.value = members[index] ?? ""; });
    }
    fields.score.value = record.score ?? "";
    sides.forEach((side, index) => { fields[opponentScoreName(index)].value = side.score ?? ""; });
    fields.targetScore.value = record.targetScore ?? "";
    fields.rank.value = record.rank ?? "";
    fields.surrendered.checked = record.surrendered;
  }
  updateEditor();
  dialog.showModal();
  if (recordsAuth.get()) unlocked();  // 이미 확인한 브라우저는 바로 넘어간다.
  else passwordForm.elements.password.focus();
}

function unlocked() {
  passwordForm.hidden = true;
  const isDelete = action === "delete";
  deleteForm.hidden = !isDelete;
  editor.hidden = isDelete;
  if (isDelete) deleteForm.querySelector("[data-close-pubg]").focus();
  else if (action === "add") ownTeam.querySelector("input").focus();
  else fields.date.focus();
}

byId("pubgAdd").addEventListener("click", () => openManage("add"));
list.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const record = records?.find(({ id }) => id === button.closest("article").dataset.recordId);
  if (record) openManage(button.dataset.action, record);
});

passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const password = passwordForm.elements.password.value;
  passwordForm.reset();
  const response = await request("authorize", { password });
  if (response) {
    recordsAuth.set(response.token);
    unlocked();
  } else {
    passwordForm.elements.password.focus();
  }
});

expandMembersButton.addEventListener("click", () => {
  extraMembersOpen = !extraMembersOpen;
  updateEditor();
  if (extraMembersOpen) ownTeam.querySelector("[data-extra-member]").focus();
});

editor.addEventListener("change", (event) => {
  if (["type", "landFormat", "teamCount", "bingoFormat", "surrendered"].includes(event.target.name)) updateEditor();
});
editor.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const data = new FormData(editor);
  const type = data.get("type");
  const landFormat = data.get("landFormat");
  const isFactoryFunding = type === "funding" && data.get("teamCount") === "0";
  const isPlacement = isPlacementType(type, landFormat, isFactoryFunding ? "factory" : null);
  const isMulti = type === "funding" && Number(data.get("teamCount")) > 1;
  const teamCount = isPlacement ? 0 : isMulti ? Number(data.get("teamCount")) : 1;
  const names = ["team", ...Array.from({ length: teamCount }, (_, index) => opponentTeamName(index))]
    .map((name) => data.getAll(name).map((value) => value.trim()));
  // 이름은 모두 선택 입력이다. 밸런스는 자리로 맞추므로 중간 빈칸은 두고 뒤쪽 빈칸만 뺀다.
  const teams = names.map((members) => members.slice(0, members.findLastIndex(Boolean) + 1));
  const [team, ...opponentTeams] = teams;
  const opponentScores = opponentTeams.map((_, index) => Number(data.get(opponentScoreName(index))));
  const targetScore = type === "bingo" ? data.get("bingoTarget") : data.get("targetScore");
  const record = {
    date: data.get("date"), type, landFormat, team, opponents: opponentTeams.flat(),
    timeLimited: data.has("timeLimited"),
    score: Number(data.get("score")), opponentScore: isPlacement ? null : opponentScores[0],
    targetScore: targetScore === "" || targetScore === null ? null : Number(targetScore),
    rank: data.has("rank") ? Number(data.get("rank")) : null,
    surrendered: data.has("surrendered"),
    ...(isMulti && { fundingFormat: "multi", opponentTeams, opponentScores }),
    ...(isFactoryFunding && { fundingFormat: "factory" }),
    ...(type === "bingo" && { bingoFormat: data.get("bingoFormat") }),
  };
  await saveChange(record);
});
deleteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!busy) await saveChange();
});

async function saveChange(record) {
  const data = await request("records", { action, id: recordId, updatedAt: editingRecord?.updatedAt, record });
  if (!data) return;
  ++requestVersion;
  records = data;
  if (action === "add") {
    year.value = record.date.slice(0, 4);  // 방금 추가한 기록의 연도를 보여준다.
    month.value = "";
    typeFilter.value = "";
    listLimit = PAGE_SIZE;
  }
  loadStatus.hidden = true;
  renderSharedRecords();
  recordsChannel?.postMessage("changed");
  dialog.close();
}

dialog.addEventListener("cancel", (event) => { if (busy) event.preventDefault(); });
dialog.querySelectorAll("[data-close-pubg]").forEach((button) => button.addEventListener("click", () => dialog.close()));
year.addEventListener("change", () => {
  month.value = "";
  listLimit = PAGE_SIZE;
  balanceLimit = BALANCE_SIZE;
  if (records) renderSharedRecords();
});
month.addEventListener("change", () => {
  listLimit = PAGE_SIZE;
  render();
});
typeFilter.addEventListener("change", () => {
  listLimit = PAGE_SIZE;
  render();
});
listMore.addEventListener("click", () => {
  const previousCount = list.childElementCount;
  listLimit += PAGE_SIZE;
  render();
  const firstNewRecord = list.children[previousCount];
  if (firstNewRecord) {
    firstNewRecord.tabIndex = -1;
    firstNewRecord.focus();
  }
});
teammateSearch.addEventListener("input", renderTeammateSearchResults);
balanceMore.addEventListener("click", () => {
  const collapse = balanceMore.dataset.action === "collapse";
  const nextGroupIndex = balanceLimit;
  balanceLimit = collapse ? BALANCE_SIZE : balanceLimit + BALANCE_SIZE;
  renderBalances(yearRecords());
  if (!collapse) byId("pubgBalances").children[nextGroupIndex]?.querySelector("summary").focus();
});
document.addEventListener("click", (event) => {
  const expanded = byId("pubgBalances").querySelector("details[open]");
  if (expanded && !expanded.contains(event.target)) expanded.open = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || dialog.open) return;
  const expanded = byId("pubgBalances").querySelector("details[open]");
  if (!expanded) return;
  if (expanded.contains(document.activeElement)) expanded.querySelector("summary").focus();
  expanded.open = false;
});
function refreshIfVisible() {
  if (!document.hidden && !dialog.open) void refresh();
}

recordsChannel?.addEventListener("message", refreshIfVisible);
document.addEventListener("visibilitychange", refreshIfVisible);
window.addEventListener("focus", refreshIfVisible);
setInterval(refreshIfVisible, RECORDS_REFRESH_INTERVAL);
refresh();
