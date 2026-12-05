// useBookmarkModal.ts
import { useState } from "react";

export const useBookmarkModal = () => {
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDeleteModalOpen, setConfirmDeleteModalOpen] = useState(false);
  const [selectedChapter, setChapter] = useState(0);
  const [selectedVerse, setSelectedVerse] = useState(0);
  const [selectedBook, setSelectedBook] = useState("");
  const [selectedBookmarkId, setSelectedBookmarkId] = useState(0);
  const [hasDeleted, setHasDeleted] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Opening the menu only selects this bookmark. The reader's passage changes
  // when "Navigate to" is chosen, not before.
  const openModal = (book: string, chapter: number, verse: number, id: number) => {
    setSelectedBook(book);
    setChapter(chapter);
    setSelectedVerse(verse);
    setSelectedBookmarkId(id);
    setHasDeleted(false);
    setDeleteError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setHasDeleted(false);
    setDeleteError(null);
  };

  const openDeleteModal = () => setConfirmDeleteModalOpen(true);
  const closeDeleteModal = () => setConfirmDeleteModalOpen(false);

  return {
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
  };
};
