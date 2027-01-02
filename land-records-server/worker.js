const encoder = new TextEncoder();
const recordId = (value) => typeof value === "string" && /^[a-z0-9-]{1,80}$/i.test(value);
const championId = /^[a-z][a-z0-9]{0,39}$/i;
// 룽바람 전적에 줄여 적은 이름은 읽을 때 정식 이름으로 보여준다. 저장된 값은 그대로 둔다.
const LAND_NAMES = new Map(Object.entries({ 연진: "배연진", 예나: "토끼예나", 교용: "애교용", 나닝: "박나닝", 시원: "짱시원", 혜미: "유혜미" }));
const fullNames = (text) => text.replace(/[^\s,\/·+&]+/g, (name) => LAND_NAMES.get(name) ?? name);

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 256_000) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  }
}

function isRecordDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function normalizeRecord(value) {
  if (!isRecordDate(value?.date)) return null;
  const { wins, losses, champions, balance = "" } = value;
  const ck = value.kind === "ck";
  const stake = ck ? 0 : value.stake;
  if (!Number.isSafeInteger(wins) || wins < 0 || wins > 999 ||
      !Number.isSafeInteger(losses) || losses < 0 || losses > 999 ||
      !Number.isSafeInteger(stake) || stake < 0 || stake > 10_000_000 ||
      typeof balance !== "string" || balance.length > 40 || !Array.isArray(champions) || champions.length > 300 ||
      !champions.every((entry) => typeof entry?.id === "string" && championId.test(entry.id) &&
        [null, "win", "loss"].includes(entry.result))) return null;
  if (champions.filter(({ result }) => result === "win").length > wins ||
      champions.filter(({ result }) => result === "loss").length > losses) return null;

  return {
    date: value.date,
    ...(ck && { kind: "ck" }),
    wins, losses, stake, balance: balance.trim(),
    settlement: (wins - losses) * stake,
    champions: champions.map(({ id, result }) => ({ id, result })),
  };
}

function placementResult(rank, surrendered) {
  return !surrendered && rank === 1 ? "win" : "loss";
}

// 공장 방식은 상대 팀 없이 등수로 승패를 정한다. 펀딩도 유형을 공장으로 고를 수 있다.
function isPlacementType(type, landFormat, fundingFormat) {
  return type === "factory" || (type === "land" && landFormat !== "funding") || (type === "funding" && fundingFormat === "factory");
}

// 빙고 유형마다 고를 수 있는 목표 점수. 유형이 없는 예전 빙고 전적은 미션빙고다.
const BINGO_TARGETS = { normal: [16, 25, 36], mission: [4, 9, 15] };

