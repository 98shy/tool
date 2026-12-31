// 2026 Wrapped 결산 카드: 방송 · 배틀그라운드 · 리그오브레전드(룽바람)
// 방송은 SOOP 다시보기·공지를 모아 둔 파일, 나머지는 전적 페이지와 같은 서버의 기록으로 만든다.
import { playTrack } from "./wrapped-audio.js?v=4";

const API = "https://tool-land-records.lol-champion-tracker.workers.dev";
const DDRAGON = "https://ddragon.leagueoflegends.com";
const YEAR = "2026";
const MIN_PARTNER_GAMES = 5;
const MIN_CHAMPION_GAMES = 3;
const PARTS = [["live", "방송"], ["pubg", "배틀그라운드"], ["lol", "리그오브레전드"]];
// 밸런스 상대는 카드에서 전체 이름으로 보여준다.
const BALANCE_NAMES = { "연진": "배연진", "예나": "토끼예나", "교용": "애교용" };
const PUBG_TYPES = { factory: "공장", funding: "펀딩", land: "랜드", bingo: "미션빙고" };

const byId = (id) => document.getElementById(id);
const progress = byId("storyProgress");
const tabs = byId("storyTabs");
const slide = byId("storySlide");
const card = byId("wrappedCard");
const previousButton = byId("storyPrevious");
const nextButton = byId("storyNext");
const doneButton = byId("wrappedDone");

const data = {};  // 파트별 계산 결과. 실패하면 { error: true }
let index = 0, seenAll = false;  // 마지막 결산까지 한 번 보면 상단 메뉴를 열어 둔다.

const isHost = (name) => ["수힛", "수히"].includes(name.replace(/\s/g, ""));
const number = (value) => value.toLocaleString("ko-KR");
const percent = (wins, losses) => (wins + losses ? `${Math.round(wins / (wins + losses) * 100)}%` : "—");
const hours = (minutes) => `${number(Math.floor(minutes / 60))}시간 ${minutes % 60}분`;
const monthDay = (date) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
const score = ({ win, draw, loss }) => `${win}승 ${draw ? `${draw}무 ` : ""}${loss}패 · ${percent(win, loss)}`;
const inYear = (records) => records.filter((record) => String(record.date).startsWith(YEAR))
  .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? 0) - (b.createdAt ?? 0));
const ranked = (map, score) => [...map].sort(([nameA, a], [nameB, b]) => score(b) - score(a) || nameA.localeCompare(nameB, "ko"));

// ---------- 계산 ----------
// 가장 길게 이어진 구간과 그 구간을 끊은 다음 판. 길이가 같으면 나중 것을 고른다.
function longestRun(list, result) {
  let start = 0, from = 0, length = 0;
  list.forEach((game, order) => {
    if (game.result !== result) start = order + 1;
    else if (order - start + 1 >= length) [from, length] = [start, order - start + 1];
  });
  return { games: list.slice(from, from + length), next: list[from + length] };
}

