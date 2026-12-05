import { deleteBookmark } from "../../DB";
import { Bookmark } from "../../types/BibleBook";

/** Deletes the bookmark. The menu closes and "Bookmark Deleted" shows only after it
 *  succeeds; on failure the menu stays open with a message so the reader can retry. */
export const handleBookmarkDelete = async (
  selectedBookmarkId: number,
  hasDeleted: boolean,
  setBookmarks: React.Dispatch<React.SetStateAction<Bookmark[]>>,
  setHasDeleted: React.Dispatch<React.SetStateAction<boolean>>,
  setDeleteError: React.Dispatch<React.SetStateAction<string | null>>,
  openDeleteModal: () => void,
  closeModal: () => void,
): Promise<void> => {
  if (!selectedBookmarkId || hasDeleted) return; // Already deleting.
  setHasDeleted(true);
  setDeleteError(null);
  try {
    await deleteBookmark(selectedBookmarkId);
  } catch (error) {
    console.error("Error deleting bookmark:", error);
    setHasDeleted(false);
    setDeleteError("The bookmark could not be deleted. Please try again.");
    return;
  }
  setBookmarks((current) => current.filter((bookmark) => bookmark.id !== selectedBookmarkId));
  closeModal();
  openDeleteModal();
};