function normalizePubgRecord(value) {
  if (!isRecordDate(value?.date)) return null;
  const { date, type, team, opponents, score, targetScore = null, opponentScore, rank, surrendered } = value;
  const landFormat = type === "land" ? value.landFormat ?? "factory" : null;
  if (type === "land" && !["factory", "funding"].includes(landFormat)) return null;
  const isPlacement = isPlacementType(type, landFormat, value.fundingFormat);
  const bingo = type === "bingo" && value.bingoFormat !== undefined ? { bingoFormat: value.bingoFormat } : {};
  if (bingo.bingoFormat !== undefined && !BINGO_TARGETS[bingo.bingoFormat]?.includes(targetScore)) return null;
  const maxTeamSize = type === "bingo" ? 4 : 8;
  const validTeam = (members) => Array.isArray(members) && members.length <= maxTeamSize &&
    members.every((name) => typeof name === "string" && name.trim().length <= 40);
  // 이름은 모두 선택 입력이다. 밸런스는 자리로 맞추므로 중간 빈칸은 두고 뒤쪽 빈칸만 뺀다.
  const trimTeam = (members) => {
    const names = members.map((name) => name.trim());
    return names.slice(0, names.findLastIndex(Boolean) + 1);
  };
  const validScore = (points) => Number.isSafeInteger(points) && points >= -99999 && points <= 99999;
  if (!["funding", "factory", "bingo", "land"].includes(type) || !validTeam(team) || !validScore(score) ||
      (targetScore !== null && !validScore(targetScore))) return null;

  const ownTeam = trimTeam(team);
  const hostIndex = ownTeam.findIndex((name) => ["수힛", "수히"].includes(name.replace(/\s/g, "")));
  if (type === "funding" && value.fundingFormat === "multi") {
    const { opponentTeams, opponentScores } = value;
    if (!Array.isArray(opponentTeams) || opponentTeams.length < 2 || opponentTeams.length > 4 ||
        !opponentTeams.every(validTeam) ||
        !Array.isArray(opponentScores) || opponentScores.length !== opponentTeams.length ||
        !opponentScores.every(validScore)) return null;
    const teams = opponentTeams.map(trimTeam);
    // 밸런스는 상대 팀마다 한 명씩, 수힛과 같은 자리의 멤버다.
    const balances = hostIndex < 0 ? [] : teams.map((members) => members[hostIndex] ?? "");
    const best = Math.max(...opponentScores);
    return { date, type, landFormat, fundingFormat: "multi", timeLimited: value.timeLimited === true,
      team: ownTeam, opponents: teams.flat(), opponentTeams: teams, balance: balances.filter(Boolean).join(", "), balances,
      score, targetScore, opponentScore: best, opponentScores: [...opponentScores], rank: null, surrendered: false,
      result: score > best ? "win" : score < best ? "loss" : "draw" };
  }
  if (isPlacement) {
    if (typeof surrendered !== "boolean" ||
        (!surrendered && (!Number.isSafeInteger(rank) || rank < 1 || rank > 100))) return null;
    return { date, type, landFormat, ...(type === "funding" && { fundingFormat: "factory" }), timeLimited: false, team: ownTeam, opponents: [], balance: "", score, targetScore, opponentScore: null,
      rank: surrendered ? null : rank, surrendered, result: placementResult(rank, surrendered) };
  }

  if (!validTeam(opponents) || !validScore(opponentScore)) return null;
  const timeLimited = (type === "funding" || landFormat === "funding") && value.timeLimited === true;
  const result = score > opponentScore ? "win" : score < opponentScore ? "loss" : "draw";
  const opposingTeam = trimTeam(opponents);
  return { date, type, landFormat, ...bingo, timeLimited, team: ownTeam, opponents: opposingTeam, balance: opposingTeam[hostIndex] ?? "",
    score, targetScore, opponentScore, rank: null, surrendered: false,
    result };
}

// 일정: 앞의 분류들은 일정명을 적고, 야외방송은 분류 이름이 그대로 일정명이 된다.
const NAMED_CATEGORIES = ["pubg", "lol", "game", "minecraft", "sudden", "drink", "collab"];
const OPTIONAL_TITLE = ["drink", "collab"];  // 일정명을 비워도 된다.
const FIXED_CATEGORIES = ["outdoor"];

function normalizeSchedule(value) {
  if (!isRecordDate(value?.date)) return null;
  const { date, category, title = "" } = value;
  // 그날 일정의 순서. keys는 일정 id이거나 전적에서 만든 일정의 "auto-종류"다.
  if (category === "order") {
    const { keys } = value;
    return Array.isArray(keys) && keys.length >= 1 && keys.length <= 50 && keys.every(recordId) ? { date, category, keys } : null;
  }
  // 전적에서 만든 배틀그라운드 랜드의 그날 일정명.
  if (category === "name") {
    return value.key === "auto-land" && typeof title === "string" && title.trim() && title.trim().length <= 40
      ? { date, category, key: value.key, title: title.trim() } : null;
  }
  // 힛차는 분류가 아니라 체크 표시다. 예전 화면이 분류로 보내면 표시로 바꿔 받는다.
  if (category === "hitcha") return { date, category: "pubg", title: "", hitcha: true };
  // 휴방은 시작일(date)부터 종료일(until)까지의 기간이다.
  if (value.off === true) {
    const { until } = value;
    return isRecordDate(until) && until >= date && Date.parse(until) - Date.parse(date) <= 92 * 86_400_000
      ? { date, category: "pubg", title: "", off: true, until } : null;
  }
  const mark = value.hitcha === true ? { hitcha: true } : {};
  if (FIXED_CATEGORIES.includes(category)) return { date, category, title: "", ...mark };
  if (!NAMED_CATEGORIES.includes(category) || typeof title !== "string" || title.trim().length > 40 ||
      (!title.trim() && !mark.hitcha && !OPTIONAL_TITLE.includes(category))) return null;
  return { date, category, title: title.trim(), ...mark };
}

