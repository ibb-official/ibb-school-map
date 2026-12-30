import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { Player, tick } from "./physics";
import type { Viewpoint } from "../data/explorer";

export type Mode = "walk" | "fly" | "photo";
export class Controls {
  mode: Mode = "walk";
  active = false;
  yaw = 0;
  private pitch = 0;
  private carry = 0;
  private jump = false;
  private eye = 1.65;
  private keys = new Set<string>();
  private pressedPointer = -1;
  private previousX = 0;
  private previousY = 0;
  private direction = new Vector3();
  private events = new AbortController();
  private wasLocked = false;
  stick = { x: 0, y: 0 };
  sprint = false;
  constructor(
    readonly camera: PerspectiveCamera,
    readonly player: Player,
    private canvas: HTMLCanvasElement,
    private command: (key: string) => void,
  ) {
    const opts = { signal: this.events.signal };
    window.addEventListener(
      "keydown",
      (e) => {
        if (!this.active || e.altKey || e.metaKey) return;
        if (
          [
            "Space",
            "ControlLeft",
            "ControlRight",
            "KeyW",
            "KeyS",
            "KeyA",
            "KeyD",
          ].includes(e.code)
        )
          e.preventDefault();
        if (e.repeat) return;
        this.keys.add(e.code);
        if (e.code === "Space") this.jump = true;
        if (
          ["KeyE", "KeyF", "KeyM", "KeyP", "Enter", "Escape", "KeyR"].includes(
            e.code,
          )
        )
          command(e.code);
      },
      opts,
    );
    window.addEventListener("keyup", (e) => this.keys.delete(e.code), opts);
    window.addEventListener(
      "blur",
      () => {
        if (this.active) command("Escape");
      },
      opts,
    );
    document.addEventListener(
      "pointerlockchange",
      () => {
        const locked = document.pointerLockElement === canvas;
        if (!locked && this.wasLocked && this.active) command("Escape");
        this.wasLocked = locked;
      },
      opts,
    );
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.active || this.pressedPointer !== -1) return;
        this.pressedPointer = e.pointerId;
        this.previousX = e.clientX;
        this.previousY = e.clientY;
        if (document.pointerLockElement !== canvas) {
          canvas.setPointerCapture(e.pointerId);
          if (e.pointerType === "mouse") this.lock();
        }
      },
      opts,
    );
    const clear = (e: PointerEvent) => {
      if (e.pointerId === this.pressedPointer) this.pressedPointer = -1;
    };
    canvas.addEventListener("pointerup", clear, opts);
    canvas.addEventListener("pointercancel", clear, opts);
    canvas.addEventListener("lostpointercapture", clear, opts);
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if (!this.active) return;
        if (document.pointerLockElement === canvas)
          this.look(e.movementX, e.movementY, 0.0021);
        else if (e.pointerId === this.pressedPointer) {
          this.look(
            e.clientX - this.previousX,
            e.clientY - this.previousY,
            0.0045,
          );
          this.previousX = e.clientX;
          this.previousY = e.clientY;
        }
      },
      opts,
    );
  }
  private look(x: number, y: number, k: number) {
    this.yaw -= x * k;
    this.pitch = MathUtils.clamp(this.pitch - y * k, -1.53, 1.53);
  }
  lock() {
    if (
      document.pointerLockElement === this.canvas ||
      !this.canvas.requestPointerLock ||
      matchMedia("(pointer:coarse)").matches
    )
      return;
    try {
      this.canvas.requestPointerLock()?.catch(() => {});
    } catch {
      /* Drag look stays available. */
    }
  }
  pause() {
    this.active = false;
    this.keys.clear();
    this.jump = false;
    this.stick.x = this.stick.y = 0;
    this.sprint = false;
    this.pressedPointer = -1;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
  button(key: string, on: boolean) {
    if (on) {
      this.keys.add(key);
      if (key === "Space") this.jump = true;
    } else this.keys.delete(key);
  }
  spawn(v: Viewpoint) {
    this.player.warp(...v.feet);
    this.yaw = v.yaw;
    this.pitch = 0.03;
    this.eye = 1.65;
    this.mode = "walk";
    this.sync();
  }
  private sync() {
    if (this.mode === "walk") {
      this.camera.position.copy(this.player.feet);
      this.camera.position.y += this.eye;
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }
  update(dt: number) {
    if (!this.active) return;
    const pressed = (code: string) => Number(this.keys.has(code));
    const side = pressed("KeyD") - pressed("KeyA") + this.stick.x;
    const front = pressed("KeyW") - pressed("KeyS") - this.stick.y;
    const shift = this.sprint || pressed("ShiftLeft") || pressed("ShiftRight");
    const duck = this.keys.has("ControlLeft") || this.keys.has("ControlRight");
    const dir = this.direction.set(side, 0, -front).clampLength(0, 1);
    const x = dir.x * Math.cos(this.yaw) + dir.z * Math.sin(this.yaw);
    const z = dir.z * Math.cos(this.yaw) - dir.x * Math.sin(this.yaw);
    if (this.mode === "walk") {
      const speed = duck ? 0.92 : shift ? 4.8 : 1.65;
      this.carry += Math.min(dt, 0.15);
      while (this.carry >= tick) {
        this.player.advance(x * speed, z * speed, this.jump, duck);
        this.jump = false;
        this.carry -= tick;
      }
      this.eye = MathUtils.damp(this.eye, this.player.height - 0.1, 15, dt);
    } else {
      const p = this.camera.position;
      p.addScaledVector(
        dir.set(x, pressed("Space") - Number(!!shift), z),
        dt * (this.mode === "photo" ? 2.5 : 10),
      );
      p.y = MathUtils.clamp(p.y, 0.32, 160);
      p.x = MathUtils.clamp(p.x, -155, 105);
      p.z = MathUtils.clamp(p.z, -185, 100);
      this.jump = false;
    }
    this.sync();
  }
  dispose() {
    this.pause();
    this.events.abort();
  }
}
