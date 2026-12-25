# T123 · A task from an order, a material, a supplier, a delivery, a report
State: planned. After: T122, T114. Feature: P053. Rules: R061. Batch: 4.
Release: own, the team (T127). Book: p13, p18 (one panel), p22.

## What
“Give a task” where the question arises, and in the same place what is already open about it. Drawing: `docs/shots/plan-4/14`.

## Why now
A task that has to be described from memory on another page is not given.

## How
- One part, `TasksAbout.tsx`, in `OrderPanel.tsx`, `MaterialPanel.tsx`, `SupplierPanel.tsx` and `BuyPanel.tsx`; in a line of a delivery and in the opened report a button. The form knows what it is about; person and words are left to fill in.
- The way back: from a task to the panel, and back to the same place in the list (p18).
- A supplier's task says “Nexus sends nothing” beside the message that is copied, as today.

## Done when
- From an open order to a given task: four presses and one line of words.
- The panel shows how many are open about it, with whom and for how long.
- The panel opens as fast as before: tasks are asked for beside it, and when they do not come the panel stands without them.
- The five kinds each lead back to what they are about, also in a later plan.

## Test
- `frontend/src/pages/about.test.tsx`; the browser test `a task from an order`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built

## Review
