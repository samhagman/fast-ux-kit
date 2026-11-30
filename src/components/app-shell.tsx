"use client";

import * as React from "react";
import { MenuIcon, XIcon } from "lucide-react";
import { IconButton, type LayoutElement, type LayoutLength } from "./basic.js";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "./ui/drawer.js";
import { useResolvedDirection } from "../lib/direction.js";
import { mergeRefs } from "../lib/merge-refs.js";
import { cn } from "../lib/utils.js";

interface AppShellContextValue {
  /** `undefined` until the shell has measured itself: server markup, or a shell with no box. */
  collapsed: boolean | undefined;
  open: boolean;
  setOpen: (open: boolean) => void;
  menuButton: React.RefObject<HTMLButtonElement | null>;
  drawerSide: "left" | "right";
  navLabel: string;
  menuLabel: string;
  closeLabel: string;
}
const AppShellContext = React.createContext<AppShellContextValue | null>(null);
function useAppShell(part: string) {
  const shell = React.useContext(AppShellContext);
  if (!shell) throw new Error(`${part} must be inside AppShell`);
  return shell;
}

const cssLength = (value: LayoutLength | undefined) =>
  typeof value === "number" ? `${value}px` : value;

export interface AppShellProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The sidebar's width. Default `15rem`. */
  sidebarWidth?: LayoutLength;
  /**
   * Below this width of the shell itself, the sidebar leaves the page and a menu button in the
   * header opens it in a drawer. Default `48rem`.
   */
  collapseBelow?: LayoutLength;
  /** Names the drawer that holds the sidebar. Default "Navigation". */
  navLabel?: string;
  /** Names the header's menu button. Default "Open navigation". */
  menuLabel?: string;
  /** Names the drawer's close button. Default "Close navigation". */
  closeLabel?: string;
  /** Whether the drawer is open. Controlled; echo `onOpenChange` back. */
  open?: boolean;
  /** Whether the drawer starts open, once the shell is collapsed. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  ref?: React.Ref<HTMLDivElement>;
}

function AppShellRoot({
  sidebarWidth,
  collapseBelow,
  navLabel = "Navigation",
  menuLabel = "Open navigation",
  closeLabel = "Close navigation",
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  className,
  style,
  children,
  ref,
  ...props
}: AppShellProps) {
  const root = React.useRef<HTMLDivElement | null>(null);
  const probe = React.useRef<HTMLSpanElement | null>(null);
  const menuButton = React.useRef<HTMLButtonElement | null>(null);
  const [collapsed, setCollapsed] = React.useState<boolean>();
  const [ownOpen, setOwnOpen] = React.useState(defaultOpen);
  const open = controlledOpen ?? ownOpen;
  const direction = useResolvedDirection(root);

  const changed = React.useRef(onOpenChange);
  changed.current = onOpenChange;
  const controlled = controlledOpen !== undefined;
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!controlled) setOwnOpen(next);
      changed.current?.(next);
    },
    [controlled],
  );

  // The stylesheet sizes the probe from the shell's own width: 1px at or above collapseBelow,
  // nothing below it. Reading it keeps any CSS length as the threshold, with no unit maths here.
  React.useLayoutEffect(() => {
    const shell = root.current;
    const mark = probe.current;
    if (!shell || !mark) return;
    const read = () => {
      const width = shell.getBoundingClientRect().width;
      setCollapsed(width > 0 ? mark.getBoundingClientRect().width < 0.5 : undefined);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(shell);
    observer.observe(mark);
    return () => observer.disconnect();
  }, [sidebarWidth, collapseBelow]);

  // A drawer left open has no place in the wide layout, where the sidebar is back in the page.
  React.useEffect(() => {
    if (collapsed === false && open) setOpen(false);
  }, [collapsed, open, setOpen]);

  const context = React.useMemo<AppShellContextValue>(
    () => ({
      collapsed,
      open: collapsed === true && open,
      setOpen,
      menuButton,
      drawerSide: direction === "rtl" ? "right" : "left",
      navLabel,
      menuLabel,
      closeLabel,
    }),
    [collapsed, open, setOpen, direction, navLabel, menuLabel, closeLabel],
  );
  return (
    <AppShellContext.Provider value={context}>
      <div
        {...props}
        ref={mergeRefs(root, ref)}
        className={cn("fux-app-shell", className)}
        data-collapsed={collapsed}
        style={
          {
            ...style,
            "--fux-app-shell-sidebar": cssLength(sidebarWidth),
            "--fux-app-shell-collapse-below": cssLength(collapseBelow),
          } as React.CSSProperties
        }
      >
        <span ref={probe} aria-hidden="true" className="fux-app-shell-probe" />
        {children}
      </div>
    </AppShellContext.Provider>
  );
}

export interface AppShellPartProps extends React.HTMLAttributes<HTMLElement> {
  ref?: React.Ref<HTMLElement>;
}
export interface AppShellSidebarProps extends AppShellPartProps {
  /** The element to render. Defaults to `aside`. */
  as?: LayoutElement;
}