function summarizePubg(records) {
  const types = {};
  const mates = new Map();
  const together = new Map(), against = new Map();  // 회피 후보용: 팀끼리 겨룬 판만
  const reverse = { win: "loss", loss: "win", draw: "draw" };
  const add = (map, members, result) => {
    for (const name of new Set(members)) {
      if (!name || isHost(name)) continue;
      if (!map.has(name)) map.set(name, { games: 0, win: 0, draw: 0, loss: 0 });
      map.get(name).games += 1;
      map.get(name)[result] += 1;
    }
  };
  let total = 0;
  const played = [];  // 연승·연패 구간을 찾기 위한 수힛 기준 전적
  for (const record of inYear(records)) {
    // 전적 페이지와 같이, 수힛이 상대 팀에 적힌 기록은 그 팀 기준으로 뒤집어 본다.
    const sides = record.opponentTeams
      ? record.opponentTeams.map((members, side) => ({ members,
        result: record.score > record.opponentScores[side] ? "win" : record.score < record.opponentScores[side] ? "loss" : "draw" }))
      : [{ members: record.opponents ?? [], result: record.result }];
    const own = record.team.some(isHost);
    const hostSide = sides.find((side) => side.members.some(isHost));
    if (!own && !hostSide) continue;
    const team = own ? record.team : hostSide.members;
    const result = own ? record.result : reverse[hostSide.result];
    total += 1;
    types[record.type] ??= { games: 0, win: 0, draw: 0, loss: 0 };
    types[record.type].games += 1;
    types[record.type][result] += 1;
    played.push({ date: record.date, type: record.type, result, mates: team.filter((name) => name && !isHost(name)),
      detail: record.surrendered ? "서렌" : !own ? "" : record.rank ? `${record.rank}위`
        : record.score == null ? "" : record.opponentScore != null ? `${record.score}:${record.opponentScore}`
          : record.targetScore != null ? `${record.score}/${record.targetScore}` : "" });
    if (record.type === "bingo") continue;  // 전적 페이지의 팀원 순위처럼 미션빙고는 뺀다.
    add(mates, team, result);
    // 전적 페이지처럼 순위로 겨루는 공장과 랜드(펀딩 형태 제외)는 빼고 센다.
    if (record.type === "factory" || (record.type === "land" && record.landFormat !== "funding")) continue;
    add(together, team, result);
    if (own) for (const side of sides) add(against, side.members, reverse[side.result]);
    else add(against, record.team, reverse[result]);
  }
  // 순위 기준은 전적 페이지와 같다.
  const rate = ({ win, loss }) => win / (win + loss);
  const enough = [...mates].filter(([, mate]) => mate.win + mate.loss >= MIN_PARTNER_GAMES);
  const best = enough.filter(([, mate]) => mate.win)
    .sort(([nameA, a], [nameB, b]) => rate(b) - rate(a) || (b.win + b.loss) - (a.win + a.loss) || nameA.localeCompare(nameB, "ko")).slice(0, 3);
  const worst = [...enough]
    .sort(([nameA, a], [nameB, b]) => rate(a) - rate(b) || (b.win + b.loss) - (a.win + a.loss) || nameB.localeCompare(nameA, "ko")).slice(0, 3);
  const none = { win: 0, draw: 0, loss: 0 };
  const avoid = [...new Set([...together.keys(), ...against.keys()])].map((name) => {
    const mine = together.get(name) ?? none, theirs = against.get(name) ?? none;
    const games = mine.win + mine.loss + theirs.win + theirs.loss;
    return { name, mine, theirs, games, total: games + mine.draw + theirs.draw, gap: rate(theirs) - rate(mine) };
  }).filter(({ mine, theirs, total }) => mine.win < mine.loss && theirs.win > theirs.loss && total >= MIN_PARTNER_GAMES)
    .sort((a, b) => b.gap - a.gap || b.games - a.games || a.name.localeCompare(b.name, "ko")).slice(0, 3);
  const partners = ranked(mates, (mate) => mate.games).slice(0, 5);
  // 깐부와 함께한 판을 종류별로 나눈다 (순위처럼 미션빙고는 뺀다).
  const buddyTypes = {};
  for (const game of played) {
    if (game.type === "bingo" || !game.mates.includes(partners[0]?.[0])) continue;
    buddyTypes[game.type] ??= { games: 0, win: 0, draw: 0, loss: 0 };
    buddyTypes[game.type].games += 1;
    buddyTypes[game.type][game.result] += 1;
  }
  return { total, types, buddyTypes, winRun: longestRun(played, "win"), lossRun: longestRun(played, "loss"), partners, best, worst, avoid };
}

function summarizeLand(records) {
  const champions = new Map(), balances = new Map();
  let wins = 0, losses = 0;
  const list = inYear(records);
  for (const record of list) {
    const win = Math.max(0, Number.parseInt(record.wins, 10) || 0);
    const loss = Math.max(0, Number.parseInt(record.losses, 10) || 0);
    wins += win;
    losses += loss;
    if (record.balance) {
      const name = BALANCE_NAMES[record.balance] ?? record.balance;
      if (!balances.has(name)) balances.set(name, { meets: 0, win: 0, draw: 0, loss: 0 });
      const balance = balances.get(name);
      balance.meets += 1;
      balance[win > loss ? "win" : win < loss ? "loss" : "draw"] += 1;
    }
    for (const champion of Array.isArray(record.champions) ? record.champions : []) {
      const id = typeof champion === "string" ? champion : champion?.id;
      if (!id) continue;
      if (!champions.has(id)) champions.set(id, { games: 0, win: 0, loss: 0 });
      const entry = champions.get(id);
      entry.games += 1;
      if (champion.result === "win" || champion.result === "loss") entry[champion.result] += 1;
    }
  }
  const played = ranked(champions, (champion) => champion.games);
  const best = played.filter(([, champion]) => champion.win + champion.loss >= MIN_CHAMPION_GAMES)
    .sort(([, a], [, b]) => b.win / (b.win + b.loss) - a.win / (a.win + a.loss) || b.games - a.games)[0];
  return { matches: list.length, since: list[0]?.date, wins, losses, champions: played.slice(0, 5), kinds: champions.size, best,
    balances: ranked(balances, (balance) => balance.meets).slice(0, 3) };
}

