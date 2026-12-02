// All sound is synthesised with WebAudio: an engine hum that follows the car's speed, a skid
// hiss, countdown beeps, a lap chime and a finish fanfare. No audio files, no network.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();

    // Looping noise for skids, kept silent until a drift opens its gain.
    const noiseLength = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1400;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(master);
    noise.start();
    return true;
  }

  function beep(freq, seconds, when = 0, type = 'sine', volume = 0.35) {
    if (!ensure()) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  return {
    /** Call from any user gesture so the browser lets sound start. */
    unlock() {
      ensure();
    },
    /** Engine and skid follow the player's car every frame. */
    update(speed, topSpeed, throttle, drifting, racing) {
      if (!ensure()) return;
      const ratio = Math.min(1, Math.abs(speed) / topSpeed);
      const target = racing && throttle !== 0 ? 0.05 + ratio * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      const freq = 55 + ratio * 165 + (throttle > 0 ? 12 : 0);
      engineOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.05);
      engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, ctx.currentTime, 0.05);
      skidGain.gain.setTargetAtTime(drifting && racing ? 0.11 : 0, ctx.currentTime, 0.06);
    },
    countBeep(final) {
      beep(final ? 1320 : 660, final ? 0.5 : 0.22, 0, 'square', 0.3);
    },
    lapChime() {
      beep(880, 0.18, 0, 'sine', 0.35);
      beep(1318, 0.3, 0.14, 'sine', 0.35);
    },
    boost() {
      beep(440, 0.12, 0, 'sawtooth', 0.18);
      beep(880, 0.2, 0.08, 'sawtooth', 0.18);
    },
    scrape() {
      beep(180, 0.15, 0, 'sawtooth', 0.22);
    },
    finish() {
      [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.35, i * 0.13, 'triangle', 0.35));
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
