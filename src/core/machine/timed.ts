import type { MachineTransition } from "./types.js";

/**
 * Timed transitions: `after: "24h"` on a transition means it fires once its source state has been
 * active that long. The kit keeps no clock. A timed transition is never automatic: the event that
 * fires it is its `event`, or `after <delay>` when it has none, and the host (or a simulator) sends
 * that event when the time is up. So `{ after: "24h" }` behaves exactly like the
 * `event: "after 24h"` documents have always written, and both views can say what it is.
 *
 *   machineTransitionEvent({ after: "24h" })                       "after 24h"
 *   machineTransitionEvent({ event: "EXPIRED", after: "24h" })     "EXPIRED"
 *   machineTransitionTrigger({ event: "EXPIRED", after: "24h" })   "EXPIRED after 24h"
 *   spokenMachineTransitionTrigger({ after: "1h" })                "after 1 hour"
 */

type Trigger = Pick<MachineTransition, "event" | "after">;

const UNITS = {
  ms: ["millisecond", 1],
  s: ["second", 1_000],
  m: ["minute", 60_000],
  h: ["hour", 3_600_000],
  d: ["day", 86_400_000],
  w: ["week", 604_800_000],
} as const;
const DELAY = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)$/;

/** The delay as written, trimmed; empty when the transition has none. */
const delayOf = (t: Trigger) => (typeof t.after === "string" ? t.after.trim() : "");

/** Whether a transition fires after a delay. */
export const isTimedMachineTransition = (t: Trigger): boolean => delayOf(t) !== "";

/** A delay such as "30s", "15m", "24h", "14d" or "2w" in milliseconds; `undefined` if it isn't one. */
export function machineDelayMs(delay: string): number | undefined {
  const match = DELAY.exec(delay.trim());
  if (!match) return undefined;
  return Number(match[1]) * UNITS[match[2] as keyof typeof UNITS][1];
}

/** A delay in words: "24h" → "24 hours", "1h" → "1 hour". Anything it can't read is said as written. */
export function spokenMachineDelay(delay: string): string {
  const written = delay.trim();
  const match = DELAY.exec(written);
  if (!match) return written;
  const [, amount, unit] = match;
  const word = UNITS[unit as keyof typeof UNITS][0];
  return `${amount} ${Number(amount) === 1 ? word : `${word}s`}`;
}

/**
 * The event that fires a transition: its `event`, else `after <delay>` for a timed one, else ""
 * (an automatic transition). The runtime matches on this, and a simulator sends it.
 */
export function machineTransitionEvent(t: Trigger): string {
  if (t.event) return t.event;
  const delay = delayOf(t);
  return delay ? `after ${delay}` : "";
}

function trigger(t: Trigger, say: (delay: string) => string): string {
  const delay = delayOf(t);
  if (!delay) return t.event ?? "";
  const after = `after ${say(delay)}`;
  return t.event && t.event !== `after ${delay}` ? `${t.event} after ${say(delay)}` : after;
}

/**
 * What a transition's label says before its guard: the event, "after 24h", or "EXPIRED after 24h"
 * when it has both. "" for an automatic transition (each view says that its own way).
 */
export const machineTransitionTrigger = (t: Trigger): string => trigger(t, (delay) => delay);

/** The same, for a screen reader: "after 24 hours", "EXPIRED after 24 hours". */
export const spokenMachineTransitionTrigger = (t: Trigger): string =>
  trigger(t, spokenMachineDelay);