// 챔피언 한글 이름과 그림 주소. 받지 못하면 영문 이름과 빈 칸으로 둔다.
async function championNames() {
  const get = async (url) => (await fetch(url, { signal: AbortSignal.timeout(8000) })).json();
  const version = (await get(`${DDRAGON}/api/versions.json`))[0];
  const list = (await get(`${DDRAGON}/cdn/${version}/data/ko_KR/champion.json`)).data;
  return new Map(Object.values(list).map((champion) =>
    [champion.id, { name: champion.name, image: `${DDRAGON}/cdn/${version}/img/champion/${champion.image.full}` }]));
}

let champions = new Map();
function load() {
  const get = async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(response.status);
    return response.json();
  };
  const list = (body) => (Array.isArray(body) ? body : body.records);
  const part = async (key, work) => {
    if (data[key] && !data[key].error) return;
    try { data[key] = await work(); } catch { data[key] = { error: true }; }
    refresh(key);
  };
  return Promise.all([
    part("live", () => get("assets/wrapped-2026.json?v=6")),
    part("pubg", async () => summarizePubg(list(await get(`${API}/pubg/records`)))),
    part("lol", async () => summarizeLand(list(await get(`${API}/records`)))),
    championNames().then((names) => { champions = names; refresh("lol"); }).catch(() => {}),
  ]);
}

// ---------- 화면 조각 ----------
function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}
const eyebrow = (text) => element("p", "story-eyebrow", text);
const title = (text) => element("h2", "story-title", text);
const big = (value, unit) => element("p", "story-big", value, unit ? element("small", "", unit) : null);
const note = (text) => element("p", "story-note", text);
const facts = (...rows) => element("dl", "story-facts", ...rows.map(([label, value]) =>
  element("div", "", element("dt", "", label), element("dd", "", value))));
const ranking = (items) => element("ol", "story-ranking", ...items.map(([name, value, image], order) =>
  element("li", "", element("b", "", String(order + 1)), image ? portrait(image) : null,
    element("span", "", name), element("em", "", value))));

const shortDate = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const log = (rows, className = "") => element("ul", `story-log ${className}`.trim(), ...rows.map(([left, right]) =>
  element("li", "", element("span", "", left), element("em", "", right))));

function portrait(url) {
  const image = element("img", "story-portrait");
  image.src = url;
  image.alt = "";
  return image;
}
const champion = (id) => champions.get(id) ?? { name: id };

function monthChart(months) {
  const top = Math.max(...months.map((month) => month.minutes));
  return element("div", "story-chart", ...months.map((month, order) => {
    const bar = element("i", month.minutes === top ? "is-top" : "");
    bar.style.height = `${month.minutes / top * 100}%`;
    bar.style.setProperty("--order", order);
    return element("div", "", element("span", "", bar), element("small", "", String(order + 1)));
  }));
}

// 파트를 여는 카드. 매드무비가 있는 파트는 (끊김 없이 반복되는 19초짜리) 영상을 소리 없이 카드 배경으로 깐다.
const videos = new Map();  // 한 번 만든 배경 영상은 다시 쓴다.
function background(name) {
  if (videos.has(name)) return videos.get(name);
  const video = element("video", "story-bg");
  video.muted = video.loop = video.playsInline = true;
  video.preload = "auto";
  video.dataset.movie = name;
  video.poster = `assets/wrapped-bg-${name}.jpg?v=1`;
  const url = `assets/wrapped-bg-${name}.mp4?v=1`;
  // 통째로 받아 두면 카드를 열 때 기다리지 않는다. 받지 못하면 주소로 바로 재생한다.
  fetch(url).then((response) => (response.ok ? response.blob() : Promise.reject()))
    .then((blob) => URL.createObjectURL(blob), () => url)
    .then((source) => {
      video.src = source;
      if (video.isConnected) video.play().catch(() => {});
    });
  videos.set(name, video);
  return video;
}
function stopBackground() {
  const video = card.querySelector(".story-bg");
  video?.pause();
  video?.remove();
}
// 걸어오는 장면 동안 미리 받는다.
export function preloadStory() {
  for (const slide of SLIDES) if (slide.movie) background(slide.movie);
}
const intro = (part, label, movie) => ({ part, theme: "cover", intro: true, movie,
  build: () => [element("h2", "story-hero story-part", label)] });

