# Component coverage

The canonical inventory contains 103 families. Its source is
`src/components/catalog.json`, exposed as `componentManifest`. Leaf parts and
utility functions are listed separately from canonical families.

The catalog also lists 11 primitives from the shared shadcn layer, each with
`layer: "primitive"` and its own `components/ui/<file>` import path. They have
gallery fixtures like the families. `tests/component-manifest.test.ts` resolves
every entry's parts from its import path and checks that each `components/ui`
file is either listed or backed by a named family. `npm run test:consumer`
imports every entry from its import path in the packed package.
`tests/command-scroll.test.tsx` checks that typing in an inline `Command` leaves
the page's scroll position alone. `tests/command-groups.test.tsx` checks that a
group with no matching item hides with its heading, that a separator shows only
between items that still show (or with `alwaysRender`), and that `forceMount`
and `shouldFilter={false}` keep their groups. `tests/command-fuzzy.test.tsx`
checks fuzzy matching across text, value and keywords, best-first order within and
among groups, word starts beating letters inside a word, the arrow keys following
the ranked order, one separator between each pair of groups that show, the source
order coming back on clearing, and a `filter` prop's scores deciding instead.

## Executable coverage

| Suite                                         | Coverage                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/components-catalog.test.tsx`           | A real gallery fixture for every family, rendered semantics and applicable action flows                                                                                                                                                                                                                                                                                                 |
| `tests/components-*-polish.test.tsx`          | Per-family states and styling hooks, including where the `ToggleButtonGroup` and `SegmentGroup` highlights land, multiple-selection fades, hover and reduced motion                                                                                                                                                                                                                     |
| `tests/components-alert.test.tsx`             | Alert roles per tone and the role override, its slots and reachable action, the page size and heading title, stable server rendering and hydration, logical sides and token-only colors                                                                                                                                                                                                 |
| `tests/components-badge.test.tsx`             | `Badge`'s `tone` and `icon`: `data-tone` with any variant, a `data-tone` passed in winning, each tone's token on the border and icon keyed on the attribute, the hidden icon slot first (inside the child with `asChild`), no tone or icon unchanged, server markup and hydration, token colours and logical sides; the gallery's status tags are checked in the catalog test           |
| `tests/components-tree-badge.test.tsx`        | `Tree` and `NavigationTree` badges: end or start placement and a node's override, the badge in row and link names, `badgeLabel`, server markup; `badgeTone` as `data-tone`, none without it, colour only, each tone reading `Badge`'s token and accent, only the five tones styled, kept on a selected row; the gallery's toned badge is checked in the catalog test                    |
| `tests/components-text.test.tsx`              | `Heading` levels and sizes, `Text` and `Eyebrow` elements, sizes and tones, `DescriptionList` markup and layouts, stable server rendering and hydration, logical sides, token-only styles and the responsive rules                                                                                                                                                                      |
| `tests/components-frame-theme.test.tsx`       | `Frame` chrome and semantics, `ThemeScope` inputs and mappings (no token refers to itself, every token derived at `:root` restated), the selection colour, the kit boundary, server markup and token-only, logical styles                                                                                                                                                               |
| `npm run test:surfaces:browser`               | In Chromium on the built Studio: the `Frame` bar, its narrow width and RTL; custom markup with and without `data-kit-boundary` in an article; `ThemeScope` colours, faces, radius and selection, and `var()` inputs that name the token they feed                                                                                                                                       |
| `tests/components-layout.test.tsx`            | The shared gap scale across Stack, Row, Grid and Split, the `as` element and list role, Grid and Split markup and rules, Panel padding, edge and tone, stable server rendering and hydration, logical sides and token-only colors                                                                                                                                                       |
| `npm run test:layout:browser`                 | In Chrome: each gap step in px in all four layouts, Grid columns and Split stacking by their own width, Split in right-to-left text and with the side last, a flush Panel around a Table                                                                                                                                                                                                |
| `tests/components-app-shell.test.tsx`         | `AppShell` landmarks and the `as` element, the collapsed state from its own measured width, the menu button and the drawer (labels, the link that closes it, the close button, widening, controlled `open`, the right-to-left side), server markup and hydration, and its rules: `cqi` thresholds, no viewport query, tokens and logical sides                                          |
| `npm run test:app-shell:browser`              | In Chromium on the built Studio: the sidebar beside the content in a wide box and gone in a narrow one, by the shell's own width; the drawer opening, closing on Escape and on a link, with focus back on the menu button; the right-to-left side; no sideways scroll at 390px                                                                                                          |
| `tests/components-table-virtualized.test.tsx` | A virtualized `Table` of 10,000 rows: the mounted window, `aria-rowcount` and `aria-rowindex`, the spacer rows, Home, End and paging to rows that were not mounted, the focused row kept mounted, select all in one report, sorting, loading and empty; a plain `Table` and a `ListBox` unchanged                                                                                       |
| `tests/components-table-selection.test.tsx`   | `Table`'s `selectionColumn`: a named checkbox per row, select all checked, mixed and clear, disabled rows skipped, controlled and uncontrolled, Space on the focused row, a tap on the cell, single selection, `rowLabel`, 10,000 virtualized rows in one change, loading and empty rows spanning the column                                                                            |
| `npm run test:table:browser`                  | In Chromium on the built Studio, at 1280 and 375px: 10,000 rows mount a window at the start, middle and end, the header sticks, columns keep their widths, keys keep focus in view below the header, and select all, sorting and scrolling stay within time budgets; with a checkbox column, a tap on the cell ticks a row, the header shows a dash, then selects and clears all 10,000 |
| `tests/form-required.test.tsx`                | A required `Field`, `TextArea`, `NumberField` and `PasswordInput` left empty in a `Form`: the submit is blocked, the error shows, names the field ("an" and acronyms included) or uses `requiredMessage`, marks the control invalid and describes it, takes focus, and clears on typing; an `error` passed in wins                                                                      |
| `tests/components-command-line.test.tsx`      | `CommandLine` and the copyable `CodeBlock`: what is copied (no prompt, no line numbers), the announcement, accessible names, the overflow track and server markup                                                                                                                                                                                                                       |
| `tests/color-date-components.test.tsx`        | Color immutability and alpha, controlled edits, invalid input, keyboard channels, date bounds, leap days, time zones, read-only values and unfinished ranges                                                                                                                                                                                                                            |
| `studio/tests/`                               | Outliner commands, editing, focus, clipboard, date handling, search, workspace behavior and machine tools                                                                                                                                                                                                                                                                               |
| `npm run test:consumer`                       | Packed ESM entries, declarations, independent installation, rendering, hydration, styles and dependency boundaries                                                                                                                                                                                                                                                                      |

The same per-family fixtures power the Studio gallery and the catalog tests.
Interactive examples exercise changes such as menu selection, file choice,
opening overlays, entering tokens, changing dates and adjusting controls.
Display families verify their rendered structure and accessible identity.

## Browser acceptance

The final release snapshot also needs a browser review of the gallery and the
three tools. Check these behaviors at desktop and narrow mobile widths.

- Keyboard entry, roving focus, visible focus and return from dismissed overlays.
- Pointer and touch interaction, distinct size variants (`xs` to `xl`) and responsive overflow.
- Light and dark themes, RTL layout, reduced motion and forced colors.
- Canvas drawing, cropping, downloads and native clipboard behavior.
- Long content, empty state, disabled controls, errors and controlled updates.
- Stable hydration and readable content before client interactions begin.

DOM tests use browser API fixtures where needed. They cover event and state
contracts. Browser layout, mobile input methods and assistive-technology behavior
require their own observations.

## Release evidence

Run the full local checks against one final source snapshot. Record command
results and browser observations in the release PR. Partial or earlier test runs
remain development evidence until that aggregate pass completes.
