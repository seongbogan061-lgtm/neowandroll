const DRUMS = {
  kick: {
    keys: [" "],
    codes: ["Space"],
    keyLabel: "SPC",
    label: "Kick",
    color: "#e85d55",
    lane: 0,
    hand: "both",
  },
  snare: {
    keys: ["v"],
    keyLabel: "V",
    label: "Snare",
    color: "#f1c84b",
    lane: 1,
    hand: "left",
  },
  hihat: {
    keys: ["t", "f"],
    keyLabel: "T/F",
    label: "Hat",
    color: "#55b89f",
    lane: 2,
    hand: "left",
  },
  tom1: {
    keys: ["g"],
    keyLabel: "G",
    label: "Tom 1",
    color: "#4c84d9",
    lane: 3,
    hand: "right",
  },
  tom2: {
    keys: ["h"],
    keyLabel: "H",
    label: "Tom 2",
    color: "#e07c3b",
    lane: 4,
    hand: "right",
  },
  floor: {
    keys: ["n"],
    keyLabel: "N",
    label: "Floor",
    color: "#7b61d1",
    lane: 5,
    hand: "right",
  },
  crash: {
    keys: ["k"],
    keyLabel: "K",
    label: "Crash",
    color: "#f4b73f",
    lane: 6,
    hand: "left",
  },
  ride: {
    keys: ["j"],
    keyLabel: "J",
    label: "Ride",
    color: "#66a9d8",
    lane: 7,
    hand: "right",
  },
};

const KEY_TO_DRUM = {};
const CODE_TO_DRUM = {};

Object.entries(DRUMS).forEach(([name, drum]) => {
  drum.keys.forEach((key) => {
    KEY_TO_DRUM[key.toLowerCase()] = name;
    if (key !== " ") {
      CODE_TO_DRUM[`Key${key.toUpperCase()}`] = name;
    }
  });

  drum.codes?.forEach((code) => {
    CODE_TO_DRUM[code] = name;
  });
});

const ACTIVE_KEYS = new Set();
const PLAYABLE_DRUMS = ["kick", "snare", "hihat", "tom1", "tom2", "floor", "crash", "ride"];
const CHARACTER_READY = "assets/drummer-ready.png";
const CHARACTER_HIT = "assets/drummer-hit.png";
const MISTAKE_PENALTY = 5;
const MAX_MISTAKES = 100 / MISTAKE_PENALTY;
const LOGIN_STORAGE_KEY = "meowAndRollStartedV3";
const DIFFICULTIES = {
  easy: {
    label: "쉬움",
    stage: "EASY",
    bpm: 76,
    targetHits: 25,
    hitWindow: 285,
    leadBeats: 3.8,
    gap: [1.22, 1.58],
    drums: ["kick", "snare", "hihat", "tom1", "tom2", "crash"],
  },
  normal: {
    label: "보통",
    stage: "NORMAL",
    bpm: 92,
    targetHits: 40,
    hitWindow: 255,
    leadBeats: 3.55,
    gap: [1.02, 1.36],
    drums: PLAYABLE_DRUMS,
  },
  hard: {
    label: "어려움",
    stage: "HARD",
    bpm: 112,
    targetHits: 60,
    hitWindow: 205,
    leadBeats: 3.05,
    gap: [0.78, 1.08],
    drums: PLAYABLE_DRUMS,
  },
};

const state = {
  bpm: DIFFICULTIES.easy.bpm,
  difficulty: "easy",
  running: false,
  startedAt: 0,
  events: [],
  score: 0,
  combo: 0,
  hits: 0,
  misses: 0,
  completed: 0,
  totalNotes: 0,
  targetHits: DIFFICULTIES.easy.targetHits,
  accuracy: 100,
  animationId: 0,
  nextEventId: 1,
};