// ---------- 카드 목록 ----------
const SLIDES = [
  { theme: "sky", build: () => [eyebrow("SUWEET · 2026"), element("h2", "story-hero", "2026", element("br"), "Wrapped"),
    title("수힛의 2026년 돌아보기")] },

  intro("live", "방송", "live"),
  { part: "live", theme: "green", build: (live) => [eyebrow("올해 방송한 시간"), big(number(Math.floor(live.minutes / 60)), "시간"),
    title(`꼬박 ${Math.floor(live.minutes / 1440)}일을 켜 둔 셈`),
    facts(["방송한 날", `${live.days}일`], ["방송일 하루 평균", hours(Math.round(live.minutes / live.days))])] },
  { part: "live", theme: "violet", build: (live) => {
    const top = live.months.reduce((best, month, order) => (month.minutes > live.months[best].minutes ? order : best), 0);
    return [eyebrow("가장 뜨거웠던 달"), big(String(top + 1), "월"), title(`${hours(live.months[top].minutes)} 방송`),
      monthChart(live.months), note("월별 방송 시간")];
  } },
  { part: "live", theme: "orange", build: (live) => [eyebrow("올해의 콘텐츠"), title(`역시 ${live.contents[0][0]} 스트리머였다`),
    ranking(live.contents.slice(0, 4).map(([name, count]) => [name, `${count}회`]))] },
  { part: "live", theme: "lime", build: (live) => [eyebrow("월별 기록"), title("2026년, 이렇게 놀았다"),
    element("ul", "story-months", ...live.monthly.map((contents, month) =>
      element("li", "", element("b", "", `${month + 1}월`),
        element("span", "", ...contents.map((name) => element("i", "", name))))))] },
  { part: "live", theme: "pink", build: (live) => [eyebrow("꾸준함의 기록"), big(String(live.streak.days), "일 연속"),
    title(`${monthDay(live.streak.from)}부터 ${monthDay(live.streak.to)}까지`),
    facts(["가장 길었던 하루", `${monthDay(live.longestDay.date)} · ${hours(live.longestDay.minutes)}`],
      ["가장 자주 켠 시간", `${live.startHour}시`], ["가장 많이 켠 요일", `${live.weekday}요일`])] },

  intro("pubg", "배틀그라운드", "pubg"),
  { part: "pubg", theme: "yellow", build: (pubg) => [eyebrow("배틀그라운드"), big(number(pubg.total), "판"),
    title("올해 기록한 킬내기"),
    ranking(Object.entries(pubg.types).sort(([, a], [, b]) => b.games - a.games).map(([type, counts]) =>
      [PUBG_TYPES[type] ?? type, `${counts.games}판 · ${counts.win}승 ${counts.draw ? `${counts.draw}무 ` : ""}${counts.loss}패 · ${percent(counts.win, counts.loss)}`]))] },
  { part: "pubg", theme: "blue", build: (pubg) => [eyebrow("올해의 깐부"), element("h2", "story-hero", pubg.partners[0]?.[0] ?? "—"),
    title(pubg.partners[0] ? `${pubg.partners[0][1].games}판을 같은 팀으로` : "함께한 기록이 없어요"),
    ranking(pubg.partners.map(([name, mate]) => [name, `${mate.games}판 · ${score(mate)}`])),
    pubg.partners[0] ? element("h3", "story-sub", `${pubg.partners[0][0]} · 종류별 전적`) : null,
    pubg.partners[0] ? log(Object.entries(pubg.buddyTypes).sort(([, a], [, b]) => b.games - a.games)
      .map(([type, counts]) => [PUBG_TYPES[type] ?? type, `${counts.games}판 · ${score(counts)}`]), "is-single") : null] },
  { part: "pubg", theme: "red", build: (pubg) => [title("우리 자주 만나볼까?"),
    element("h2", "story-hero", pubg.best[0]?.[0] ?? "—"),
    pubg.best.length ? ranking(pubg.best.map(([name, mate]) => [name, `${mate.win}승 ${mate.loss}패 · ${percent(mate.win, mate.loss)}`]))
      : note("아직 고를 수 없어요")] },
  { part: "pubg", theme: "violet", build: (pubg) => [title("우리 이제 그만 만날까?"),
    element("h3", "story-sub", "회피 1순위 후보"),
    pubg.avoid.length ? ranking(pubg.avoid.map(({ name, mine, theirs }) =>
      [name, `같은 팀 ${percent(mine.win, mine.loss)} · 상대 팀 ${percent(theirs.win, theirs.loss)}`])) : note("해당하는 사람이 없어요"),
    element("h3", "story-sub", "최악의 궁합"),
    pubg.worst.length ? ranking(pubg.worst.map(([name, mate]) => [name, `${mate.win}승 ${mate.loss}패 · ${percent(mate.win, mate.loss)}`]))
      : note("해당하는 사람이 없어요")] },
  { part: "pubg", theme: "black", build: (pubg) => {
    const { games } = pubg.winRun;
    if (!games.length) return [eyebrow("빛났던 시간"), title("연승 기록이 없어요")];
    return [eyebrow("빛났던 시간"), big(String(games.length), "연승"),
      title(`${monthDay(games[0].date)}부터 ${monthDay(games.at(-1).date)}까지`),
      log(games.map((game) => [`${monthDay(game.date)} · ${PUBG_TYPES[game.type] ?? game.type}`, game.mates.join(" · ")]), "is-single")];
  } },
  { part: "pubg", theme: "green", build: (pubg) => {
    const { games, next } = pubg.lossRun;
    if (!games.length) return [eyebrow("버텨낸 시간"), title("연패 기록이 없어요")];
    const count = new Map();
    for (const game of games) count.set(game.type, (count.get(game.type) ?? 0) + 1);
    return [eyebrow("버텨낸 시간"), big(String(games.length), "연패"),
      title(`${monthDay(games[0].date)}부터 ${monthDay(games.at(-1).date)}까지`),
      note([...count].sort(([, a], [, b]) => b - a).map(([type, total]) => `${PUBG_TYPES[type] ?? type} ${total}판`).join(" · ")),
      log(games.map((game) => [`${shortDate(game.date)} ${PUBG_TYPES[game.type] ?? game.type}`, game.detail]), "is-dense"),
      next?.result === "win" ? note(`${monthDay(next.date)} ${PUBG_TYPES[next.type] ?? next.type} 승리로 탈출 (${next.mates.join(" · ")})`) : null];
  } },

  intro("lol", "리그오브레전드", "lol"),
  { part: "lol", theme: "blue", build: (lol) => [eyebrow("리그오브레전드 · 룽바람"), big(number(lol.wins + lol.losses), "판"),
    title(`승률 ${percent(lol.wins, lol.losses)}`),
    facts(["승 · 패", `${lol.wins}승 ${lol.losses}패`], ["룽바람 랜드", `${lol.matches}번`]),
    note(lol.since ? `${monthDay(lol.since)}부터 남긴 기록 기준` : "아직 기록이 없어요")] },
  { part: "lol", theme: "violet", build: (lol) => [eyebrow("가장 많이 쓴 챔피언"),
    title(lol.champions[0] ? champion(lol.champions[0][0]).name : "기록이 없어요"),
    ranking(lol.champions.map(([id, entry]) => [champion(id).name, `${entry.games}판 · ${percent(entry.win, entry.loss)}`, champion(id).image])),
    note(`올해 쓴 챔피언 ${lol.kinds}명`)] },
  { part: "lol", theme: "green", build: (lol) => {
    if (!lol.best) return [eyebrow("믿고 보는 챔피언"), title("아직 고를 수 없어요")];
    const [id, entry] = lol.best;
    const { name, image } = champion(id);
    return [eyebrow("믿고 보는 챔피언"), image ? portrait(image) : null, element("h2", "story-hero", name),
      title(`${entry.win}승 ${entry.loss}패 · 승률 ${percent(entry.win, entry.loss)}`)];
  } },
  { part: "lol", theme: "orange", build: (lol) => {
    const versus = ({ meets, win, draw, loss }) => `${meets}전 ${win}승 ${draw ? `${draw}무 ` : ""}${loss}패`;
    const top = lol.balances[0];
    return [eyebrow("가장 많이 만난 밸런스"), element("h2", "story-hero", top?.[0] ?? "—"),
      title(top ? versus(top[1]) : "기록이 없어요"),
      ranking(lol.balances.map(([name, entry]) => [name, versus(entry)]))];
  } },

  { theme: "summary", build: () => {
    const { live, pubg, lol } = data;
    const value = (part, work) => (part && !part.error ? work(part) : "—");
    return [eyebrow("SUWEET · 2026 Wrapped"), title("올해의 수힛"),
      facts(["방송", value(live, (part) => `${number(Math.floor(part.minutes / 60))}시간 · ${part.days}일`)],
        ["최애 콘텐츠", value(live, (part) => part.contents[0][0])],
        ["배틀그라운드", value(pubg, (part) => {
          const sum = (key) => Object.values(part.types).reduce((total, counts) => total + counts[key], 0);
          return `${part.total}판 · 승률 ${percent(sum("win"), sum("loss"))} `;
        })],
        ["올해의 깐부", value(pubg, (part) => part.partners[0]?.[0] ?? "—")],
        ["룽바람", value(lol, (part) => `${part.wins + part.losses}판 · 승률 ${percent(part.wins, part.losses)}`)],
        ["최다 챔피언", value(lol, (part) => (part.champions[0] ? champion(part.champions[0][0]).name : "—"))]),
      note("올 한 해도 함께해서 고마웠어요")];
  } },
];

