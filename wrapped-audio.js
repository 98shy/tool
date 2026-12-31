// 2026 Wrapped 배경음악. 파트마다 정해진 구간을 끊김 없이 돌리고, 바뀔 때는 서서히 줄이고 키운다.
// 파일은 "앞머리 1.5초 + 반복 본체 + 여유 1초"로 만들어 두어, 1.5초부터 loopEnd까지 돌리면 이음매가 없다.
const LOOP_START = 1.5;
const FADE_IN = 1.2, FADE_OUT = 0.9;
const SLOW = { wait: { fadeIn: 3, fadeOut: 4 } };  // 기다리는 곡은 천천히 들어오고 나간다.
const TRACKS = {
  ment: 57,        // 옥상달빛 「수고했어, 오늘도」 1:58~2:55 — 첫 카드와 마지막 결산
  live: 31,        // 소연 「퇴사할게여」 0:36~1:07
  pubg: 114,       // ONE OK ROCK 「Renegades」 2:07~4:01
  lol: 106,        // Mrs. GREEN APPLE 「Brand New」 1:45~3:31
  fireworks: 77,   // RADWIMPS 「夕星」 3:26~4:43
  sunrise: 56,     // WENDY 「Before Sunrise」 2:08~3:04 — 일출
  serenade: 90,    // NMIXX 「Heavy Serenade」 1:37~3:07 — 0시의 불꽃놀이
  wait: 264,       // 선우정아 「도망가자」(Instrumental) 전체 — 해돋이를 기다리는 동안
};

const control = document.getElementById("wrappedMusic");
const slider = document.getElementById("wrappedVolume");
const muteButton = document.getElementById("wrappedMute");

let context, master, current = null, playing = null;  // current: 틀어야 할 곡, playing: 지금 울리는 곡
let muted = false;
const buffers = new Map();

const level = () => (muted ? 0 : Number(slider.value) / 100);

// 휴대폰은 누른 순간에 깨워 둔 소리만 나중에 틀 수 있다.
export function unlockAudio() {
  if (!context) {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    // 아이폰 무음 스위치가 켜져 있어도 음악 앱처럼 들리게 한다.
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    context = new Context();
    master = context.createGain();
    master.gain.value = level();
    master.connect(context.destination);
  }
  if (context.state !== "running") context.resume().catch(() => {});
  // 긴 곡(wait)은 해돋이 화면에서 틀 때 받는다.
  for (const name of Object.keys(TRACKS)) if (name !== "wait") load(name);
}

function load(name) {
  if (buffers.has(name)) return buffers.get(name);
  const buffer = fetch(`assets/music/${name}.mp3?v=1`)
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(response.status))))
    .then((data) => new Promise((resolve, reject) => context.decodeAudioData(data, resolve, reject)));
  buffer.catch(() => buffers.delete(name));  // 실패하면 다음에 다시 받는다.
  buffers.set(name, buffer);
  return buffer;
}

function fadeOut(quick) {
  if (!playing) return;
  const { name, source, gain } = playing;
  const seconds = quick ? FADE_OUT : SLOW[name]?.fadeOut ?? FADE_OUT;
  const now = context.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0, now + seconds);
  source.stop(now + seconds);
  playing = null;
}

// name의 곡으로 바꾼다. null이면 끈다. 같은 곡이면 이어서 튼다. quick이면 느린 곡도 바로 줄인다.
export function playTrack(name, quick = true) {
  if (name === current) return;
  current = name;
  if (!context) return;
  fadeOut(quick);
  if (!name) return;
  load(name).then((buffer) => {
    if (current !== name || playing) return;  // 받는 동안 다른 파트로 넘어갔다.
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = LOOP_START;
    source.loopEnd = TRACKS[name];
    const gain = context.createGain();
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + (SLOW[name]?.fadeIn ?? FADE_IN));
    source.connect(gain).connect(master);
    source.start();
    playing = { name, source, gain };
  }).catch(() => { if (current === name) current = null; });
}

function apply() {
  if (master) master.gain.setTargetAtTime(level(), context.currentTime, 0.03);
  muteButton.textContent = muted ? "🔇" : "🔊";
  muteButton.setAttribute("aria-pressed", String(muted));
  muteButton.setAttribute("aria-label", muted ? "음소거 해제" : "음소거");
}
muteButton.addEventListener("click", () => { muted = !muted; unlockAudio(); apply(); });
slider.addEventListener("input", () => { muted = false; apply(); });
// 전화 등으로 소리가 멈췄으면 다음 터치에 다시 깨운다.
control.closest("dialog").addEventListener("click", () => { if (context && context.state !== "running") context.resume().catch(() => {}); });
