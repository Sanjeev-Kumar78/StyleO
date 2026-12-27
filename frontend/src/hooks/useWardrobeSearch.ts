import { useCallback, useEffect, useState } from "react";
import api from "../services/api";
import type { WardrobeCardItem } from "../components/wardrobe/WardrobeCard";
import { useDebounce } from "./useDebounce";

interface SearchState {
  query: string;
  items: (WardrobeCardItem & { worn_count: number; created_at: string })[];
  failed: boolean;
}

/** Search as you type. `results` is null while the search box is empty. */
export default function useWardrobeSearch() {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState | null>(null);
  const term = useDebounce(query.trim(), 400);
  const active = term.length >= 2;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    api
      .get("/wardrobe/search", { params: { q: term } })
      .then(({ data }) => {
        if (!cancelled) setState({ query: term, items: data.items, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ query: term, items: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [term, active]);

  /** Apply the same change to the results as to the main list. */
  const update = useCallback(
    (change: (items: SearchState["items"]) => SearchState["items"]) =>
      setState((prev) => prev && { ...prev, items: change(prev.items) }),
    [],
  );

  const typed = query.trim();
  // Still pending while the debounce waits and until that answer arrives.
  const current = active && term === typed && state?.query === term ? state : null;

  return {
    query,
    setQuery,
    update,
    results: current?.items ?? null,
    searching: typed.length >= 2 && !current,
    failed: current?.failed ?? false,
  };
}