const els = {
  body: document.body,
  loginScreen: document.querySelector(".login-screen"),
  loginButton: document.querySelector("#loginButton"),
  backButton: document.querySelector("#backButton"),
  keyHelpButton: document.querySelector("#keyHelpButton"),
  keyModal: document.querySelector("#keyModal"),
  keyBackButton: document.querySelector("#keyBackButton"),
  play: document.querySelector("#playButton"),
  difficultyButtons: document.querySelectorAll(".difficulty-chip"),
  sceneButtons: document.querySelectorAll(".scene-tab"),
  pads: document.querySelectorAll(".drum-pad"),
  cat: document.querySelector(".cat-drummer"),
  character: document.querySelector(".character-art"),
  lanes: document.querySelectorAll(".lane"),
  score: document.querySelector("#scoreValue"),
  combo: document.querySelector("#comboValue"),
  accuracy: document.querySelector("#accuracyValue"),
  judgement: document.querySelector("#judgementValue"),
  life: document.querySelector("#lifeFill"),
  stage: document.querySelector("#stageLabel"),
};

let audioContext;
let masterGain;
let compressor;
let characterTimer = 0;
let audioUnlocked = false;

function ensureAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) {
    updateScore("오디오 오류");
    return Promise.resolve(false);
  }

  if (!audioContext) {
    audioContext = new AudioContextClass();
    masterGain = audioContext.createGain();
    compressor = audioContext.createDynamicsCompressor();

    masterGain.gain.value = 1.18;
    compressor.threshold.value = -18;
    compressor.knee.value = 14;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.14;

    masterGain.connect(compressor);
    compressor.connect(audioContext.destination);
  }

  if (audioContext.state === "suspended") {
    return audioContext
      .resume()
      .then(() => {
        unlockAudioGraph();
        return true;
      })
      .catch((error) => {
        console.warn("Audio unlock failed", error);
        updateScore("오디오 오류");
        return false;
      });
  }

  unlockAudioGraph();
  return Promise.resolve(true);
}

function unlockAudioGraph() {
  if (audioUnlocked || !audioContext) {
    return;
  }

  const source = audioContext.createBufferSource();
  const gain = audioContext.createGain();

  source.buffer = audioContext.createBuffer(1, 1, audioContext.sampleRate);
  gain.gain.value = 0.0001;
  source.connect(gain);
  gain.connect(masterGain);
  source.start(audioContext.currentTime);
  audioUnlocked = true;
}

function createNoiseBuffer(duration = 0.4) {
  const sampleRate = audioContext.sampleRate;
  const buffer = audioContext.createBuffer(1, sampleRate * duration, sampleRate);
  const data = buffer.getChannelData(0);

  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }

  return buffer;
}

function envelope(gainNode, start, points) {
  gainNode.gain.cancelScheduledValues(start);
  points.forEach(([time, value], index) => {
    const targetTime = start + time;
    if (index === 0) {
      gainNode.gain.setValueAtTime(value, targetTime);
      return;
    }
    gainNode.gain.exponentialRampToValueAtTime(Math.max(0.0001, value), targetTime);
  });
}

function noiseVoice({
  time,
  duration,
  filterType = "bandpass",
  frequency = 2000,
  q = 1,
  points,
}) {
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();

  source.buffer = createNoiseBuffer(duration);
  filter.type = filterType;
  filter.frequency.setValueAtTime(frequency, time);
  filter.Q.value = q;
  envelope(gain, time, points);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  source.start(time);
  source.stop(time + duration);
}

function oscVoice({
  time,
  type = "sine",
  startFrequency,
  endFrequency = startFrequency,
  pitchTime,
  duration,
  points,
}) {
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(startFrequency, time);

  if (endFrequency !== startFrequency) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), time + pitchTime);
  }

  envelope(gain, time, points);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(time);
  osc.stop(time + duration);
}

function metallicVoice({ time, duration, gainValue, highpass = 5200 }) {
  const bus = audioContext.createGain();
  const filter = audioContext.createBiquadFilter();
  const frequencies = [421, 787, 1157, 1619, 2381, 3317];

  filter.type = "highpass";
  filter.frequency.value = highpass;
  filter.Q.value = 0.7;
  envelope(bus, time, [
    [0, gainValue],
    [duration * 0.18, gainValue * 0.42],
    [duration, 0.0001],
  ]);

  frequencies.forEach((frequency, index) => {
    const osc = audioContext.createOscillator();
    osc.type = index % 2 ? "square" : "triangle";
    osc.frequency.value = frequency;
    osc.connect(bus);
    osc.start(time);
    osc.stop(time + duration);
  });

  bus.connect(filter);
  filter.connect(masterGain);
}

