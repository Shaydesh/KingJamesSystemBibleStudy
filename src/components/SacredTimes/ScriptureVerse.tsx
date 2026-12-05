import React, { useState } from 'react';
import StrongsDefinitionModal from '../Book/StrongsDefinitionModal';
import { useBook } from '../../context/BookContext';
import { lookupStrongsWord } from '../../data/strongsDictionary';
import { StrongsData, Verse } from '../../types/BibleBook';
import styles from './ScriptureVerse.module.css';

interface ScriptureVerseProps {
  book: string;
  chapter: number;
  verse: Verse;
  displayReference: string;
}

export const ScriptureVerse: React.FC<ScriptureVerseProps> = ({
  book,
  chapter,
  verse,
  displayReference
}) => {
  const { selectPassage } = useBook();

  const [strongsModalOpen, setStrongsModalOpen] = useState(false);
  const [strongsData, setStrongsData] = useState<StrongsData[]>([]);
  const [currentStrongsIndex, setCurrentStrongsIndex] = useState(0);
  const [strongsError, setStrongsError] = useState<string | null>(null);

  const handleReferenceClick = () => {
    selectPassage(book, chapter - 1, Number(verse.verse));
  };

  const handleWordClick = async (strongsRefs: string[]) => {
    const { entries, error } = await lookupStrongsWord(strongsRefs);
    if (entries.length === 0 && !error) return; // A word without Strong's numbers.
    setStrongsError(error);
    setStrongsData(entries);
    setCurrentStrongsIndex(0);
    setStrongsModalOpen(true);
  };

  const openBookmarkModal = () => {
    // Not used in this context, but required by StrongsDefinitionModal
  };

  return (
    <div className={styles.verseContainer}>
      <p className={styles.verseText}>
        <span className={styles.verseNumber}>{verse.verse}</span>{' '}
        {verse.v && Array.isArray(verse.v) ? (
          <>
            {verse.v.map((phraseData, phraseIndex) => {
              const phrase = phraseData[0];
              const strongsRefs = phraseData[1];

              return (
                <React.Fragment key={phraseIndex}>
                  <button
                    type="button"
                    className={styles.clickableWord}
                    onClick={() => handleWordClick(strongsRefs)}
                  >
                    {phrase}
                  </button>
                  {phraseIndex < verse.v.length - 1 ? ' ' : ''}
                </React.Fragment>
              );
            })}
          </>
        ) : (
          verse.text
        )}{' '}
        <span
          className={styles.reference}
          onClick={handleReferenceClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault(); // Space would otherwise scroll the page.
              handleReferenceClick();
            }
          }}
        >
          — {displayReference}
        </span>
      </p>

      <StrongsDefinitionModal
        strongsModalOpen={strongsModalOpen}
        strongsData={strongsData}
        setStrongsModalOpen={setStrongsModalOpen}
        setStrongsData={setStrongsData}
        setCurrentStrongsIndex={setCurrentStrongsIndex}
        currentStrongsIndex={currentStrongsIndex}
        selectedVerse={verse}
        openBookmarkModal={openBookmarkModal}
        loadError={strongsError}
      />
    </div>
  );
};
