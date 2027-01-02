// 일정 달력. 직접 넣은 일정에 배틀그라운드·룽바람 전적이 있는 날을 자동으로 더해 보여준다.
// 전적은 복사해 두지 않고 열 때마다 읽으므로, 전적을 고치거나 지우면 달력도 따라간다.
(() => {
  const API = "https://tool-land-records.lol-champion-tracker.workers.dev";
  const CATEGORIES = { pubg: "배틀그라운드", lol: "리그오브레전드", game: "종합게임", minecraft: "마인크래프트", sudden: "서든어택", hitcha: "힛차", off: "휴방", drink: "술먹방", outdoor: "야외방송", collab: "합동방송" };
  const NAMED = ["pubg", "lol", "game", "minecraft", "sudden", "drink", "collab"];  // 일정명을 적는 분류. 나머지는 분류 이름이 일정명이다.
  const OPTIONAL = ["drink", "collab"];  // 일정명을 비워도 되는 분류. 비우면 분류 이름을 쓴다.
  const FIRST_MONTH = "2026-01";  // 달력은 여기부터 본다.
  // 대한민국 공휴일(대체공휴일 포함). Google "대한민국의 휴일" 달력에서 확인한 해만 적는다.
  const HOLIDAYS = {
  2026: { "01-01": "신정", "02-16": "설날 연휴", "02-17": "설날", "02-18": "설날 연휴", "03-01": "삼일절", "03-02": "대체공휴일", "05-01": "노동절", "05-05": "어린이날", "05-24": "부처님오신날", "05-25": "대체공휴일", "06-03": "지방선거일", "06-06": "현충일", "07-17": "제헌절", "08-15": "광복절", "08-17": "대체공휴일", "09-24": "추석 연휴", "09-25": "추석", "09-26": "추석 연휴", "10-03": "개천절", "10-05": "대체공휴일", "10-09": "한글날", "12-25": "성탄절" },
  2027: { "01-01": "신정", "02-06": "설날 연휴", "02-07": "설날", "02-08": "설날 연휴", "02-09": "대체공휴일", "03-01": "삼일절", "05-01": "노동절", "05-03": "대체공휴일", "05-05": "어린이날", "05-13": "부처님오신날", "06-06": "현충일", "07-17": "제헌절", "07-19": "대체공휴일", "08-15": "광복절", "08-16": "대체공휴일", "09-14": "추석 연휴", "09-15": "추석", "09-16": "추석 연휴", "10-03": "개천절", "10-04": "대체공휴일", "10-09": "한글날", "10-11": "대체공휴일", "12-25": "성탄절", "12-27": "대체공휴일" },
  };
  const PUBG_NAMES = { factory: "BKL 공장", funding: "펀딩 킬내기", land: "랜드", bingo: "미션빙고 킬내기", "bingo-normal": "빙고 킬내기" };
  const CELL_LIMIT = 3;
  const byId = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const seoulDay = (time) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(time);

  let today = seoulDay(Date.now());  // 켜 둔 채 날짜가 바뀌면 다시 읽을 때 갱신한다.
  let selected = today;
  let shownMonth = today.slice(0, 7);
  let schedules = [];
  let records = [];  // 전적에서 만든 일정
  const RESULTS = { win: "승", loss: "패", draw: "무" };
  const narrow = matchMedia("(max-width: 900px)");

  // 그날의 순서는 category "order"인 항목에 일정 열쇠 목록으로 저장한다.
  const orderOf = (date) => schedules.find((entry) => entry.category === "order" && entry.date === date);
  // 전적에서 만든 배틀그라운드 랜드는 날짜마다 일정명을 바꿀 수 있다. category "name"인 항목에 저장한다.
  const renameOf = (date, key) => schedules.find((entry) => entry.category === "name" && entry.date === date && entry.key === key);
  // 휴방은 시작일(date)부터 종료일(until)까지 모든 날에 보인다.
  const covers = (entry, date) => entry.date === date || (entry.off === true && entry.date < date && date <= entry.until);
  function entriesOn(date) {
    const entries = [
      ...schedules.filter((entry) => entry.category !== "order" && entry.category !== "name" && covers(entry, date))
        .sort((a, b) => a.createdAt - b.createdAt)
        .map(describeSchedule),
      ...records.filter((entry) => entry.date === date)
        .map((entry) => ({ ...entry, name: renameOf(date, entry.key)?.title ?? entry.name })),
    ];
    const keys = orderOf(date)?.keys ?? [];
    const rank = ({ key }) => (keys.includes(key) ? keys.indexOf(key) : keys.length);
    return entries.sort((a, b) => rank(a) - rank(b));
  }

  const holidayOf = (date) => HOLIDAYS[date.slice(0, 4)]?.[date.slice(5)];

  // 해마다 돌아오는 특별한 날. 방송 시작일은 2018년 11월 4일이다.
  function specialOf(date) {
    const year = Number(date.slice(0, 4));
    const day = date.slice(5);
    if (day === "03-05" && year >= 1996) return { kind: "birthday", icon: "🎂", name: "수힛 생일" };
    if (day === "11-04" && year > 2018) return { kind: "anniversary", icon: "🎉", name: `방송 ${year - 2018}주년` };
    return null;
  }

  // 힛차는 분류와 따로 체크한다. 일정명 없이 체크만 하면 힛차 일정이고, 나머지는 힛차 표시가 덧붙는다.
  function describeSchedule(entry) {
    if (entry.off === true) return { ...entry, key: entry.id, hitcha: false, style: "off", name: CATEGORIES.off };
    const hitcha = entry.hitcha === true || entry.category === "hitcha";
    const style = entry.category === "hitcha" || (hitcha && !entry.title && NAMED.includes(entry.category) && !OPTIONAL.includes(entry.category)) ? "hitcha" : entry.category;
    return { ...entry, key: entry.id, hitcha, style, name: entry.title || CATEGORIES[style] };
  }

  // 아직 오지 않은 날의 일정은 "예정", 당일부터는 순서대로 1부·2부다.
  // 힛차와 휴방은 방송 순서가 아니라서 어느 쪽도 붙이지 않고 세지도 않는다.
  function partsOf(entries) {
    // 힛차인 날에 남은 전적은 방송 없이 한 것이라 "비방"으로 적고 부에 세지 않는다.
    const hitchaDay = entries.some(({ hitcha }) => hitcha);
    let part = 0;
    return entries.map(({ style, date, items }) => (style === "hitcha" || style === "off" ? "" : hitchaDay && items ? "비방" : date > today ? "예정" : `${(part += 1)}부`));
  }

  // 같은 날 같은 종류의 전적은 한 일정으로 묶는다.
  function fromRecords(list, describe) {
    const days = new Map();
    for (const record of [...list].sort((a, b) => a.createdAt - b.createdAt)) {
      const date = record.date || (record.createdAt ? seoulDay(record.createdAt) : "");
      const { type, name, category } = describe(record);
      if (!date || !name) continue;
      const key = `auto-${type}`;
      const entry = days.get(`${date}|${key}`) ?? { date, key, name, category, style: category, items: [] };
      entry.items.push(record);
      days.set(`${date}|${key}`, entry);
    }
    return [...days.values()];
  }

  // 전적 한 건의 승패, 점수, 밸런스 상대
  const points = (scores) => scores.map((score) => (score == null ? "—" : `${score}점`)).join(" / ");
  const balanceNames = (balance) => (balance ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  function pubgGame(record) {
    const placement = record.type === "factory" || (record.type === "land" && record.landFormat !== "funding") ||
      (record.type === "funding" && record.fundingFormat === "factory");
    const detail = placement
      ? [record.surrendered ? "서렌" : record.rank ? `${record.rank}위` : "",
        record.score == null ? "" : points(record.targetScore == null ? [record.score] : [record.score, record.targetScore])]
      : [record.score == null ? "" : points([record.score, ...(record.opponentScores ?? [record.opponentScore])])];
    return { result: record.result, text: detail.filter(Boolean).join(" · "), balance: placement ? [] : balanceNames(record.balance) };
  }
  function landGame({ wins, losses, balance }) {
    return {
      result: wins > losses ? "win" : wins < losses ? "loss" : "draw",
      text: `${wins}승 ${losses}패`,
      balance: balanceNames(balance),
    };
  }

  async function read(path) {
    const response = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(response.status);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("invalid");
    return data;
  }

  let loading = 0;
  async function load() {
    const request = ++loading;
    const [own, pubg, land] = await Promise.allSettled([read("schedule/records"), read("pubg/records"), read("records")]);
    if (request !== loading) return;
    today = seoulDay(Date.now());
    if (own.status === "fulfilled") schedules = own.value;
    records = [
      ...(pubg.status === "fulfilled" ? fromRecords(pubg.value, ({ type, bingoFormat }) => {
        const kind = bingoFormat === "normal" ? "bingo-normal" : type;
        return { type: kind, name: PUBG_NAMES[kind], category: "pubg" };
      }) : []),
      ...(land.status === "fulfilled" ? fromRecords(land.value, ({ kind }) => (kind === "ck"
        ? { type: "rongbaram-ck", name: "룽바람 CK", category: "lol" }
        : { type: "rongbaram", name: "룽바람 랜드", category: "lol" })) : []),
    ];
    const failed = [own, pubg, land].some(({ status }) => status === "rejected");
    byId("scheduleStatus").textContent = failed ? "일부 일정을 불러오지 못했습니다. 페이지를 새로고침해 주세요." : "";
    byId("scheduleStatus").hidden = !failed;
    render();
  }

  function render() {
    const [year, month] = shownMonth.split("-").map(Number);
    byId("scheduleMonth").textContent = `${year}년 ${month}월`;
    byId("schedulePrev").disabled = shownMonth <= FIRST_MONTH;
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells = Array.from({ length: first }, () => make("span", "calendar-blank"));
    for (let day = 1; day <= days; day += 1) {
      const date = `${shownMonth}-${String(day).padStart(2, "0")}`;
      const entries = entriesOn(date);
      const parts = partsOf(entries);
      const labels = entries.map(({ name }, index) => (parts[index] && parts[index] !== "예정" ? `${parts[index]} ${name}` : name));
      const cell = make("button", `calendar-day${date === today ? " is-today" : ""}`);
      cell.type = "button";
      cell.dataset.date = date;
      cell.setAttribute("aria-pressed", String(date === selected));
      cell.setAttribute("aria-label", `${month}월 ${day}일, ${labels.map((label, index) => [label, parts[index] === "예정" ? "예정" : "", entries[index].hitcha ? "힛차" : ""].filter(Boolean).join(" ")).join(", ") || "일정 없음"}`);
      cell.append(make("span", "calendar-day__number", String(day)));
      const holiday = holidayOf(date);
      if (holiday) {
        cell.classList.add("is-holiday");
        cell.append(make("span", "calendar-holiday", holiday));
        cell.setAttribute("aria-label", `${holiday}, ${cell.getAttribute("aria-label")}`);
      }
      const special = specialOf(date);
      if (special) {
        cell.classList.add("is-special", `is-${special.kind}`);
        cell.append(make("span", "calendar-special", `${special.icon} ${special.name}`));
        cell.setAttribute("aria-label", `${special.name}, ${cell.getAttribute("aria-label")}`);
      }
      entries.forEach(({ style, hitcha }, index) => {
        const planned = parts[index] === "예정";
        const chip = make("span", `calendar-chip is-${style}${planned ? " is-planned" : ""}${parts[index] === "비방" ? " is-offair" : ""}`);
        if (planned) chip.append(make("span", "calendar-chip__name", labels[index]), make("span", "calendar-chip__planned", "예정"));
        else chip.textContent = labels[index];
        if (hitcha && style !== "hitcha") chip.prepend(make("span", "hitcha-mark"));
        cell.append(chip);
      });
      cell.append(make("span", "calendar-more"));
      cells.push(cell);
    }
    byId("scheduleGrid").replaceChildren(...cells);
    fitCells();
    renderDay();
  }

  // 칸에 안 들어가는 일정은 접고 몇 개가 더 있는지 적는다.
  function fitCells() {
    for (const cell of byId("scheduleGrid").querySelectorAll(".calendar-day")) {
      const chips = [...cell.querySelectorAll(".calendar-chip")];
      const more = cell.querySelector(".calendar-more");
      let shown = narrow.matches ? Math.min(chips.length, CELL_LIMIT) : chips.length;
      // 접을 때는 힛차·휴방을 남기고 다른 일정부터 접는다.
      const kept = [...chips].sort((a, b) => b.matches(".is-hitcha, .is-off") - a.matches(".is-hitcha, .is-off"));
      const apply = () => {
        kept.forEach((chip, index) => { chip.hidden = index >= shown; });
        more.hidden = shown === chips.length;
        more.textContent = `+${chips.length - shown}`;
      };
      apply();
      while (shown > 0 && cell.scrollHeight > cell.clientHeight + 1) {
        shown -= 1;
        apply();
      }
    }
  }

  const shortDay = (date) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;

  function renderDay() {
    const [, month, day] = selected.split("-").map(Number);
    const weekday = "일월화수목금토"[new Date(selected).getUTCDay()];
    byId("scheduleDayTitle").textContent = `${month}월 ${day}일 (${weekday})`;
    const entries = entriesOn(selected);
    const holiday = holidayOf(selected);
    byId("scheduleHoliday").hidden = !holiday;
    byId("scheduleHoliday").textContent = holiday ?? "";
    const special = specialOf(selected);
    const banner = byId("scheduleSpecial");
    banner.hidden = !special;
    banner.className = `day-special is-${special?.kind}`;
    banner.textContent = special ? `${special.icon} ${special.name}` : "";
    const parts = partsOf(entries);
    const monthCount = schedules.filter((entry) => entry.date.startsWith(shownMonth) && entry.category !== "order" &&
      (entry.hitcha === true || entry.category === "hitcha")).length;
    byId("scheduleHitchaCount").replaceChildren(
      make("span", "calendar-chip is-hitcha", CATEGORIES.hitcha), make("strong", "", `${monthCount}개`));
    const button = (label, name, onClick) => {
      const node = make("button", "mixer-button mixer-button--secondary", label);
      node.type = "button";
      node.setAttribute("aria-label", name);
      node.addEventListener("click", onClick);
      return node;
    };
    byId("scheduleDayList").replaceChildren(...entries.map((entry, index) => {
      const item = make("li", "day-entry");
      item.dataset.key = entry.key;
      const head = make("div", "day-entry__head");
      if (parts[index]) head.append(make("span", `day-entry__part${parts[index] === "예정" ? " is-planned" : parts[index] === "비방" ? " is-offair" : ""}`, parts[index]));
      head.append(make("span", `calendar-chip is-${entry.style}${parts[index] === "비방" ? " is-offair" : ""}`, CATEGORIES[entry.style]));
      if (entry.hitcha && entry.style !== "hitcha") head.append(make("span", "calendar-chip is-hitcha", CATEGORIES.hitcha));
      if (entries.length > 1) {
        // 손잡이: 바로 끌 수 있고, 키보드로는 위·아래 화살표로 옮긴다.
        const grip = make("button", "day-entry__grip", "≡");
        grip.type = "button";
        grip.setAttribute("aria-label", `${entry.name} 순서 옮기기 (위·아래 화살표)`);
        grip.addEventListener("keydown", (event) => {
          const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
          if (!step) return;
          event.preventDefault();
          const keys = entries.map(({ key }) => key);
          if (!keys[index + step]) return;
          [keys[index], keys[index + step]] = [keys[index + step], keys[index]];
          reorder(keys, entry.key);
        });
        head.append(grip);
        item.classList.add("is-sortable");
      }
      item.append(head);
      if (entry.off && entry.until > entry.date) item.append(make("span", "day-entry__range", `${shortDay(entry.date)} – ${shortDay(entry.until)}`));
      // 분류 이름이 곧 일정명이면 한 번만 쓴다.
      if (entry.name !== CATEGORIES[entry.style]) item.append(make("strong", "day-entry__name", entry.name));

      const actions = make("div", "day-entry__actions");
      if (entry.items) {
        const games = entry.items.map(entry.category === "pubg" ? pubgGame : landGame);
        const list = make("ul", "game-list");
        list.append(...games.map(({ result, text, balance }) => {
          const row = make("li", `game-row is-${result}`);
          const body = make("div", "game-body");
          body.append(make("span", "game-text", text));
          if (balance.length) {
            const line = make("span", "game-balance");
            line.append(make("span", "game-balance__label", "밸런스"), ...balance.map((name) => make("span", "game-balance__name", name)));
            body.append(line);
          }
          row.append(make("span", `game-result is-${result}`, RESULTS[result] ?? "—"), body);
          return row;
        }));
        item.append(list);
        // 랜드는 일정명 옆에 수정 버튼을 둔다.
        if (entry.key === "auto-land") {
          const row = make("div", "day-entry__title");
          row.append(item.querySelector(".day-entry__name") ?? make("strong", "day-entry__name", entry.name), button("수정", `${entry.name} 일정명 수정`, () => start("rename", entry)));
          list.before(row);
        }
      } else if (entry.id === confirming) {
        // 지우기 전 확인은 그 일정 카드 안에서 받는다.
        const remove = button("삭제", `${entry.name} 삭제 확인`, () => void save());
        remove.classList.add("is-danger");
        actions.append(make("span", "day-entry__confirm", entry.off && entry.until > entry.date ? "휴방 기간 전체를 삭제할까요?" : "이 일정을 삭제할까요?"),
          remove, button("취소", "삭제 취소", () => { closePanel(); renderDay(); }));
        item.classList.add("is-confirming");
      } else {
        actions.append(
          button("수정", `${entry.name} 수정`, () => start("edit", entry)),
          button("삭제", `${entry.name} 삭제`, () => start("delete", entry)),
        );
      }
      if (actions.childElementCount) item.append(actions);
      return item;
    }));
    byId("scheduleDayEmpty").hidden = entries.length > 0;
  }

  function moveMonth(step) {
    const [year, month] = shownMonth.split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1 + step, 1)).toISOString().slice(0, 7);
    if (next < FIRST_MONTH) return;
    shownMonth = next;
    selected = shownMonth === today.slice(0, 7) ? today : `${shownMonth}-01`;
    closePanel();
    render();
  }

  // ---------- 추가·수정·삭제·순서 (관리 비밀번호) ----------
  // 세부 일정란 안에서 처리한다. 비밀번호 확인은 전적 페이지와 같이 records-auth.js가 기억한다.
  const panel = byId("schedulePanel");
  const passwordForm = byId("schedulePasswordForm");
  const passwordInput = passwordForm.elements.password;
  const editor = byId("scheduleEditorForm");
  const status = byId("schedulePanelStatus");
  const nameForm = byId("scheduleNameForm");
  const nameInput = nameForm.elements.title;
  const { date: dateInput, category: categoryInput, title: titleInput, hitcha: hitchaInput, off: offInput, until: untilInput } = editor.elements;
  let operation;
  let confirming = "";  // 삭제를 확인받고 있는 일정
  let busy = false;

  function toggleFields() {
    const off = offInput.checked;
    const named = !off && !hitchaInput.checked && NAMED.includes(categoryInput.value);
    byId("scheduleTitleField").hidden = !named;
    titleInput.required = !OPTIONAL.includes(categoryInput.value);
    titleInput.placeholder = titleInput.required ? "일정명을 입력하세요" : "일정명을 입력하세요 (선택)";
    titleInput.disabled = !named;  // 숨긴 칸이 저장을 막지 않게 한다.
    byId("scheduleCategoryField").hidden = off;
    byId("scheduleUntilField").hidden = !off;
    untilInput.disabled = !off;
    byId("scheduleDateLabel").textContent = off ? "시작일" : "날짜";
    untilInput.min = dateInput.value;
    if (off && (!untilInput.value || untilInput.value < dateInput.value)) untilInput.value = dateInput.value;
  }

  function showPanel(title, form) {
    panel.hidden = false;
    byId("schedulePanelTitle").textContent = title;
    for (const node of [passwordForm, editor, nameForm]) node.hidden = node !== form;
    byId("scheduleChecks").hidden = form !== editor;
    status.textContent = "";
    panel.scrollIntoView({ block: "nearest" });
  }

  function closePanel() {
    if (busy) return;
    const unsaved = operation?.action === "move";
    panel.hidden = true;
    passwordInput.value = "";
    operation = null;
    confirming = "";
    if (unsaved) renderDay();  // 저장하지 않은 순서는 되돌린다.
  }

  function start(action, entry, keys) {
    if (busy) return;
    if (confirming) {
      confirming = "";
      renderDay();
    }
    operation = { action, entry, keys, date: selected, id: entry?.id ?? crypto.randomUUID() };
    if (recordsAuth.get()) { proceed(); return; }
    showPanel("관리자 확인", passwordForm);
    passwordInput.focus();
  }

  function proceed() {
    const { action, entry, date } = operation;
    if (action === "move") { void move(); return; }
    if (action === "rename") {
      nameInput.value = renameOf(date, entry.key)?.title ?? "";
      showPanel("일정명 수정", nameForm);
      nameInput.focus();
      return;
    }
    if (action === "delete") {
      panel.hidden = true;
      confirming = entry.id;
      renderDay();
      byId("scheduleDayList").querySelector(".is-confirming .day-entry__actions button:last-child")?.focus();  // 실수로 지우지 않게 취소에 둔다.
      return;
    }
    dateInput.value = entry?.date ?? date;
    categoryInput.value = entry && entry.category !== "hitcha" ? entry.category : "pubg";
    hitchaInput.checked = entry?.hitcha ?? false;
    offInput.checked = entry?.off ?? false;
    untilInput.value = entry?.until ?? "";
    titleInput.value = entry?.title ?? "";
    toggleFields();
    showPanel(action === "add" ? "일정 추가" : "일정 수정", editor);
    (offInput.checked ? dateInput : titleInput.disabled ? categoryInput : titleInput).focus();
  }

  async function send(path, payload) {
    if (busy) return null;
    busy = true;
    status.textContent = "";
    const card = panel.closest(".day-card");
    card.classList.add("is-busy");
    card.inert = true;
    try {
      const response = await fetch(`${API}/schedule/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return response;
      if (response.status === 401 && payload.token) {
        recordsAuth.set("");
        showPanel("관리자 확인", passwordForm);
        status.textContent = "확인이 만료됐습니다. 비밀번호를 다시 입력해 주세요.";
        return null;
      }
      fail({
        400: "날짜, 카테고리, 일정명을 확인해 주세요.",
        401: "비밀번호가 올바르지 않습니다.",
        409: "다른 곳에서 일정이 변경돼 다시 불러왔습니다.",
        429: "입력 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
      }[response.status] ?? "일정 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      if (response.status === 409) void load();
    } catch {
      fail("일정 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      busy = false;
      card.classList.remove("is-busy");
      card.inert = false;
    }
    return null;
  }

  // 순서 바꾸기처럼 열린 입력란이 없을 때도 알림이 보이게 한다.
  function fail(message) {
    if (panel.hidden) showPanel("알림", null);
    status.textContent = message;
  }

  passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = passwordInput.value;
    const response = await send("authorize", { password });
    if (!response || !operation) return;
    recordsAuth.set((await response.json()).token);
    passwordInput.value = "";
    panel.hidden = true;
    proceed();
  });

  async function write(action, id, updatedAt, record) {
    const response = await send("records", { token: recordsAuth.get(), action, id, updatedAt, record });
    if (!response) return false;
    ++loading;  // 먼저 시작한 읽기가 방금 저장한 내용을 덮지 않게 한다.
    schedules = await response.json();
    return true;
  }

  async function save(record) {
    const { action, id, entry } = operation;
    if (!await write(action, id, entry?.updatedAt, record)) return;
    if (record) {
      selected = record.date;
      shownMonth = record.date.slice(0, 7);
    }
    closePanel();
    render();
  }

  // 이름을 비우면 저장한 이름을 지워 원래 이름("랜드")으로 돌아간다.
  async function rename() {
    const { entry, date } = operation;
    const saved = renameOf(date, entry.key);
    const title = nameInput.value.trim();
    if (title || saved) {
      const action = !title ? "delete" : saved ? "edit" : "add";
      const record = title ? { date, category: "name", key: entry.key, title } : undefined;
      if (!await write(action, saved?.id ?? `name-${date}-land`, saved?.updatedAt, record)) return;
    }
    closePanel();
    render();
  }

  async function move() {
    const { keys, date } = operation;
    const saved = orderOf(date);
    if (!await write(saved ? "edit" : "add", saved?.id ?? `order-${date}`, saved?.updatedAt, { date, category: "order", keys })) return;
    operation = null;
    panel.hidden = true;
    render();
    if (refocus) focusGrip();
  }

  // ---------- 끌어서 순서 바꾸기 ----------
  // 카드를 잠깐 누르고 있으면(손잡이는 바로) 들려서 따라온다. 끄는 카드는 DOM에서 옮기지 않고
  // 눈에 보이는 위치만 바꿔야 터치가 끊기지 않는다.
  const HOLD = 250;
  const dayList = byId("scheduleDayList");
  let drag = null;
  let refocus = "";  // 저장 뒤 다시 그려도 키보드 초점이 옮긴 일정에 남게 한다.
  const focusGrip = () => dayList.querySelector(`[data-key="${refocus}"] .day-entry__grip`)?.focus();

  function reorder(keys, focusKey) {
    const items = new Map([...dayList.children].map((item) => [item.dataset.key, item]));
    dayList.append(...keys.map((key) => items.get(key)));
    refocus = focusKey ?? "";
    start("move", null, keys);
    if (refocus) focusGrip();
  }

  function lift() {
    const items = [...dayList.children];
    drag.active = true;
    drag.items = items;
    drag.rects = items.map((item) => item.getBoundingClientRect());
    drag.from = drag.to = items.indexOf(drag.item);
    drag.scrolled = listTop();
    dayList.classList.add("is-sorting");
    drag.item.classList.add("is-dragging");
    window.getSelection()?.removeAllRanges();
  }
  const listTop = () => dayList.getBoundingClientRect().top;

  function follow(y) {
    // 목록이 스크롤되면 그만큼 보정한다.
    const shift = listTop() - drag.scrolled;
    const offset = y - drag.y - shift;
    const { rects, from, items } = drag;
    const center = rects[from].top + rects[from].height / 2 + offset;
    let to = from;
    while (to < items.length - 1 && center > rects[to + 1].top + rects[to + 1].height / 2) to += 1;
    while (to > 0 && center < rects[to - 1].top + rects[to - 1].height / 2) to -= 1;
    drag.to = to;
    const room = rects[from].height + (rects[1].top - rects[0].bottom);
    items.forEach((item, index) => {
      let move = 0;
      if (index === from) move = offset;
      else if (index > from && index <= to) move = -room;
      else if (index < from && index >= to) move = room;
      item.style.transform = move ? `translateY(${move}px)` : "";
    });
    // 가장자리에 닿으면 따라 스크롤한다.
    const card = dayList.closest(".day-card");
    const box = card.scrollHeight > card.clientHeight ? card.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    const step = y < box.top + 40 ? -10 : y > box.bottom - 40 ? 10 : 0;
    if (step) (card.scrollHeight > card.clientHeight ? card : window).scrollBy(0, step);
  }

  function drop(cancelled) {
    if (!drag) return;
    const { active, items, from, to, item, timer } = drag;
    clearTimeout(timer);
    drag = null;
    if (!active) return;
    dayList.classList.remove("is-sorting");
    item.classList.remove("is-dragging");
    for (const node of items) node.style.transform = "";
    if (cancelled || from === to) return;
    const keys = items.map((node) => node.dataset.key);
    keys.splice(to, 0, ...keys.splice(from, 1));
    reorder(keys);
  }

  dayList.addEventListener("pointerdown", (event) => {
    const item = event.target.closest(".day-entry.is-sortable");
    const grip = event.target.closest(".day-entry__grip");
    if (!item || busy || drag || event.button !== 0 || (!grip && event.target.closest("a, button"))) return;
    drag = { item, id: event.pointerId, x: event.clientX, y: event.clientY, active: false };
    if (grip) lift();
    else drag.timer = setTimeout(lift, HOLD);
  });
  document.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.active) follow(event.clientY);
    // 누르고 있기 전에 움직이면 스크롤하려는 것이다.
    else if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 8) drop(true);
  });
  document.addEventListener("pointerup", (event) => { if (event.pointerId === drag?.id) drop(false); });
  document.addEventListener("pointercancel", (event) => { if (event.pointerId === drag?.id) drop(true); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") drop(true); });
  dayList.addEventListener("touchmove", (event) => { if (drag?.active) event.preventDefault(); }, { passive: false });
  dayList.addEventListener("contextmenu", (event) => { if (drag) event.preventDefault(); });

  editor.addEventListener("submit", (event) => {
    event.preventDefault();
    void save(offInput.checked
      ? { date: dateInput.value, category: "pubg", title: "", off: true, until: untilInput.value }
      : { date: dateInput.value, category: categoryInput.value, title: titleInput.disabled ? "" : titleInput.value, hitcha: hitchaInput.checked });
  });
  nameForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void rename();
  });
  // 휴방과 힛차는 둘 중 하나만 고른다.
  offInput.addEventListener("change", () => { if (offInput.checked) hitchaInput.checked = false; toggleFields(); });
  hitchaInput.addEventListener("change", () => { if (hitchaInput.checked) offInput.checked = false; toggleFields(); });
  for (const field of [categoryInput, dateInput]) field.addEventListener("change", toggleFields);
  for (const button of panel.querySelectorAll("[data-close-schedule]")) button.addEventListener("click", closePanel);
  panel.addEventListener("keydown", (event) => { if (event.key === "Escape") closePanel(); });
  byId("scheduleLock").addEventListener("click", () => {
    closePanel();
  });

  byId("scheduleAdd").addEventListener("click", () => start("add"));
  byId("schedulePrev").addEventListener("click", () => moveMonth(-1));
  byId("scheduleNext").addEventListener("click", () => moveMonth(1));
  byId("scheduleToday").addEventListener("click", () => {
    selected = today;
    shownMonth = today.slice(0, 7);
    closePanel();
    render();
  });
  byId("scheduleGrid").addEventListener("click", (event) => {
    const cell = event.target.closest(".calendar-day");
    if (!cell) return;
    if (selected !== cell.dataset.date) closePanel();
    selected = cell.dataset.date;
    render();
    byId("scheduleGrid").querySelector(`[data-date="${selected}"]`).focus();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && panel.hidden && !drag) void load(); });

  // 메모장처럼 잠든 고양이 셋의 자리와 보는 방향을 들어올 때마다 바꾼다.
  function arrangeSleepingCats() {
    const row = document.querySelector(".schedule-cats");
    const cats = [...row.children];
    const key = "rongbaram-land:schedule-cat-positions";
    let offset = Math.floor(Math.random() * cats.length);
    try {
      const previous = sessionStorage.getItem(key);
      if (previous !== null) offset = (Number(previous) + 1 + Math.floor(Math.random() * (cats.length - 1))) % cats.length;
      sessionStorage.setItem(key, String(offset));
    } catch {
      // 저장소를 못 써도 자리는 정한다.
    }
    for (const cat of cats) cat.style.scale = Math.random() < 0.5 ? "-1 1" : "1 1";
    row.append(...cats.slice(offset), ...cats.slice(0, offset));
  }

  arrangeSleepingCats();
  new ResizeObserver(fitCells).observe(byId("scheduleGrid"));
  document.fonts.ready.then(fitCells);
  render();
  void load();
})();
