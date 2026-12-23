# Design System

Nexus wears **Hadi**, Beda's own design system, in its `modern` look and compact density. The package is `frontend/vendor/hadi-ui-*.tgz`; `docs/guide.md` and `docs/components.md` inside it are the truth for names. To take a newer version, put its file there and install it.

Nexus has screens of its own, so it imports `hadi-ui/adopt.css`: the tokens and the `hd-*` classes, without scripts. `<html>` carries `class="hd-root" data-density="compact"`, and the class `dark` for the dark theme. Hadi stands in the cascade layer `hadi`, under Tailwind's utilities, so a screen can still place a component.

- **Tokens.** `frontend/src/styles.css` gives Hadi's tokens the names the application uses (`surface`, `muted`, `danger`, …). A component uses those names or an `hd-*` class, never a colour value. A screen is light everywhere or dark everywhere, and paper is always light.
- **Brand.** `#1a8150`, the green of the company website, which is also Hadi's own. It marks the main button, the open page and the chosen row. The other colours only ever carry a status.
- **One main action on a page** is green. Everything else, Excel included, is a plain button.
- **Status colours:** success is ready, info is covered by incoming, warning is late or not confirmed, danger is short, and "unknown" (violet) is a data issue.

## Typography
Archivo, served by the application itself in the file without the width axis, which this look does not use. Tabular numerals for every quantity and date. 14 px base, 13 px in tables, 12 px for notes. Table rows are 34 px high, or 40 px with the Comfortable setting; rows with a second line (`tall`) are 44 or 52 px.

## Meaning
- A state (readiness of an order) is a coloured sign with its name. A thing to do (purchase, expedite) is a filled badge.
- Unknown is `—`, never `0`. A zero is muted. Overdue supply without a confirmed date carries an orange dot and is named conditional.
- Negative balances are red text, not filled cells.
- A balance per period has three looks (`BalanceButton`). **Short**: red. **Not confirmed**: warning colour, when it is enough only if overdue supply without a delivery date arrives. Otherwise a plain number. The word "short" or "not confirmed" stands once, in the first period of a run. A balance that is not confirmed never looks like a plain number. The server decides the state (`balance_state`), so no screen has a rule of its own.
- What is not certain is said in words. A small orange dot alone is not enough where the words fit.

## What a screen says first
- The Overview starts with at most four steps in the order of the work, and the first one with something to do is marked. Then one line says how many orders can start and what holds the others. Everything else follows, and each number stands once.
- One question per screen. Material Plan answers what is short, when, and what to do: those columns stand first, everything else is one press away in the Columns menu.
- One status can have several causes. Then the screen splits the count by cause, in numbers that add up, and gives each cause the next step of the person who can clear it (`causes`). Advice that fits only some of the records is wrong advice.
- What needs a person comes first. Quantities in different units (KG, M, PC) are never ranked against each other; ties go to the material with more demand lines.
- Every calculated number opens its sum (`Sum`), and the last line of the sum is the number that was selected.
- A count says what it counts: on the Overview in a card beside it (`Explain`), above a table in the hint of the count. The words stand once, in `features/planning/meanings.ts`, and follow `BUSINESS_RULES.md`. The sign stands beside the link of the number, never inside it.
- A number that opens something has a quiet underline (`QUIET`) in the panel and in summaries. In a large table the underline shows on hover and focus only.
- Details open in the panel, a decision or a short form in a dialog, and a record with an address of its own on a page.
- A dialog that decides something names the result on its button ("Publish to everyone", not "OK"). When it affects everyone, the focus starts on Cancel, or on a reason that must be typed first, so a stray Enter changes nothing.
- Plain sentences. A button names its result. An empty table says why it is empty and what to do next.

## Age of the data
The snapshot date and its age stand in one place: the sidebar, or the bar on a small screen (`Freshness`). After `OLD_AFTER_DAYS` (3) the age takes the warning colour, and people who may import get a link to do so.

## Layout
- Sidebar: about ten entries in two blocks, the day's work and, below a line, data and administration. Entries that share a `rail` name in `frontend/src/layout/nav.ts` belong together: the first one the user may open leads, and the others stand under it while one of them is open or after its arrow. Collapsed, the same groups are a rail of named icons.
- The menu stands on the ground of the page, and the open page is raised.
- While something loads, quiet lines stand where it will be, with the reason in words when it takes a moment (`Loading`).
- There is no top bar on a desktop: the page starts at the top edge. The sidebar holds search, notifications, the data on screen (snapshot date and age; revision and publisher on click) and the account. Its marked entry is the page title, so no screen repeats it; only a record, such as one material, shows its own name (`PageHeader record`).
- Search opens in the middle of the screen with Ctrl+K, on any keyboard layout, or from the sign in the sidebar.
- Below 1024 px the sidebar is a drawer, and a slim bar (`MobileBar`) opens it, names the page and holds search, notifications and the account.
- List screens (`Workspace`): counts that filter, one toolbar row, then a table that fills the remaining height. The page's Excel button ends the toolbar (`ExportMenu` where there is more than one workbook); what the screen is for stands behind the small information sign before it.
- Other screens (`PageBody`): blocks on the grey background, with a thin border and no shadow.
- The first and last column of a table line up with the toolbar, 20 px from the edge. A heading of numbers ends where its numbers end. Lines of one row share a baseline.
- An empty screen says what will appear there and offers the next step to those who may take it.
- Details of a record stand in a panel beside the table from 1360 px, and the table stays usable. On narrower screens, on the Overview, or when made wider, the panel covers the page and keeps the focus. There is one panel, in `AppShell`; any screen opens it with `usePanel`.
- A total opens the panel with its sum, and the rows behind it are one press away (`materialSums`).
- Two lists of the same kind share a screen, with a switch (`Segments`) at the start of the toolbar. A list hides the controls that mean nothing for it.
- `FilterBar` folds the filters given as `more` behind one Filters button that shows how many are in use, unless they fit in the same row. A bar with only two or three short filters says so with `few`.
- A block with nothing in it is a sentence, not a card with a picture. On a phone, Columns, Filters and Excel are signs without their word.
- Only menus, dialogs and a panel that covers the page cast a shadow.

## Import
The Data Center shows an import as seven steps: snapshot date, upload, identify types, validate, calculate, review, publish (`ImportSteps`). Every state says in words whether the import is published, and which snapshot everyone sees now (`ActiveData`).

## Small screens and touch
Every screen fits 390 px without sideways page scrolling. Tables scroll inside their own region (`ScrollRegion`, `DataGrid`) with the first column in place. Checkboxes grow to 24 px for a finger; buttons and fields to 44 px.

## Shared parts
`components/ui`: `DataGrid` (frozen, resizable and hideable columns, selection, copy), `StatFilter` (counts that filter; with `lead`, a second row that splits one of them), `Toolbar`, `ScrollRegion`, `SideListItem`, `Figures`, `MultiSelect`. `features/planning/parts.tsx`: `StatusBadge`, `ActionBadge`, `QtyText`, `QtyButton` (a quantity that opens its explanation), `BalanceButton`, `MiniTable`, `Section`, `Stats`, `RangePicker`, `FilterBar`, `OrderLinks`, `ReceiptsLink`, `SupplyBadge`, `UsableDate`.
