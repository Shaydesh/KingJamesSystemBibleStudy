import bookNameToFileName from "../../data/bookMap";
import { BibleBook } from "../../types/BibleBook";

export interface Passage {
  book: string;
  chapter: number; // Context and data arrays use zero-based chapters.
  verse: number;
  passageError: string | null;
}

export const isKnownBook = (book: string) =>
  Object.prototype.hasOwnProperty.call(bookNameToFileName, book);

export function passageUrl(book: string, chapter = 0, verse = 1): string {
  return `/Book/${encodeURIComponent(book)}?chapter=${chapter + 1}&verse=${verse}`;
}

function positiveInteger(params: URLSearchParams, name: string): number | null {
  if (!params.has(name)) return 1;
  const values = params.getAll(name);
  const value = values[0];
  if (values.length !== 1 || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

export function readPassageUrl(pathname: string, search: string): Passage | null {
  const match = pathname.match(/^\/Book\/([^/]+)\/?$/i);
  if (!match) return null;
  let book: string;
  try {
    book = decodeURIComponent(match[1]);
  } catch {
    return { book: "", chapter: 0, verse: 1, passageError: "The book name in this link is invalid." };
  }
  const params = new URLSearchParams(search);
  const chapter = positiveInteger(params, "chapter");
  const verse = positiveInteger(params, "verse");
  const passageError = !isKnownBook(book)
    ? `Unknown Bible book: ${book}.`
    : chapter === null || verse === null
      ? "Chapter and verse must each be a positive whole number."
      : null;
  return { book, chapter: (chapter ?? 1) - 1, verse: verse ?? 1, passageError };
}

export function passageBoundsError(data: BibleBook | null, chapter: number, verse: number): string | null {
  if (!data) return null;
  const selectedChapter = data.chapters[chapter];
  if (!selectedChapter) return `Chapter ${chapter + 1} does not exist in this book.`;
  if (!selectedChapter.verses.some((entry) => Number(entry.verse) === verse)) {
    return `Verse ${verse} does not exist in chapter ${chapter + 1}.`;
  }
  return null;
}
