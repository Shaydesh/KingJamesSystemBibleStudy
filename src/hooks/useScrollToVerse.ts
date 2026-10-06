import { useLayoutEffect, useRef } from "react";
import { scrollToVerse } from "../utils/Book/scrollToVerse";

export const useScrollToVerse = (
  book: string,
  chapter: number,
  verse: string | number | null,
  ready: boolean,
  requestId: number
) => {
  const completedRequest = useRef<string | null>(null);

  useLayoutEffect(() => {
    // Reader URLs name a passage, not the last pixel position. Browser POP
    // restoration can otherwise overwrite our scroll after React has rendered.
    if (!("scrollRestoration" in window.history)) return;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useLayoutEffect(() => {
    if (!ready || verse === null || verse === undefined) return;
    const key = JSON.stringify([book, chapter, verse, requestId]);
    if (completedRequest.current === key) return;

    let observer: MutationObserver | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const attemptScroll = () => {
      if (!scrollToVerse(book, chapter, verse, requestId > 0)) return false;
      completedRequest.current = key;
      observer?.disconnect();
      clearTimeout(timeout);
      return true;
    };

    // Wait for this commit (including modal dismissal), not a guessed load time.
    const frame = requestAnimationFrame(() => {
      if (attemptScroll()) return;
      observer = new MutationObserver(attemptScroll);
      observer.observe(document.body, { childList: true, subtree: true });
      // This is a diagnostic limit, not a delay before scrolling.
      timeout = setTimeout(() => {
        observer?.disconnect();
        console.warn(`Unable to find verse ${book} ${chapter + 1}:${verse}`);
      }, 5000);
    });

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      clearTimeout(timeout);
    };
  }, [book, chapter, verse, ready, requestId]);
};
