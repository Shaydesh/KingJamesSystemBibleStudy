import { BibleBook } from "../../types/BibleBook"; // Assuming you have a type for your bible data
import styles from "./ChapterNavigationModal.module.css";
import { useId, useRef } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";

interface ChapterNavigationModalProps {
  setInputChapter: React.Dispatch<React.SetStateAction<string>>,
  handleChapterChange: (
    currentChapter: number,
    setCurrentChapter: React.Dispatch<React.SetStateAction<number>>,
    setSelectedChapter: React.Dispatch<React.SetStateAction<number>>,
    book: string, bibleData: BibleBook | null, inputChapter: string, closeModal: () => void,
    setVerseContext: React.Dispatch<React.SetStateAction<number>>,) => void,
  modalOpen: boolean,
  handleKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void,
  closeModal: () => void,
  inputChapter: string,
  currentChapter: number,
  setCurrentChapter: React.Dispatch<React.SetStateAction<number>>,
  setSelectedChapter: React.Dispatch<React.SetStateAction<number>>,
  book: string,
  bibleData: BibleBook | null,
  setVerseContext: React.Dispatch<React.SetStateAction<number>>,
}

const ChapterNavigationModal: React.FC<ChapterNavigationModalProps> = ({
  modalOpen,
  setInputChapter,
  handleChapterChange,
  handleKeyDown,
  closeModal,
  inputChapter,
  currentChapter,
  setCurrentChapter,
  setSelectedChapter,
  book,
  bibleData,
  setVerseContext

}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const dialogRef = useDialogFocus(modalOpen, closeModal, inputRef);

  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).classList.contains(styles.modal)) {
      closeModal();
    }
  };

  return (
    <>
      {modalOpen && (
        <div className={styles.modal} onClick={handleOverlayClick}>
          <div className={styles.modalContent} ref={dialogRef} role="dialog"
            aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
            <button type="button" className={styles.close} onClick={closeModal} aria-label="Close chapter selection">
              &times;
            </button>
            <h2 id={titleId}>Enter Chapter Number</h2>
            <div className={styles.topicSearch}>
              <input
                ref={inputRef}
                aria-label="Chapter number"
                type="number"
                value={inputChapter}
                onChange={(e) => setInputChapter(e.target.value)}
                placeholder="Chapter number"
                onKeyDown={handleKeyDown} // Add this line
              />
            </div>
            <button onClick={() => handleChapterChange(currentChapter, setCurrentChapter, setSelectedChapter, book, bibleData, inputChapter, closeModal, setVerseContext)}>Load Chapter</button>
          </div>
        </div>
      )}
    </>
  );
}

export default ChapterNavigationModal;