function playKick(time = audioContext.currentTime) {
  oscVoice({
    time,
    startFrequency: 138,
    endFrequency: 42,
    pitchTime: 0.26,
    duration: 0.36,
    points: [
      [0, 1.08],
      [0.026, 0.86],
      [0.36, 0.0001],
    ],
  });
  oscVoice({
    time,
    type: "triangle",
    startFrequency: 62,
    endFrequency: 48,
    pitchTime: 0.2,
    duration: 0.3,
    points: [
      [0, 0.36],
      [0.18, 0.18],
      [0.3, 0.0001],
    ],
  });
  noiseVoice({
    time,
    duration: 0.055,
    filterType: "highpass",
    frequency: 1600,
    q: 0.8,
    points: [
      [0, 0.25],
      [0.018, 0.08],
      [0.055, 0.0001],
    ],
  });
}

function playSnare(time = audioContext.currentTime) {
  noiseVoice({
    time,
    duration: 0.27,
    filterType: "bandpass",
    frequency: 2300,
    q: 0.9,
    points: [
      [0, 0.84],
      [0.025, 0.66],
      [0.21, 0.0001],
    ],
  });
  noiseVoice({
    time,
    duration: 0.09,
    filterType: "highpass",
    frequency: 5400,
    q: 0.5,
    points: [
      [0, 0.22],
      [0.04, 0.05],
      [0.09, 0.0001],
    ],
  });
  oscVoice({
    time,
    type: "triangle",
    startFrequency: 205,
    endFrequency: 155,
    pitchTime: 0.13,
    duration: 0.18,
    points: [
      [0, 0.28],
      [0.08, 0.18],
      [0.18, 0.0001],
    ],
  });
  oscVoice({
    time,
    type: "sine",
    startFrequency: 330,
    endFrequency: 240,
    pitchTime: 0.07,
    duration: 0.11,
    points: [
      [0, 0.12],
      [0.11, 0.0001],
    ],
  });
}

function playHat(time = audioContext.currentTime) {
  noiseVoice({
    time,
    duration: 0.13,
    filterType: "highpass",
    frequency: 7600,
    q: 0.7,
    points: [
      [0, 0.34],
      [0.035, 0.12],
      [0.13, 0.0001],
    ],
  });
  metallicVoice({ time, duration: 0.12, gainValue: 0.055, highpass: 7200 });
}

function playTom(drum, time = audioContext.currentTime) {
  const base = { tom1: 250, tom2: 188, floor: 128 }[drum];

  oscVoice({
    time,
    startFrequency: base,
    endFrequency: base * 0.56,
    pitchTime: 0.26,
    duration: 0.42,
    points: [
      [0, 0.82],
      [0.08, 0.48],
      [0.42, 0.0001],
    ],
  });
  oscVoice({
    time,
    type: "triangle",
    startFrequency: base * 1.5,
    endFrequency: base * 0.86,
    pitchTime: 0.18,
    duration: 0.22,
    points: [
      [0, 0.16],
      [0.22, 0.0001],
    ],
  });
  noiseVoice({
    time,
    duration: 0.06,
    filterType: "bandpass",
    frequency: 1200,
    q: 0.9,
    points: [
      [0, 0.16],
      [0.06, 0.0001],
    ],
  });
}

function playCymbal(drum, time = audioContext.currentTime) {
  const ride = drum === "ride";
  const duration = ride ? 0.62 : 1.35;

  noiseVoice({
    time,
    duration,
    filterType: "highpass",
    frequency: ride ? 6200 : 3800,
    q: ride ? 1.2 : 0.7,
    points: [
      [0, ride ? 0.2 : 0.48],
      [0.055, ride ? 0.13 : 0.34],
      [duration, 0.0001],
    ],
  });
  metallicVoice({
    time,
    duration: ride ? 0.48 : 0.95,
    gainValue: ride ? 0.075 : 0.13,
    highpass: ride ? 6800 : 4700,
  });

  if (ride) {
    oscVoice({
      time,
      type: "triangle",
      startFrequency: 1600,
      endFrequency: 1480,
      pitchTime: 0.12,
      duration: 0.28,
      points: [
        [0, 0.08],
        [0.28, 0.0001],
      ],
    });
  }
}

