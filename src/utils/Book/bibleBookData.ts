import { BibleBook } from "../../types/BibleBook";

export function isBibleBook(data: unknown): data is BibleBook {
  if (!data || typeof data !== "object") return false;
  const book = data as BibleBook;
  return typeof book.book === "string" && Array.isArray(book.chapters) &&
    book.chapters.length > 0 && book.chapters.every((chapter) => chapter && Array.isArray(chapter.verses));
}
