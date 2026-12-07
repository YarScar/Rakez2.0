"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type * as T from "three";
import { cursorSpeed, mirror, shakeEnergy, shakePoints, smoothPt, type Landmark, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { createScene3D, type Scene3D } from "./three";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

const FLAKES = 420;
const R = 1.8;

interface World {
  s: Scene3D;
  group: T.Group;
  flakes: T.Points;
  vel: Float32Array;
}

async function build(): Promise<World> {
  const s = await createScene3D(STAGE_W, STAGE_H, 38);
  const { THREE } = s;
  s.camera.position.set(0, 0.4, 8);
  s.camera.lookAt(0, 0, 0);
  const group = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.SphereGeometry(2, 36, 28), new THREE.MeshStandardMaterial({ color: 0xb8e0fb, transparent: true, opacity: 0.2, roughness: 0.1, depthWrite: false }));
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 0.9, 28), new THREE.MeshStandardMaterial({ color: 0xf7b6cf, roughness: 0.6 }));
  base.position.y = -2.15;
  const house = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.7, 0.95), new THREE.MeshStandardMaterial({ color: 0xfbe29a }));
  house.position.y = -1.15;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.6, 4), new THREE.MeshStandardMaterial({ color: 0xcfc1fa }));
  roof.position.y = -0.5;
  roof.rotation.y = Math.PI / 4;
  const pos = new Float32Array(FLAKES * 3);
  const vel = new Float32Array(FLAKES * 3);
  for (let i = 0; i < FLAKES; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 1.6;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = -1.3 + Math.random() * 0.1;
    pos[i * 3 + 2] = Math.sin(a) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const flakes = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.11, sizeAttenuation: true }));
  group.add(base, house, roof, flakes, glass);
  s.scene.add(group);
  return { s, group, flakes, vel };
}

export function Globe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const cursor = useRef<Pt | null>(null);
  const hand = useRef<Landmark[] | null>(null);
  const last = useRef<{ p: Pt; t: number } | null>(null);
  const kick = useRef({ x: 0, y: 0 });
  const energy = useRef(0);
  const lastT = useRef(0);
  const [shown, setShown] = useState(0);
  const [ready, setReady] = useState<"loading" | "ready" | "failed">("loading");
  const { run, phaseRef } = useRun("globe", () => shakePoints(energy.current));

  useEffect(() => {
    let dead = false;
    let made: World | null = null;
    build().then(
      (w) => {
        if (dead) return w.s.dispose();
        made = w;
        world.current = w;
        setReady("ready");
      },
      () => !dead && setReady("failed"),
    );
    return () => {
      dead = true;
      made?.s.dispose();
      world.current = null;
    };
  }, []);

  const sample = useCallback(
    (p: Pt) => {
      cursor.current = p;
      if (phaseRef.current !== "playing") return;
      const now = performance.now();
      const prev = last.current;
      last.current = { p, t: now };
      if (!prev) return;
      const dt = (now - prev.t) / 1000;
      if (dt <= 0 || dt > 0.3) return;
      kick.current.x += p.x - prev.p.x;
      kick.current.y += p.y - prev.p.y;
      const e = shakeEnergy(cursorSpeed(prev.p, p, dt), dt);
      if (e > 0) {
        energy.current += e;
        setShown(shakePoints(energy.current));
      }
    },
    [phaseRef],
  );

  const onFrame = useCallback(
    (lm: Landmark[] | null) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        last.current = null;
        return;
      }
      // the middle of the palm moves steadily while you wave
      sample(smoothPt(cursor.current, mirror({ x: (lm[0]!.x + lm[9]!.x) / 2, y: (lm[0]!.y + lm[9]!.y) / 2 }), 0.7));
    },
    [sample, phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    energy.current = 0;
    last.current = null;
    cursor.current = null;
    kick.current = { x: 0, y: 0 };
    lastT.current = performance.now();
    setShown(0);
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    const dt = Math.min(0.05, (nowMs - lastT.current) / 1000 || 0.016);
    lastT.current = nowMs;
    const w = world.current;
    const playing = run.phase === "playing";

    if (w) {
      const attr = w.flakes.geometry.getAttribute("position");
      const pos = attr.array as Float32Array;
      const k = kick.current;
      kick.current = { x: 0, y: 0 };
      const drag = Math.pow(0.35, dt);
      const wob = Math.abs(k.x + k.y);
      for (let i = 0; i < FLAKES; i++) {
        const j = i * 3;
        let vx = (w.vel[j] ?? 0) + k.x * 26 * (0.4 + Math.random()) + (Math.random() - 0.5) * wob * 18;
        let vy = (w.vel[j + 1] ?? 0) - k.y * 26 * (0.4 + Math.random()) + (Math.random() - 0.5) * wob * 18 - 1.3 * dt;
        let vz = (w.vel[j + 2] ?? 0) + (Math.random() - 0.5) * wob * 30;
        vx *= drag;
        vy *= drag;
        vz *= drag;
        let x = (pos[j] ?? 0) + vx * dt;
        let y = (pos[j + 1] ?? 0) + vy * dt;
        let z = (pos[j + 2] ?? 0) + vz * dt;
        if (y < -1.3) {
          y = -1.3;
          vy *= -0.15;
        }
        const len = Math.hypot(x, y, z);
        if (len > R) {
          const f = R / len;
          x *= f;
          y *= f;
          z *= f;
          vx *= -0.4;
          vy *= -0.4;
          vz *= -0.4;
        }
        pos[j] = x;
        pos[j + 1] = y;
        pos[j + 2] = z;
        w.vel[j] = vx;
        w.vel[j + 1] = vy;
        w.vel[j + 2] = vz;
      }
      attr.needsUpdate = true;
      // the globe follows the hand a little, and spins gently
      const cur = cursor.current;
      const tx = cur && playing ? (cur.x - 0.5) * 2.4 : 0;
      const ty = cur && playing ? -(cur.y - 0.5) * 1.4 : 0;
      w.group.position.x += (tx - w.group.position.x) * Math.min(1, dt * 8);
      w.group.position.y += (ty - w.group.position.y) * Math.min(1, dt * 8);
      w.group.rotation.y += dt * 0.35;
    }

    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);
    if (w) ctx.drawImage(w.s.render(), 0, 0, STAGE_W, STAGE_H);
    else {
      ctx.fillStyle = c.ink;
      ctx.textAlign = "center";
      ctx.font = "600 34px 'Caveat Variable', cursive";
      ctx.fillText(ready === "failed" ? "3D is not available in this browser" : "filling the globe…", STAGE_W / 2, STAGE_H / 2);
    }
    if (playing && energy.current < 0.5) {
      ctx.fillStyle = c.ink;
      ctx.textAlign = "center";
      ctx.font = "600 32px 'Caveat Variable', cursive";
      ctx.fillText(run.mode === "hand" ? "wave your hand around!" : "wiggle the mouse around!", STAGE_W / 2, 56);
    }
    if (cursor.current && run.mode === "hand") drawCursor(ctx, cursor.current, c, false);
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="globe"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "shake points", value: shown }]}
      caption={ready === "failed" ? "This browser can't draw 3D (WebGL is needed)." : "Slow drifting doesn't count. It has to be a proper shake."}
      canvasProps={{
        onPointerMove: (e) => {
          if (!pointerOk) return;
          const r = e.currentTarget.getBoundingClientRect();
          sample({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
        },
      }}
    />
  );
}
