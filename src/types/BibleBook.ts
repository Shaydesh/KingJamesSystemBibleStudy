// types/BibleBook.ts
import type { LineString, MultiLineString, MultiPolygon, Polygon } from "geojson";

export interface BibleWord {
  word: string;
  strongs: string[];
}

export type WordEntry = [string, string[]];

export interface Verse {
  verse: string;
  text: string;
  k: number;
  v: WordEntry[];
}

export interface Chapter {
  chapter: string;
  verses: Verse[];
}

export interface BibleBook {
  book: string;
  chapters: Chapter[];
}

export interface StrongsData {
  k: string;
  v: [
    string,
    string,
    string,
    string[],
    string[],
    string[],
    string[],
    number
  ];
  /** Places this word names in the KJV (built by `npm run places` from OpenBible.info data). */
  places?: StrongsPlaceLink[];
}

/** A place a Strong's word names, and the verses where it does. */
export interface StrongsPlaceLink {
  /** OpenBible.info ancient place id: the key into the dictionary's `locations`. */
  id: string;
  /** The place as the KJV names it with this word, e.g. "Dan" or "Red Sea". */
  name: string;
  /** The modern site of its location, e.g. "Jabal al Lawz". */
  site: string;
  /** [longitude, latitude]; for rivers and areas, the point their label sits on. */
  point: [number, number];
  /** The verses (`Verse.k`) where this word names this place. */
  verses: number[];
  /** This word is the place's proper name, so it is offered even without a verse to match. */
  named?: true;
}

/** Where a place is shown on the map: OpenBible's highest-rated site unless `preferred` says otherwise. */
export interface PlaceLocation {
  name: string;
  /** OpenBible.info's name for the place, e.g. "Bethlehem 2". */
  openbible: string;
  /** e.g. "settlement", "mountain", "river", "region", "body of water". */
  type: string;
  site: string;
  /** Modern country; left out for sites at sea and in Israel and the Palestinian territories. */
  country?: string;
  /** OpenBible.info's confidence in this site, 0–1000. */
  score?: number;
  /** "arabia": the Arabian candidate is used instead of the top-rated site. */
  preferred?: string;
  /** Who proposes a location that OpenBible does not list. */
  source?: string;
  /** "osm" when the shape comes from OpenStreetMap. */
  credit?: string;
  point: [number, number];
  /** Rivers, regions, seas and islands have a shape; towns and mountains are a point. */
  geometry?: LineString | MultiLineString | Polygon | MultiPolygon;
  /**
   * The shape is OpenBible's confidence bands for a region whose extent is uncertain: a MultiPolygon of nested
   * areas, outermost (least certain) first. The map shades them darker toward the most likely core.
   */
  bands?: true;
}

//export type StrongsDictionary = Record<string, StrongsData>;

export interface StrongsDictionary {
  dictionary: StrongsData[];
  locations?: Record<string, PlaceLocation>;
}

export interface Bookmark {
  id: number;
  book: string;
  chapter: number;
  verse: number | string;
  topic: string;
  verseId: string;
  date: Date;
}
