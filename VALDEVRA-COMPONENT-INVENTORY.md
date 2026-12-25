# Valdevra.js (`VWF`) — Component Inventory

**Last synchronized:** `2026-12-25` (`ADR-250`) — See also [VALDEVRA-COMPONENT-STATUS.md](./VALDEVRA-COMPONENT-STATUS.md) and [VALDEVRA-PRO-COMPONENT-TREE.md](./VALDEVRA-PRO-COMPONENT-TREE.md).  
**Total verified native UI components:** **67** (`21` core accessible components in `src/valdevra/viewComponents.ts` + `46` pro components in `src/valdevra/viewProComponents.ts`).  
**Exports:**
- `@valdevra/core/view` exports `view.ts`, `viewInterop.ts`, and all **21** components from `src/valdevra/viewComponents.ts`.
- `@valdevra/core/ui` exports all **67** components (`src/valdevra/viewComponents.ts` + `src/valdevra/viewProComponents.ts`).

Zero external UI framework dependencies; zero React or `node:*` imports.

## Core Components (`src/valdevra/viewComponents.ts` — 21)

Exported from both `@valdevra/core/view` and `@valdevra/core/ui`.

| # | Export | Kind | Source Line |
| ---: | --- | --- | ---: |
| 1 | `VisuallyHidden` | `defineComponent` | 86 |
| 2 | `LiveRegion` | `defineComponent` | 111 |
| 3 | `VirtualList` | generic function | 156 |
| 4 | `Tabs` | `defineComponent` | 328 |
| 5 | `Accordion` | `defineComponent` | 499 |
| 6 | `Dialog` | `defineComponent` | 605 |
| 7 | `ToastRegion` | `defineComponent` | 908 |
| 8 | `Switch` | `defineComponent` | 986 |
| 9 | `ProgressBar` | `defineComponent` | 1067 |
| 10 | `Breadcrumb` | `defineComponent` | 1146 |
| 11 | `Pagination` | `defineComponent` | 1255 |
| 12 | `DataTable` | generic function | 1366 |
| 13 | `DropdownMenu` | `defineComponent` | 1524 |
| 14 | `Alert` | `defineComponent` | 1699 |
| 15 | `Skeleton` | `defineComponent` | 1756 |
| 16 | `Tooltip` | `defineComponent` | 1800 |
| 17 | `Drawer` | `defineComponent` | 1875 |
| 18 | `Combobox` | `defineComponent` | 1931 |
| 19 | `Checkbox` | `defineComponent` | 2123 |
| 20 | `RadioGroup` | `defineComponent` | 2212 |
| 21 | `Select` | `defineComponent` | 2304 |

## Pro Components (`src/valdevra/viewProComponents.ts` — 46)

Exported from `@valdevra/core/ui`.

| # | Export | Kind | Source Line |
| ---: | --- | --- | ---: |
| 22 | `Badge` | `defineComponent` | 73 |
| 23 | `Card` | `defineComponent` | 110 |
| 24 | `Avatar` | `defineComponent` | 172 |
| 25 | `Textarea` | `defineComponent` | 250 |
| 26 | `Slider` | `defineComponent` | 394 |
| 27 | `Popover` | `defineComponent` | 486 |
| 28 | `Separator` | `defineComponent` | 593 |
| 29 | `Collapsible` | `defineComponent` | 628 |
| 30 | `NumberInput` | `defineComponent` | 714 |
| 31 | `TagInput` | `defineComponent` | 841 |
| 32 | `Stepper` | `defineComponent` | 975 |
| 33 | `EmptyState` | `defineComponent` | 1066 |
| 34 | `CopyButton` | `defineComponent` | 1113 |
| 35 | `Rating` | `defineComponent` | 1235 |
| 36 | `CommandList` | `defineComponent` | 1381 |
| 37 | `SplitPane` | `defineComponent` | 1552 |
| 38 | `SegmentedControl` | `defineComponent` | 1709 |
| 39 | `StatCard` | `defineComponent` | 1849 |
| 40 | `Timeline` | `defineComponent` | 1926 |
| 41 | `FileDropzone` | `defineComponent` | 2070 |
| 42 | `PasswordInput` | `defineComponent` | 2260 |
| 43 | `Kbd` | `defineComponent` | 2374 |
| 44 | `Banner` | `defineComponent` | 2426 |
| 45 | `AvatarGroup` | `defineComponent` | 2510 |
| 46 | `CodeBlock` | `defineComponent` | 2575 |
| 47 | `TreeView` | `defineComponent` | 2710 |
| 48 | `DescriptionList` | `defineComponent` | 2894 |
| 49 | `FilterChips` | `defineComponent` | 2954 |
| 50 | `ColorSwatchPicker` | `defineComponent` | 3057 |
| 51 | `MeterBar` | `defineComponent` | 3182 |
| 52 | `PinInput` | `defineComponent` | 3260 |
| 53 | `Sparkline` | `defineComponent` | 3450 |
| 54 | `InlineAlert` | `defineComponent` | 3523 |
| 55 | `ToggleButton` | `defineComponent` | 3580 |
| 56 | `SearchField` | `defineComponent` | 3644 |
| 57 | `KeyValueEditor` | `defineComponent` | 3783 |
| 58 | `ProgressRing` | `defineComponent` | 3946 |
| 59 | `MultiSelect` | `defineComponent` | 4077 |
| 60 | `Checklist` | `defineComponent` | 4306 |
| 61 | `StatusDot` | `defineComponent` | 4419 |
| 62 | `JsonViewer` | `defineComponent` | 4526 |
| 63 | `SkipLink` | `defineComponent` | 4595 |
| 64 | `Spinner` | `defineComponent` | 4628 |
| 65 | `TimeAgo` | `defineComponent` | 4736 |
| 66 | `ScrollArea` | `defineComponent` | 4774 |
| 67 | `ConfirmDialog` | `defineComponent` | 4831 |

## Verification Note

Component exports and line numbers were derived directly from `src/valdevra/viewComponents.ts`, `src/valdevra/viewProComponents.ts`, `packages/core/src/view.ts`, and `packages/core/src/ui.ts`. Manual screen-reader/assistive-technology verification across all interactive components remains tracked as `PARTIAL` in [VALDEVRA-GAP-ANALYSIS.md](./VALDEVRA-GAP-ANALYSIS.md).
