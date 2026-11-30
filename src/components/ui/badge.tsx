import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/utils.js";
import type { AlertTone } from "./alert.js";
import { Slot, childElement } from "./compat.js";

/** A status colour: Alert's four tones, plus `neutral` for one that is neither good nor bad. */
export type BadgeTone = "neutral" | AlertTone;

/**
 * Tones key on the `data-tone` attribute, not the prop, so the attribute in the page decides: a
 * `data-tone` a theme defines for itself matches none of them and keeps the theme's look.
 * `--fux-badge-tone` carries the tone's token; the border and the icon take it pulled toward the
 * foreground (`--fux-badge-accent`), as Alert's accent does, so they stay readable in light and
 * dark themes.
 */
const badgeTones =
  "[--fux-badge-accent:color-mix(in_oklab,var(--fux-badge-tone)_65%,var(--foreground))] data-[tone=neutral]:[--fux-badge-tone:var(--muted-foreground)] data-[tone=info]:[--fux-badge-tone:var(--signal)] data-[tone=success]:[--fux-badge-tone:var(--success)] data-[tone=warning]:[--fux-badge-tone:var(--warning)] data-[tone=error]:[--fux-badge-tone:var(--destructive)] data-[tone=neutral]:border-[color:var(--fux-badge-accent)] data-[tone=info]:border-[color:var(--fux-badge-accent)] data-[tone=success]:border-[color:var(--fux-badge-accent)] data-[tone=warning]:border-[color:var(--fux-badge-accent)] data-[tone=error]:border-[color:var(--fux-badge-accent)]";

const badgeVariants = cva(
  [
    "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/15 dark:aria-invalid:ring-destructive/25 [&>svg]:pointer-events-none [&>svg]:size-3!",
    badgeTones,
  ],
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/15 dark:bg-destructive/20 dark:focus-visible:ring-destructive/25 [a]:hover:bg-destructive/20",
        outline: "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost: "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

type BadgeProps = React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    asChild?: boolean;
    /**
     * A status colour for the border and the icon, set as `data-tone`. An `outline` badge with a
     * tone reads as a status tag. Without it the badge looks as it always has. A `data-tone`
     * passed as an attribute wins, so a theme can add tones of its own.
     */
    tone?: BadgeTone;
    /**
     * A glyph before the text, in an `aria-hidden` slot (`data-slot="badge-icon"`) the size of a
     * badge's svg and coloured by the tone. It is decoration: the text says the status. With
     * `asChild` it goes first inside the child element.
     */
    icon?: React.ReactNode;
  };

function Badge({
  className,
  variant = "default",
  asChild = false,
  tone,
  icon,
  children,
  ...props
}: BadgeProps) {
  const iconSlot =
    icon == null || icon === false ? null : (
      <span
        data-slot="badge-icon"
        aria-hidden="true"
        className="inline-flex shrink-0 items-center text-[color:var(--fux-badge-accent,currentColor)] [&>svg]:pointer-events-none [&>svg]:size-3!"
      >
        {icon}
      </span>
    );
  let content: React.ReactNode = (
    <>
      {iconSlot}
      {children}
    </>
  );
  if (asChild) {
    const child = childElement(children) as React.ReactElement<{ children?: React.ReactNode }>;
    content = iconSlot
      ? React.cloneElement(child, undefined, iconSlot, child.props.children)
      : child;
  }
  const Comp = asChild ? Slot : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      data-tone={tone}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    >
      {content}
    </Comp>
  );
}

export { Badge, badgeVariants };
