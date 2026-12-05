import { useCallback } from "react";
import { GroupedBookmarkList } from "../components/Bookmarks/BookmarkList";
import { BookmarkSelectModal } from "../components/Bookmarks/BookmarkSelectModal";
import { DeleteConfirmationModal } from "../components/Bookmarks/DeleteConfirmationModal";
import { useBook } from "../context/BookContext";
import { useBookmarkModal } from "../hooks/useBookmarkModal";
import { useBookmarks } from "../hooks/useBookmarks";
import { groupBookmarksByTopic } from "../utils/Bookmarks/groupBookmarksByTopic";
import { handleBookmarkDelete } from "../utils/Bookmarks/handleBookmarkDelete";

const Bookmarks = () => {
  const { selectPassage } = useBook();

  const { bookmarks, setBookmarks, loading, setLoading } = useBookmarks();
  const {
    modalOpen,
    confirmDeleteModalOpen,
    selectedBook,
    selectedChapter,
    selectedVerse,
    selectedBookmarkId,
    hasDeleted,
    setHasDeleted,
    deleteError,
    setDeleteError,
    openModal,
    closeModal,
    openDeleteModal,
    closeDeleteModal,
  } = useBookmarkModal();

  const handleNavigate = useCallback((bookName: string, Chapter: number, Verse: number) => {
    try {
      console.log("Navigate clicked verse " + Verse);
      selectPassage(bookName, Chapter - 1, Verse);
    } catch (error) {
      console.error("Error navigating:", error); // Handle the error
    } finally {
      // This will always run, regardless of whether an error occurred
      console.log("Navigation attempt finished.");
    }
  }, [selectPassage]);

  const groupedBookmarks = groupBookmarksByTopic(bookmarks);

  // Loading and rendering logic
  return (
    <div className="bookmarks-container">
      <h1 className="bookmarks-title">Bookmarks</h1>
      {loading ? (
        <p>Loading bookmarks...</p> // Show loading text while bookmarks are being fetched
      ) : (
        <>
          <GroupedBookmarkList
            groupedBookmarks={groupedBookmarks}
            onBookmarkClick={openModal}
          />

          {modalOpen && (
            <BookmarkSelectModal
              selectedBook={selectedBook}
              selectedChapter={selectedChapter}
              selectedVerse={selectedVerse}
              deleting={hasDeleted}
              error={deleteError}
              onClose={closeModal}
              onNavigate={() => handleNavigate(selectedBook, selectedChapter, selectedVerse)}
              onDelete={() =>
                handleBookmarkDelete(
                  selectedBookmarkId,
                  hasDeleted,
                  setBookmarks,
                  setHasDeleted,
                  setDeleteError,
                  openDeleteModal,
                  closeModal
                )
              }
            />
          )}

          {confirmDeleteModalOpen && (
            <DeleteConfirmationModal
              onClose={closeDeleteModal}
            />
          )}
        </>
      )}
    </div>
  );
};

export default Bookmarks;
