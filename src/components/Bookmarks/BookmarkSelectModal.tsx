import React, { useId } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import styles from "./BookmarkSelectModal.module.css";

interface BookmarkSelectModalProps {
  selectedBook: string;
  selectedChapter: number;
  selectedVerse: number;
  deleting: boolean;
  error: string | null;
  onClose: () => void;
  onNavigate: () => void;
  onDelete: () => void;
}

export const BookmarkSelectModal: React.FC<BookmarkSelectModalProps> = ({
  selectedBook,
  selectedChapter,
  selectedVerse,
  deleting,
  error,
  onClose,
  onNavigate,
  onDelete,
}) => {
  const titleId = useId();
  const dialogRef = useDialogFocus(true, onClose);

  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).classList.contains(styles.modal)) {
      onClose();
    }
  };

  return (
    <div className={styles.modal} onClick={handleOverlayClick}>
      <div className={styles.modalContent} ref={dialogRef} role="dialog"
        aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close bookmark menu">
          &times;
        </button>
        <h2 id={titleId}>Bookmark Menu</h2>
        <p>What would you like to do with this Bookmark?</p>
        <p>
          {selectedBook}, Chapter {selectedChapter}, Verse {selectedVerse}
        </p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button type="button" onClick={onNavigate}>Navigate to</button>
        <button type="button" onClick={onDelete} disabled={deleting}>
          {deleting ? "Deleting…" : "Delete"}
        </button>
      </div>
    </div>
  );
};
