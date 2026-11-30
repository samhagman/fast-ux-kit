import * as React from "react";
import {
  Bot,
  CircleDot,
  CircleHelp,
  Clock,
  Inbox,
  Layers,
  Rss,
  Split,
  Terminal,
  User,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { MachineMeta, MachineMetaIcon } from "../core/index.js";
import { cn } from "../lib/utils.js";

/* ───────────────────────────── what a state does ───────────────────────────── */

const META_ICON: Record<MachineMetaIcon, LucideIcon> = {
  person: User,
  agent: Bot,
  command: Terminal,
  feed: Rss,
  decision: CircleHelp,
  effect: Zap,
  collect: Layers,
  event: Inbox,
  timer: Clock,
  branch: Split,
  end: CircleDot,
};

/**
 * The timer icon (`meta.icon: "timer"`). A timed transition draws it before its delay, on Machine
 * Graph's chip and Machine Tree's route, so a delay looks the same wherever the kit shows time.
 */
export const MachineTimerIcon: LucideIcon = META_ICON.timer;

/** A state's metadata in words: "Ask: a release manager answers". Shared by both views' accessible text. */
export const metaText = (meta: MachineMeta) => [meta.kind, meta.summary].filter(Boolean).join(": ");

const plain = (text: string): React.ReactNode => text;

/** The kind's icon and name, in the kind's tint (`--mt-meta`, set by the enclosing `data-mt-meta`). */
function MetaKind({
  meta,
  text,
}: {
  readonly meta: MachineMeta;
  readonly text: (text: string) => React.ReactNode;
}) {
  const Icon = meta.icon ? META_ICON[meta.icon] : undefined;
  return (
    <>
      {Icon && <Icon aria-hidden className="size-3 shrink-0 text-[color:var(--mt-meta)]" />}
      <b
        dir="auto"
        className="text-[10px] font-semibold tracking-[0.06em] whitespace-nowrap text-[color:var(--mt-meta)] uppercase"
      >
        {text(meta.kind)}
      </b>
    </>
  );
}

/**
 * The compact form, for a line that has room for one word beside a state's name (Machine Graph's
 * state list and peek bar): the kind's icon and name, nothing else.
 */
export function MachineMetaTag({
  meta,
  className,
}: {
  readonly meta: MachineMeta;
  readonly className?: string;
}) {
  return (
    <span
      data-mt-meta={meta.icon ?? ""}
      className={cn("inline-flex shrink-0 items-center gap-1 font-mono", className)}
    >
      <MetaKind meta={meta} text={plain} />
    </span>
  );
}

/**
 * A state's metadata, drawn the same way in Machine Tree and Machine Graph: the kind's icon and
 * name in the kind's tint (machine-meta.css), then who or what does the work, then the first
 * `details` lines of its set-up. Plain text inside the state's own box: nothing to tab to.
 */
export function MachineMetaBrief({
  meta,
  details: shown = 0,
  more,
  text = plain,
  className,
}: {
  readonly meta: MachineMeta;
  /** How many set-up lines to draw; the rest are counted. Defaults to none. */
  readonly details?: number;
  /** What to say about the lines not drawn: "+1 more in the panel". */
  readonly more?: (count: number) => string;
  /** Renders each piece of text (Machine Tree highlights its search query). Never injects HTML. */
  readonly text?: (text: string) => React.ReactNode;
  readonly className?: string;
}) {
  const details = meta.details ?? [];
  const hidden = details.length - shown;
  return (
    <div
      data-mt-meta={meta.icon ?? ""}
      className={cn(
        "border-hairline font-mono text-[10.5px] leading-4 text-muted-foreground",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-1.5">
        <MetaKind meta={meta} text={text} />
        {meta.summary && (
          <span dir="auto" className="text-[color:var(--sim-text,var(--foreground))]">
            {text(meta.summary)}
          </span>
        )}
      </div>
      {details.slice(0, shown).map((detail, index) => (
        <div key={index} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2">
          <span dir="auto" className="truncate">
            {text(detail.label)}
          </span>
          <span
            dir="auto"
            title={detail.value}
            className="truncate text-[color:var(--sim-text,var(--foreground))]"
          >
            {text(detail.value)}
          </span>
        </div>
      ))}
      {shown > 0 && hidden > 0 && more && <div>{more(hidden)}</div>}
    </div>
  );
}
