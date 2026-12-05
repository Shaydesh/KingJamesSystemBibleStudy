import React, { useState } from 'react';
import StrongsDefinitionModal from '../Book/StrongsDefinitionModal';
import { useBook } from '../../context/BookContext';
import { lookupStrongsWord } from '../../data/strongsDictionary';
import { StrongsData, Verse } from '../../types/BibleBook';
import styles from './ScriptureVerse.module.css';

interface ScripturePassageProps {
  book: string;
  chapter: number;
  verses: Verse[];
  displayReference: string;
  linkToVerse: number;
}

export const ScripturePassage: React.FC<ScripturePassageProps> = ({
  book,
  chapter,
  verses,
  displayReference,
  linkToVerse
}) => {
  const { selectPassage } = useBook();

  const [strongsModalOpen, setStrongsModalOpen] = useState(false);
  const [strongsData, setStrongsData] = useState<StrongsData[]>([]);
  const [currentStrongsIndex, setCurrentStrongsIndex] = useState(0);
  const [selectedVerse, setSelectedVerse] = useState<Verse | null>(null);
  const [strongsError, setStrongsError] = useState<string | null>(null);

  const handleReferenceClick = () => {
    selectPassage(book, chapter - 1, linkToVerse);
  };

  const handleWordClick = async (strongsRefs: string[], verse: Verse) => {
    const { entries, error } = await lookupStrongsWord(strongsRefs);
    if (entries.length === 0 && !error) return; // A word without Strong's numbers.
    setStrongsError(error);
    setSelectedVerse(verse);
    setStrongsData(entries);
    setCurrentStrongsIndex(0);
    setStrongsModalOpen(true);
  };

  const openBookmarkModal = () => {
    // Not used in this context, but required by StrongsDefinitionModal
  };

  return (
    <div className={styles.passageContainer}>
      {verses.map((verse, verseIndex) => (
        <p key={verseIndex} className={styles.verseText}>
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
                      onClick={() => handleWordClick(strongsRefs, verse)}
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
          )}
          {verseIndex === verses.length - 1 && (
            <>
              {' '}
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
            </>
          )}
        </p>
      ))}

      <StrongsDefinitionModal
        strongsModalOpen={strongsModalOpen}
        strongsData={strongsData}
        setStrongsModalOpen={setStrongsModalOpen}
        setStrongsData={setStrongsData}
        setCurrentStrongsIndex={setCurrentStrongsIndex}
        currentStrongsIndex={currentStrongsIndex}
        selectedVerse={selectedVerse}
        openBookmarkModal={openBookmarkModal}
        loadError={strongsError}
      />
    </div>
  );
};
