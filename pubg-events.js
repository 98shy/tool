// 멸망전 대회 성적. 저장소의 파일만 읽고, 위쪽 연도 선택을 따라 거른다.
(async () => {
  const list = document.getElementById("eventList");
  const empty = document.getElementById("eventEmpty");
  const stats = document.getElementById("eventStats");
  const status = document.getElementById("eventStatus");
  const year = document.getElementById("eventYear");
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  let events;
  try {
    const response = await fetch("assets/pubg-events.json?v=4");
    if (!response.ok) throw new Error(response.status);
    events = await response.json();
  } catch {
    status.textContent = "대회 성적을 불러오지 못했습니다.";
    return;
  }
  status.hidden = true;

  const row = ({ name, team, leader, members, result, status: state }) => {
    const item = make("li", "event");
    const head = make("div", "event__head");
    head.append(make("strong", "event__name", name));

    const roster = make("div", "event__team");
    const title = make("span", "event__team-name", team);
    if (leader) title.append(make("em", "event__leader", "팀장"));
    roster.append(title, make("span", "event__members", members.join(" · ")));

    const score = make("div", "event__result");
    if (result?.rank) {
      const rank = make("strong", result.rank <= 3 ? "event__rank is-top" : "event__rank", `${result.rank}위`);
      if (result.teams) rank.append(make("small", "", ` / ${result.teams}팀`));
      score.append(rank);
      if (result.ongoing) score.append(make("span", "event__unknown", "진행 중"));
    } else {
      score.append(make("span", "event__unknown", state));
    }
    if (result?.summary) score.append(make("span", "", result.summary));
    if (result?.detail) score.append(make("span", "event__detail", result.detail));
    item.append(head, roster, score);
    return item;
  };

  const stat = (label, value) => {
    const box = make("div", "");
    box.append(make("dt", "", label), make("dd", "", value));
    return box;
  };

  const render = () => {
    const shown = events.filter(({ month }) => month.startsWith(year.value));
    // 진행 중인 대회의 중간 순위는 최고·평균 순위에 넣지 않는다.
    const ranks = shown.flatMap(({ result }) => result?.rank && !result.ongoing ? [result.rank] : []);
    const average = ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length;
    stats.replaceChildren(
      stat("참가 대회", `${shown.length}개`),
      stat("최고 종합 순위", ranks.length ? `${Math.min(...ranks)}위` : "-"),
      stat("평균 종합 순위", ranks.length ? `${Number(average.toFixed(1))}위` : "-"),
      stat("팀장 참가", `${shown.filter(({ leader }) => leader).length}회`),
    );
    list.replaceChildren(...shown.map(row));
    empty.hidden = shown.length > 0;
  };

  const years = [...new Set(events.map(({ month }) => month.slice(0, 4)))].sort().reverse();
  year.addEventListener("change", render);
  year.replaceChildren(new Option("전체 연도", ""), ...years.map((value) => new Option(`${value}년`, value)));
  render();
})();
