import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

type Draft = { value: string; saved: boolean };
const DraftContext = createContext<Map<string, Draft> | null>(null);

// Keep drafts available while their panel is unmounted, even when browser
// storage is unavailable. The map lives only for this workspace's lifetime.
export function DraftProvider({ children }: { children: ReactNode }) {
  const drafts = useRef(new Map<string, Draft>());
  return (
    <DraftContext.Provider value={drafts.current}>
      {children}
    </DraftContext.Provider>
  );
}

export function useDraft(key: string, initial = "") {
  const drafts = useContext(DraftContext);
  const [draft, update] = useState<Draft>(() => {
    const remembered = drafts?.get(key);
    if (remembered) return remembered;
    try {
      const stored = sessionStorage.getItem(key);
      return {
        value: stored ?? initial,
        saved: stored !== null || initial === "",
      };
    } catch {
      return { value: initial, saved: false };
    }
  });
  function setValue(value: string) {
    let saved = true;
    try {
      sessionStorage.setItem(key, value);
    } catch {
      saved = false;
    }
    const next = { value, saved };
    drafts?.set(key, next);
    update(next);
  }
  useEffect(() => {
    // An editor may start from the server's current RFC. Persist that initial
    // draft before claiming that the browser tab has saved it.
    if (!draft.saved && draft.value === initial && initial !== "")
      setValue(initial);
    // Each editor is keyed by its document/issue identity, so its initial value
    // is only installed at mount rather than overwriting later user input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [draft.value, setValue, draft.saved] as const;
}
