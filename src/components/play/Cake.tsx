"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { coast, mirror, newPinch, pinchDistance, quarterTurns, smoothPt, updatePinch, type Landmark, type PinchState, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

/** The 3D view is rendered into its own offscreen WebGL canvas, then painted onto the 2D stage each frame. */
interface CakeView {
  render: (angle: number) => HTMLCanvasElement;
  dispose: () => void;
}

const VIEW = 600;
const RADIANS_PER_STAGE = Math.PI * 2.2; // dragging across the whole stage is a bit over one turn

interface Confetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  color: number;
  w: number;
  h: number;
}

async function buildView(): Promise<CakeView> {
  const THREE = await import("three");
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(VIEW, VIEW);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
  camera.position.set(0, 1.5, 4.2);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);

  const gltf = await new GLTFLoader().loadAsync("/play/cake.glb");
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  model.position.sub(center);
  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.scale.setScalar(2.2 / Math.max(size.x, size.y, size.z));
  scene.add(pivot);

  return {
    render(angle) {
      pivot.rotation.y = angle;
      renderer.render(scene, camera);
      return renderer.domElement;
    },
    dispose() {
      scene.traverse((o) => {
        const m = o as import("three").Mesh;
        m.geometry?.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
    },
  };
}

export function Cake() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<CakeView | null>(null);
  const yippie = useRef<HTMLAudioElement | null>(null);
  const lastYip = useRef(0);
  const angle = useRef(0);
  const vel = useRef(0);
  const total = useRef(0);
  const bursts = useRef(0);
  const lastT = useRef(0);
  const confetti = useRef<Confetti[]>([]);
  const cursor = useRef<Pt | null>(null);
  const dragging = useRef(false);
  const dragX = useRef<number | null>(null);
  const dragT = useRef(0);
  const pinch = useRef<PinchState>(newPinch());
  const hand = useRef<Landmark[] | null>(null);
  const [turns, setTurns] = useState(0);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const { run, phaseRef } = useRun("cake", () => quarterTurns(total.current));

  useEffect(() => {
    let dead = false;
    let v: CakeView | null = null;
    buildView().then(
      (made) => {
        if (dead) return made.dispose();
        v = made;
        view.current = made;
        setLoadState("ready");
      },
      () => !dead && setLoadState("failed"),
    );
    return () => {
      dead = true;
      v?.dispose();
      view.current = null;
    };
  }, []);

  /** Move the cake by a sideways drag of `dx` stage-widths. */
  const dragBy = useCallback((dx: number, x: number) => {
    const now = performance.now();
    const dt = Math.max(0.008, (now - dragT.current) / 1000);
    dragT.current = now;
    const d = dx * RADIANS_PER_STAGE;
    angle.current += d;
    total.current += Math.abs(d);
    vel.current = vel.current * 0.5 + (d / dt) * 0.5;
    dragX.current = x;
  }, []);

  const startDrag = (x: number) => {
    dragging.current = true;
    dragX.current = x;
    dragT.current = performance.now();
  };
  const moveDrag = useCallback(
    (x: number) => {
      if (!dragging.current || dragX.current === null || phaseRef.current !== "playing") return;
      dragBy(x - dragX.current, x);
    },
    [dragBy, phaseRef],
  );
  const endDrag = () => {
    dragging.current = false;
    dragX.current = null;
  };

  const onFrame = useCallback(
    (lm: Landmark[] | null, frame: { w: number; h: number }) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        if (dragging.current) endDrag();
        return;
      }
      const a = lm[4]!;
      const b = lm[8]!;
      const p = smoothPt(cursor.current, mirror({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
      cursor.current = p;
      const r = updatePinch(pinch.current, pinchDistance(lm, frame));
      pinch.current = r.state;
      if (r.event === "down") startDrag(p.x);
      else if (r.event === "up") endDrag();
      else moveDrag(p.x);
    },
    [moveDrag, phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    yippie.current ??= new Audio("/play/rotate.mp3");
    yippie.current.volume = 0.85;
    angle.current = 0;
    vel.current = 0;
    total.current = 0;
    bursts.current = 0;
    confetti.current = [];
    lastYip.current = 0;
    pinch.current = newPinch();
    cursor.current = null;
    endDrag();
    setTurns(0);
    lastT.current = performance.now();
    run.begin(m);
  };

  const burst = (nowMs: number) => {
    const list = confetti.current;
    for (let i = 0; i < 36; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 4 + Math.random() * 9;
      list.push({ x: STAGE_W / 2, y: STAGE_H * 0.45, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, color: i % 5, w: 8 + Math.random() * 8, h: 5 + Math.random() * 6 });
    }
    if (confetti.current.length > 400) confetti.current.splice(0, confetti.current.length - 400);
    const y = yippie.current;
    if (y && nowMs - lastYip.current > 900) {
      lastYip.current = nowMs;
      y.currentTime = 0;
      void y.play().catch(() => undefined);
    }
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";
  const xOf = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return (e.clientX - r.left) / r.width;
  };

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    const dt = Math.min(0.05, (nowMs - lastT.current) / 1000 || 0.016);
    lastT.current = nowMs;
    const playing = run.phase === "playing";

    if (playing && !dragging.current) {
      vel.current = coast(vel.current, dt);
      const d = vel.current * dt;
      angle.current += d;
      total.current += Math.abs(d);
    }
    const q = quarterTurns(total.current);
    if (playing && q > bursts.current) {
      bursts.current = q;
      burst(nowMs);
      setTurns(q);
    }

    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);

    // plate shadow
    ctx.fillStyle = c.lav;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(STAGE_W / 2, STAGE_H * 0.8, 250, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const canvas3d = view.current?.render(angle.current);
    if (canvas3d) ctx.drawImage(canvas3d, (STAGE_W - VIEW) / 2, (STAGE_H - VIEW) / 2, VIEW, VIEW);
    else {
      ctx.fillStyle = c.ink;
      ctx.textAlign = "center";
      ctx.font = "600 34px 'Caveat Variable', cursive";
      ctx.fillText(loadState === "failed" ? "the cake could not load here" : "baking the cake…", STAGE_W / 2, STAGE_H / 2);
    }

    // confetti on top
    const palette = [c.pink, c.butter, c.mint, c.sky, c.lav];
    const list = confetti.current;
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i]!;
      f.vy += 22 * dt;
      f.vx *= 0.995;
      f.x += f.vx * dt * 60;
      f.y += f.vy * dt * 60;
      f.rot += f.vr;
      if (f.y > STAGE_H + 20) {
        list.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.fillStyle = palette[f.color]!;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1.5;
      ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
      ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
      ctx.restore();
    }

    if (playing && bursts.current === 0 && total.current < 0.2) {
      ctx.fillStyle = c.ink;
      ctx.textAlign = "center";
      ctx.font = "600 30px 'Caveat Variable', cursive";
      ctx.fillText(run.mode === "hand" ? "pinch & drag sideways" : "drag the cake sideways", STAGE_W / 2, 52);
    }
    if (cursor.current && run.mode === "hand") drawCursor(ctx, cursor.current, c, dragging.current);
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="cake"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "quarter turns", value: turns }]}
      caption={loadState === "loading" ? "Baking the cake…" : loadState === "failed" ? "This browser could not draw the 3D cake (WebGL is needed)." : "Spin it! Faster flicks keep it coasting."}
      canvasProps={{
        onPointerDown: (e) => {
          if (!pointerOk) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          startDrag(xOf(e));
        },
        onPointerMove: (e) => {
          if (pointerOk) moveDrag(xOf(e));
        },
        onPointerUp: () => endDrag(),
        onPointerCancel: () => endDrag(),
      }}
    />
  );
}