// 비밀번호를 한 번 확인하면 만료 시각에 서명한 값을 준다. 일정표와 두 전적에서 비밀번호 대신 통하고,
// 비밀번호를 바꾸면 모두 무효가 된다.
const TOKEN_LIFETIME = 365 * 24 * 60 * 60 * 1000;

async function scheduleToken(password, expires) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`schedule:${expires}`));
  return `${expires}.${Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function sameText(a, b) {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  return left.byteLength === right.byteLength && crypto.subtle.timingSafeEqual(left, right);
}

async function validToken(password, token) {
  if (typeof token !== "string" || token.length > 100) return false;
  const expires = Number(token.split(".")[0]);
  return Number.isSafeInteger(expires) && expires > Date.now() && sameText(token, await scheduleToken(password, expires));
}

// 2026년 방송국 공지(https://www.sooplive.com/station/suhee0051)에서 확인한 힛차. 일정표에 한 번만 넣는다.
// "오늘까지 힛차"의 전날처럼 공지에 날짜가 따로 없는 날은 다시보기가 없는 것까지 확인했다.
// 넣은 뒤에는 보통 일정과 같아서 고치거나 지울 수 있고, 지워도 다시 생기지 않는다.
const NOTICE_HITCHA = "hitcha-2026-notices";
const NOTICE_HITCHA_DAYS = ("01-05 01-08 01-18 01-26 02-08 04-06 04-13 04-19 04-20 04-26 05-10 05-20 05-21 05-24 06-13 06-18 06-19 06-27 07-06 07-07 " +
  "07-24 07-30 08-14 08-16 08-24 08-25 09-18 10-04 10-09 10-18 11-04 11-12 11-13 11-22 11-23 11-29 12-04 12-15 12-20 12-21").split(" ").map((day) => `2026-${day}`);

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const { method } = request;
    const pubg = pathname === "/pubg/records" || pathname === "/pubg/authorize";
    const schedule = pathname === "/schedule/records" || pathname === "/schedule/authorize";
    const route = pubg ? pathname.slice("/pubg".length) : schedule ? pathname.slice("/schedule".length) : pathname;
    const databaseName = pubg ? "pubg-records" : schedule ? "schedule" : "land-records";
    const publicRead = method === "GET" && route === "/records";
    const origin = request.headers.get("Origin");
    const headers = {
      "Access-Control-Allow-Origin": publicRead ? "*" : env.SITE_ORIGIN,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
      "Vary": "Origin",
    };
    const empty = (status) => new Response(null, { status, headers });

    if (publicRead) {
      const database = env.LAND_RECORDS.get(env.LAND_RECORDS.idFromName(databaseName));
      const reply = await database.fetch(`https://records.internal/records${schedule ? "?schedule" : ""}`);
      return new Response(reply.body, { status: reply.status, headers: { ...headers, "Content-Type": "application/json" } });
    }
    if (origin !== env.SITE_ORIGIN) return empty(403);
    if (!["/authorize", "/records"].includes(route)) return empty(404);
    if (method === "OPTIONS") return empty(204);
    if (method !== "POST") return empty(405);
    if (!env.LAND_RECORDS_PASSWORD) return empty(503);

    const key = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!(await env.LAND_ATTEMPTS.limit({ key })).success) {
      return new Response(null, { status: 429, headers: { ...headers, "Retry-After": "60" } });
    }
    const payload = await readBody(request);
    const byPassword = typeof payload?.password === "string" && sameText(payload.password, env.LAND_RECORDS_PASSWORD);
    if (!byPassword && !(await validToken(env.LAND_RECORDS_PASSWORD, payload?.token))) return empty(401);
    if (route === "/authorize") {
      if (!byPassword) return empty(204);
      return Response.json({ token: await scheduleToken(env.LAND_RECORDS_PASSWORD, Date.now() + TOKEN_LIFETIME) }, { headers });
    }

    const { action, id, updatedAt } = payload;
    let body;
    if (action === "import" && !pubg && !schedule) {
      const records = payload.records;
      if (!Array.isArray(records) || records.length < 1 || records.length > 100) return empty(400);
      const normalized = records.map((entry) => ({ id: entry?.id, record: normalizeRecord(entry?.record) }));
      if (normalized.some((item) => !recordId(item.id) || !item.record)) return empty(400);
      body = { action, records: normalized };
    } else {
      if (!["add", "edit", "delete"].includes(action) || !recordId(id)) return empty(400);
      if (action !== "add" && !Number.isSafeInteger(updatedAt)) return empty(400);
      const normalize = pubg ? normalizePubgRecord : schedule ? normalizeSchedule : normalizeRecord;
      const record = action === "delete" ? null : normalize(payload.record);
      if (action !== "delete" && !record) return empty(400);
      body = { action, id, updatedAt, record };
    }

    const database = env.LAND_RECORDS.get(env.LAND_RECORDS.idFromName(databaseName));
    const reply = await database.fetch("https://records.internal/records", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return new Response(reply.body, { status: reply.status, headers: { ...headers, "Content-Type": "application/json" } });
  },
};

