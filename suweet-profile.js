async function loadSoopStats() {
  const endpoint = "https://api-channel.sooplive.com/v1.1/channel/suhee0051/station";

  try {
    const response = await fetch(endpoint, { cache: "no-cache" });
    if (!response.ok) return;

    const station = await response.json();
    const favorites = station?.upd?.fanCnt;
    const subscriptions = station?.subscription?.totalCnt;
    if (!Number.isSafeInteger(favorites) || favorites < 0 ||
        !Number.isSafeInteger(subscriptions) || subscriptions < 0) return;

    const numberFormat = new Intl.NumberFormat("ko-KR");
    const compactFormat = new Intl.NumberFormat("ko-KR", {
      notation: "compact",
      maximumFractionDigits: 1,
    });
    const favoritesCount = document.getElementById("suweet-favorites");
    favoritesCount.textContent = compactFormat.format(favorites);
    favoritesCount.removeAttribute("title");

    const subscriptionsCount = document.getElementById("suweet-subscriptions");
    subscriptionsCount.textContent = numberFormat.format(subscriptions);
    subscriptionsCount.removeAttribute("title");
  } catch {
    // Keep the dated snapshot when SOOP is unavailable.
  }
}

async function loadYouTubeSubscribers() {
  const endpoint = "https://api.socialcounts.org/youtube-live-subscriber-count/UCZtzLAQmS8U_Yegn4XYYYkQ";

  try {
    const response = await fetch(endpoint, { cache: "no-cache" });
    if (!response.ok) return;

    const data = await response.json();
    const subscribers = data?.counters?.api?.subscriberCount;
    if (!Number.isSafeInteger(subscribers) || subscribers < 0) return;

    const compactFormat = new Intl.NumberFormat("ko-KR", {
      notation: "compact",
      maximumFractionDigits: 2,
    });
    const count = document.getElementById("suweet-youtube-subscribers");
    count.textContent = compactFormat.format(subscribers);
    count.title = "유튜브 공개 구독자 수 · SocialCounts";
  } catch {
    // Keep the dated snapshot when the public count is unavailable.
  }
}

// 방송 데뷔일부터 지난 날수. 날짜는 한국 시간 기준이다.
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
const debutDays = Math.round((Date.parse(today) - Date.parse("2018-11-04")) / 86400000);
document.getElementById("suweet-days").textContent = `(+${debutDays.toLocaleString("ko-KR", { useGrouping: false })}일)`;

// 나이는 생일(3월 5일)이 지났는지에 따라 센다.
const age = Number(today.slice(0, 4)) - 1996 - (today.slice(5) < "03-05" ? 1 : 0);
document.getElementById("suweet-age").textContent = `(${age}세)`;

loadSoopStats();
loadYouTubeSubscribers();
