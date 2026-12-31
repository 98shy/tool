// 연도 선택을 한 번에 누르는 탭으로 보여준다. 값과 change 이벤트는 원래의 select가 그대로 맡는다.
for (const box of document.querySelectorAll(".history-year")) {
  const select = box.querySelector("select");
  const tabs = document.createElement("div");
  tabs.className = "history-year__tabs";
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "연도");
  box.append(tabs);
  const mark = () => {
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab.value === select.value));
  };
  const build = () => {
    // 연도 목록이 그대로면 버튼을 새로 만들지 않아 초점이 유지된다.
    const same = [...tabs.children].map((tab) => tab.value).join() === [...select.options].map((option) => option.value).join();
    if (!same) tabs.replaceChildren(...[...select.options].map((option) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.value = option.value;
      tab.textContent = option.value || "전체";
      return tab;
    }));
    box.hidden = select.options.length < 2;  // 전적을 불러오기 전에는 숨긴다.
    mark();
  };
  tabs.addEventListener("click", (event) => {
    const tab = event.target.closest("button");
    if (!tab || tab.value === select.value) return;
    select.value = tab.value;
    select.dispatchEvent(new Event("change"));
    mark();
  });
  // 전적 페이지가 연도 목록을 새로 채울 때마다 따라 그린다.
  new MutationObserver(build).observe(select, { childList: true });
  build();
}
