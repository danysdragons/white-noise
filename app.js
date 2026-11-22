const noiseColors = [
  { id: "white", label: "White", color: "#f3efe4", value: 0.34 },
  { id: "pink", label: "Pink", color: "#ff7a95", value: 0.44 },
  { id: "brown", label: "Brown", color: "#b17a45", value: 0.3 },
  { id: "blue", label: "Blue", color: "#55c7ff", value: 0.26 },
  { id: "violet", label: "Violet", color: "#b35cff", value: 0.2 },
  { id: "grey", label: "Grey", color: "#b6b1aa", value: 0.28 },
  { id: "green", label: "Green", color: "#67d783", value: 0.38 },
  { id: "red", label: "Red", color: "#ef5d52", value: 0.22 },
];

const presets = {
  balanced: {
    white: 0.34,
    pink: 0.44,
    brown: 0.3,
    blue: 0.26,
    violet: 0.2,
    grey: 0.28,
    green: 0.38,
    red: 0.22,
  },
  deep: {
    white: 0.08,
    pink: 0.28,
    brown: 0.78,
    blue: 0.04,
    violet: 0.02,
    grey: 0.18,
    green: 0.12,
    red: 0.46,
  },
  bright: {
    white: 0.42,
    pink: 0.18,
    brown: 0.04,
    blue: 0.68,
    violet: 0.58,
    grey: 0.22,
    green: 0.1,
    red: 0.02,
  },
  soft: {
    white: 0.2,
    pink: 0.34,
    brown: 0.26,
    blue: 0.08,
    violet: 0.04,
    grey: 0.42,
    green: 0.16,
    red: 0.08,
  },
};

const state = {
  context: null,
  worklet: null,
  analyser: null,
  master: null,
  isRunning: false,
  timerId: null,
  nextAt: null,
  lastInterval: null,
  mode: "manual",
  levels: Object.fromEntries(noiseColors.map((item) => [item.id, item.value])),
  locks: Object.fromEntries(noiseColors.map((item) => [item.id, false])),
};

const elements = {
  themeSelect: document.querySelector("#themeSelect"),
  sliders: document.querySelector("#sliders"),
  randomizeButton: document.querySelector("#randomizeButton"),
  resetButton: document.querySelector("#resetButton"),
  powerButton: document.querySelector("#powerButton"),
  audioDot: document.querySelector("#audioDot"),
  audioStatus: document.querySelector("#audioStatus"),
  masterGain: document.querySelector("#masterGain"),
  fixedInterval: document.querySelector("#fixedInterval"),
  meanInterval: document.querySelector("#meanInterval"),
  varianceInterval: document.querySelector("#varianceInterval"),
  minInterval: document.querySelector("#minInterval"),
  maxInterval: document.querySelector("#maxInterval"),
  distributionSelect: document.querySelector("#distributionSelect"),
  randomMinLevel: document.querySelector("#randomMinLevel"),
  randomMaxLevel: document.querySelector("#randomMaxLevel"),
  driftAmount: document.querySelector("#driftAmount"),
  fadeSeconds: document.querySelector("#fadeSeconds"),
  nextChange: document.querySelector("#nextChange"),
  lastInterval: document.querySelector("#lastInterval"),
  meterFill: document.querySelector("#meterFill"),
  dbReadout: document.querySelector("#dbReadout"),
};

