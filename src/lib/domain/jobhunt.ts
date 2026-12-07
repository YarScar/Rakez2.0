import { addDays, daysBetween } from "./dates";

export const STAGES = ["saved", "applied", "screen", "interview", "offer", "rejected", "withdrawn"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  saved: "Saved",
  applied: "Applied",
  screen: "Phone screen",
  interview: "Interview",
  offer: "Offer",
  rejected: "Closed – no",
  withdrawn: "Withdrawn",
};

export const ACTIVE_STAGES: Stage[] = ["saved", "applied", "screen", "interview", "offer"];

export function isStage(s: string): s is Stage {
  return (STAGES as readonly string[]).includes(s);
}

export const FOLLOW_UP_DAYS = 7;

/** Suggested follow-up date when an application moves to a stage. Null = no follow-up needed. */
export function suggestedFollowUp(stage: Stage, onDate: string): string | null {
  switch (stage) {
    case "applied":
      return addDays(onDate, FOLLOW_UP_DAYS);
    case "screen":
    case "interview":
      return addDays(onDate, 3); // thank-you note / check-in
    default:
      return null;
  }
}

export interface FollowUpCandidate {
  id: number;
  stage: Stage;
  followUpOn: string | null;
}

export function isFollowUpDue(c: FollowUpCandidate, today: string): boolean {
  if (!c.followUpOn) return false;
  if (!ACTIVE_STAGES.includes(c.stage) || c.stage === "saved") return false;
  return c.followUpOn <= today;
}

export function followUpUrgency(followUpOn: string, today: string): "overdue" | "today" | "soon" | "later" {
  const d = daysBetween(today, followUpOn);
  if (d < 0) return "overdue";
  if (d === 0) return "today";
  if (d <= 3) return "soon";
  return "later";
}

export interface WeeklyJobHuntStats {
  applicationsSent: number;
  goal: number;
  hoursLogged: number;
  hoursGoal: number;
  networkingEvents: number;
}

export function goalProgress(done: number, goal: number): number {
  if (goal <= 0) return 1;
  return Math.min(1, done / goal);
}
