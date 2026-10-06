import { useCallback, useEffect, useRef, useState } from "react";
import { BookLoadError, loadBook } from "../utils/Book/loadBook";
import bookNameToFileName from "../data/bookMap"; // updated to only map book names to filenames
import { BibleBook } from "../types/BibleBook";
import { isKnownBook } from "../utils/Book/passageUrl";

export const useBibleData = (book: string, chapter: number) => {
  // Reuse only the active book's successful download, not failures or pending
  // promises. A book change or explicit retry always starts a fresh request.
  const loadedBook = useRef<{ book: string; attempt: number; data: BibleBook } | null>(null);
  const [result, setResult] = useState<{
    book: string;
    chapter: number;
    attempt: number;
    data: BibleBook | null;
    error: string | null;
  } | null>(null);
  const [currentChapter, setCurrentChapter] = useState<number>(chapter);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    if (loadedBook.current?.book !== book || loadedBook.current?.attempt !== attempt) {
      loadedBook.current = null;
    }
    const fetchBook = async () => {
      const fileName = bookNameToFileName[book];
      if (!isKnownBook(book)) {
        setResult({ book, chapter, attempt, data: null, error: `Unknown book: ${book}` });
        return;
      }

      try {
        const data = loadedBook.current?.data ?? await loadBook(fileName, controller.signal);
        if (!active) return;
        loadedBook.current = { book, attempt, data };
        setResult({ book, chapter, attempt, data, error: null });
        setCurrentChapter(chapter);
      } catch (err) {
        if (!active) return;
        console.error(`Failed to load book "${book}":`, err);
        setResult({
          book, chapter, attempt, data: null,
          error: `Failed to load ${book}. ${err instanceof BookLoadError ? err.message : "Please try again."}`,
        });
      }
    };

    fetchBook();
    return () => {
      active = false;
      controller.abort();
    };
  }, [book, chapter, attempt]);

  // Suppress old content immediately, even before the loading effect runs.
  const matchesRequest = result?.book === book && result?.chapter === chapter && result?.attempt === attempt;
  return {
    bibleData: matchesRequest ? result.data : null,
    currentChapter,
    setCurrentChapter,
    isLoading: !matchesRequest,
    error: matchesRequest ? result.error : null,
    retry,
  };
};
