import type { PlaceLocation, StrongsData, StrongsDictionary } from "../types/BibleBook";

export const STRONGS_LOAD_ERROR =
  "Strong’s definitions couldn’t be loaded. Check your connection and try again.";

interface LoadedDictionary {
  entries: Map<string, StrongsData>;
  /** Every Bible place's location and shape, for the map (see `npm run places`). */
  locations: Map<string, PlaceLocation>;
}

// The dictionary is about 3 MB, so it loads on the first lookup instead of with
// the app. Vite gives it its own file under assets/, which the service worker
// saves with the reader in the background, so definitions still work offline.
let dictionary: Promise<LoadedDictionary> | undefined;

function loadDictionary(): Promise<LoadedDictionary> {
  dictionary ??= import("./Strong_Dict.json")
    .then(({ default: raw }) => {
      const data = raw as unknown as StrongsDictionary;
      return {
        entries: new Map(data.dictionary.map((entry) => [entry.k, entry] as const)),
        locations: new Map(Object.entries(data.locations ?? {})),
      };
    })
    .catch((error: unknown) => {
      dictionary = undefined; // A later tap retries, e.g. after reconnecting.
      throw error;
    });
  return dictionary;
}

export function loadStrongsEntries(): Promise<Map<string, StrongsData>> {
  return loadDictionary().then((loaded) => loaded.entries);
}

/** Strong's entries for the given numbers (e.g. "H7225"), in order; unknown numbers are skipped. */
export async function findStrongsEntries(refs: string[]): Promise<StrongsData[]> {
  if (refs.length === 0) return [];
  const entries = await loadStrongsEntries();
  return refs.flatMap((ref) => entries.get(ref) ?? []);
}

/** A tapped word's definitions for the Strong's dialog, or the message to show if they can't load. */
export async function lookupStrongsWord(refs: string[]): Promise<{ entries: StrongsData[]; error: string | null }> {
  try {
    return { entries: await findStrongsEntries(refs), error: null };
  } catch (error) {
    console.error("Strong's dictionary unavailable:", error);
    return { entries: [], error: STRONGS_LOAD_ERROR };
  }
}

/** A place's location and shape for the map (`StrongsPlaceLink.id`), or undefined for an unknown id. */
export async function findPlace(id: string): Promise<PlaceLocation | undefined> {
  return (await loadDictionary()).locations.get(id);
}