function playClick(accent = false, time = audioContext.currentTime + 0.02) {
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();

  osc.type = "square";
  osc.frequency.value = accent ? 1280 : 880;
  envelope(gain, time, [
    [0, accent ? 0.18 : 0.11],
    [0.035, 0.0001],
  ]);

  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(time);
  osc.stop(time + 0.04);
}

function playLoginSound(time = audioContext.currentTime + 0.025) {
  oscVoice({
    time,
    type: "sine",
    startFrequency: 1318.51,
    endFrequency: 1318.51,
    pitchTime: 0,
    duration: 0.86,
    points: [
      [0, 0.0001],
      [0.006, 0.32],
      [0.11, 0.18],
      [0.86, 0.0001],
    ],
  });
  oscVoice({
    time: time + 0.004,
    type: "triangle",
    startFrequency: 2637.02,
    endFrequency: 2637.02,
    pitchTime: 0,
    duration: 0.52,
    points: [
      [0, 0.0001],
      [0.008, 0.12],
      [0.08, 0.07],
      [0.52, 0.0001],
    ],
  });
  oscVoice({
    time: time + 0.018,
    type: "sine",
    startFrequency: 1975.53,
    endFrequency: 1975.53,
    pitchTime: 0,
    duration: 0.62,
    points: [
      [0, 0.0001],
      [0.008, 0.09],
      [0.12, 0.055],
      [0.62, 0.0001],
    ],
  });
}

function playDrum(drum) {
  ensureAudio().then((ready) => {
    if (!ready) {
      return;
    }

    const time = audioContext.currentTime + 0.018;

    if (drum === "kick") {
      playKick(time);
    } else if (drum === "snare") {
      playSnare(time);
    } else if (drum === "hihat") {
      playHat(time);
    } else if (drum === "tom1" || drum === "tom2" || drum === "floor") {
      playTom(drum, time);
    } else {
      playCymbal(drum, time);
    }
  });
}

function isTypingTarget(target) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target?.isContentEditable
  );
}

function resolveDrumFromEvent(event) {
  return CODE_TO_DRUM[event.code] || KEY_TO_DRUM[event.key.toLowerCase()];
}

function focusDrumSurface() {
  if (!isTypingTarget(document.activeElement)) {
    document.body.focus({ preventScroll: true });
  }
}

function primeAudio() {
  ensureAudio();
}

function beatMs() {
  return 60000 / state.bpm;
}

function currentDifficulty() {
  return DIFFICULTIES[state.difficulty];
}

function randomBetween([min, max]) {
  return min + Math.random() * (max - min);
}

