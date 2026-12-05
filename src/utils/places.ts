import type { PlaceLocation, StrongsData, StrongsPlaceLink } from "../types/BibleBook";
import { readPassageUrl } from "./Book/passageUrl";

/**
 * The places to offer on the map for a Strong's entry.
 * - From a verse (`Verse.k`): only the places this word names in that verse. So "Dan" the son of Jacob
 *   (Genesis 30:6) gets none while the city of Dan (Genesis 14:14) does, and the same Hebrew word is the
 *   Red Sea in Exodus 13:18 but the reeds ("flags") in Exodus 2:3.
 * - Without a verse (an entry opened from an etymology link): every place this word is the proper name of.
 * Places that share a name and a modern site are offered once.
 */
export function placesForVerse(entry: StrongsData | undefined, verseK: number | null | undefined): StrongsPlaceLink[] {
  const links = entry?.places ?? [];
  const chosen = verseK == null
    ? links.filter((link) => link.named)
    : links.filter((link) => link.verses.includes(verseK));
  const seen = new Set<string>();
  return chosen.filter((link) => {
    const key = `${link.name}|${link.site}|${link.point.join(",")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const squash = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");

/** Link text per place, adding the modern site where two places share a name: "Beth-lehem (Beit Lahm)". */
export function placeLinkLabels(links: StrongsPlaceLink[]): string[] {
  return links.map((link) => {
    const shared = links.filter((other) => other.name === link.name).length > 1;
    return shared && squash(link.site) !== squash(link.name) ? `${link.name} (${link.site})` : link.name;
  });
}

/** The Map page address for a place, remembering the page to come back to. */
export function placeMapUrl(link: Pick<StrongsPlaceLink, "id" | "name">, from?: string): string {
  const params = new URLSearchParams({ place: link.id, name: link.name });
  if (from) params.set("from", from);
  return `/Map?${params}`;
}

/** A return address from a link, accepted only if it stays on this site ("/Book/…", never "//x" or "https://…"). */
export function safeReturnPath(from: string | null): string | null {
  if (!from || !from.startsWith("/") || from.startsWith("//") || from.startsWith("/\\")) return null;
  return from;
}

/** "Back to Exodus 3:1" for a reader address; "Back" for any other page. */
export function returnLabel(from: string): string {
  const url = new URL(from, "https://app.invalid");
  const passage = readPassageUrl(url.pathname, url.search);
  return passage && !passage.passageError
    ? `Back to ${passage.book} ${passage.chapter + 1}:${passage.verse}`
    : "Back";
}

const KINDS: Record<string, string> = {
  settlement: "Town or city",
  "body of water": "Sea or lake",
  "district in settlement": "Part of a city",
  "people group": "Homeland of a people",
};

/** "Mountain", "Town or city", "Sea or lake"… */
export function placeKind(location: Pick<PlaceLocation, "type">): string {
  const kind = KINDS[location.type] ?? location.type;
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** "Jabal al Lawz, Saudi Arabia"; just "Malta" when the site and country are the same. */
export function placeSite(location: Pick<PlaceLocation, "site" | "country">): string {
  return location.country && location.country !== location.site ? `${location.site}, ${location.country}` : location.site;
}

/** How sure scholars are of the site, or why another site was chosen. */
export function placeCertainty(location: Pick<PlaceLocation, "score" | "preferred">): string {
  if (location.preferred === "arabia") return "Arabian location";
  if (location.score == null) return "";
  return `Confidence: ${Math.max(0, Math.min(100, Math.round(location.score / 10)))}%`;
}

/** True when two names are not just longer or shorter forms of each other ("Dan" vs "Laish", not "Horeb" vs "Mount Horeb"). */
export function namesDiffer(a: string, b: string): boolean {
  const [x, y] = [squash(a), squash(b)];
  return !x.includes(y) && !y.includes(x);
}
