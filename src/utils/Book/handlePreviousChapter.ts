export const handlePreviousChapter = (
  currentChapter: number,
  setCurrentChapter: React.Dispatch<React.SetStateAction<number>>,
  setSelectedChapter: React.Dispatch<React.SetStateAction<number>>,
  book: string,
  setVerseContext: React.Dispatch<React.SetStateAction<number>>,
) => {
  if (currentChapter > 0) {
    const newChapter = currentChapter - 1;
    setCurrentChapter(newChapter);
    setSelectedChapter(newChapter);
    setVerseContext(1);

  }
};
