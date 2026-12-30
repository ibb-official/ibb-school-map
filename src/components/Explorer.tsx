"use client";
import { useEffect, useRef, useState } from "react";
import type { Game, Hud, Options } from "@/game/game";
import type { Mode } from "@/game/controls";
import type { CampusId } from "@/data/types";
import { buildings, programs, type Building } from "@/data/interiors";
import { VIEWS } from "@/data/explorer";
import { getPlaceById } from "@/data/places";

type Panel =
  | "menu"
  | "pause"
  | "travel"
  | "settings"
  | "info"
  | "play"
  | "buildings"
  | "floor";
const defaultOptions: Options = {
  hour: 15.5,
  quality: "medium",
  weather: "clear",
  stats: false,
  sound: true,
};
const labels = { walk: "步行", fly: "飞行", photo: "摄影" };
const storage = "166:explore:v1";
const initial: Hud = {
  area: "",
  heading: 0,
  mode: "walk",
  motor: "",
  fps: 0,
  calls: 0,
  near: "",
};
function Icon({ path }: { path: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={path} />
    </svg>
  );
}
const arrow = "M3 12h17m-7-7 7 7-7 7";
export function Explorer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game | null>(null);
  const options = useRef({ ...defaultOptions });
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState(defaultOptions);
  const [campus, setCampus] = useState<CampusId>("west");
  const [revision, setRevision] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<Panel>("menu");
  const [started, setStarted] = useState(false);
  const [hud, setHud] = useState(initial);
  const [mode, setMode] = useState<Mode>("walk");
  const [visiting, setVisiting] = useState<Building | null>(null);
  const [choice, setChoice] = useState<Building | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const [touch, setTouch] = useState(false);
  const [speed, setSpeed] = useState(false);
  const action = useRef<(key: string) => void>(() => {});
  useEffect(() => {
    const media = matchMedia("(pointer:coarse)");
    const sync = () => setTouch(media.matches);
    sync();
    media.addEventListener("change", sync);
    try {
      const prefs = JSON.parse(localStorage.getItem(storage) || "{}");
      if (prefs.campus === "east") setCampus("east");
      const q = prefs.quality;
      const quality = ["low", "medium", "high", "ultra"].includes(q)
        ? q
        : media.matches
          ? "low"
          : "medium";
      options.current = {
        ...defaultOptions,
        quality,
        sound: prefs.sound !== false,
        stats: prefs.stats === true,
      };
      setConfig({ ...options.current });
    } catch {}
    setReady(true);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!ready || !canvas.current) return;
    const abort = new AbortController();
    const el = canvas.current;
    function fail(e: unknown) {
      if (!abort.signal.aborted) {
        setError(e instanceof Error ? e.message : "无法启动三维场景");
        setPanel("menu");
      }
    }
    el.addEventListener(
      "webglcontextlost",
      () => fail(new Error("图形上下文丢失，请重试。")),
      { signal: abort.signal },
    );
    import("@/game/game")
      .then(async (m) => {
        if (abort.signal.aborted) return;
        const runtime = await m.startGame(
          el,
          campus,
          options.current,
          abort.signal,
          setProgress,
          setHud,
          (k) => action.current(k),
        );
        if (runtime && !abort.signal.aborted) game.current = runtime;
      })
      .catch(fail);
    return () => {
      abort.abort();
      game.current = null;
    };
  }, [campus, config.quality, revision, ready]);
  function save(patch: Partial<Options>, id = campus) {
    Object.assign(options.current, patch);
    setConfig({ ...options.current });
    try {
      localStorage.setItem(
        storage,
        JSON.stringify({ ...options.current, campus: id }),
      );
    } catch {}
  }
  const loaded = progress === 100 && !error;
  function reload(id = campus) {
    game.current?.pause();
    setVisiting(null);
    setChoice(null);
    setBusy(false);
    setProgress(0);
    setStarted(false);
    setPanel("menu");
    setCampus(id);
    setHud(initial);
    setMode("walk");
    setError("");
    save({}, id);
    setRevision((n) => n + 1);
  }
  function enter(next: Mode = mode) {
    if (!game.current || !loaded) return;
    game.current.start(next);
    setMode(next);
    setStarted(true);
    setPanel("play");
  }
  function open(next: Panel) {
    game.current?.pause();
    setSpeed(false);
    setPanel(next);
  }
  function toggleFlight() {
    enter(mode === "fly" ? "walk" : "fly");
  }
  function interact() {
    if (visiting) {
      setChoice(visiting);
      open("floor");
      return;
    }
    const building = buildings[campus].find((b) => "door/" + b.id === hud.near);
    if (building) {
      setChoice(building);
      open("floor");
      return;
    }
    if (hud.near) {
      setInfo(hud.near);
      open("info");
    }
  }
  action.current = (key) => {
    if (key === "Escape") open("pause");
    if (key === "KeyM") open("travel");
    if (key === "KeyP") enter(mode === "photo" ? "walk" : "photo");
    if (key === "KeyF") toggleFlight();
    if (key === "KeyE") interact();
    if (key === "Enter" && mode === "photo") game.current?.photo();
    if (key === "KeyR") reset();
  };
  async function visit(b: Building, floor: number) {
    const runtime = game.current;
    if (!runtime || busy) return;
    setBusy(true);
    try {
      await runtime.visit(b, floor);
      if (game.current === runtime) {
        setVisiting(b);
        setHud({ ...initial, near: "floor", area: b.title });
        enter("walk");
      }
    } catch {
      if (game.current === runtime) {
        setError("室内加载失败");
        open("menu");
      }
    } finally {
      if (game.current === runtime) setBusy(false);
    }
  }
  function leave() {
    game.current?.outside();
    setVisiting(null);
    setHud(initial);
    enter("walk");
  }
  function reset() {
    setVisiting(null);
    game.current?.reset();
    enter("walk");
  }
  const place = getPlaceById(info);
  const active = panel === "play";
  const menu = panel === "menu" || panel === "pause";
  const back = () => open(started ? "pause" : "menu");
  const stick = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !game.current)
      return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2;
    const d = Math.max(32, Math.hypot(x, y));
    game.current.controls.stick = { x: x / d, y: y / d };
    e.currentTarget.style.setProperty(
      "--stick",
      "translate(" + (32 * x) / d + "px," + (32 * y) / d + "px)",
    );
  };
  return (
    <main
      className={"explorer " + (active ? "playing" : "")}
      data-campus={campus}
    >
      <canvas key={revision} ref={canvas} aria-label="三维校园探索" />
      {!active && <div className="shade" />}
      {!active && (
        <header>
          <div className="wordmark">
            <svg
              width="37"
              height="37"
              viewBox="0 0 40 40"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden
            >
              <path d="M20 2 36 11v18L20 38 4 29V11zM4 11l16 9 16-9M20 20v18M12 33V16l16-9M28 33V16L12 7" />
            </svg>
            <span>
              166 校园地图 <small>unofficial</small>
            </span>
          </div>
          <a href="/about">关于项目 ↗</a>
        </header>
      )}
      {!active && (
        <section className="console" key={panel}>
          {menu ? (
            <>
              <div className="overline">
                <i /> CAMPUS EXPLORER &nbsp; / &nbsp; 166
              </div>
              <h1>{started ? "探索暂停" : "漫游一六六"}</h1>
              <div className="switch">
                {(["west", "east"] as const).map((id) => (
                  <button
                    key={id}
                    aria-pressed={id === campus}
                    onClick={() => {
                      if (id !== campus) reload(id);
                    }}
                  >
                    {id === "west" ? "西校区" : "东校区"}
                  </button>
                ))}
              </div>
              {error ? (
                <>
                  <p role="alert">场景加载失败 · {error}</p>
                  <button className="primary" onClick={() => reload()}>
                    重新加载 <Icon path={arrow} />
                  </button>
                </>
              ) : (
                <button
                  className="primary"
                  disabled={!loaded}
                  onClick={() => enter()}
                >
                  {loaded
                    ? started
                      ? "继续探索"
                      : "开始探索"
                    : "正在准备校园"}
                  {loaded ? <Icon path={arrow} /> : <span>{progress}%</span>}
                  {!loaded && <em style={{ width: progress + "%" }} />}
                </button>
              )}
              <button className="row" onClick={() => open("travel")}>
                <Icon path="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16" />
                校园地图<kbd>M</kbd>
              </button>
              <button className="row" disabled={!loaded} onClick={toggleFlight}>
                <Icon path="M3 11L21 3l-8 18-2-8zM11 13 21 3" />
                {mode === "fly" ? "回到步行" : "自由飞行"}
                <kbd>F</kbd>
              </button>
              <button
                className="row"
                disabled={!loaded}
                onClick={() => enter(mode === "photo" ? "walk" : "photo")}
              >
                <Icon path="M3 7h4l2-3h6l2 3h4v13H3zm13 6a4 4 0 1 0-8 0 4 4 0 0 0 8 0" />
                {mode === "photo" ? "退出摄影" : "自由摄影"}
                <kbd>P</kbd>
              </button>
              <button
                className="row"
                disabled={!loaded}
                onClick={() => open("buildings")}
              >
                <Icon path="M4 21V3h16v18M2 21h20M8 7h2m4 0h2M8 11h2m4 0h2M10 21v-5h4v5" />
                虚构室内
              </button>
              {visiting && (
                <button className="row" onClick={leave}>
                  返回室外
                </button>
              )}
              <button className="row" onClick={() => open("settings")}>
                <Icon path="M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z" />
                环境与设置
              </button>
              {started && (
                <button className="row" onClick={reset}>
                  回到出发点<kbd>R</kbd>
                </button>
              )}
            </>
          ) : (
            <>
              <button className="back" onClick={back}>
                ← 返回
              </button>
              {panel === "travel" && (
                <>
                  <h2>选择出发点</h2>
                  {VIEWS[campus].map((v, i) => (
                    <button
                      className="row"
                      key={i}
                      disabled={!loaded}
                      onClick={() => {
                        setVisiting(null);
                        game.current?.spawn(i);
                        enter("walk");
                      }}
                    >
                      <small>0{i + 1}</small>
                      {v.name}
                      <Icon path={arrow} />
                    </button>
                  ))}
                  <a className="row" href="/map">
                    三维总览与建筑档案 ↗
                  </a>
                </>
              )}
              {panel === "buildings" && (
                <>
                  <h2>虚构室内</h2>
                  {buildings[campus].map((b) => (
                    <button
                      className="row"
                      key={b.id}
                      onClick={() => {
                        setChoice(b);
                        open("floor");
                      }}
                    >
                      {b.title} <Icon path={arrow} />
                    </button>
                  ))}
                </>
              )}
              {panel === "floor" && choice && (
                <>
                  <h2>{choice.title}</h2>
                  <p>虚构空间 · 所有房间与动线均为游戏原创。</p>
                  {choice.floors.map((style, i) => (
                    <button
                      key={i}
                      className="row"
                      disabled={busy}
                      onClick={() => void visit(choice, i)}
                    >
                      {i + 1}F　{programs[style]}
                      <Icon path={arrow} />
                    </button>
                  ))}
                  {visiting && (
                    <button className="row" disabled={busy} onClick={leave}>
                      回到室外
                    </button>
                  )}
                </>
              )}
              {panel === "info" && place && (
                <>
                  <h2>{place.shortName}</h2>
                  <p>{place.summary}</p>
                  <button className="primary" onClick={() => enter()}>
                    继续探索 <Icon path={arrow} />
                  </button>
                </>
              )}
              {panel === "settings" && (
                <>
                  <h2>环境与设置</h2>
                  <label>
                    画质
                    <select
                      value={config.quality}
                      onChange={(e) => {
                        reload();
                        save({ quality: e.target.value as Options["quality"] });
                      }}
                    >
                      {["低", "中", "高", "极致"].map((n, i) => (
                        <option
                          key={i}
                          value={["low", "medium", "high", "ultra"][i]}
                        >
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    时间 {Math.floor(config.hour)}:
                    {config.hour % 1 ? "30" : "00"}
                    <input
                      type="range"
                      min="0"
                      max="23.5"
                      step=".5"
                      value={config.hour}
                      onChange={(e) => save({ hour: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    天气
                    <select
                      value={config.weather}
                      onChange={(e) =>
                        save({ weather: e.target.value as Options["weather"] })
                      }
                    >
                      {Object.entries({
                        clear: "晴",
                        cloudy: "阴",
                        rainy: "雨",
                        misty: "雾",
                        snowy: "雪",
                      }).map(([v, n]) => (
                        <option key={v} value={v}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    环境音效
                    <input
                      type="checkbox"
                      checked={config.sound}
                      onChange={(e) => save({ sound: e.target.checked })}
                    />
                  </label>
                  <label>
                    性能统计
                    <input
                      type="checkbox"
                      checked={config.stats}
                      onChange={(e) => save({ stats: e.target.checked })}
                    />
                  </label>
                  <a className="row" href="/?gpu=1">
                    WebGPU 实验预览 ↗
                  </a>
                  <p>
                    切换画质将重新加载校区。摄影模式下可按快门保存当前画面，路径追踪请前往
                    <a href="/map">三维总览 ↗</a>。
                  </p>
                </>
              )}
            </>
          )}
        </section>
      )}
      {!active && (
        <footer>
          <span>
            {touch
              ? "左侧摇杆移动 · 右侧滑动观察"
              : "WASD 移动　 Shift 奔跑　 空格 跳跃　 Ctrl 蹲下　 E 互动　 Esc 暂停"}
          </span>
          <a href="/disclaimer">资料与声明</a>
        </footer>
      )}
      {active && (
        <>
          <div className="compass">
            ‹　
            {
              ["北", "东北", "东", "东南", "南", "西南", "西", "西北"][
                Math.round(hud.heading / 45) % 8
              ]
            }
            　{Math.round(hud.heading)}°　›
          </div>
          <button
            className="pause"
            aria-label="暂停探索"
            onClick={() => open("pause")}
          >
            <Icon path="M8 5v14M16 5v14" />
          </button>
          <div className="location">
            <small>
              {visiting ? "虚构室内" : campus === "west" ? "西校区" : "东校区"}
              　/　{labels[mode]}
            </small>
            <strong>{hud.area}</strong>
          </div>
          {config.stats && (
            <code>
              {hud.fps} fps · {hud.calls} calls · {hud.motor}
            </code>
          )}
          {mode !== "photo" && <div className="reticle" />}
          {mode === "photo" ? (
            <button className="prompt" onClick={() => game.current?.photo()}>
              保存照片 · Enter
            </button>
          ) : (
            hud.near && (
              <button className="prompt" onClick={interact}>
                E　
                {visiting
                  ? "换层 / 返回室外"
                  : hud.near.startsWith("door/")
                    ? "进入虚构室内"
                    : "查看" + hud.area}
              </button>
            )
          )}
          {touch ? (
            <>
              <button
                className="stick"
                aria-label="移动摇杆"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  stick(e);
                }}
                onPointerMove={stick}
                onLostPointerCapture={(e) => {
                  if (game.current)
                    game.current.controls.stick = { x: 0, y: 0 };
                  e.currentTarget.style.removeProperty("--stick");
                }}
              />
              <div className="actions">
                {mode === "walk" ? (
                  <button
                    aria-pressed={speed}
                    onClick={() => {
                      if (game.current) game.current.controls.sprint = !speed;
                      setSpeed(!speed);
                    }}
                  >
                    跑
                  </button>
                ) : (
                  <button
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      game.current?.controls.button("ShiftLeft", true);
                    }}
                    onLostPointerCapture={() =>
                      game.current?.controls.button("ShiftLeft", false)
                    }
                  >
                    降
                  </button>
                )}
                <button
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    game.current?.controls.button("Space", true);
                  }}
                  onLostPointerCapture={() =>
                    game.current?.controls.button("Space", false)
                  }
                >
                  {mode === "walk" ? "跳" : "升"}
                </button>
              </div>
            </>
          ) : (
            <div className="hint">
              {mode === "walk"
                ? "Shift 奔跑　 Space 跳跃"
                : "Space 上升　 Shift 下降"}
              　 M 地图　 Esc 暂停
            </div>
          )}
        </>
      )}
    </main>
  );
}
