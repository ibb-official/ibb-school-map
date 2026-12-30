import { Vector3 } from "three";
import type { WeatherMode, CampusId } from "@/data/types";

export class Soundscape {
  private context?: AudioContext;
  private noise?: AudioBuffer;
  private breeze?: BiquadFilterNode;
  private gain?: GainNode;
  private previous = new Vector3();
  private stride = 0;
  private left = false;
  start() {
    if (!window.AudioContext) return;
    if (!this.context) {
      const ctx = (this.context = new AudioContext());
      const noise = (this.noise = ctx.createBuffer(
        1,
        ctx.sampleRate * 3,
        ctx.sampleRate,
      ));
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const wind = (this.breeze = ctx.createBiquadFilter());
      wind.type = "lowpass";
      wind.frequency.value = 500;
      const gain = (this.gain = ctx.createGain());
      gain.gain.value = 0.035;
      source.connect(wind).connect(gain).connect(ctx.destination);
      source.start();
    }
    void this.context.resume();
  }
  update(
    pos: Vector3,
    walking: boolean,
    weather: WeatherMode,
    campus: CampusId,
    indoor: boolean,
    impact: number,
  ) {
    const ctx = this.context;
    if (!ctx || !this.noise || !this.breeze || !this.gain) return;
    const now = ctx.currentTime;
    const water =
      campus === "west"
        ? Math.max(0, 1 - Math.hypot(pos.x + 25, pos.z + 132) / 12)
        : 0;
    this.breeze.frequency.setTargetAtTime(
      weather === "rainy"
        ? 4100
        : 450 + Math.sin(now * 0.67) * 150 + 1200 * water,
      now,
      0.16,
    );
    this.gain.gain.setTargetAtTime(
      indoor ? 0.007 : weather === "rainy" ? 0.065 : 0.036 + water * 0.05,
      now,
      0.2,
    );
    const d = pos.distanceTo(this.previous);
    this.previous.copy(pos);
    if (!impact) {
      if (!walking || d > 1) return;
      this.stride += d;
      if (this.stride < 0.77) return;
    }
    this.stride = 0;
    const soft =
      !indoor &&
      ((campus === "west" && pos.z < -90 && pos.z > -125) ||
        (campus === "east" && pos.x > -6 && pos.z > -19 && pos.z < 16));
    const buffer = ctx.createBufferSource();
    buffer.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value =
      (impact ? 480 : soft ? 310 : indoor ? 900 : 1250) *
      (1 + Math.random() * 0.15);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(
      impact ? Math.min(0.7, 0.15 + impact * 0.1) : 0.23,
      now + 0.008,
    );
    amp.gain.exponentialRampToValueAtTime(
      0.0001,
      now + (impact ? 0.21 : soft ? 0.16 : 0.105),
    );
    const pan = ctx.createStereoPanner();
    pan.pan.value = impact ? 0 : this.left ? -0.17 : 0.17;
    this.left = !this.left;
    buffer.connect(filter).connect(amp).connect(pan).connect(ctx.destination);
    buffer.start(now, Math.random() * 2, impact ? 0.23 : 0.18);
  }
  pause() {
    void this.context?.suspend();
  }
  dispose() {
    void this.context?.close();
  }
}