export class LandRecords {
  constructor(state) {
    this.storage = state.storage;
    this.sql = state.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS land_records (id TEXT PRIMARY KEY, date TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL)");
  }

  addNoticeHitcha() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS applied (name TEXT PRIMARY KEY)");
    this.storage.transactionSync(() => {
      if (!this.sql.exec("INSERT OR IGNORE INTO applied (name) VALUES (?)", NOTICE_HITCHA).rowsWritten) return;
      for (const date of NOTICE_HITCHA_DAYS) {
        const time = Date.parse(date);
        this.sql.exec("INSERT OR IGNORE INTO land_records (id, date, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?)",
          `hitcha-${date}`, date, time, time, JSON.stringify({ date, category: "pubg", title: "", hitcha: true }));
      }
    });
  }

  async fetch(request) {
    if (new URL(request.url).search === "?schedule") this.addNoticeHitcha();
    if (request.method === "POST") {
      const { action, id, updatedAt, record, records } = await request.json();
      const now = Date.now();
      if (action === "delete") {
        if (!this.sql.exec("DELETE FROM land_records WHERE id = ? AND updated_at = ?", id, updatedAt).rowsWritten) return new Response(null, { status: 409 });
      } else if (action === "edit") {
        if (!this.sql.exec("UPDATE land_records SET date = ?, updated_at = max(?, updated_at + 1), data = ? WHERE id = ? AND updated_at = ?",
          record.date, now, JSON.stringify(record), id, updatedAt).rowsWritten) return new Response(null, { status: 409 });
      } else {
        this.storage.transactionSync(() => {
          for (const entry of records ?? [{ id, record }]) {
            this.sql.exec("INSERT OR IGNORE INTO land_records (id, date, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?)",
              entry.id, entry.record.date, now, now, JSON.stringify(entry.record));
          }
        });
      }
    }
    return Response.json(this.sql.exec("SELECT id, created_at, updated_at, data FROM land_records ORDER BY date DESC, created_at DESC, id").toArray()
      .map(({ id, created_at, updated_at, data }) => {
        const record = JSON.parse(data);
        // 점수·등수 없이 옮겨 온 전적은 저장된 승패를 그대로 쓴다.
        if (isPlacementType(record.type, record.landFormat, record.fundingFormat) && (record.rank !== null || record.surrendered)) record.result = placementResult(record.rank, record.surrendered);
        if (!record.type && record.balance) record.balance = fullNames(record.balance);  // 배틀그라운드 전적은 type이 있다.
        return { ...record, id, createdAt: created_at, updatedAt: updated_at };
      }));
  }
}
