import { useRef } from "react";

/**
 * The key of a press that writes something for good. The same words have the same key, also when the button is pressed
 * twice or once more after no answer came: the server then writes once. `wrote` begins anew.
 */
export function usePress() {
  const last = useRef({ of: "", key: "" });
  return {
    keyOf: (of: unknown): string => {
      const said = JSON.stringify(of);
      if (last.current.of !== said) last.current = { of: said, key: crypto.randomUUID() };
      return last.current.key;
    },
    wrote: () => void (last.current = { of: "", key: "" }),
  };
}