// ---------- 넘기기 ----------
function render() {
  const current = SLIDES[index];
  const part = current.part && data[current.part];
  let children;
  if (current.intro) children = current.build();
  else if (current.part && !part) children = [title("불러오는 중…")];
  else if (part?.error) children = [title("기록을 불러오지 못했어요"), note("잠시 뒤에 다시 열어 주세요")];
  else children = current.build(part);
  card.dataset.theme = current.theme;
  slide.replaceChildren(...children.filter(Boolean));
  stopBackground();
  if (current.movie) {
    const video = background(current.movie);
    card.prepend(video);
    if (video.currentTime) video.currentTime = 0;
    video.play().catch(() => {});
  }
  [...slide.children].forEach((child, order) => child.style.setProperty("--step", order));

  const siblings = current.part ? SLIDES.filter((other) => other.part === current.part) : [];
  progress.replaceChildren(...siblings.map((other) => element("i", SLIDES.indexOf(other) <= index ? "is-seen" : "")));
  // 처음 볼 때는 지금 위치만 표시한다.
  seenAll ||= current.theme === "summary";
  for (const button of tabs.children) {
    button.setAttribute("aria-pressed", String(button.dataset.part === current.part));
    button.disabled = !seenAll;
  }
  // 파트 카드는 파트의 곡을, 첫 카드와 마지막 결산은 같은 곡을 튼다.
  if (byId("wrappedDialog").open && !card.hidden) playTrack(current.part ?? "ment");
  previousButton.disabled = index === 0;
  nextButton.hidden = index === SLIDES.length - 1;
  doneButton.hidden = index !== SLIDES.length - 1;
}

