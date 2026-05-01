class ColorNoiseProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targets = {
      white: 0.34,
      pink: 0.44,
      brown: 0.3,
      blue: 0.26,
      violet: 0.2,
      grey: 0.28,
      green: 0.38,
      red: 0.22,
    };
    this.levels = { ...this.targets };
    this.master = 0.55;
    this.fadeSeconds = 1.2;
    this.smoothing = this.getSmoothing(this.fadeSeconds);
    this.pink = { b0: 0, b1: 0, b2: 0, b3: 0, b4: 0, b5: 0, b6: 0 };
    this.brown = 0;
    this.red = 0;
    this.blueLast = 0;
    this.violetLast = 0;
    this.violetLastDiff = 0;
    this.greenLow = 0;
    this.greenBand = 0;

    this.port.onmessage = (event) => {
      if (event.data?.type !== "set-state") return;
      this.targets = { ...this.targets, ...event.data.levels };
      this.master = event.data.master ?? this.master;
      this.fadeSeconds = Math.max(0.05, Math.min(20, event.data.fadeSeconds ?? this.fadeSeconds));
      this.smoothing = this.getSmoothing(this.fadeSeconds);
    };
  }

  getSmoothing(seconds) {
    return 1 - Math.exp(-1 / (sampleRate * seconds));
  }

  random() {
    return Math.random() * 2 - 1;
  }

  getPink(white) {
    this.pink.b0 = 0.99886 * this.pink.b0 + white * 0.0555179;
    this.pink.b1 = 0.99332 * this.pink.b1 + white * 0.0750759;
    this.pink.b2 = 0.969 * this.pink.b2 + white * 0.153852;
    this.pink.b3 = 0.8665 * this.pink.b3 + white * 0.3104856;
    this.pink.b4 = 0.55 * this.pink.b4 + white * 0.5329522;
    this.pink.b5 = -0.7616 * this.pink.b5 - white * 0.016898;
    const pink =
      this.pink.b0 +
      this.pink.b1 +
      this.pink.b2 +
      this.pink.b3 +
      this.pink.b4 +
      this.pink.b5 +
      this.pink.b6 +
      white * 0.5362;
    this.pink.b6 = white * 0.115926;
    return pink * 0.11;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    const left = output[0];
    const right = output[1] || left;

    for (let i = 0; i < left.length; i += 1) {
      for (const key of Object.keys(this.targets)) {
        this.levels[key] += (this.targets[key] - this.levels[key]) * this.smoothing;
      }

      const white = this.random();
      const pink = this.getPink(white);

      this.brown = (this.brown + 0.02 * white) / 1.02;
      const brown = this.brown * 3.5;

      this.red = this.red * 0.992 + white * 0.008;
      const red = this.red * 4.5;

      const blue = (white - this.blueLast) * 0.7;
      this.blueLast = white;

      const diff = white - this.violetLast;
      const violet = (diff - this.violetLastDiff) * 0.55;
      this.violetLast = white;
      this.violetLastDiff = diff;

      const grey = white * 0.72 + pink * 0.55 - brown * 0.16;

      this.greenLow += 0.025 * (white - this.greenLow);
      this.greenBand += 0.04 * (this.greenLow - this.greenBand);
      const green = (this.greenLow - this.greenBand) * 3.2;

      let mixed =
        white * this.levels.white +
        pink * this.levels.pink +
        brown * this.levels.brown +
        blue * this.levels.blue +
        violet * this.levels.violet +
        grey * this.levels.grey +
        green * this.levels.green +
        red * this.levels.red;

      mixed *= this.master * 0.24;
      mixed = Math.max(-0.98, Math.min(0.98, mixed));

      left[i] = mixed;
      right[i] = mixed;
    }

    return true;
  }
}

registerProcessor("color-noise-processor", ColorNoiseProcessor);
