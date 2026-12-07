"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Landmark } from "@/lib/play/logic";

export type TrackerStatus = "idle" | "starting" | "running" | "denied" | "error";
export type FrameHandler = (landmarks: Landmark[] | null, frame: { w: number; h: number }) => void;

interface HandsLike {
  setOptions(o: Record<string, unknown>): void;
  onResults(cb: (r: { multiHandLandmarks?: Landmark[][] }) => void): void;
  send(i: { image: HTMLVideoElement }): Promise<void>;
  close(): Promise<void>;
}

/**
 * Opens the webcam and runs MediaPipe Hands on it. Everything happens inside the browser:
 * the video is never uploaded, and the MediaPipe files are served from this app (public/mediapipe).
 */
export function useHandTracker(onFrame: FrameHandler) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handsRef = useRef<HandsLike | null>(null);
  const runningRef = useRef(false);
  const frameRef = useRef<FrameHandler>(onFrame);
  const [status, setStatus] = useState<TrackerStatus>("idle");

  useEffect(() => {
    frameRef.current = onFrame;
  }, [onFrame]);

  const stop = useCallback(() => {
    runningRef.current = false;
    const hands = handsRef.current;
    handsRef.current = null;
    hands?.close().catch(() => undefined);
    const video = videoRef.current;
    const stream = video?.srcObject as MediaStream | null | undefined;
    stream?.getTracks().forEach((t) => t.stop());
    if (video) video.srcObject = null;
    setStatus("idle");
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (runningRef.current) return true;
    setStatus("starting");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no-camera-api");
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      video.srcObject = stream;
      await video.play();

      const { Hands } = await import("@mediapipe/hands");
      const hands = new Hands({ locateFile: (file: string) => `/mediapipe/${file}` }) as unknown as HandsLike;
      hands.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
      hands.onResults((r) => {
        frameRef.current(r.multiHandLandmarks?.[0] ?? null, { w: video.videoWidth || 640, h: video.videoHeight || 480 });
      });
      handsRef.current = hands;
      runningRef.current = true;
      setStatus("running");

      const loop = async () => {
        if (!runningRef.current) return;
        if (video.readyState >= 2) {
          try {
            await hands.send({ image: video });
          } catch {
            // a dropped frame is fine
          }
        }
        if (runningRef.current) requestAnimationFrame(() => void loop());
      };
      void loop();
      return true;
    } catch (err) {
      const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
      stop();
      setStatus(denied ? "denied" : "error");
      return false;
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { tracker: { status, start, stop }, videoRef };
}
