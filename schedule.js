// 일정 달력. 직접 넣은 일정에 배틀그라운드·룽바람 전적이 있는 날을 자동으로 더해 보여준다.
// 전적은 복사해 두지 않고 열 때마다 읽으므로, 전적을 고치거나 지우면 달력도 따라간다.
(() => {
  const API = "https://tool-land-records.lol-champion-tracker.workers.dev";
  const CATEGORIES = { pubg: "배틀그라운드", lol: "리그오브레전드", game: "종합게임", hitcha: "힛차", outdoor: "야외방송", collab: "합동방송" };
  const NAMED = ["pubg", "lol", "game"];  // 일정명을 적는 분류. 나머지는 분류 이름이 일정명이다.
  const PUBG_NAMES = { factory: "BKL 공장", funding: "펀딩 킬내기", land: "랜드", bingo: "미션빙고" };
  const CELL_LIMIT = 3;
  const byId = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const seoulDay = (time) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(time);

  const today = seoulDay(Date.now());
  let selected = today;
  let shownMonth = today.slice(0, 7);
  let schedules = [];
  let records = [];  // 전적에서 만든 일정

  const entriesOn = (date) => [
    ...schedules.filter((entry) => entry.date === date)
      .map((entry) => ({ ...entry, name: entry.title || CATEGORIES[entry.category] }))
      .sort((a, b) => a.createdAt - b.createdAt),
    ...records.filter((entry) => entry.date === date),
  ];

  // 같은 날 같은 종류의 전적은 하나로 묶고 건수를 센다.
  function fromRecords(list, describe) {
    const days = new Map();
    for (const record of list) {
      const date = record.date || (record.createdAt ? seoulDay(record.createdAt) : "");
      const { name, category, link } = describe(record);
      if (!date || !name) continue;
      const key = `${date}|${name}`;
      const entry = days.get(key) ?? { date, name, category, link, count: 0 };
      entry.count += 1;
      days.set(key, entry);
    }
    return [...days.values()];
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
    if (own.status === "fulfilled") schedules = own.value;
    records = [
      ...(pubg.status === "fulfilled" ? fromRecords(pubg.value, ({ type }) => ({ name: PUBG_NAMES[type], category: "pubg", link: "pubg-records.html" })) : []),
      ...(land.status === "fulfilled" ? fromRecords(land.value, () => ({ name: "룽바람 랜드", category: "lol", link: "history.html" })) : []),
    ];
    const failed = [own, pubg, land].some(({ status }) => status === "rejected");
    byId("scheduleStatus").textContent = failed ? "일부 일정을 불러오지 못했습니다. 페이지를 새로고침해 주세요." : "";
    byId("scheduleStatus").hidden = !failed;
    render();
  }

  function render() {
    const [year, month] = shownMonth.split("-").map(Number);
    byId("scheduleMonth").textContent = `${year}년 ${month}월`;
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells = Array.from({ length: first }, () => make("span", "calendar-blank"));
    for (let day = 1; day <= days; day += 1) {
      const date = `${shownMonth}-${String(day).padStart(2, "0")}`;
      const entries = entriesOn(date);
      const cell = make("button", `calendar-day${date === today ? " is-today" : ""}`);
      cell.type = "button";
      cell.dataset.date = date;
      cell.setAttribute("aria-pressed", String(date === selected));
      cell.setAttribute("aria-label", `${month}월 ${day}일, ${entries.length ? entries.map(({ name }) => name).join(", ") : "일정 없음"}`);
      cell.append(make("span", "calendar-day__number", String(day)));
      for (const { name, category } of entries.slice(0, CELL_LIMIT)) cell.append(make("span", `calendar-chip is-${category}`, name));
      if (entries.length > CELL_LIMIT) cell.append(make("span", "calendar-more", `+${entries.length - CELL_LIMIT}`));
      cells.push(cell);
    }
    byId("scheduleGrid").replaceChildren(...cells);
    renderDay();
  }

  function renderDay() {
    const [, month, day] = selected.split("-").map(Number);
    const weekday = "일월화수목금토"[new Date(selected).getUTCDay()];
    byId("scheduleDayTitle").textContent = `${month}월 ${day}일 (${weekday})`;
    const entries = entriesOn(selected);
    byId("scheduleDayList").replaceChildren(...entries.map((entry) => {
      const item = make("li", "day-entry");
      item.append(make("span", `calendar-chip is-${entry.category}`, CATEGORIES[entry.category]));
      // 분류 이름이 곧 일정명이면 한 번만 쓴다.
      if (entry.name !== CATEGORIES[entry.category]) item.append(make("strong", "day-entry__name", entry.name));
      const actions = make("span", "day-entry__actions");
      if (entry.link) {
        const link = make("a", "mixer-button mixer-button--secondary", `전적 ${entry.count}건 보기`);
        link.href = `${entry.link}?year=${entry.date.slice(0, 4)}`;
        actions.append(link);
      } else {
        for (const [action, label] of [["edit", "수정"], ["delete", "삭제"]]) {
          const button = make("button", "mixer-button mixer-button--secondary", label);
          button.type = "button";
          button.addEventListener("click", () => openDialog(action, entry));
          actions.append(button);
        }
      }
      item.append(actions);
      return item;
    }));
    byId("scheduleDayEmpty").hidden = entries.length > 0;
  }

  function moveMonth(step) {
    const [year, month] = shownMonth.split("-").map(Number);
    shownMonth = new Date(Date.UTC(year, month - 1 + step, 1)).toISOString().slice(0, 7);
    selected = shownMonth === today.slice(0, 7) ? today : `${shownMonth}-01`;
    render();
  }

  // ---------- 추가·수정·삭제 (관리 비밀번호) ----------
  const dialog = byId("scheduleDialog");
  const passwordForm = byId("schedulePasswordForm");
  const passwordInput = byId("schedulePassword");
  const editor = byId("scheduleEditorForm");
  const deleteForm = byId("scheduleDeleteForm");
  const status = byId("scheduleDialogStatus");
  const { date: dateInput, category: categoryInput, title: titleInput } = editor.elements;
  let operation;
  let credential = "";
  let busy = false;

  function toggleTitle() {
    const named = NAMED.includes(categoryInput.value);
    byId("scheduleTitleField").hidden = !named;
    titleInput.disabled = !named;  // 숨긴 칸이 저장을 막지 않게 한다.
  }

  function openDialog(action, entry) {
    if (dialog.open) return;
    operation = { action, entry, id: entry?.id ?? crypto.randomUUID() };
    byId("scheduleDialogTitle").textContent = { add: "일정 추가", edit: "일정 수정", delete: "일정 삭제" }[action];
    passwordForm.hidden = false;
    editor.hidden = true;
    deleteForm.hidden = true;
    status.textContent = "";
    dialog.showModal();
    passwordInput.focus();
  }

  function closeDialog() {
    if (busy) return;
    dialog.close();
  }

  async function send(path, payload) {
    if (busy) return null;
    busy = true;
    status.textContent = "";
    for (const button of dialog.querySelectorAll("button")) button.disabled = true;
    try {
      const response = await fetch(`${API}/schedule/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return response;
      status.textContent = {
        400: "날짜, 카테고리, 일정명을 확인해 주세요.",
        401: "비밀번호가 올바르지 않습니다.",
        409: "다른 곳에서 일정이 변경됐습니다. 페이지를 새로고침해 주세요.",
        429: "입력 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
      }[response.status] ?? "일정 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    } catch {
      status.textContent = "일정 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    } finally {
      busy = false;
      for (const button of dialog.querySelectorAll("button")) button.disabled = false;
    }
    return null;
  }

  passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = passwordInput.value;
    if (!await send("authorize", { password }) || !dialog.open) return;
    credential = password;
    passwordInput.value = "";
    passwordForm.hidden = true;
    const { action, entry } = operation;
    if (action === "delete") {
      byId("scheduleDeleteText").textContent = `"${entry.name}" 일정을 삭제할까요?`;
      deleteForm.hidden = false;
      return;
    }
    dateInput.value = entry?.date ?? selected;
    categoryInput.value = entry?.category ?? "pubg";
    titleInput.value = entry?.title ?? "";
    toggleTitle();
    editor.hidden = false;
    (titleInput.disabled ? categoryInput : titleInput).focus();
  });

  async function save(record) {
    const { action, id, entry } = operation;
    const response = await send("records", { password: credential, action, id, updatedAt: entry?.updatedAt, record });
    if (!response) return;
    ++loading;  // 먼저 시작한 읽기가 방금 저장한 내용을 덮지 않게 한다.
    schedules = await response.json();
    if (record) {
      selected = record.date;
      shownMonth = record.date.slice(0, 7);
    }
    dialog.close();
    render();
  }

  editor.addEventListener("submit", (event) => {
    event.preventDefault();
    void save({ date: dateInput.value, category: categoryInput.value, title: titleInput.disabled ? "" : titleInput.value });
  });
  deleteForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void save();
  });
  categoryInput.addEventListener("change", toggleTitle);
  for (const button of dialog.querySelectorAll("[data-close-schedule]")) button.addEventListener("click", closeDialog);
  dialog.addEventListener("cancel", (event) => { if (busy) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    credential = "";
    passwordInput.value = "";
  });

  byId("scheduleAdd").addEventListener("click", () => openDialog("add"));
  byId("schedulePrev").addEventListener("click", () => moveMonth(-1));
  byId("scheduleNext").addEventListener("click", () => moveMonth(1));
  byId("scheduleToday").addEventListener("click", () => {
    selected = today;
    shownMonth = today.slice(0, 7);
    render();
  });
  byId("scheduleGrid").addEventListener("click", (event) => {
    const cell = event.target.closest(".calendar-day");
    if (!cell) return;
    selected = cell.dataset.date;
    render();
    byId("scheduleGrid").querySelector(`[data-date="${selected}"]`).focus();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !dialog.open) void load(); });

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
  render();
  void load();
})();
