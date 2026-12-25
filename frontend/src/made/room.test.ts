/** The made-up team behaves as the server does, so that the pages of accounts and tasks are built against what comes. The server itself: backend/tests/test_tasks.py and test_accounts.py. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { accountThere, accounts, closeAccount, makeAccount, people } from "../api/accounts";
import type { ApiError } from "../api/call";
import { changeTask, complete, giveTask, handOver, task, tasks, tasksAbout, taskThere, writeOn, type TaskDetail } from "../api/tasks";
import { pretend, type Scene } from "./server";
import { teamAnswers } from "./team";

const serve = (...scenes: Scene[]) => vi.stubGlobal("fetch", pretend(...scenes));
beforeEach(() => serve());
afterEach(() => vi.unstubAllGlobals());

const refused = (what: Promise<unknown>) => what.then(() => Promise.reject(new Error("it was taken")), (e: ApiError) => e);
const [first] = teamAnswers.tasks.one;
const sorts = (t: TaskDetail) => t.history.map((h) => h.kind);

it("lists what the server lists, field by field", async () => {
  const { rows, ...rest } = await tasks("team");
  expect({ ...rest, rows: rows.length }).toEqual({ ...teamAnswers.tasks.team, rows: teamAnswers.tasks.team.rows.length });
  expect(Object.keys(rows[0]!)).toEqual(Object.keys(teamAnswers.tasks.team.rows[0]!));
  expect(Object.keys(await task(1)).sort()).toEqual(Object.keys(first!).sort());
});
it("a task from hand to hand, and the second of two is told who was quicker", async () => {
  const given = await giveTask({ title: "Ask for the drawing", words: "", due: null }, 2, { kind: "order", key: "P/MO/00002" }, crypto.randomUUID());
  expect((await tasksAbout({ kind: "order", key: "P/MO/00002" })).rows.map((r) => r.id)).toContain(given.id);
  await writeOn(given.id, "It is the one of May.", crypto.randomUUID());
  const mine = await handOver(given, 1);
  const late = await refused(handOver(given, 3));
  expect([late.code, taskThere(late)?.person.id]).toEqual(["changed", 1]);
  expect((await refused(handOver(mine, 1))).code).toBe("same_person");
  const other = await changeTask(mine, { title: "Ask for both drawings", words: "", due: null });
  expect(other.history.at(-1)!.change).toEqual({ title: ["Ask for the drawing", "Ask for both drawings"] });
  const done = await complete(other);
  expect(sorts(done)).toEqual(["made", "said", "handed", "changed", "done"]);
  expect((await refused(complete(done))).code).toBe("done");
  expect((await tasks("done")).rows[0]!.id).toBe(given.id);
});
it("whoever only reads moves nothing that is not theirs", async () => {
  serve("reads");
  const one = await task(1);
  expect(one.mayDo).toBe(false);
  expect((await refused(complete(one))).code).toBe("not_allowed");
  expect(sorts(await writeOn(1, "Seen", crypto.randomUUID())).at(-1)).toBe("said");
});
it("an account closes together with its tasks", async () => {
  const omar = (await accounts()).accounts.find((a) => a.name === "omar")!;
  expect(omar.openTasks).toBe(1);
  const stop = await refused(closeAccount(omar));
  expect([stop.code, accountThere(stop)?.id]).toEqual(["hand_to", omar.id]);
  expect((await closeAccount(omar, 1)).account.state).toBe("closed");
  expect((await task(2)).person.id).toBe(1);
  expect((await people()).map((p) => p.id)).not.toContain(omar.id);
  expect((await refused(makeAccount("omar", omar, crypto.randomUUID()))).code).toBe("name");
});
