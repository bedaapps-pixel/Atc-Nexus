# Design System

Colours follow the company website: white, near-black and green. A screen is light everywhere or dark everywhere. Green marks the brand and the current place; the other colours only ever carry a status.

| Token | Light | Dark |
|---|---|---|
| Brand green, selected menu entry | `#1a8150` | `#1a8150` |
| Links and selected rows | `#167347` | `#5cc78f` |
| Main button | `#151a18` | `#e8ecea` |
| Background | `#f5f7f6` | `#0e1110` |
| Surface | `#ffffff` | `#151918` |
| Text | `#161b19` | `#e8ecea` |
| Secondary text | `#5b6662` | `#9ba6a1` |
| Border | `#e2e7e4` | `#29302d` |
| Success / Ready now | `#047857` | `#34d399` |
| Covered by incoming | `#1f5bdd` | `#60a5fa` |
| Warning / Late material | `#a84d08` | `#fbbf24` |
| Danger / Uncovered shortage | `#cb2020` | `#f98080` |
| Data issue | `#6d32d6` | `#b197fc` |
| No material lines, QC hold | `#64706b` | `#94a09b` |
| Readiness fills in charts: ready / covered / late / uncovered / data issue | `#059669` / `#2563eb` / `#d98a00` / `#c81e1e` / `#7c3aed` | `#10a070` / `#3b82f6` / `#cf9010` / `#d94141` / `#9b7bf5` |
| Chart: confirmed / conditional incoming / demand | `#2563eb` / `#b45309` / `#0d9488` | `#3b82f6` / `#d97706` / `#0d9488` |

Tokens live in `frontend/src/styles.css` as CSS variables mapped to Tailwind colours; components never use raw hex values. Text keeps at least 4.5:1 contrast on every surface it is used on.

## Typography
Inter, served by the application itself, with tabular numerals for every quantity and date. 14 px base, 13 px in tables, 12 px for notes. Table rows are 32 px high, or 40 px with the Comfortable setting.

## Meaning
- A state (readiness of an order) is a coloured sign with its name. A thing to do (purchase, expedite) is a filled badge.
- Unknown is `—`, never `0`. A zero is muted. Overdue supply without a confirmed date carries an orange dot and is named conditional.
- Negative balances are red text, not filled cells.

## Layout
- Sidebar: grouped entries, or a rail of named icons when collapsed. Entries that share a rail name open from the same icon (`frontend/src/layout/nav.ts`).
- Top bar: section, page title, search (Ctrl+K), the data on screen (snapshot date, age, revision, publisher), notifications, user.
- List screens (`Workspace`): counts that filter, one toolbar row, then a table that fills the remaining height. The page's Excel button ends the toolbar.
- Other screens (`PageBody`): blocks on the grey background, with a thin border and no shadow.
- Only menus, dialogs and side panels cast a shadow.

## Shared parts
`components/ui`: `DataGrid` (frozen, resizable and hideable columns, selection, copy), `StatFilter` (counts that filter), `Toolbar`, `SideListItem`, `Figures`, `MultiSelect`. `features/planning/parts.tsx`: `StatusBadge`, `ActionBadge`, `QtyText`, `QtyButton` (a quantity that opens its explanation), `MiniTable`, `Section`, `Stats`, `RangePicker`, `FilterBar`.
