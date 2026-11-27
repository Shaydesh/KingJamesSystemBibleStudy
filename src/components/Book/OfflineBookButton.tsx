import { useId } from "react";
import { BibleBook } from "../../types/BibleBook";
import { useOfflineBook } from "../../hooks/useOfflineBook";
import styles from "./OfflineBookButton.module.css";

export default function OfflineBookButton({ book, data, preview = false }: {
  book: string; data: BibleBook; preview?: boolean;
}) {
  const { state, save, refresh } = useOfflineBook(book, data, !preview);
  const descriptionId = useId();
  const busy = !preview && (state.phase === "checking" || state.phase === "saving");
  const saved = state.phase === "saved";
  const error = state.phase === "error";
  const label = preview ? "Save book offline" : state.phase === "checking" ? "Checking offline status…" :
    state.phase === "saving" ? "Saving…" : saved ? "Available offline" :
    error ? "Retry offline saving" : "Save book offline";
  return (
    <div className={styles.offlineControl}>
      <button type="button" disabled={busy || saved} aria-describedby={descriptionId}
        aria-label={`${label}: ${book}`} aria-busy={busy} aria-disabled={preview || busy || saved}
        onClick={preview ? undefined : error && state.failedAction === "check" ? refresh : save}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none"
          stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          {saved ? <path d="m5 12 4 4L19 6" /> :
            <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M4 16v4h16v-4" /></>}
        </svg>
        <span className={styles.buttonLabel}>{label}</span>
      </button>
      <p id={descriptionId} role="status" aria-live="polite"
        className={`${styles.details} ${error && !preview ? styles.error : ""}`}>
        {preview ? "Offline saving is available in the published app, not development preview." :
          error ? state.message : saved ? `${book} is saved on this device.` :
          state.phase === "saving" ? `Saving all ${data.chapters.length} chapters…` :
          `Save all ${data.chapters.length} chapters for offline reading.`}
      </p>
    </div>
  );
}
