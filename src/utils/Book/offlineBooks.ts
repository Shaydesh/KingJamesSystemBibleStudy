import bookMap from "../../data/bookMap";
import { BibleBook } from "../../types/BibleBook";
import { isBibleBook } from "./bibleBookData";

// Shared storage contract with public/serviceWorker.js. Retain the existing
// cache so previously downloaded books do not need to be downloaded again.
const CACHE_NAME = "bible-study-v152";
export const OFFLINE_BOOKS_CHANGED = "offline-books-changed";

export type StoredBook = { book: string; chapterCount: number; readable: boolean };

function notifyBooksChanged() {
  window.dispatchEvent(new window.Event(OFFLINE_BOOKS_CHANGED));
}

function bookUrl(book: string): string {
  if (!Object.prototype.hasOwnProperty.call(bookMap, book)) throw new Error("Unknown Bible book.");
  return `/books/${encodeURIComponent(bookMap[book])}.json`;
}

async function readerCache(): Promise<Cache> {
  if (!("caches" in window) || !("serviceWorker" in navigator)) {
    throw new Error("Offline storage is unavailable in this browser. You can still read online.");
  }
  const registration = await navigator.serviceWorker.getRegistration("/");
  const worker = registration?.active;
  if (!worker || new URL(worker.scriptURL).pathname !== "/serviceWorker.js" ||
    new URL(worker.scriptURL).origin !== window.location.origin) {
    throw new Error("Offline saving needs the published app. If it is still setting up, try again shortly.");
  }
  const cache = await window.caches.open(CACHE_NAME);
  const shell = await cache.match("/index.html");
  if (!shell?.ok) {
    worker.postMessage("PREPARE_OFFLINE_SHELL");
    throw new Error("The offline reader isn't ready yet. Stay online, then try again shortly.");
  }
  return cache;
}

async function containsBook(cache: Cache, url: string): Promise<boolean> {
  const response = await cache.match(url);
  if (!response?.ok || !/application\/json|\+json/.test(response.headers.get("content-type") || "")) return false;
  try {
    return isBibleBook(await response.json());
  } catch {
    return false;
  }
}

export async function isBookSavedOffline(book: string): Promise<boolean> {
  const url = bookUrl(book);
  return containsBook(await readerCache(), url);
}

export async function saveBookOffline(book: string, data: BibleBook): Promise<void> {
  const url = bookUrl(book);
  if (!isBibleBook(data)) throw new Error("The complete book hasn't loaded yet. Please try again.");
  const cache = await readerCache();
  // The reader already has the entire book, so this needs no second download.
  await cache.put(url, new Response(JSON.stringify(data), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  }));
  if (!await containsBook(cache, url)) throw new Error("The saved copy could not be verified. Please try again.");
  notifyBooksChanged();
}

// Management must still work if the worker or shell is missing. Read only this
// app's existing cache, without creating caches or downloading any book data.
async function storedBooksCache(): Promise<Cache | undefined> {
  if (!("caches" in window)) {
    throw new Error("Offline storage is unavailable in this browser.");
  }
  if (!await window.caches.has(CACHE_NAME)) return undefined;
  return window.caches.open(CACHE_NAME);
}

export async function listSavedBooks(): Promise<StoredBook[]> {
  const cache = await storedBooksCache();
  if (!cache) return [];
  const books: StoredBook[] = [];
  // Read one book at a time to avoid parsing the entire Bible in memory.
  for (const book of Object.keys(bookMap)) {
    const response = await cache.match(bookUrl(book), { ignoreVary: true });
    if (!response) continue;
    let chapterCount = 0;
    let readable = false;
    if (response.ok && /application\/json|\+json/.test(response.headers.get("content-type") || "")) {
      try {
        const data: unknown = await response.json();
        if (isBibleBook(data)) {
          chapterCount = data.chapters.length;
          // Match the same request the reader uses, including Vary semantics.
          readable = Boolean(await cache.match(bookUrl(book)));
        }
      } catch {
        // Keep damaged copies visible so the user can remove them.
      }
    }
    books.push({ book, chapterCount, readable });
  }
  return books;
}

export async function removeSavedBook(book: string): Promise<void> {
  const url = bookUrl(book);
  const cache = await storedBooksCache();
  if (cache) {
    // Exact known book only: never delete the cache, reader assets or bookmarks.
    await cache.delete(url, { ignoreVary: true });
    if (await cache.match(url, { ignoreVary: true })) {
      throw new Error("The stored copy could not be removed. Please try again.");
    }
  }
  notifyBooksChanged();
}

export function offlineErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "QuotaExceededError") return "There isn't enough browser storage to save this book. Free some space and try again.";
    if (error.name === "SecurityError" || error.name === "NotAllowedError") {
      return "Your browser blocked offline storage. Allow site storage and try again.";
    }
    return error.message;
  }
  return "The book could not be saved offline. Please try again.";
}