function randomChoice(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function clearNotes() {
  state.events.forEach((event) => event.el?.remove());
  state.events = [];
}

function updateScore(judgement = "READY") {
  const config = currentDifficulty();
  const targetHits = state.targetHits || config.targetHits;

  els.score.textContent = `${state.hits}/${targetHits}`;
  els.combo.textContent = state.combo.toLocaleString("ko-KR");
  els.accuracy.textContent = `${state.accuracy}%`;
  els.judgement.textContent = judgement;
  els.life.style.width = `${state.accuracy}%`;
  els.stage.textContent = config.stage;
}

function resetChallenge() {
  const config = currentDifficulty();

  state.bpm = config.bpm;
  state.score = 0;
  state.combo = 0;
  state.hits = 0;
  state.misses = 0;
  state.completed = 0;
  state.accuracy = 100;
  state.targetHits = config.targetHits;
  state.nextEventId = 1;
  state.events = buildChallenge(config);
  state.totalNotes = config.targetHits;
  updateScore("READY");
}

function buildChallenge(config) {
  const events = [];
  let time = beatMs() * 1.1;
  let previousDrum = "";
  let repeatCount = 0;
  const challengeLength = config.targetHits + MAX_MISTAKES;

  for (let index = 0; index < challengeLength; index += 1) {
    let drum = randomChoice(config.drums);

    if (drum === previousDrum && repeatCount >= 1) {
      const alternatives = config.drums.filter((item) => item !== drum);
      drum = randomChoice(alternatives);
      repeatCount = 0;
    } else if (drum === previousDrum) {
      repeatCount += 1;
    } else {
      repeatCount = 0;
    }

    events.push({
      id: state.nextEventId,
      drum,
      time,
      hit: false,
      missed: false,
      el: null,
    });

    state.nextEventId += 1;
    previousDrum = drum;
    time += beatMs() * randomBetween(config.gap);
  }

  return events;
}

function setCharacterMood(src = CHARACTER_READY, hold = 0) {
  window.clearTimeout(characterTimer);
  if (!els.character) {
    return;
  }

  els.character.src = src;

  if (hold > 0) {
    characterTimer = window.setTimeout(() => {
      els.character.src = CHARACTER_READY;
    }, hold);
  }
}

function hitVisuals(drum, scored = true) {
  const pad = document.querySelector(`.drum-pad[data-drum="${drum}"]`);
  const hand = DRUMS[drum].hand;

  pad?.classList.remove("is-hit");
  els.cat?.classList.remove("hit-left", "hit-right", "hit-both", "playing");
  document.body.classList.remove("screen-pulse");

  requestAnimationFrame(() => {
    pad?.classList.add("is-hit");
    els.cat?.classList.add(`hit-${hand}`, "playing");
    document.body.classList.add("screen-pulse");
    if (scored !== false) {
      setCharacterMood(CHARACTER_HIT, 280);
    }
  });

  window.setTimeout(() => {
    pad?.classList.remove("is-hit");
    els.cat?.classList.remove(`hit-${hand}`, "playing");
    document.body.classList.remove("screen-pulse");
  }, 180);
}

function handleDrum(drum) {
  playDrum(drum);
  const scored = judgeHit(drum);
  const reachedGoal = scored && !state.running && state.hits >= state.targetHits;
  hitVisuals(drum, reachedGoal ? false : scored);
}

function hasLoggedIn() {
  try {
    return sessionStorage.getItem(LOGIN_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function rememberLogin() {
  try {
    sessionStorage.setItem(LOGIN_STORAGE_KEY, "true");
  } catch {
    // file:// Safari can be fussy about storage, so the visual transition still handles login.
  }
}

function forgetLogin() {
  try {
    sessionStorage.removeItem(LOGIN_STORAGE_KEY);
  } catch {
    // The start screen can still be shown without storage.
  }
}

function showGame() {
  els.body.classList.remove("is-login");
  els.loginScreen.setAttribute("hidden", "");
  els.loginScreen.classList.remove("is-leaving");
  els.loginScreen.style.pointerEvents = "";
  focusDrumSurface();
}

function enterGame() {
  if (els.loginButton.disabled) {
    return;
  }

  rememberLogin();

  ensureAudio().then((ready) => {
    if (ready) {
      playLoginSound();
    }
  });

  els.body.classList.remove("is-login");
  els.loginScreen.classList.add("is-leaving");
  els.loginScreen.style.pointerEvents = "none";
  els.loginButton.disabled = true;

  window.setTimeout(() => {
    showGame();
  }, 420);
}

function showStartScreen() {
  stopPractice();
  forgetLogin();
  els.body.classList.add("is-login");
  els.loginButton.disabled = false;
  els.loginScreen.removeAttribute("hidden");
  els.loginScreen.classList.remove("is-leaving");
  els.loginScreen.style.pointerEvents = "";
  els.loginButton.focus({ preventScroll: true });
}

function openKeyModal() {
  els.keyModal.removeAttribute("hidden");
  els.keyBackButton.focus({ preventScroll: true });
}

function closeKeyModal() {
  els.keyModal.setAttribute("hidden", "");
  focusDrumSurface();
}

function startPractice() {
  ensureAudio().then((ready) => {
    if (ready) {
      playClick(true, audioContext.currentTime + 0.025);
    }
  });
  clearNotes();
  resetChallenge();
  state.running = true;
  state.startedAt = performance.now() + 650;
  setCharacterMood(CHARACTER_READY);
  els.play.classList.add("is-running");
  els.play.textContent = "연습정지";
  els.play.setAttribute("aria-label", "연습 정지");
  updateScore("START");
  animate();
}

function stopPractice() {
  state.running = false;
  cancelAnimationFrame(state.animationId);
  clearNotes();
  state.totalNotes = currentDifficulty().targetHits;
  state.targetHits = currentDifficulty().targetHits;
  state.completed = 0;
  state.hits = 0;
  state.misses = 0;
  state.combo = 0;
  state.accuracy = 100;
  setCharacterMood(CHARACTER_READY);
  els.play.classList.remove("is-running");
  els.play.textContent = "자유연습시작";
  els.play.setAttribute("aria-label", "자유연습시작");
  updateScore("READY");
}

function finishPractice() {
  state.running = false;
  cancelAnimationFrame(state.animationId);
  clearNotes();
  setCharacterMood(CHARACTER_HIT, 900);
  els.play.classList.remove("is-running");
  els.play.textContent = "자유연습시작";
  els.play.setAttribute("aria-label", "자유연습시작");
  updateScore("클리어");
}

function failPractice() {
  state.running = false;
  cancelAnimationFrame(state.animationId);
  clearNotes();
  setCharacterMood(CHARACTER_READY);
  els.play.classList.remove("is-running");
  els.play.textContent = "다시시작";
  els.play.setAttribute("aria-label", "다시 시작");
  updateScore("실패");
}

function createNote(event) {
  const note = document.createElement("div");
  note.className = "rhythm-note";
  note.textContent = DRUMS[event.drum].keyLabel;
  note.dataset.key = DRUMS[event.drum].keyLabel;
  note.style.setProperty("--note-color", DRUMS[event.drum].color);
  note.setAttribute("aria-hidden", "true");
  els.lanes[DRUMS[event.drum].lane].append(note);
  event.el = note;
}

function updateNotes(now) {
  const config = currentDifficulty();
  const elapsed = now - state.startedAt;
  const visibleMs = beatMs() * config.leadBeats;
  const lateMs = config.hitWindow;

  for (const event of state.events) {
    if (!state.running) {
      break;
    }

    const delta = event.time - elapsed;

    if (!event.el && !event.hit && !event.missed && delta <= visibleMs && delta > -lateMs) {
      createNote(event);
    }

    if (event.el && !event.hit && !event.missed) {
      const laneHeight = event.el.parentElement.clientHeight;
      const hitY = laneHeight * 0.82;
      const progress = 1 - delta / visibleMs;
      event.el.style.top = `${Math.max(-24, Math.min(hitY + 24, progress * hitY))}px`;
    }

    if (!event.hit && !event.missed && delta < -lateMs) {
      markMiss(event);
    }

    if ((event.hit || event.missed) && event.el && delta < -520) {
      event.el.remove();
      event.el = null;
    }
  }

  if (state.hits >= state.targetHits && state.targetHits > 0) {
    finishPractice();
  }
}

function registerMistake(label = "틀림 -5%") {
  state.misses += 1;
  state.combo = 0;
  state.accuracy = Math.max(0, state.accuracy - MISTAKE_PENALTY);
  updateScore(state.accuracy <= 0 ? "실패" : label);

  if (state.accuracy <= 0) {
    failPractice();
    return true;
  }

  return false;
}

function judgeHit(drum) {
  if (!state.running) {
    updateScore(DRUMS[drum].keyLabel);
    return true;
  }

  const elapsed = performance.now() - state.startedAt;

  if (elapsed < 0) {
    updateScore("START");
    return true;
  }

  const windowMs = currentDifficulty().hitWindow;
  const candidate = state.events
    .filter((event) => event.drum === drum && !event.hit && !event.missed)
    .map((event) => ({ event, diff: Math.abs(event.time - elapsed) }))
    .filter(({ diff }) => diff <= windowMs)
    .sort((a, b) => a.diff - b.diff)[0];

  if (!candidate) {
    registerMistake("틀림 -5%");
    setCharacterMood(CHARACTER_READY);
    return false;
  }

  const { event, diff } = candidate;
  event.hit = true;
  state.completed += 1;
  state.combo += 1;
  state.hits += 1;
  event.el?.classList.add("hit");

  const grade = diff <= windowMs * 0.32 ? "PERFECT" : diff <= windowMs * 0.68 ? "GOOD" : "OK";
  updateScore(grade);

  window.setTimeout(() => event.el?.remove(), 220);

  if (state.hits >= state.targetHits) {
    finishPractice();
  }

  return true;
}

function markMiss(event) {
  if (event.missed || event.hit) {
    return;
  }

  event.missed = true;
  state.completed += 1;
  event.el?.classList.add("miss");
  setCharacterMood(CHARACTER_READY);
  registerMistake("틀림 -5%");
  window.setTimeout(() => event.el?.remove(), 260);
}

function animate(now = performance.now()) {
  if (!state.running) {
    return;
  }

  updateNotes(now);
  if (!state.running) {
    return;
  }

  state.animationId = requestAnimationFrame(animate);
}

els.loginButton.addEventListener("click", () => {
  enterGame();
});

els.backButton.addEventListener("click", () => {
  showStartScreen();
});

els.keyHelpButton.addEventListener("click", () => {
  openKeyModal();
});

els.keyBackButton.addEventListener("click", () => {
  closeKeyModal();
});

els.keyModal.addEventListener("click", (event) => {
  if (event.target === els.keyModal) {
    closeKeyModal();
  }
});

els.play.addEventListener("click", () => {
  if (state.running) {
    stopPractice();
    focusDrumSurface();
    return;
  }

  startPractice();
  focusDrumSurface();
});

els.difficultyButtons.forEach((button) => {
  button.addEventListener("click", () => {
    els.difficultyButtons.forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    state.difficulty = button.dataset.difficulty;

    if (state.running) {
      state.running = false;
      cancelAnimationFrame(state.animationId);
      startPractice();
    } else {
      state.targetHits = currentDifficulty().targetHits;
      state.totalNotes = state.targetHits;
      state.hits = 0;
      state.misses = 0;
      state.combo = 0;
      state.accuracy = 100;
      updateScore("READY");
    }

    focusDrumSurface();
  });
});

els.sceneButtons.forEach((button) => {
  button.addEventListener("click", () => {
    els.sceneButtons.forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    els.body.dataset.scene = button.dataset.scene;
    focusDrumSurface();
  });
});

els.pads.forEach((pad) => {
  pad.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    primeAudio();
    pad.blur();
    focusDrumSurface();
    handleDrum(pad.dataset.drum);
  });
});

document.addEventListener("keydown", (event) => {
  const target = event.target;

  if (isTypingTarget(target)) {
    return;
  }

  if (!els.keyModal.hasAttribute("hidden")) {
    if (event.key === "Escape") {
      closeKeyModal();
    }
    return;
  }

  const drum = resolveDrumFromEvent(event);
  const activeKey = event.code || event.key;

  if (!drum || event.repeat || ACTIVE_KEYS.has(activeKey)) {
    return;
  }

  ACTIVE_KEYS.add(activeKey);
  event.preventDefault();
  primeAudio();
  handleDrum(drum);
}, true);

document.addEventListener("keyup", (event) => {
  ACTIVE_KEYS.delete(event.code || event.key);
}, true);

window.addEventListener("pointerdown", () => {
  primeAudio();
  window.setTimeout(focusDrumSurface, 0);
});
window.addEventListener("click", primeAudio);
window.addEventListener("touchend", primeAudio, { passive: true });

updateScore("READY");
if (hasLoggedIn()) {
  showGame();
} else if (els.body.classList.contains("is-login")) {
  els.loginButton.focus({ preventScroll: true });
} else {
  focusDrumSurface();
}