/**
 * The workspace switcher and navigation. In a wide shell it is a column at the inline start; in
 * a collapsed shell it is the content of a drawer the header's menu button opens, and is not in
 * the page while that drawer is closed.
 */
function AppShellSidebar({
  as = "aside",
  className,
  onClick,
  children,
  ...props
}: AppShellSidebarProps) {
  const shell = useAppShell("AppShell.Sidebar");
  if (!shell.collapsed)
    return React.createElement(
      as,
      { ...props, onClick, className: cn("fux-app-shell-sidebar", className) },
      children,
    );
  return (
    <Drawer
      open={shell.open}
      onOpenChange={(open) => shell.setOpen(open)}
      direction={shell.drawerSide}
    >
      <DrawerContent
        className="fux-app-shell-drawer"
        onCloseAutoFocus={(event) => {
          // The drawer has no trigger of its own: the header's menu button opened it.
          if (!shell.menuButton.current) return;
          event.preventDefault();
          shell.menuButton.current.focus();
        }}
      >
        <div className="fux-app-shell-drawer-bar">
          <DrawerTitle className="sr-only">{shell.navLabel}</DrawerTitle>
          <DrawerClose render={<IconButton label={shell.closeLabel} />}>
            <XIcon />
          </DrawerClose>
        </div>
        {React.createElement(
          as,
          {
            ...props,
            "data-drawer": "",
            className: cn("fux-app-shell-sidebar", className),
            onClick: (event: React.MouseEvent<HTMLElement>) => {
              onClick?.(event);
              // Following a link is the end of a visit to the drawer.
              if (!event.defaultPrevented && (event.target as Element).closest?.("a[href]"))
                shell.setOpen(false);
            },
          },
          children,
        )}
      </DrawerContent>
    </Drawer>
  );
}

/**
 * The bar above the content: a title or search, and the account menu. In a collapsed shell its
 * first item is the menu button that opens the sidebar.
 */
function AppShellHeader({ className, children, ...props }: AppShellPartProps) {
  const shell = useAppShell("AppShell.Header");
  return (
    <header
      {...(props as React.HTMLAttributes<HTMLElement>)}
      ref={props.ref}
      className={cn("fux-app-shell-header", className)}
    >
      <span className="fux-app-shell-menu" hidden={shell.collapsed === false}>
        <IconButton
          ref={shell.menuButton}
          label={shell.menuLabel}
          aria-haspopup="dialog"
          aria-expanded={shell.open}
          onClick={() => shell.setOpen(true)}
        >
          <MenuIcon />
        </IconButton>
      </span>
      {children}
    </header>
  );
}

export interface AppShellMainProps extends AppShellPartProps {
  /** The element to render. Defaults to `main`; a mock-up inside a page passes `div`. */
  as?: LayoutElement;
}

/** The page's content. It scrolls on its own, under the header. */
function AppShellMain({ as = "main", className, ...props }: AppShellMainProps) {
  useAppShell("AppShell.Main");
  return React.createElement(as, { ...props, className: cn("fux-app-shell-main", className) });
}

/**
 * An application frame: a sidebar beside a header over the content. It fills its parent's
 * height, and below `collapseBelow` of its own width the sidebar moves into a drawer.
 */
export const AppShell = /* @__PURE__ */ Object.assign(AppShellRoot, {
  Sidebar: AppShellSidebar,
  Header: AppShellHeader,
  Main: AppShellMain,
});
