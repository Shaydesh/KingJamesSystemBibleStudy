import React, { useRef, useCallback, useEffect, useId, useState } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { Verse } from "../../types/BibleBook";
import { handleBookmarkSave } from "../../utils/Book/handleBookmarkSave";
import styles from "./SaveBookmarkModal.module.css";

interface SaveBookmarkModalProps {
  bookmarkModalOpen: boolean,
  selectedVerse: Verse | null,
  closeBookmarkModal: () => void,
  book: string,
  currentChapter: number,
  setTopic: React.Dispatch<React.SetStateAction<string>>,
  setFilteredTopics: React.Dispatch<React.SetStateAction<string[]>>,
  topics: string[],
  topic: string,
  filteredTopics: string[],
  setTopics: React.Dispatch<React.SetStateAction<string[]>>,
  setConfirmBookmarkSavedModalOpen: React.Dispatch<React.SetStateAction<boolean>>,
}

const SaveBookmarkModal: React.FC<SaveBookmarkModalProps> = ({
  setTopic,
  setFilteredTopics,
  topics,
  bookmarkModalOpen,
  selectedVerse,
  book,
  currentChapter,
  closeBookmarkModal,
  topic,
  filteredTopics,
  setTopics,
  setConfirmBookmarkSavedModalOpen,

}) => {
  const open = bookmarkModalOpen && !!selectedVerse;
  const titleId = useId();
  const topicInput = useRef<HTMLInputElement>(null);
  const dialogRef = useDialogFocus(open, closeBookmarkModal, topicInput);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Each time the dialog opens, start without a message from an earlier attempt.
  useEffect(() => {
    if (open) setSaveError(null);
  }, [open]);

  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).classList.contains(styles.modal)) {
      closeBookmarkModal();
    }
  };

  // Debounce timer ref for topic filtering
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Debounced filter function
  const filterTopics = useCallback((inputValue: string) => {
    if (inputValue.trim() === "") {
      setFilteredTopics([]);
    } else {
      const filtered: string[] = topics.filter((t) =>
        t.toLowerCase().includes(inputValue.toLowerCase()),
      );
      setFilteredTopics(filtered);
    }
  }, [topics, setFilteredTopics]);

  const handleTopicChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputValue = e.target.value;
    setTopic(inputValue); // Update immediately for responsive typing

    // Clear previous debounce timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Debounce the filtering (300ms delay)
    debounceTimerRef.current = setTimeout(() => {
      filterTopics(inputValue);
    }, 300);
  };

  const handleTopicSelect = (selectedTopic: string) => {
    setTopic(selectedTopic); // Set the selected topic
    setFilteredTopics([]); // Clear the suggestions list
  };

  const openConfirmModal = () => {
    setConfirmBookmarkSavedModalOpen(true);
  };

  // Keep the dialog open on failure so the reader knows the bookmark wasn't saved.
  const save = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await handleBookmarkSave(selectedVerse, book, currentChapter, topic, topics, setTopics, setTopic,
        closeBookmarkModal, openConfirmModal);
    } catch (error) {
      console.error("Error saving bookmark:", error);
      setSaveError("The bookmark could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {bookmarkModalOpen && selectedVerse && (
        <div className={styles.modal} onClick={handleOverlayClick}>
          <div className={styles.modalContent} ref={dialogRef} role="dialog"
            aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
            <button type="button" className={styles.close} onClick={closeBookmarkModal}
              aria-label="Close bookmark dialog">
              &times;
            </button>
            <h2 id={titleId}>Bookmark Verse</h2>
            <p>Do you want to save this verse as a bookmark?</p>
            <p>
              {book}, Chapter {currentChapter + 1}, Verse{" "}
              {selectedVerse.verse}
            </p>

            <p>{selectedVerse.text}</p>

            <div className={styles.topicSearch}>
              <input
                ref={topicInput}
                id="topic-input"
                aria-label="Bookmark topic"
                type="text"
                value={topic}
                onChange={handleTopicChange}
                placeholder="Type a topic..."
              />
              {filteredTopics.length > 0 && (
                <ul className={styles.suggestionsList} aria-label="Matching topics">
                  {filteredTopics.map((suggestedTopic, index) => (
                    <li key={index}>
                      <button type="button" onClick={() => handleTopicSelect(suggestedTopic)}>
                        {suggestedTopic}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {saveError && <p role="alert" className={styles.error}>{saveError}</p>}
            <button type="button" onClick={save} disabled={saving}>
              {saving ? "Saving…" : "Yes, Save"}
            </button>
            <button type="button" onClick={closeBookmarkModal}>No, Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}

export default SaveBookmarkModal
