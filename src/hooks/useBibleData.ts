import { useEffect, useState } from "react";
import { loadBook } from "../utils/Book/loadBook";
import bookNameToFileName from "../data/bookMap"; // updated to only map book names to filenames
import { BibleBook } from "../types/BibleBook";
import { isKnownBook } from "../utils/Book/passageUrl";

export const useBibleData = (book: string, chapter: number) => {
  const [result, setResult] = useState<{
    book: string;
    chapter: number;
    data: BibleBook | null;
    error: string | null;
  } | null>(null);
  const [currentChapter, setCurrentChapter] = useState<number>(chapter);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const fetchBook = async () => {
      const fileName = bookNameToFileName[book];
      if (!isKnownBook(book)) {
        setResult({ book, chapter, data: null, error: `Unknown book: ${book}` });
        return;
      }

      try {
        const data = await loadBook(fileName, controller.signal);
        if (!active) return;
        setResult({ book, chapter, data, error: null });
        setCurrentChapter(chapter);
      } catch (err) {
        if (!active) return;
        console.error(`Failed to load book "${book}":`, err);
        setResult({
          book, chapter, data: null,
          error: `Failed to load ${book}. Please try again.`,
        });
      }
    };

    fetchBook();
    return () => {
      active = false;
      controller.abort();
    };
  }, [book, chapter]);

  // Suppress old content immediately, even before the loading effect runs.
  const matchesRequest = result?.book === book && result?.chapter === chapter;
  return {
    bibleData: matchesRequest ? result.data : null,
    currentChapter,
    setCurrentChapter,
    isLoading: !matchesRequest,
    error: matchesRequest ? result.error : null,
  };
};
