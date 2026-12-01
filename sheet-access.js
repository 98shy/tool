const endpoint = "https://tool-sheet-access.lol-champion-tracker.workers.dev/unlock";
const dialog = document.getElementById("sheetAccessDialog");
const form = document.getElementById("sheetAccessForm");
const password = document.getElementById("sheetPassword");
const status = document.getElementById("sheetAccessStatus");
const submit = document.getElementById("sheetAccessSubmit");
let pending;

document.getElementById("openSheet").addEventListener("click", () => dialog.showModal());

dialog.addEventListener("close", () => {
  pending?.abort();
  pending = null;
  submit.disabled = false;
  form.reset();
  status.textContent = "";
});

form.addEventListener("submit", async (event) => {
  if (event.submitter?.formMethod === "dialog") return;
  event.preventDefault();
  if (pending) return;

  const request = new AbortController();
  pending = request;
  submit.disabled = true;
  status.textContent = "";
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: password.value }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
    });
    if (!dialog.open || request.signal.aborted) return;
    if (response.status === 401) {
      status.textContent = "비밀번호가 올바르지 않습니다.";
      password.select();
      return;
    }
    if (response.status === 429) {
      status.textContent = "입력 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.";
      return;
    }
    if (!response.ok) throw new Error("Could not unlock the sheet");
    const { url } = await response.json();
    if (dialog.open && !request.signal.aborted) location.assign(url);
  } catch {
    if (!request.signal.aborted) status.textContent = "시트지를 열 수 없습니다. 잠시 후 다시 시도해 주세요.";
  } finally {
    if (pending === request) {
      pending = null;
      submit.disabled = false;
    }
  }
});
