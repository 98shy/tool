// 전적·일정표의 "비밀번호 한 번만". 비밀번호는 저장하지 않고 서버가 준 확인값만 이 브라우저에 남긴다.
// "잠금"(data-records-lock)을 누르면 지운다.
window.recordsAuth = (() => {
  const KEY = "suweet:schedule-token";  // 일정표에서 먼저 쓰던 이름. 이미 확인한 브라우저가 다시 묻지 않게 둔다.
  const lock = document.querySelector("[data-records-lock]");
  let memory = "";
  const get = () => {
    let token = memory;
    try {
      token = localStorage.getItem(KEY) ?? "";
    } catch {
      // 저장소를 못 쓰면 이번 방문에만 기억한다.
    }
    return Number(token.split(".")[0]) > Date.now() ? token : "";
  };
  const show = () => { if (lock) lock.hidden = !get(); };
  const set = (token) => {
    memory = token;
    try {
      if (token) localStorage.setItem(KEY, token);
      else localStorage.removeItem(KEY);
    } catch {
      // 위와 같다.
    }
    show();
  };
  lock?.addEventListener("click", () => set(""));
  window.addEventListener("storage", show);  // 다른 탭에서 확인하거나 잠근 경우
  show();
  return { get, set };
})();
