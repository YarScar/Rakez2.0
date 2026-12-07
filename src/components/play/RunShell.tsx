"use client";

import Link from "next/link";
import { useEffect, type ReactNode, type RefObject } from "react";
import { Mascot } from "@/components/Mascot";
import { ACTIVITIES, type ActivityKey } from "@/lib/domain/play";
import { STAGE_H, STAGE_W } from "./draw";
import type { TrackerStatus } from "./useHandTracker";
import type { useRun } from "./useRun";

type Run = ReturnType<typeof useRun>["run"];

interface Props {
  activity: ActivityKey;
  run: Run;
  tracker: { status: TrackerStatus; start: () => Promise<boolean>; stop: () => void };
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  chips: { label: string; value: ReactNode }[];
  /** Pointer handlers go straight on the canvas. */
  canvasProps?: React.CanvasHTMLAttributes<HTMLCanvasElement>;
  caption?: ReactNode;
  children?: ReactNode;
}

const TRACKER_MESSAGES: Partial<Record<TrackerStatus, string>> = {
  denied: "The camera was blocked, so no worries: mouse and touch work too. (You can allow the camera in your browser's address bar.)",
  error: "Couldn't start the camera here. Mouse and touch work too!",
};

export function RunShell({ activity, run, tracker, videoRef, canvasRef, chips, canvasProps, caption, children }: Props) {
  const info = ACTIVITIES[activity];
  const playing = run.phase === "playing";

  // Turn the camera off as soon as the run is over.
  const { stop } = tracker;
  useEffect(() => {
    if (run.phase === "done" || run.phase === "saving") stop();
  }, [run.phase, stop]);

  async function startHand() {
    const ok = await tracker.start();
    if (ok) run.begin("hand");
  }

  return (
    <div className="play-wrap">
      <div className="stage-card">
        <div className="stage-frame">
          {/* the video is only a source for tracking; we paint a faint mirrored copy on the canvas */}
          <video ref={videoRef} playsInline muted className="stage-video" />
          <canvas ref={canvasRef} width={STAGE_W} height={STAGE_H} className="stage-canvas" aria-label={`${info.title} play area`} data-playing={playing} {...canvasProps} />
          {run.phase === "ready" && (
            <div className="stage-cover">
              <Mascot mood="happy" className="cover-cat" />
              <p className="hand cover-line">{info.blurb}</p>
              <div className="row" style={{ justifyContent: "center" }}>
                <button type="button" className="btn pink" onClick={startHand} disabled={tracker.status === "starting"}>
                  {tracker.status === "starting" ? "Waking the camera…" : "Play with my hand"}
                </button>
                <button type="button" className="btn" onClick={() => run.begin("pointer")}>
                  Play with mouse / touch
                </button>
              </div>
              {TRACKER_MESSAGES[tracker.status] && <p className="tiny cover-note">{TRACKER_MESSAGES[tracker.status]}</p>}
              <p className="tiny cover-note">Your camera stays in this browser tab. Nothing is recorded or uploaded.</p>
            </div>
          )}
          {run.phase === "saving" && (
            <div className="stage-cover">
              <Mascot mood="focus" className="cover-cat" />
              <p className="hand cover-line">counting your points…</p>
            </div>
          )}
        </div>
        <div className="stage-bar">
          <div className="chips">
            <span className="chip"><i>time</i><b className="num">{run.timeLeft}s</b></span>
            {chips.map((c) => (
              <span className="chip" key={c.label}><i>{c.label}</i><b className="num">{c.value}</b></span>
            ))}
          </div>
          <div className="row">
            {playing && (
              <button type="button" className="btn sm mint" onClick={() => void run.finish()}>
                I&apos;m done
              </button>
            )}
            <Link href="/play" className="btn sm ghost">Back</Link>
          </div>
        </div>
        {caption && <p className="hand stage-caption">{caption}</p>}
      </div>

      <aside className="stack">
        <section className="card" data-tone="butter">
          <h2>How it works</h2>
          <p style={{ marginBottom: 6 }}><b>Hand:</b> {info.handHint}</p>
          <p style={{ marginBottom: 0 }}><b>Mouse / touch:</b> {info.pointerHint}</p>
        </section>
        {children}
      </aside>

      {run.phase === "done" && <ResultModal run={run} onAgain={run.reset} />}
    </div>
  );
}

function ResultModal({ run, onAgain }: { run: Run; onAgain: () => void }) {
  const { result, error } = run;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onAgain();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAgain]);

  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Your result">
      <div className="modal-card pop">
        {error ? (
          <>
            <Mascot mood="sleepy" className="cover-cat" />
            <h2>That didn&apos;t save</h2>
            <p>{error}</p>
          </>
        ) : result ? (
          <>
            <p className="hand" style={{ fontSize: "1.6rem", margin: 0 }}>{result.cheer}</p>
            <h2>
              {result.points > 0 ? `+${result.points} point${result.points === 1 ? "" : "s"}` : "No points this round"}
            </h2>
            {result.reward ? (
              <figure className="polaroid reward">
                {result.reward.isNew && <span className="new-badge">new!</span>}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={result.reward.src} alt={result.reward.title} />
                <figcaption className="hand">{result.reward.title}</figcaption>
              </figure>
            ) : (
              <Mascot mood="sleepy" className="cover-cat" />
            )}
          </>
        ) : null}
        <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
          <button type="button" className="btn pink" onClick={onAgain} autoFocus>Play again</button>
          <Link href="/play/album" className="btn">Cat album</Link>
          <Link href="/play" className="btn ghost">Done</Link>
        </div>
      </div>
    </div>
  );
}
