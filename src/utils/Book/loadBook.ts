import { BibleBook } from "../../types/BibleBook";

export class BookLoadError extends Error {
  constructor(
    public kind: "network" | "http" | "format",
    public url: string,
    message: string,
    public status?: number,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = "BookLoadError";
  }
}

export async function loadBook(fileName: string, signal?: AbortSignal): Promise<BibleBook> {
  const url = `/books/${encodeURIComponent(fileName)}.json`;
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new BookLoadError("network", url,
      "The download was interrupted. Check your connection and try again.", undefined, cause);
  }
  if (!response.ok) {
    throw new BookLoadError("http", url,
      `The server returned HTTP ${response.status}. Please try again.`, response.status);
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json") && !contentType.includes("+json")) {
    throw new BookLoadError("format", url,
      "The server did not return Bible data. Please try again.", response.status);
  }
  let data: BibleBook;
  try {
    data = await response.json();
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new BookLoadError("format", url,
      "The Bible data could not be read. Please try again.", response.status, cause);
  }
  if (!data || typeof data.book !== "string" || !Array.isArray(data.chapters) ||
    !data.chapters.length || !data.chapters.every((chapter) => chapter && Array.isArray(chapter.verses))) {
    throw new BookLoadError("format", url,
      "The downloaded file is not a valid Bible book. Please try again.", response.status);
  }
  return data;
}