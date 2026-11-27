import { useCallback, useEffect, useRef, useState } from "react";
import { BibleBook } from "../types/BibleBook";
import { isBookSavedOffline, offlineErrorMessage, saveBookOffline, OFFLINE_BOOKS_CHANGED } from "../utils/Book/offlineBooks";

type Phase = "checking" | "unsaved" | "saving" | "saved" | "error";
type State = { book: string; phase: Phase; message?: string; failedAction?: "check" | "save" };

export function useOfflineBook(book: string, data: BibleBook, enabled = true) {
  const [state, setState] = useState<State>({ book, phase: "checking" });
  const generation = useRef(0);
  const saving = useRef(false);
  const checkSequence = useRef(0);
  const refresh = useCallback(async () => {
    if (!enabled || saving.current) return;
    const current = generation.current;
    const sequence = ++checkSequence.current;
    setState({ book, phase: "checking" });
    try {
      const saved = await isBookSavedOffline(book);
      if (current === generation.current && sequence === checkSequence.current) {
        setState({ book, phase: saved ? "saved" : "unsaved" });
      }
    } catch (error) {
      if (current === generation.current && sequence === checkSequence.current) {
        setState({ book, phase: "error", message: offlineErrorMessage(error), failedAction: "check" });
      }
    }
  }, [book, enabled]);

  useEffect(() => {
    generation.current++;
    saving.current = false;
    if (!enabled) return;
    void refresh();
    const check = () => { void refresh(); };
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    window.addEventListener(OFFLINE_BOOKS_CHANGED, check);
    navigator.serviceWorker?.addEventListener("controllerchange", check);
    return () => {
      generation.current++;
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      window.removeEventListener(OFFLINE_BOOKS_CHANGED, check);
      navigator.serviceWorker?.removeEventListener("controllerchange", check);
    };
  }, [refresh, enabled]);

  const save = async () => {
    if (!enabled || saving.current) return;
    const current = generation.current;
    saving.current = true;
    ++checkSequence.current;
    setState({ book, phase: "saving" });
    try {
      await saveBookOffline(book, data);
      if (current === generation.current) setState({ book, phase: "saved" });
    } catch (error) {
      if (current === generation.current) {
        setState({ book, phase: "error", message: offlineErrorMessage(error), failedAction: "save" });
      }
    } finally {
      if (current === generation.current) saving.current = false;
    }
  };

  return { state: state.book === book ? state : { book, phase: "checking" } as State, save, refresh };
}
