import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import MiddleEastMap, { loadBaseMap } from "../components/Map/MiddleEastMap";
import styles from "../components/Map/MiddleEastMap.module.css";
import { findPlace } from "../data/strongsDictionary";
import type { PlaceLocation } from "../types/BibleBook";
import { namesDiffer, placeCertainty, placeKind, placeSite, returnLabel, safeReturnPath } from "../utils/places";

type PlaceState =
  | { status: "loading" }
  | { status: "ready"; location: PlaceLocation }
  | { status: "missing" }
  | { status: "error" };

/**
 * The Bible lands map. `/Map?place=<id>&name=<as read>&from=<page>` (from the Strong's dialog) shows one place;
 * the address carries everything, so the link can be shared, bookmarked or reloaded.
 */
const BibleMap = () => {
  const [params] = useSearchParams();
  const placeId = params.get("place");
  const said = params.get("name")?.trim().slice(0, 80) ?? "";
  const from = safeReturnPath(params.get("from"));
  const [state, setState] = useState<PlaceState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!placeId) return;
    let current = true;
    setState({ status: "loading" });
    loadBaseMap().catch(() => undefined); // fetch the map alongside the place; errors show in the map itself
    findPlace(placeId).then(
      (location) => {
        if (current) setState(location ? { status: "ready", location } : { status: "missing" });
      },
      (error: unknown) => {
        console.error("Place data unavailable:", error);
        if (current) setState({ status: "error" });
      });
    return () => {
      current = false;
    };
  }, [placeId, attempt]);

  // Move focus to the place's name, so keyboard and screen reader users start there.
  useEffect(() => {
    if (state.status === "ready") headingRef.current?.focus();
  }, [state]);

  if (!placeId) return <MiddleEastMap fill />;

  const back = from && <Link className={styles.back} to={from}>← {returnLabel(from)}</Link>;

  if (state.status !== "ready") {
    return (
      <section className={styles.placeInfo}>
        {back}
        {state.status === "loading" && <p role="status" className={styles.status}>Loading the map…</p>}
        {state.status === "missing" && (
          <p role="alert" className={styles.status}>
            That place isn’t in the map data. <Link to="/Map">Show the whole map</Link>
          </p>
        )}
        {state.status === "error" && (
          <p role="alert" className={styles.status}>
            The place couldn’t be loaded. Check your connection and try again.{" "}
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </p>
        )}
      </section>
    );
  }

  const { location } = state;
  const title = said || location.name;
  // One line of details keeps the heading short, so the map gets the screen. Short parts stay whole
  // when the line wraps on a phone ("Confidence: 100%", not "Confidence:" / "100%").
  const details: { text: string; whole: boolean }[] = [
    { text: placeKind(location), whole: true },
    { text: placeSite(location), whole: false },
    { text: namesDiffer(title, location.name) ? `Also called ${location.name}` : "", whole: true },
    { text: placeCertainty(location), whole: true },
  ].filter((part) => part.text);
  return (
    <>
      <section className={styles.placeInfo} aria-labelledby="place-title">
        {back}
        <h1 id="place-title" ref={headingRef} tabIndex={-1} className={styles.placeTitle}>{title}</h1>
        <p className={styles.details}>
          {details.map((part, index) => (
            <span key={part.text}>
              {index > 0 && " · "}
              {part.whole ? <span className={styles.whole}>{part.text}</span> : part.text}
            </span>
          ))}
        </p>
      </section>
      <MiddleEastMap place={location} label={title} fill>
        {location.bands && <p className={styles.legend}>Darker shading: where it most likely was</p>}
        <p className={styles.credits}>
          Places:{" "}
          <a href="https://www.openbible.info/geo/" target="_blank" rel="noreferrer">OpenBible.info</a>{" "}
          (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>)
          {location.credit === "osm" && (
            <>
              {" "}· Shape ©{" "}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>{" "}
              contributors (ODbL)
            </>
          )}
          {" "}· Map: Natural Earth
        </p>
      </MiddleEastMap>
    </>
  );
};

export default BibleMap;
