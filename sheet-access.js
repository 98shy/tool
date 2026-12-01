const endpoint = "https://tool-sheet-access.lol-champion-tracker.workers.dev/unlock";
const dialog = document.getElementById("sheetAccessDialog");
const form = document.getElementById("sheetAccessForm");
const password = document.getElementById("sheetPassword");
const status = document.getElementById("sheetAccessStatus");
const submit = document.getElementById("sheetAccessSubmit");
let pending;

document.getElementById("openSheet").addEventListener("click", () => dialog.showModal());
document.getElementById("sheetAccessCancel").addEventListener("click", () => dialog.close());

dialog.addEventListener("close", () => {
  pending?.abort();
  pending = null;
  submit.disabled = false;
  form.reset();
  status.textContent = "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (pending) return;

  // Reserve the window during the submit gesture, before the network request.
  const popup = window.open("", "_blank", "popup,width=1200,height=800");
  if (!popup) {
    status.textContent = "팝업을 허용한 뒤 다시 시도해 주세요.";
    return;
  }
  popup.opener = null;
  popup.document.title = "시트지";
  popup.document.body.textContent = "비밀번호를 확인하는 중입니다.";

  const request = new AbortController();
  request.signal.addEventListener("abort", () => popup.close(), { once: true });
  let opened = false;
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
    if (!dialog.open || request.signal.aborted) return;
    if (popup.closed) {
      status.textContent = "팝업 창이 닫혔습니다. 다시 시도해 주세요.";
      return;
    }
    popup.location.replace(url);
    opened = true;
    pending = null;
    submit.disabled = false;
    dialog.close();
  } catch {
    if (!request.signal.aborted) status.textContent = "시트지를 열 수 없습니다. 잠시 후 다시 시도해 주세요.";
  } finally {
    if (!opened) popup.close();
    if (pending === request) {
      pending = null;
      submit.disabled = false;
    }
  }
});
