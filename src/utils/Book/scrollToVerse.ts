export const scrollToVerse = (book: string, chapter: number, verse: string | number, focus = false) => {
  const verseId = `${book}_${Number(chapter) + 1}_${verse}`;
  const verseElement = document.getElementById(verseId.toString());

  if (verseElement) {
    if (focus) {
      verseElement.tabIndex = -1;
      verseElement.focus({ preventScroll: true });
    }
    verseElement.scrollIntoView({ behavior: "smooth", block: "center" });
    return true;
  }
  return false;
};