/** How the server is asked, for every page. What a page asks for stands in the file with its name beside this one. */

/** An answer that is not the one that was asked for. `code` decides what the page does, `message` is for the person. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** All that the answer said, such as the note that stands there now. */
    readonly body: object = {},
  ) {
    super(message);
  }
}

let csrf = "";
/** Every change is sent with it. The answers about who is signed in bring a new one. */
export const token = (next: string) => void (csrf = next);

/** The header of the server's `web.WRITTEN`. */
const WRITTEN = "Nexus-Written";
let written: number | null = null;
/**
 * Which writing of the plan in use the pages show: a plan is written again when it is judged again, and keeps its number.
 * What is asked of the plan is sent with it, so that no page puts figures of two writings side by side: the server then
 * answers `stale`, as it does for another plan.
 */
export const showing = (now: number) => {
  if (now !== written) forget();
  written = now;
};
const ofThePlan = (url: string) => written !== null && (url.includes("revision=") || (url.endsWith(".xlsx") && !url.startsWith("/api/ai/")) || url.startsWith("/api/pairs"));

const NO_ANSWER = "Nexus does not answer. Check the connection, then try again.";
/** What the web server before Nexus says in words of its own: too much was sent (413), or in too long an address (414, 431). */
const TOO_LONG = "This is more than Nexus takes at once. Make the search shorter or take off a filter, then try again.";
const TOO_LARGE = "These files are larger than Nexus takes: five files of 32 MB at most.";
const TOO_OFTEN = "Too many requests came from your network at once. Wait a minute, then try again.";

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try {
    const headers = ofThePlan(url) ? { ...init.headers, [WRITTEN]: String(written) } : init.headers;
    r = await fetch(url, { credentials: "same-origin", ...init, headers });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError("offline", NO_ANSWER);
  }
  if (r.ok || r.status === 304) return r; // 304: only to `once`, which says what it has already
  const body: { code?: string; message?: string } = await r.json().catch(() => ({}));
  // The proxy in front says this without words of its own (compose.traefik.yaml).
  if (r.status === 429 && !r.headers.get("Content-Type")?.startsWith("application/json")) throw new ApiError("busy", TOO_OFTEN);
  if (!body.code && [413, 414, 431].includes(r.status)) throw new ApiError("too_large", init.body instanceof FormData ? TOO_LARGE : TOO_LONG);
  throw new ApiError(body.code ?? "offline", body.message ?? NO_ANSWER, body);
}

/** Something between here and Nexus can answer in its place, with a page of its own. */
export const read = <T>(r: Response): Promise<T> => r.json().catch(() => Promise.reject(new ApiError("offline", NO_ANSWER)));

export async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  return read(await call(url, { signal }));
}

/** The header of the server's `web.HELPED`: the activity then says that Ask AI had filled in what the person pressed. */
const HELPED = "Nexus-Helped";
let helping = false;
/** What `what` sends at once is sent with it. */
export function helped<T>(on: boolean | undefined, what: () => T): T {
  helping = !!on;
  try {
    return what();
  } finally {
    helping = false;
  }
}

/** `more`: `keepalive` for what has to arrive although the page is closed, `signal` for what nobody waits for any more. */
export async function send(url: string, body: FormData | Blob | object, more: Pick<RequestInit, "keepalive" | "signal"> = {}): Promise<Response> {
  const form = body instanceof FormData || body instanceof Blob; // the browser says of these what they are
  return call(url, {
    ...more,
    method: "POST",
    headers: { "X-CSRFToken": csrf, ...(helping && { [HELPED]: "1" }), ...(form ? {} : { "Content-Type": "application/json" }) },
    body: form ? body : JSON.stringify(body),
  });
}

/** A name outside of plain English, such as an Arabic one, comes in the second form. */
export function nameOf(disposition: string): string | undefined {
  const wide = /filename\*=utf-8''([^;]+)/i.exec(disposition)?.[1];
  return wide ? decodeURIComponent(wide) : /filename="([^"]+)"/.exec(disposition)?.[1];
}
let taken: Promise<void> | null = null;
/** The file that a button asks for when it is pressed, until the person has it. Null: it asked for none. */
export function fileOf(press: () => void): Promise<void> | null {
  taken = null;
  press();
  return taken;
}
export const download = (url: string, body: object | null, otherwise: string): Promise<void> => (taken = take(url, body, otherwise));
/** Asks for a file and hands it to the person under the name the server gave it. `null`: one that is made already, so nothing is sent. */
async function take(url: string, body: object | null, otherwise: string): Promise<void> {
  const r = await (body ? send(url, body) : call(url));
  const name = nameOf(r.headers.get("Content-Disposition") ?? "") ?? otherwise;
  const href = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement("a"), { href, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** `a=1&b=2`, without what is not said. */
export const query = (of: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(of).flatMap(([k, v]) => (v === undefined || v === "" ? [] : [[k, String(v)]]))).toString();

/** `mark`: what the server calls this very answer. `here`: it has arrived. `last`: what was there before, until then. */
interface Read {
  of: number;
  at: number;
  answer: Promise<unknown>;
  mark?: string | null;
  here?: boolean;
  last?: Read;
}
let kept = new Map<string, Read>();
/** The same answer as `before` is not sent again: the server only says that it still holds. */
async function fetched(url: string, now: Read, before?: Read, whole?: (said: never) => unknown): Promise<unknown> {
  const r = await call(url, before?.mark ? { headers: { "If-None-Match": before.mark } } : {});
  now.mark = r.headers.get("ETag");
  if (r.status === 304) return before!.answer;
  return whole ? whole(await read<never>(r)) : read(r);
}
/**
 * An answer about one plan, fetched once: whoever comes back finds it at once. A new plan takes the place of the old.
 * `fresh`: after how many milliseconds it is asked for again, where other people write into it. `whole`: makes of what
 * was sent, once, what the pages read.
 */
export function once<T, Sent = T>(url: string, revision: number, fresh = Infinity, whole?: (said: Sent) => T): Promise<T> {
  const found = kept.get(url);
  if (found && Date.now() - found.at < fresh) return found.answer as Promise<T>;
  const now: Read = { of: revision, at: Date.now(), answer: Promise.resolve(), last: found?.here ? found : found?.last };
  const answer = (now.answer = fetched(url, now, found, whole)) as Promise<T>;
  kept = new Map([...kept].filter(([, k]) => k.of === revision));
  kept.set(url, now);
  answer.then(() => Object.assign(now, { here: true, last: undefined }), () => kept.get(url)?.answer === answer && kept.delete(url));
  return answer;
}
/** The same, of plans that may still be judged again (`waits`): such an answer is not kept. The rest is known a minute later, and nothing would tell. */
export const untilJudged = <T>(url: string, revision: number, waits: (said: T) => boolean): Promise<T> =>
  once<T>(url, revision).then((said) => {
    if (waits(said)) forget(url);
    return said;
  });
/** What was read of it in this window, however long ago. Nothing is fetched, and what is still on its way is not waited for. */
export const readBefore = <T>(url: string) => {
  const found = kept.get(url);
  return (found?.here ? found : found?.last)?.answer as Promise<T> | undefined;
};
/** Nothing of the plan stays in this window after a sign-out. With the start of an address: only those are asked for again. */
export const forget = (start = "") => {
  for (const url of [...kept.keys()]) if (url.startsWith(start)) kept.delete(url);
};
