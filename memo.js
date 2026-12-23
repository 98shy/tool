const MEMO_STORAGE_KEY = "rongbaram-land:memo-v1";
const MEMO_PREFERENCES_KEY = "rongbaram-land:memo-preferences-v1";
const MIN_FONT_SIZE = 12;
const MAX_FONT_SIZE = 48;
const DEFAULT_FONT_FAMILY = "heejoy";
const DEFAULT_FONT_SIZE = 16;
const MEMO_INDENT = "    ";
const FONT_FAMILIES = {
  jua: '"Jua", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "do-hyeon": '"Do Hyeon", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "poor-story": '"Poor Story", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", cursive',
  "single-day": '"Single Day", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", cursive',
  "black-han-sans": '"Black Han Sans", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "gowun-batang": '"Gowun Batang", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", serif',
  "heejoy": '"HEEJOY", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "ownglyph-park-dahyun": '"Ownglyph Park Dahyun", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "hippie": '"Hippie", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "school-rounded-smile": '"Hakgyoansim Dunggeunmiso", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "lee-seoyun": '"Lee Seoyun", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "ownglyph-corncorn": '"Ownglyph Corncorn", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "mona12": '"Mona12", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "kyobo-handwriting-2019": '"KyoboHandwriting2019", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "school-dinosaur-egg": '"Hakgyoansim Gongryongal", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "yoon-childfund-manseh": '"Yoon Childfundkorea ManSeh", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "bagel-fat-one": '"Bagel Fat One", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "y-onepick": '"Y Onepick", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "y-clover": '"Y Clover", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
  "griun-gyuwon": '"Griun Gyuwon", "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", sans-serif',
};

const memoEditor = document.querySelector("#memoEditor");
const memoSaveStatus = document.querySelector("#memoSaveStatus");
const memoCharacterCount = document.querySelector("#memoCharacterCount");
const memoClearButton = document.querySelector("#memoClearButton");
const memoFontFamily = document.querySelector("#memoFontFamily");
const memoFontSmaller = document.querySelector("#memoFontSmaller");
const memoFontLarger = document.querySelector("#memoFontLarger");
const memoFontSize = document.querySelector("#memoFontSize");
const memoSymbolToggle = document.querySelector("#memoSymbolToggle");
const memoSymbolPalette = document.querySelector("#memoSymbolPalette");

let preferences = readPreferences();
let isMemoComposing = false;
let pendingIndent = false;

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(MEMO_PREFERENCES_KEY));
    const fontFamily = Object.hasOwn(FONT_FAMILIES, saved?.fontFamily)
      ? saved.fontFamily
      : DEFAULT_FONT_FAMILY;
    const parsedSize = Number.parseInt(saved?.fontSize, 10);
    const fontSize = Number.isFinite(parsedSize)
      ? Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, parsedSize))
      : DEFAULT_FONT_SIZE;
    return { fontFamily, fontSize };
  } catch {
    return { fontFamily: DEFAULT_FONT_FAMILY, fontSize: DEFAULT_FONT_SIZE };
  }
}

function savePreferences() {
  try {
    localStorage.setItem(MEMO_PREFERENCES_KEY, JSON.stringify(preferences));
  } catch {
    memoSaveStatus.textContent = "설정을 저장하지 못함";
    memoSaveStatus.classList.add("is-error");
  }
}

function applyPreferences() {
  const lineHeight = Math.max(32, Math.round(preferences.fontSize * 1.7));
  memoEditor.style.setProperty("--memo-font-family", FONT_FAMILIES[preferences.fontFamily]);
  memoEditor.style.setProperty("--memo-font-size", `${preferences.fontSize}px`);
  memoEditor.style.setProperty("--memo-line-height", `${lineHeight}px`);
  memoFontFamily.value = preferences.fontFamily;
  memoFontSize.value = preferences.fontSize;
  memoFontSmaller.disabled = preferences.fontSize <= MIN_FONT_SIZE;
  memoFontLarger.disabled = preferences.fontSize >= MAX_FONT_SIZE;
}

function updateFontSize(delta) {
  preferences.fontSize = Math.min(
    MAX_FONT_SIZE,
    Math.max(MIN_FONT_SIZE, preferences.fontSize + delta)
  );
  applyPreferences();
  savePreferences();
}

function updateCharacterCount() {
  memoCharacterCount.textContent = `${memoEditor.value.length.toLocaleString("ko-KR")}자`;
}

function loadMemo() {
  try {
    memoEditor.value = localStorage.getItem(MEMO_STORAGE_KEY) ?? "";
  } catch {
    memoSaveStatus.textContent = "저장소를 사용할 수 없음";
    memoSaveStatus.classList.add("is-error");
  }
  updateCharacterCount();
}

