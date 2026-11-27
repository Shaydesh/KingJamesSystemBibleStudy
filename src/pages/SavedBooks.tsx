import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  listSavedBooks,
  removeSavedBook,
  offlineErrorMessage,
  OFFLINE_BOOKS_CHANGED,
} from "../utils/Book/offlineBooks";
import type { StoredBook } from "../utils/Book/offlineBooks";
import styles from "./SavedBooks.module.css";

function storageError(error: unknown, action: "list" | "remove"): string {
  const message = offlineErrorMessage(error);
  // The shared helper's unknown-error fallback describes saving, not this action.
  if (!(error instanceof Error) || !message.trim() || /\bsav(?:e|ed|ing)\b/i.test(message)) {
    return action === "remove"
      ? "The saved copy could not be removed. Please try again."
      : "Saved books could not be loaded. Please try again.";
  }
  return message;
}

const SavedBooks = ({ preview = false }: { preview?: boolean }) => {
  const [books, setBooks] = useState<StoredBook[] | null>(null);
  const [loading, setLoading] = useState(!preview);
  const [loadError, setLoadError] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const mounted = useRef(false);
  const generation = useRef(0);
  const mutation = useRef<string | null>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  const restoreFocus = useRef<string | null>(null);
  const removalError = useRef<HTMLParagraphElement>(null);

  const refresh = useCallback(async () => {
    if (preview || mutation.current !== null) return;
    const request = ++generation.current;
    setLoading(true);
    setLoadError("");
    try {
      const saved = await listSavedBooks();
      if (!mounted.current || request !== generation.current) return;
      setBooks(saved);
    } catch (error) {
      if (mounted.current && request === generation.current) {
        setLoadError(storageError(error, "list"));
      }
    } finally {
      if (mounted.current && request === generation.current) setLoading(false);
    }
  }, [preview]);

  useEffect(() => {
    mounted.current = true;
    if (!preview) {
      void refresh();
      window.addEventListener("focus", refresh);
      window.addEventListener(OFFLINE_BOOKS_CHANGED, refresh);
    } else {
      setLoading(false);
    }
    return () => {
      mounted.current = false;
      generation.current += 1;
      window.removeEventListener("focus", refresh);
      window.removeEventListener(OFFLINE_BOOKS_CHANGED, refresh);
    };
  }, [preview, refresh]);

  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (removeError) removalError.current?.focus();
  }, [removeError]);

  useEffect(() => {
    if (confirming && books && !books.some(({ book }) => book === confirming) && !removing) {
      restoreFocus.current = confirming;
      setConfirming(null);
      setRemoveError("");
    }
    if (!confirming && restoreFocus.current && !removing) {
      const target = removeButtons.current.get(restoreFocus.current) || title.current;
      target?.focus();
      restoreFocus.current = null;
    }
  }, [books, confirming, removing]);

  const cancel = () => {
    if (mutation.current !== null) return;
    restoreFocus.current = confirming;
    setConfirming(null);
    setRemoveError("");
  };

  const remove = async (book: string) => {
    if (preview || mutation.current !== null) return;
    mutation.current = book;
    const request = ++generation.current;
    setRemoving(book);
    setLoading(false);
    setRemoveError("");
    setAnnouncement("");
    try {
      await removeSavedBook(book);
      if (!mounted.current || request !== generation.current) return;
      restoreFocus.current = book;
      setBooks(current => current?.filter(saved => saved.book !== book) ?? []);
      setConfirming(null);
      setAnnouncement(`The saved copy of ${book} was removed. Your bookmarks have been kept.`);
    } catch (error) {
      if (mounted.current && request === generation.current) {
        setRemoveError(storageError(error, "remove"));
      }
    } finally {
      mutation.current = null;
      if (mounted.current && request === generation.current) {
        setRemoving(null);
        // Also captures storage changes that arrived while removal was in flight.
        void refresh();
      }
    }
  };

  return (
    <section className={styles.page} aria-labelledby="saved-books-title">
      <header className={styles.header}>
        <h1 ref={title} tabIndex={-1} id="saved-books-title">Saved books</h1>
        <p className={styles.intro}>Manage Bible books stored on this device for offline reading.</p>
      </header>

      {preview ? (
        <div className={styles.notice}>
          <h2>Available in the published app</h2>
          <p>Offline storage management is only available in the published app, not this development preview. Open the published app to view and remove books saved on this device.</p>
          <Link className={styles.link} to="/">Browse the Bible</Link>
        </div>
      ) : (
        <>
          <div className={styles.toolbar}>
            <p>{books === null ? "On this device" : `${books.length} saved ${books.length === 1 ? "book" : "books"}`}</p>
            <button ref={refreshButton} type="button" className={styles.button}
              disabled={loading || removing !== null} onClick={() => void refresh()}>
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>

          <p className={styles.status} role="status" aria-live="polite">
            {loading ? "Checking saved books…" : announcement}
          </p>

          {loadError && (
            <div className={styles.notice} role="alert">
              <h2>Could not refresh saved books</h2>
              <p>{loadError}</p>
              <button type="button" className={styles.button} disabled={removing !== null}
                onClick={() => void refresh()}>Try again</button>
            </div>
          )}

          {loading && books === null && (
            <div aria-hidden="true">
              {[0, 1, 2].map(key => <div className={styles.skeleton} key={key}><span /><span /></div>)}
            </div>
          )}

          {books && books.length > 0 && (
            <ul className={styles.list} aria-label="Books stored on this device" aria-busy={loading}>
              {books.map(({ book, chapterCount, readable }, index) => (
                <li className={styles.item} key={book}>
                  <div className={styles.bookRow}>
                    <div>
                      <h2>{readable
                        ? <Link className={styles.link} to={`/Book/${encodeURIComponent(book)}`}>{book}</Link>
                        : book}</h2>
                      <p className={styles.details}>{readable
                        ? `${chapterCount} ${chapterCount === 1 ? "chapter" : "chapters"} · Available offline`
                        : "Saved copy cannot be read. Remove it, then save the book again from the reader."}</p>
                    </div>
                    {confirming !== book && (
                      <button type="button" className={styles.removeButton}
                        ref={node => { if (node) removeButtons.current.set(book, node); else removeButtons.current.delete(book); }}
                        disabled={removing !== null}
                        aria-label={`Remove saved copy of ${book}`}
                        onClick={() => { setRemoveError(""); setConfirming(book); }}>
                        Remove
                      </button>
                    )}
                  </div>
                  {confirming === book && (
                    <div className={styles.confirmation} role="group"
                      aria-labelledby={`remove-title-${index}`} aria-describedby={`remove-description-${index}`}
                      onKeyDown={event => {
                        if (event.key === "Escape" && removing === null) {
                          event.preventDefault();
                          event.stopPropagation();
                          cancel();
                        }
                      }}>
                      <h3 id={`remove-title-${index}`}>Remove the saved copy of {book}?</h3>
                      <p id={`remove-description-${index}`}>Your bookmarks will stay. This removes only the copy stored on this device. Offline access to {book} will be lost until you save it again.</p>
                      {removeError && (
                        <p ref={removalError} tabIndex={-1} className={styles.error} role="alert">{removeError}</p>
                      )}
                      <div className={styles.actions}>
                        <button ref={cancelButton} type="button" className={styles.button}
                          disabled={removing !== null} onClick={cancel}>Cancel</button>
                        <button type="button" className={styles.button} disabled={removing !== null}
                          onClick={() => void remove(book)}>
                          {removing === book ? "Removing…" : removeError ? "Retry removal" : "Remove saved copy"}
                        </button>
                      </div>
                      {removing === book && <p className={styles.status} role="status">Removing the saved copy of {book}…</p>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {books?.length === 0 && !loading && !loadError && (
            <div className={styles.notice}>
              <h2>No books saved on this device</h2>
              <p>Open a book while online and use the reader’s offline save option. Books you save will appear here.</p>
              <Link className={styles.link} to="/">Browse the Bible</Link>
            </div>
          )}

          <p className={styles.note}>Saved copies belong to this browser on this device. Your browser may clear them when it needs storage. Removing a saved copy does not remove your bookmarks.</p>
        </>
      )}
    </section>
  );
};

export default SavedBooks;
