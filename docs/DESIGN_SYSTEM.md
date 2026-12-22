# Design System

| Token | Light | Dark |
|---|---|---|
| Navy (brand) | `#10243E` | `#E6EDF7` |
| Primary | `#2563EB` | `#60A5FA` |
| Accent teal | `#0D9488` | `#2DD4BF` |
| Background | `#F6F8FB` | `#0B1220` |
| Surface | `#FFFFFF` | `#111A2B` |
| Text | `#172033` | `#E5E9F0` |
| Secondary text | `#64748B` | `#94A3B8` |
| Border | `#E2E8F0` | `#1F2A3D` |
| Success / Ready Now | `#047857` | `#34D399` |
| Covered by Incoming | `#2563EB` | `#60A5FA` |
| Warning / Late Material | `#B45309` | `#FBBF24` |
| Danger / Uncovered | `#DC2626` | `#F87171` |
| Data Issue | `#7C3AED` | `#A78BFA` |
| No Material Lines | `#64748B` | `#94A3B8` |
| Readiness fills in charts: ready / covered / late / uncovered / data issue | `#059669` / `#2563EB` / `#D98A00` / `#C81E1E` / `#7C3AED` | `#10A070` / `#3B82F6` / `#CF9010` / `#D94141` / `#9B7BF5` |
| Chart: confirmed / conditional incoming / demand | `#2563EB` / `#B45309` / `#0D9488` | `#3B82F6` / `#D97706` / `#0D9488` |

Light-mode success and warning are one step darker than first proposed so status text keeps 4.5:1 contrast on white. Tokens live in `frontend/src/styles.css` as CSS variables mapped to Tailwind colors; components never use raw hex values.

Typography: system font stack (no external font downloads), 14 px base, 13 px in tables, `font-variant-numeric: tabular-nums` for all quantities and dates. Status is always color + label + icon. Unknown is shown as `—` with tooltip "Unknown", never `0`. Negative balances are red text, not filled cells. The green Excel button sits at the same upper-right position on every operational page. Layout: collapsible sidebar, top bar (breadcrumb, Ctrl+K search, active snapshot, notifications, user menu), compact filter bar, reusable side panel with back stack.
