import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BibleBook } from "../../types/BibleBook";
import OfflineBookButton from "./OfflineBookButton";

/** Keep the loaded book owned by the reader; only its action renders in the header. */
export default function BookOfflineAction({ book, data }: { book: string; data: BibleBook }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setTarget(document.getElementById("book-offline-action"));
  }, []);
  return target ? createPortal(
    <OfflineBookButton book={book} data={data} preview={target.dataset.offlinePreview === "true"} />,
    target,
  ) : null;
}
