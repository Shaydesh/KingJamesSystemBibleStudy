import React, { useId, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useBook } from "../../context/BookContext";
import { findStrongsEntries } from "../../data/strongsDictionary";
import { StrongsData, StrongsPlaceLink, Verse } from "../../types/BibleBook";
import styles from "../Book/StrongsDefinitionModal.module.css";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { passageUrl } from "../../utils/Book/passageUrl";
import { placeLinkLabels, placeMapUrl, placesForVerse } from "../../utils/places";

interface StrongsDefinitionModalProps {
  strongsModalOpen: boolean,
  strongsData: StrongsData[],
  setCurrentStrongsIndex: React.Dispatch<React.SetStateAction<number>>,
  setStrongsModalOpen: React.Dispatch<React.SetStateAction<boolean>>,
  setStrongsData: React.Dispatch<React.SetStateAction<StrongsData[]>>,
  currentStrongsIndex: number,
  selectedVerse: Verse | null,
  openBookmarkModal: (verse: Verse) => void,
  /** Shown instead of a definition when the dictionary couldn't be loaded. */
  loadError?: string | null,
}

const StrongsDefinitionModal: React.FC<StrongsDefinitionModalProps> = ({
  strongsModalOpen,
  strongsData,
  setStrongsModalOpen,
  setStrongsData,
  setCurrentStrongsIndex,
  currentStrongsIndex,
  selectedVerse,
  openBookmarkModal,
  loadError,
}) => {
  const { book, chapter, selectPassage } = useBook();
  const navigate = useNavigate();
  const location = useLocation();

  // History stack for back navigation
  const [strongsHistory, setStrongsHistory] = useState<StrongsData[][]>([]);

  // Normalize book names from Strong's format (e.g., "2 Kings") to app format (e.g., "II Kings")
  const normalizeBookName = (bookName: string): string => {
    const bookNameMap: Record<string, string> = {
      "1 Samuel": "I Samuel",
      "2 Samuel": "II Samuel",
      "1 Kings": "I Kings",
      "2 Kings": "II Kings",
      "1 Chronicles": "I Chronicles",
      "2 Chronicles": "II Chronicles",
      "1 Corinthians": "I Corinthians",
      "2 Corinthians": "II Corinthians",
      "1 Thessalonians": "I Thessalonians",
      "2 Thessalonians": "II Thessalonians",
      "1 Timothy": "I Timothy",
      "2 Timothy": "II Timothy",
      "1 Peter": "I Peter",
      "2 Peter": "II Peter",
      "1 John": "I John",
      "2 John": "II John",
      "3 John": "III John",
    };
    return bookNameMap[bookName] || bookName;
  };

  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).classList.contains(styles.modal)) {
      closeStrongsModal();
    }
  };

  const closeStrongsModal = () => {
    setStrongsModalOpen(false);
    setStrongsData([]);
    setStrongsHistory([]);
  };

  const titleId = useId();
  const dialogRef = useDialogFocus(strongsModalOpen, closeStrongsModal);

  // Parse reference string like "Genesis 1:1" and navigate to the book
  const handleNavigateToReference = (reference: string) => {
    // Match pattern: "Book Name Chapter:Verse"
    const match = reference.match(/^(.+?)\s+(\d+):(\d+)$/);
    if (match) {
      const [, rawBookName, chapter, verse] = match;
      const bookName = normalizeBookName(rawBookName);
      selectPassage(bookName, Number(chapter) - 1, Number(verse));
      closeStrongsModal();
    }
  };

  // Navigate to a Strong's number from etymology
  const handleStrongsNumberClick = async (strongsNum: string) => {
    const [entry] = await findStrongsEntries([strongsNum]).catch((): StrongsData[] => []);
    if (entry) {
      // Save current data to history
      setStrongsHistory((prev) => [...prev, strongsData]);
      // Show the new Strong's entry
      setStrongsData([entry]);
      setCurrentStrongsIndex(0);
    }
  };

  // Go back to previous Strong's entry
  const handleStrongsBack = () => {
    if (strongsHistory.length > 0) {
      const previousData = strongsHistory[strongsHistory.length - 1];
      setStrongsHistory((prev) => prev.slice(0, -1));
      setStrongsData(previousData);
      setCurrentStrongsIndex(0);
    }
  };

  // Parse etymology text and make Strong's numbers clickable
  const renderEtymologyWithLinks = (etymologyArray: string[] | undefined) => {
    if (!etymologyArray) return null;

    const text = etymologyArray.join(", ");
    // Match H#### or G#### patterns
    const strongsPattern = /([HG]\d+)/g;
    const parts = text.split(strongsPattern);

    return parts.map((part, index) => {
      // Check if this part is a Strong's number (H or G followed by digits)
      if (/^[HG]\d+$/.test(part)) {
        return (
          <button
            type="button"
            key={index}
            className={styles.referenceLink}
            onClick={() => handleStrongsNumberClick(part)}
          >
            {part}
          </button>
        );
      }
      return <span key={index}>{part}</span>;
    });
  };

  const handlePreviousDefinition = () => {
    setCurrentStrongsIndex((prevIndex) => Math.max(prevIndex - 1, 0));
  };

  const handleNextDefinition = () => {
    setCurrentStrongsIndex((prevIndex) =>
      Math.min(prevIndex + 1, strongsData.length - 1),
    );
  };

  // Safely get current entry (guard against empty array)
  const currentEntry = strongsData?.[currentStrongsIndex];
  const originalWord = currentEntry?.v?.[0] || "";

  // The tapped verse decides which place a word means ("Dan" the man or the city). It no longer applies
  // once an etymology link has led to another entry; then every place that entry names is offered.
  const verseK = strongsHistory.length === 0 ? selectedVerse?.k ?? null : null;
  const mapPlaces = placesForVerse(currentEntry, verseK);
  const mapLabels = placeLinkLabels(mapPlaces);

  const handleShowOnMap = (place: StrongsPlaceLink) => {
    // Back from the map returns to the tapped verse in the reader, or to the same page elsewhere (Sacred Times).
    const from = location.pathname.startsWith("/Book/") && selectedVerse
      ? passageUrl(book, chapter, Number(selectedVerse.verse))
      : location.pathname + location.search + location.hash;
    closeStrongsModal();
    navigate(placeMapUrl(place, from));
  };

  // Check for Hebrew characters
  const isHebrew = /[\u0590-\u05FF]/.test(originalWord);

  return (
    <>
      {strongsModalOpen && strongsData && (
        <div className={styles.modal} onClick={handleOverlayClick}>
          <div className={styles.modalContent} ref={dialogRef} role="dialog"
            aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
            {strongsData.length === 1 && (
              <button type="button" className={styles.close} onClick={closeStrongsModal} aria-label="Close Strong’s definition">
                &times;
              </button>
            )}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", }}>

              {strongsData.length > 1 && (

                <button
                  aria-label="Previous definition"
                  onClick={handlePreviousDefinition}
                  disabled={currentStrongsIndex === 0}
                  style={{
                    cursor: "pointer",
                    marginRight: "20px",
                    marginTop: "-20px",
                    padding: "5px 0px",
                    backgroundColor: "white",
                    verticalAlign: "top",
                    border: "none",
                  }}
                >
                  &#10094;{" "}
                  {/* Previous Arrow Glyph (HTML entity for left arrow) */}
                </button>
              )}

              <h2 id={titleId} style={{ whiteSpace: "nowrap" }}>Strong's Definition</h2>

              {strongsData.length > 1 && (
                <button
                  aria-label="Next definition"
                  onClick={handleNextDefinition}
                  disabled={currentStrongsIndex === strongsData.length - 1}
                  style={{
                    cursor: "pointer",
                    marginLeft: "20px",
                    marginTop: "-20px",
                    padding: "5px 0px",
                    backgroundColor: "white",
                    verticalAlign: "top",
                    border: "none",
                  }}
                >
                  &#10095;{" "}
                  {/* Next Arrow Glyph (HTML entity for right arrow) */}
                </button>
              )}

            </div>

            {!currentEntry && loadError && (
              <p role="alert" className={styles.strongsContent}>{loadError}</p>
            )}

            {currentEntry && (
              <>
                <h2>{currentEntry.k}</h2>
                <div className={styles.strongsContent}>
                  <p lang={isHebrew ? "he" : "el"} className={isHebrew ? styles.hebrewText : styles.greekText}>
                    {currentEntry.v[0]}
                  </p>
                  <p>
                    <strong>Transliteration:</strong>{" "}
                    {currentEntry.v[1]}
                  </p>
                  <p>
                    <strong>Pronunciation:</strong>{" "}
                    {currentEntry.v[2]}
                  </p>
                  <p>
                    <strong>Etymology:</strong>{" "}
                    {renderEtymologyWithLinks(currentEntry.v[3])}
                  </p>
                  <p>
                    <strong>Definition:</strong>{" "}
                    {currentEntry.v[4]?.join(", ")}
                  </p>
                  <p>
                    <strong>Usage:</strong>{" "}
                    {currentEntry.v[5]?.join(", ")}
                  </p>
                  {mapPlaces.length > 0 && (
                    <p>
                      <strong>Map:</strong>{" "}
                      {mapPlaces.map((place, index) => (
                        <span key={place.id}>
                          <button
                            type="button"
                            className={styles.referenceLink}
                            aria-label={`Show ${mapLabels[index]} on the map`}
                            onClick={() => handleShowOnMap(place)}
                          >
                            {mapPlaces.length === 1 ? `Show ${mapLabels[index]} on the map` : mapLabels[index]}
                          </button>
                          {index < mapPlaces.length - 1 && ", "}
                        </span>
                      ))}
                    </p>
                  )}
                  <p>
                    <strong>Strong's Num. First Appears:</strong>{" "}
                    {currentEntry.v[6]?.map((ref, index) => (
                      <span key={index}>
                        <button
                          type="button"
                          className={styles.referenceLink}
                          onClick={() => handleNavigateToReference(ref)}
                        >
                          {ref}
                        </button>
                        {index < (currentEntry.v[6]?.length || 0) - 1 && ", "}
                      </span>
                    ))}
                  </p>
                  <p>
                    <strong>Times Strong's Num. Appears:</strong>{" "}
                    {currentEntry.v[7]}
                  </p>
                </div>
              </>
            )}

            <div style={{ marginTop: "20px", textAlign: "center" }}>
              <button
                onClick={() => {
                  if (strongsHistory.length > 0) {
                    // Go back to previous Strong's entry
                    handleStrongsBack();
                  } else {
                    // No history, just close the modal
                    closeStrongsModal();
                  }
                }}
                style={{ marginRight: "10px" }}
              >
                Back {strongsHistory.length > 0 && `(${strongsHistory.length})`}
              </button>
              <button onClick={closeStrongsModal}>Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default StrongsDefinitionModal