# T141 · Material Explorer as a map of colours
State: built. After: T106, T129, T140. Rules: R040, R042, R070. Promise: P083.
Release: a joint one, with T131, T140 and the wheel into the time (A146).

## What
Each material of the list is a row, each period a column, and a square is red where the material is short. Over each period stands how many are short.

## Why now
The owner chose it among six views on 25 December 2026 (A141), and agreed to the pictures the same day.

## How
- No new address: it draws the balances that the list has by month, half month or week.
- `pages/MaterialsMap.tsx`, in the frame of T140. A square opens what makes its balance in the panel.

## Done when
- The number over each week is that of Overview, Week by week (R070).
- What is excluded is never red (R042).
- A colour means the same at every step into the time.

## Test
See `docs/tests.md`, the line of T140.
