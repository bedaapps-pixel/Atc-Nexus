import { create } from "zustand";

/**
 * The data revision this tab is showing. Reads send it; a newer active revision shows the refresh
 * banner instead of silently mixing two snapshots on one screen.
 */
interface RevisionState {
  viewing: number | null;
  setViewing: (revision: number) => void;
}

export const useViewedRevision = create<RevisionState>((set) => ({
  viewing: null,
  setViewing: (viewing) => set({ viewing }),
}));

export function forgetViewedRevision() {
  useViewedRevision.setState({ viewing: null });
}