// 다시 그리면 등장 효과가 반복되므로, 지금 카드가 그 기록을 쓸 때만 그린다.
function refresh(part) {
  const current = SLIDES[index];
  if (!current.intro && (current.part === part || current.theme === "summary")) render();
}

function go(next) {
  const target = Math.max(0, Math.min(SLIDES.length - 1, next));
  if (target === index) return;
  index = target;
  render();
}
const jump = (part) => go(SLIDES.findIndex((other) => other.part === part));

for (const [part, label] of PARTS) {
  const button = element("button", "", label);
  button.type = "button";
  button.dataset.part = part;
  button.addEventListener("click", () => jump(part));
  tabs.append(button);
}
previousButton.addEventListener("click", () => go(index - 1));
nextButton.addEventListener("click", () => go(index + 1));
slide.addEventListener("click", (event) => {
  if (event.target.closest("button")) return;
  const box = slide.getBoundingClientRect();
  go(index + (event.clientX - box.left < box.width * 0.3 ? -1 : 1));
});
byId("wrappedDialog").addEventListener("keydown", (event) => {
  if (card.hidden || event.target.closest("input")) return;
  if (event.key === "ArrowRight") go(index + 1);
  if (event.key === "ArrowLeft") go(index - 1);
});

// 창을 닫으면 영상도 멈춘다.
byId("wrappedDialog").addEventListener("close", stopBackground);

// 처음부터 보여준다. 서버 기록은 열 때마다 새로 받는다.
export function openStory() {
  index = 0;
  delete data.pubg;
  delete data.lol;
  render();
  load();
}