function bindTheme() {
  const storageKey = "white-noise-theme";
  const { themeSelect } = elements;
  const applyTheme = () => {
    document.documentElement.dataset.theme = themeSelect.value;
  };

  try {
    const savedTheme = localStorage.getItem(storageKey);
    if (Array.from(themeSelect.options).some((option) => option.value === savedTheme)) {
      themeSelect.value = savedTheme;
    }
  } catch {
    // The picker also works when browser storage is unavailable.
  }
  applyTheme();

  themeSelect.addEventListener("change", () => {
    applyTheme();
    try {
      localStorage.setItem(storageKey, themeSelect.value);
    } catch {
      // Keep the selected theme for the current page.
    }
  });
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatPercent(value) {
  return `${Math.round(value * 100)}`;
}

function renderSliders() {
  elements.sliders.innerHTML = "";

  for (const item of noiseColors) {
    const strip = document.createElement("div");
    strip.className = "color-strip";
    strip.style.setProperty("--track-color", item.color);
    strip.style.setProperty("--level", `${item.value * 100}%`);
    strip.setAttribute("role", "group");
    strip.setAttribute("aria-label", `${item.label} noise controls`);

    const wrap = document.createElement("span");
    wrap.className = "slider-wrap";
    wrap.dataset.sliderId = item.id;

    const thumb = document.createElement("span");
    thumb.className = "slider-thumb";
    thumb.setAttribute("aria-hidden", "true");

    const input = document.createElement("input");
    input.id = `${item.id}Range`;
    input.className = "color-range";
    input.type = "range";
    input.min = "0";
    input.max = "1";
    input.step = "0.01";
    input.value = String(item.value);
    input.dataset.id = item.id;
    input.setAttribute("aria-label", `${item.label} noise level`);

    const label = document.createElement("span");
    label.className = "color-label";
    label.textContent = item.label;

    const lockButton = document.createElement("button");
    lockButton.className = "lock-action";
    lockButton.type = "button";
    lockButton.dataset.lockId = item.id;
    lockButton.setAttribute("aria-pressed", "false");
    lockButton.setAttribute("aria-label", `Lock ${item.label} during randomize`);
    lockButton.title = `Lock ${item.label} during randomize`;
    lockButton.textContent = "Lock";

    const value = document.createElement("span");
    value.className = "level-value";
    value.id = `${item.id}Value`;
    value.textContent = formatPercent(item.value);

    wrap.append(thumb, input);
    strip.append(wrap, label, lockButton, value);
    elements.sliders.append(strip);
  }
}

async function startAudio() {
  if (!state.context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const context = new AudioContext();
    try {
      await context.resume();
      await loadNoiseProcessor(context);

      const worklet = new AudioWorkletNode(context, "color-noise-processor");
      const master = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.72;

      master.gain.value = Number(elements.masterGain.value);
      worklet.connect(master);
      master.connect(analyser);
      analyser.connect(context.destination);
      Object.assign(state, { context, worklet, master, analyser });
      sendAudioState();
    } catch (error) {
      await context.close().catch(() => {});
      throw error;
    }
  }

  if (state.context.state !== "running") {
    await state.context.resume();
  }

  state.isRunning = true;
  updateAudioStatus();
}

async function loadNoiseProcessor(context) {
  await context.audioWorklet.addModule("noise-worklet.js");
}

async function toggleAudio() {
  if (!state.isRunning) {
    await startAudio();
    return;
  }

  await state.context.suspend();
  state.isRunning = false;
  updateAudioStatus();
}

function updateAudioStatus() {
  elements.audioDot.classList.toggle("is-on", state.isRunning);
  elements.audioStatus.textContent = state.isRunning ? "Playing" : "Stopped";
  elements.powerButton.textContent = state.isRunning ? "Stop Audio" : "Start Audio";
}

function sendAudioState() {
  if (!state.worklet) return;

  state.worklet.port.postMessage({
    type: "set-state",
    levels: state.levels,
    master: Number(elements.masterGain.value),
    fadeSeconds: clamp(getNumber(elements.fadeSeconds, 1.2), 0.05, 20),
  });
}

function setLevel(id, value) {
  state.levels[id] = clamp(value, 0, 1);
  const slider = document.querySelector(`#${id}Range`);
  const readout = document.querySelector(`#${id}Value`);
  const strip = slider?.closest(".color-strip");

  if (slider) slider.value = String(state.levels[id]);
  if (readout) readout.textContent = formatPercent(state.levels[id]);
  if (strip) strip.style.setProperty("--level", `${state.levels[id] * 100}%`);

  sendAudioState();
}

function randomMix() {
  const low = clamp(getNumber(elements.randomMinLevel, 5), 0, 100) / 100;
  const high = clamp(getNumber(elements.randomMaxLevel, 85), 1, 100) / 100;
  const minLevel = Math.min(low, high);
  const maxLevel = Math.max(low, high);
  const drift = clamp(getNumber(elements.driftAmount, 100), 0, 100) / 100;
  const weights = noiseColors.map(() => Math.pow(Math.random(), 1.75));
  const peak = Math.max(...weights, 0.01);
  const floor = minLevel + Math.random() * Math.min(0.08, maxLevel - minLevel);

  noiseColors.forEach((item, index) => {
    if (state.locks[item.id]) return;

    const range = Math.max(0, maxLevel - floor);
    const generated = floor + (weights[index] / peak) * range * (0.74 + Math.random() * 0.26);
    const shaped = state.levels[item.id] + (generated - state.levels[item.id]) * drift;
    setLevel(item.id, clamp(shaped, minLevel, maxLevel));
  });
}

function resetMix() {
  for (const item of noiseColors) {
    setLevel(item.id, item.value);
  }
}

function setLevelFromPointer(event, sliderWrap) {
  const id = sliderWrap.dataset.sliderId;
  if (!id) return;

  const rect = sliderWrap.getBoundingClientRect();
  const position = clamp((event.clientY - rect.top) / rect.height, 0, 1);
  setLevel(id, 1 - position);
}

function startSliderDrag(event) {
  if (!(event.target instanceof Element)) return;
  const sliderWrap = event.target.closest(".slider-wrap");
  if (!sliderWrap) return;

  event.preventDefault();
  setLevelFromPointer(event, sliderWrap);
  sliderWrap.setPointerCapture?.(event.pointerId);
  sliderWrap.classList.add("is-dragging");

  const handleMove = (moveEvent) => setLevelFromPointer(moveEvent, sliderWrap);
  const stopDrag = () => {
    sliderWrap.classList.remove("is-dragging");
    window.removeEventListener("pointermove", handleMove);
    window.removeEventListener("pointerup", stopDrag);
    window.removeEventListener("pointercancel", stopDrag);
  };

  window.addEventListener("pointermove", handleMove);
  window.addEventListener("pointerup", stopDrag);
  window.addEventListener("pointercancel", stopDrag);
}

function applyPreset(name) {
  const preset = presets[name];
  if (!preset) return;

  for (const item of noiseColors) {
    if (state.locks[item.id]) continue;
    setLevel(item.id, preset[item.id]);
  }
}

function toggleLock(id) {
  state.locks[id] = !state.locks[id];
  const button = document.querySelector(`[data-lock-id="${id}"]`);
  const strip = button?.closest(".color-strip");

  if (button) {
    button.setAttribute("aria-pressed", String(state.locks[id]));
    button.textContent = state.locks[id] ? "Locked" : "Lock";
  }

  if (strip) {
    strip.classList.toggle("is-locked", state.locks[id]);
  }
}

function getNumber(input, fallback) {
  const value = Number(input.value);
  return Number.isFinite(value) ? value : fallback;
}

function sampleNormal() {
  const u = 1 - Math.random();
  const v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function getVariableIntervalSeconds() {
  const min = Math.max(1, getNumber(elements.minInterval, 5));
  const max = Math.max(min + 1, getNumber(elements.maxInterval, 25));
  const mean = clamp(getNumber(elements.meanInterval, 12), min, max);
  const variance = Math.max(0, getNumber(elements.varianceInterval, 8));
  const shape = elements.distributionSelect.value;

  if (shape === "uniform") {
    return min + Math.random() * (max - min);
  }

  if (shape === "exponential") {
    const normalized = -Math.log(1 - Math.random());
    return clamp(min + normalized * Math.max(1, mean - min), min, max);
  }

  return clamp(mean + sampleNormal() * Math.sqrt(variance), min, max);
}

function getNextIntervalSeconds() {
  if (state.mode === "fixed") {
    return clamp(getNumber(elements.fixedInterval, 10), 2, 300);
  }

  if (state.mode === "variable") {
    return getVariableIntervalSeconds();
  }

  return null;
}

function clearAutomation() {
  if (state.timerId) {
    window.clearTimeout(state.timerId);
  }
  state.timerId = null;
  state.nextAt = null;
  state.lastInterval = null;
  elements.nextChange.textContent = "Off";
  elements.lastInterval.textContent = "--";
}

function scheduleAutomation() {
  clearAutomation();
  const seconds = getNextIntervalSeconds();
  if (!seconds) return;

  state.lastInterval = seconds;
  state.nextAt = performance.now() + seconds * 1000;
  elements.lastInterval.textContent = `${seconds.toFixed(1)}s`;

  state.timerId = window.setTimeout(() => {
    randomMix();
    scheduleAutomation();
  }, seconds * 1000);
}

function handleModeChange(mode) {
  state.mode = mode;
  if (mode === "manual") {
    clearAutomation();
  } else {
    scheduleAutomation();
  }
}

function updateCountdown() {
  if (!state.nextAt) {
    elements.nextChange.textContent = "Off";
  } else {
    const remaining = Math.max(0, (state.nextAt - performance.now()) / 1000);
    elements.nextChange.textContent = `${remaining.toFixed(1)}s`;
  }

  window.requestAnimationFrame(updateCountdown);
}

function updateMeter() {
  if (!state.analyser) {
    elements.meterFill.style.width = "0%";
    elements.dbReadout.textContent = "-inf dBFS";
    window.requestAnimationFrame(updateMeter);
    return;
  }

  const buffer = new Float32Array(state.analyser.fftSize);
  state.analyser.getFloatTimeDomainData(buffer);

  let sum = 0;
  for (const sample of buffer) {
    sum += sample * sample;
  }

  const rms = Math.sqrt(sum / buffer.length);
  const db = 20 * Math.log10(Math.max(rms, 0.00001));
  const width = clamp((db + 60) / 60, 0, 1) * 100;
  elements.meterFill.style.width = `${width.toFixed(1)}%`;
  elements.dbReadout.textContent = `${db.toFixed(1)} dBFS`;

  window.requestAnimationFrame(updateMeter);
}

function bindEvents() {
  elements.powerButton.addEventListener("click", async () => {
    elements.powerButton.disabled = true;
    try {
      await toggleAudio();
    } catch (error) {
      elements.audioStatus.textContent = "Audio blocked";
      console.error(error);
    } finally {
      elements.powerButton.disabled = false;
    }
  });

  elements.randomizeButton.addEventListener("click", randomMix);
  elements.resetButton.addEventListener("click", resetMix);

  elements.masterGain.addEventListener("input", () => {
    if (state.master) {
      state.master.gain.setTargetAtTime(Number(elements.masterGain.value), state.context.currentTime, 0.02);
    }
    sendAudioState();
  });

  elements.sliders.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.dataset.id) return;
    setLevel(target.dataset.id, Number(target.value));
  });

  elements.sliders.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement) || !target.dataset.lockId) return;
    toggleLock(target.dataset.lockId);
  });

  elements.sliders.addEventListener("pointerdown", startSliderDrag);

  document.querySelectorAll("[data-preset]").forEach((button) => {
    button.addEventListener("click", () => applyPreset(button.dataset.preset));
  });

  document.querySelectorAll('input[name="mode"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) handleModeChange(input.value);
    });
  });

  [
    elements.fixedInterval,
    elements.meanInterval,
    elements.varianceInterval,
    elements.minInterval,
    elements.maxInterval,
    elements.distributionSelect,
    elements.fadeSeconds,
  ].forEach((input) => {
    input.addEventListener("change", () => {
      sendAudioState();
      if (state.mode !== "manual") scheduleAutomation();
    });
  });
}

bindTheme();
renderSliders();
bindEvents();
updateAudioStatus();
updateCountdown();
updateMeter();
