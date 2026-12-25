/** Kept views (T088, R047): how the person who is signed in set a page up, under a name. */
import type { TableState } from "hadi-ui";
import { get, read, send } from "./call";

/** What a view holds: never a row and never a plan. */
export interface KeptState {
  /** What was chosen, by its name in the address of the page. */
  at: Record<string, string>;
  table: Pick<TableState, "sort" | "order" | "filters" | "hidden" | "widths">;
  /** What the columns in `table` were called, for the day one of them is gone. */
  heads: Record<string, string>;
}
export interface KeptView {
  id: number;
  name: string;
  state: KeptState;
  /** The one the page opens with. */
  opens: boolean;
  /** Sent back with every change, so that nobody writes over what another window did (409). */
  version: number;
  at: string;
}
interface Views {
  views: KeptView[];
}

/** What was read last of each page, so that a page that opens does not wait for it twice. */
const known = new Map<string, { views: KeptView[]; at: number }>();
export const viewsKnown = (page: string) => known.get(page)?.views;
/** After two minutes another window may have changed them. */
export const viewsOld = (page: string) => Date.now() - (known.get(page)?.at ?? 0) > 120_000;
export const forgetViews = () => known.clear();
/** Also what a refusal says: the views as they are now. */
export const noteViews = (page: string, views: KeptView[]) => {
  known.set(page, { views, at: Date.now() });
  return views;
};
export const noteAll = (all: Record<string, KeptView[]>) => {
  for (const [page, views] of Object.entries(all)) noteViews(page, views);
};
/** Of every report at once: the views of whoever is signed in, and when they took its file last. */
export interface OfReports {
  /** By the page of the report, such as `report-late`. */
  views: Record<string, KeptView[]>;
  taken: Record<string, string>;
}
export async function ofReports(): Promise<OfReports> {
  const all = await get<OfReports>("/api/views/reports");
  noteAll(all.views);
  return all;
}
const change = async (page: string, url: string, body: object) => noteViews(page, (await read<Views>(await send(url, body))).views);

export const views = async (page: string) => noteViews(page, (await get<Views>(`/api/views?${new URLSearchParams({ page })}`)).views);
/** `version` 0: a new one. */
export const keepView = (page: string, name: string, state: KeptState, version: number) => change(page, "/api/views", { page, name, state, version });
/** Without a view: the page opens as it is. */
export const openWith = (page: string, view: KeptView | null) => change(page, "/api/views/open", { page, id: view?.id ?? null, version: view?.version });
export const renameView = (page: string, { id, version }: KeptView, name: string) => change(page, "/api/views/rename", { id, version, name });
export const deleteView = (page: string, { id, version }: KeptView) => change(page, "/api/views/delete", { id, version });
