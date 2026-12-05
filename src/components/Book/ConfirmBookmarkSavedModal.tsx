import { useId, useRef } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import styles from "./ConfirmBookmarkSavedModal.module.css";

interface ConfirmBookmarkSavedModalProps {
  confirmBookmarkSavedModalOpen: boolean,
  closeConfirmModal: () => void,

}

const ConfirmBookmarkSavedModal: React.FC<ConfirmBookmarkSavedModalProps> = ({
  confirmBookmarkSavedModalOpen,
  closeConfirmModal,
}) => {
  const titleId = useId();
  const okButton = useRef<HTMLButtonElement>(null);
  const dialogRef = useDialogFocus(confirmBookmarkSavedModalOpen, closeConfirmModal, okButton);

  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).classList.contains(styles.modal)) {
      closeConfirmModal();
    }
  };

  return (
    <>
      {confirmBookmarkSavedModalOpen && (
        <div className={styles.modal} onClick={handleOverlayClick}>
          <div className={styles.modalContent} ref={dialogRef} role="dialog"
            aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
            <button type="button" className={styles.close} onClick={closeConfirmModal} aria-label="Close">
              &times;
            </button>
            <h2 id={titleId}>Bookmark Saved</h2>
            <button type="button" ref={okButton} onClick={closeConfirmModal}>Ok</button>
          </div>
        </div>
      )}
    </>
  );
};

export default ConfirmBookmarkSavedModal;
