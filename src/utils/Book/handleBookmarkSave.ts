import { saveBookmark } from "../../DB";
import { Verse } from "../../types/BibleBook";

/** Saves the bookmark, then closes the dialog and confirms. Failures reach the
 *  caller, which keeps the dialog open and tells the reader. */
export const handleBookmarkSave = async (
  selectedVerse: Verse | null,
  book: string,
  currentChapter: number,
  topic: string,
  topics: string[],
  setTopics: React.Dispatch<React.SetStateAction<string[]>>,
  setTopic: React.Dispatch<React.SetStateAction<string>>,
  closeBookmarkModal: () => void,
  openConfirmModal: () => void
): Promise<void> => {
  if (!selectedVerse?.verse) return;
  const verseId = `${book}_${currentChapter + 1}_${selectedVerse.verse}`;
  await saveBookmark(book, currentChapter + 1, selectedVerse.verse, topic, verseId);
  // Update topics list if the topic is new
  if (topic && !topics.includes(topic)) {
    setTopics((prevTopics) => [...prevTopics, topic]);
  }
  setTopic(""); // Clear topic after saving
  closeBookmarkModal();
  openConfirmModal();
}