function saveMemo() {
  try {
    localStorage.setItem(MEMO_STORAGE_KEY, memoEditor.value);
    memoSaveStatus.textContent = "자동 저장됨";
    memoSaveStatus.classList.remove("is-error");
  } catch {
    memoSaveStatus.textContent = "저장하지 못함";
    memoSaveStatus.classList.add("is-error");
  }
  updateCharacterCount();
}

function insertMemoIndent() {
  const cursorPosition = memoEditor.selectionStart;
  memoEditor.setRangeText(MEMO_INDENT, cursorPosition, cursorPosition, "end");
  saveMemo();
}

memoEditor.addEventListener("input", saveMemo);

memoEditor.addEventListener("compositionstart", () => {
  isMemoComposing = true;
});

memoEditor.addEventListener("compositionend", () => {
  isMemoComposing = false;
  if (!pendingIndent) return;
  pendingIndent = false;
  requestAnimationFrame(insertMemoIndent);
});

memoEditor.addEventListener("keydown", (event) => {
  if (event.key === "Tab" && !event.shiftKey) {
    event.preventDefault();
    if (event.isComposing || isMemoComposing) {
      pendingIndent = true;
      return;
    }
    insertMemoIndent();
    return;
  }

  if (event.isComposing || isMemoComposing) return;
  if (event.key !== "Backspace" || memoEditor.selectionStart !== memoEditor.selectionEnd) return;
  const cursorPosition = memoEditor.selectionStart;
  const precedingText = memoEditor.value.slice(cursorPosition - MEMO_INDENT.length, cursorPosition);
  if (precedingText !== MEMO_INDENT) return;
  event.preventDefault();
  memoEditor.setRangeText("", cursorPosition - MEMO_INDENT.length, cursorPosition, "end");
  saveMemo();
});

memoFontFamily.addEventListener("change", () => {
  preferences.fontFamily = memoFontFamily.value;
  applyPreferences();
  savePreferences();
});

memoFontSmaller.addEventListener("click", () => updateFontSize(-1));
memoFontLarger.addEventListener("click", () => updateFontSize(1));

memoFontSize.addEventListener("input", () => {
  const fontSize = Number.parseInt(memoFontSize.value, 10);
  if (!Number.isFinite(fontSize) || fontSize < MIN_FONT_SIZE || fontSize > MAX_FONT_SIZE) return;
  preferences.fontSize = fontSize;
  applyPreferences();
  savePreferences();
});

memoFontSize.addEventListener("change", () => {
  const typedSize = Number.parseInt(memoFontSize.value, 10);
  if (!Number.isFinite(typedSize)) {
    applyPreferences();
    return;
  }
  preferences.fontSize = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, typedSize));
  applyPreferences();
  savePreferences();
});

memoFontSize.addEventListener("keydown", (event) => {
  if (event.key === "Enter") memoFontSize.blur();
});

memoSymbolToggle.addEventListener("click", () => {
  const willOpen = memoSymbolPalette.hidden;
  memoSymbolPalette.hidden = !willOpen;
  memoSymbolToggle.setAttribute("aria-expanded", String(willOpen));
});

memoSymbolPalette.addEventListener("click", (event) => {
  const button = event.target.closest("[data-symbol]");
  if (!button) return;
  const start = memoEditor.selectionStart;
  const end = memoEditor.selectionEnd;
  memoEditor.setRangeText(button.dataset.symbol, start, end, "end");
  saveMemo();
  memoEditor.focus();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || memoSymbolPalette.hidden) return;
  memoSymbolPalette.hidden = true;
  memoSymbolToggle.setAttribute("aria-expanded", "false");
  memoSymbolToggle.focus();
});

memoClearButton.addEventListener("click", () => {
  if (!memoEditor.value) return;
  if (!window.confirm("작성한 메모를 모두 삭제할까요?")) return;
  memoEditor.value = "";
  saveMemo();
  memoEditor.focus();
});

applyPreferences();
loadMemo();

function arrangeSleepingCats() {
  const row = document.querySelector(".memo-sleeping-cats");
  const cats = [...row.children];
  const key = "rongbaram-land:memo-cat-positions";
  const randomSlot = Math.floor(Math.random() * cats.length);
  let offset = randomSlot;

  try {
    const previous = sessionStorage.getItem(key);
    if (previous !== null) {
      const shift = 1 + Math.floor(Math.random() * (cats.length - 1));
      offset = (Number(previous) + shift) % cats.length;
    }
    sessionStorage.setItem(key, String(offset));
  } catch {
    // Choose an arrangement even when session storage is unavailable.
  }

  for (const cat of cats) {
    cat.style.scale = Math.random() < 0.5 ? "-1 1" : "1 1";
  }
  row.append(...cats.slice(offset), ...cats.slice(0, offset));
}

arrangeSleepingCats();
