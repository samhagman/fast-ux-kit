import * as React from "react";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/utils.js";
import { childElement, type AsChildProps } from "./compat.js";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 data-disabled:opacity-50 data-loading:cursor-progress data-loading:active:not-aria-[haspopup]:translate-none aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/15 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/25 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary/80 data-loading:hover:bg-primary",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50 data-loading:hover:bg-background data-loading:hover:text-inherit dark:data-loading:hover:bg-input/30",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground data-loading:hover:bg-secondary",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50 data-loading:hover:bg-transparent data-loading:hover:text-inherit dark:data-loading:hover:bg-transparent",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/15 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/25 data-loading:hover:bg-destructive/10 dark:data-loading:hover:bg-destructive/20 data-loading:data-disabled:opacity-75",
        link: "text-primary underline-offset-4 hover:underline data-loading:hover:no-underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        xl: "h-11 gap-2 rounded-xl px-4 text-base has-data-[icon=inline-end]:pe-3 has-data-[icon=inline-start]:ps-3 [&_svg:not([class*='size-'])]:size-5",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
        "icon-xl": "size-11 rounded-xl [&_svg:not([class*='size-'])]:size-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/** Props for `loading`: a busy, disabled button that keeps its focus, its label and its width. */
export interface ButtonLoadingProps {
  /**
   * Shows the button is working. It is disabled but stays focusable (Base UI's
   * `focusableWhenDisabled`), carries `aria-busy` and `data-loading`, takes the theme's
   * disabled look with the progress pointer, and draws Rail: a hairline under the label in
   * the button's text colour. The label, its place and the button's width never change.
   * Announcing what is happening stays the page's job, in a polite live region.
   */
  loading?: boolean;
}

function Button({
  className,
  variant = "default",
  size = "default",
  asChild,
  loading,
  disabled,
  focusableWhenDisabled,
  children,
  ...props
}: Omit<ButtonPrimitive.Props, "onFocus"> & {
  onFocus?: React.FocusEventHandler<HTMLButtonElement>;
} & AsChildProps &
  ButtonLoadingProps &
  VariantProps<typeof buttonVariants>) {
  const child = asChild ? childElement(children) : undefined;
  // A button that takes `loading` (true or false) keeps one label box, so the label is never
  // remounted when a load starts or ends. Without the prop, the markup is unchanged.
  const content =
    loading === undefined ? (
      asChild ? undefined : (
        children
      )
    ) : (
      <span
        data-slot="button-label"
        className="relative inline-flex min-w-0 items-center justify-center gap-[inherit]"
      >
        {asChild ? (child?.props as { children?: React.ReactNode }).children : children}
        {loading ? <span aria-hidden="true" data-slot="button-loading-rail" /> : null}
      </span>
    );
  return (
    <ButtonPrimitive
      data-slot="button"
      data-size={size}
      data-variant={variant}
      data-loading={loading ? "" : undefined}
      aria-busy={loading ? true : undefined}
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={loading || disabled}
      focusableWhenDisabled={loading || focusableWhenDisabled}
      {...props}
      render={
        // asChild: the child is the button. With `loading`, its own content moves into the label box.
        child && loading !== undefined
          ? React.cloneElement(child, undefined, content)
          : (child ?? props.render)
      }
    >
      {asChild ? undefined : content}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
