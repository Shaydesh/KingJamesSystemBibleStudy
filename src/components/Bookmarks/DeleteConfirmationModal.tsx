import { useId, useRef } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import styles from '../Bookmarks/DeleteConfirmationModal.module.css';

export const DeleteConfirmationModal = ({
  onClose,
}: {
  onClose: () => void;
}) => {
  const titleId = useId();
  const okButton = useRef<HTMLButtonElement>(null);
  const dialogRef = useDialogFocus(true, onClose, okButton);

  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).classList.contains(styles.modal)) {
      onClose();
    }
  };

  return (
    <div className={styles.modal} onClick={handleOverlayClick}>
      <div className={styles.modalContent} ref={dialogRef} role="dialog"
        aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          &times;
        </button>
        <h2 id={titleId}>Bookmark Deleted</h2>
        <button type="button" ref={okButton} onClick={onClose}>Ok</button>
      </div>
    </div>
  );
};
