/** Little bird calls made on the spot with Web Audio, so there are no sound files to load. */
let ctx: AudioContext | null = null;

export function chirp(seed: string, notes = 2) {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    let h = 7;
    for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const base = 1500 + (h % 1300);
    for (let i = 0; i < notes; i++) {
      const at = ctx.currentTime + i * 0.13;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const lift = 1.15 + ((h >> (i + 3)) % 5) / 12;
      osc.type = "sine";
      osc.frequency.setValueAtTime(base * (1 + i * 0.08), at);
      osc.frequency.exponentialRampToValueAtTime(base * lift, at + 0.05);
      osc.frequency.exponentialRampToValueAtTime(base * 0.9, at + 0.11);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.09, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.14);
    }
  } catch {
    // No audio on this device: stay quiet.
  }
}
