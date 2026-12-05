// Adds Bible place locations to the Strong's dictionary and builds the map's base layer.
//
//   npm run places                 build (downloads missing source files into .cache/places-build/)
//   npm run places -- --offline    build from the cache only
//
// Inputs
//   ancient.json                              OpenBible.info Bible Geocoding Data, "ancient places" (CC BY 4.0)
//   public/books/*.json                       the KJV text with Strong's numbers per phrase and a unique verse number `k`
//   scripts/places/location-overrides.json    places that should not use OpenBible's top-rated site
// Downloads (cached, never committed)
//   OpenBible shape files (geometry/<id>.geojson) for places drawn as a line or an area, pinned to one commit
//   world-atlas countries-50m.json (Natural Earth, public domain)
// Outputs
//   src/data/Strong_Dict.json     each place-name entry gets `places`; a top-level `locations` table holds every
//                                 place's location and shape once; `meta.places` records source and license
//   src/data/map/countries.json   regional base map (TopoJSON) plus a faint `water` layer for orientation
//   .cache/places-build/report.md everything a person should review after a build
//
// The output depends only on the inputs: re-running gives identical files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { geoArea, geoBounds, geoContains } from "d3";
import * as topojson from "topojson-client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OFFLINE = process.argv.includes("--offline");
const OPENBIBLE_COMMIT = "7eb18a5ee62f27b9b93bd6689ea272d76dd23b8f"; // 2021-11-01, the repository's latest commit
const OPENBIBLE_RAW = `https://raw.githubusercontent.com/openbibleinfo/Bible-Geocoding-Data/${OPENBIBLE_COMMIT}`;
const WORLD_ATLAS_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json";
const CACHE = path.join(ROOT, ".cache", "places-build");
const FILES = {
  ancient: path.join(ROOT, "ancient.json"),
  books: path.join(ROOT, "public", "books"),
  dictionary: path.join(ROOT, "src", "data", "Strong_Dict.json"),
  overrides: path.join(ROOT, "scripts", "places", "location-overrides.json"),
  baseMap: path.join(ROOT, "src", "data", "map", "countries.json"),
  worldAtlas: path.join(CACHE, "world-atlas-2.0.2", "countries-50m.json"),
  geometryDir: path.join(CACHE, "openbible", OPENBIBLE_COMMIT, "geometry"),
  report: path.join(CACHE, "report.md"),
};

// OSIS book codes (used by OpenBible) and the app's book files, in canonical order.
const BOOKS = [
  ["Gen", "Genesis"], ["Exod", "Exodus"], ["Lev", "Leviticus"], ["Num", "Numbers"], ["Deut", "Deuteronomy"],
  ["Josh", "Joshua"], ["Judg", "Judges"], ["Ruth", "Ruth"], ["1Sam", "1Samuel"], ["2Sam", "2Samuel"],
  ["1Kgs", "1Kings"], ["2Kgs", "2Kings"], ["1Chr", "1Chronicles"], ["2Chr", "2Chronicles"], ["Ezra", "Ezra"],
  ["Neh", "Nehemiah"], ["Esth", "Esther"], ["Job", "Job"], ["Ps", "Psalms"], ["Prov", "Proverbs"],
  ["Eccl", "Ecclesiastes"], ["Song", "SongofSolomon"], ["Isa", "Isaiah"], ["Jer", "Jeremiah"], ["Lam", "Lamentations"],
  ["Ezek", "Ezekiel"], ["Dan", "Daniel"], ["Hos", "Hosea"], ["Joel", "Joel"], ["Amos", "Amos"], ["Obad", "Obadiah"],
  ["Jonah", "Jonah"], ["Mic", "Micah"], ["Nah", "Nahum"], ["Hab", "Habakkuk"], ["Zeph", "Zephaniah"], ["Hag", "Haggai"],
  ["Zech", "Zechariah"], ["Mal", "Malachi"], ["Matt", "Matthew"], ["Mark", "Mark"], ["Luke", "Luke"], ["John", "John"],
  ["Acts", "Acts"], ["Rom", "Romans"], ["1Cor", "1Corinthians"], ["2Cor", "2Corinthians"], ["Gal", "Galatians"],
  ["Eph", "Ephesians"], ["Phil", "Philippians"], ["Col", "Colossians"], ["1Thess", "1Thessalonians"],
  ["2Thess", "2Thessalonians"], ["1Tim", "1Timothy"], ["2Tim", "2Timothy"], ["Titus", "Titus"], ["Phlm", "Philemon"],
  ["Heb", "Hebrews"], ["Jas", "James"], ["1Pet", "1Peter"], ["2Pet", "2Peter"], ["1John", "1John"], ["2John", "2John"],
  ["3John", "3John"], ["Jude", "Jude"], ["Rev", "Revelation"],
];

// Words that describe a kind of place. They cannot identify a place alone ("the sea", "the river"),
// only as part of a longer name ("great sea", "mount Sinai", "valley of salt").
const GENERIC = new Set(("the of in at by to and a an sea seas river rivers brook brooks stream streams mount mountain " +
  "mountains hill hills valley valleys vale plain plains wilderness desert land lands country city cities town gate gates " +
  "pool pools well wells spring springs fountain fountains field fields way road street house tower rock stone wood " +
  "forest isle isles island islands great east west north south upper lower nether region province").split(" "));
// Words too common to show that a Strong's number's KJV usage overlaps a place name.
const STOP = new Set("the of and a an to in at by for with from on or as be is x".split(" "));
// Water drawn faintly on every map for orientation (OpenBible ancient place ids).
const WATER = { abed304: "lake", a562fcc: "lake", ae686c9: "river", a012705: "river", a62dec4: "river", a38ebfd: "river" };
const SHAPE_ROLES = ["simplified_precise", "simplified_local", "simplified_geometry", "precise", "local", "geometry"];
const MAX_VERTICES = 400;
const POINT_RANGE = { lon: [-20, 80], lat: [-5, 55] };
// Modern country names that need a neutral or simpler label.
const COUNTRY_LABELS = { "N. Cyprus": "Cyprus", Somaliland: "Somalia" };
const NO_COUNTRY_LABEL = new Set(["Israel", "Palestine"]);

const report = [];
const note = (line = "") => report.push(line);

// ---------- small helpers ----------
const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’'‘`ʼʻ]/g, "");
const words = (text) => fold(text).toLowerCase().split(/[^a-z]+/).filter(Boolean);
const compact = (text) => words(text).join("");
const round4 = (n) => Math.round(n * 1e4) / 1e4;
const parseLonLat = (text) => text.split(",").map(Number);
const titleCase = (text) => text.split(" ").map((w, i) => (i > 0 && /^(of|the|and|in)$/i.test(w) ? w.toLowerCase()
  : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;
const fail = (message) => { throw new Error(message); };

/** Reads ancient.json: JSON Lines, or (as supplied) pretty-printed objects one after another. */
function readPlaces(file) {
  if (!fs.existsSync(file)) fail(`Missing ${path.relative(ROOT, file)}. Put OpenBible's ancient.jsonl there as ancient.json.`);
  const raw = fs.readFileSync(file, "utf8");
  const records = [];
  let depth = 0, inString = false, escaped = false, start = -1;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (inString) {
      if (escaped) escaped = false; else if (c === "\\") escaped = true; else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{" || c === "[") { if (depth++ === 0) start = i; }
    else if ((c === "}" || c === "]") && --depth === 0) records.push(JSON.parse(raw.slice(start, i + 1)));
  }
  if (depth !== 0 || inString) fail("ancient.json ends in the middle of a record");
  return records;
}

/** The KJV text: OSIS ref -> verse number k, tagged phrases and a readable reference. */
function readKjv() {
  const verses = new Map();
  const occurrences = new Map(); // Strong's number -> number of verses it appears in
  const seenK = new Set();
  for (const [osis, file] of BOOKS) {
    const book = JSON.parse(fs.readFileSync(path.join(FILES.books, `${file}.json`), "utf8"));
    for (const chapter of book.chapters) {
      for (const verse of chapter.verses) {
        if (seenK.has(verse.k)) fail(`Verse number k=${verse.k} is used twice (${book.book} ${chapter.chapter}:${verse.verse})`);
        seenK.add(verse.k);
        verses.set(`${osis}.${chapter.chapter}.${verse.verse}`,
          { k: verse.k, phrases: verse.v, label: `${book.book} ${chapter.chapter}:${verse.verse}` });
        for (const number of new Set(verse.v.flatMap((phrase) => phrase[1]))) {
          occurrences.set(number, (occurrences.get(number) || 0) + 1);
        }
      }
    }
  }
  return { verses, occurrences };
}

// ---------- downloads ----------
async function download(url, file, validate) {
  if (fs.existsSync(file)) return false;
  if (OFFLINE) fail(`Missing ${path.relative(ROOT, file)} and --offline was given`);
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { headers: { "User-Agent": "bible-study-places-build" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      validate(JSON.parse(text));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.part`, text);
      fs.renameSync(`${file}.part`, file);
      return true;
    } catch (error) {
      if (attempt >= 3) fail(`Download failed: ${url}\n  ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
}

async function downloadAll(jobs, limit = 6) {
  let next = 0, fetched = 0;
  const errors = [];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try { if (await download(job.url, job.file, job.validate)) fetched++; } catch (error) { errors.push(error.message); }
    }
  }));
  if (errors.length) fail(`${errors.length} download(s) failed:\n${errors.join("\n")}`);
  return fetched;
}

const isFeatureCollection = (json) => {
  if (json?.type !== "FeatureCollection" || !Array.isArray(json.features)) throw new Error("not a GeoJSON FeatureCollection");
};
const isTopology = (json) => {
  if (json?.type !== "Topology" || !json.objects?.countries) throw new Error("not a world-atlas topology");
};

// ---------- choosing each place's location ----------
function candidatesFor(place) {
  const resolutionsOf = place.identifications.map((identification) => identification.resolutions || []);
  return Object.entries(place.modern_associations || {}).map(([modernId, association]) => {
    const options = (association.identification_ids || [])
      .map(([i, r]) => ({ i, r, resolution: resolutionsOf[i]?.[r] }))
      .filter((option) => option.resolution?.lonlat)
      .sort((a, b) => (b.resolution.best_time_score ?? 0) - (a.resolution.best_time_score ?? 0)
        || (b.resolution.best_path_score ?? 0) - (a.resolution.best_path_score ?? 0) || a.i - b.i || a.r - b.r);
    return options.length ? { modernId, site: association.name, score: association.score, ...options[0] } : null;
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.i - b.i || a.r - b.r);
}

function chooseLocation(place, override) {
  const candidates = candidatesFor(place);
  if (!override) return candidates[0] ? { ...candidates[0], top: candidates[0] } : null;
  if (override.lonlat) {
    const [lon, lat] = override.lonlat;
    return {
      modernId: null, site: override.site, score: null, preferred: override.preferred, source: override.source,
      top: candidates[0],
      resolution: { lonlat: `${lon},${lat}`, ancient_geometry: "point", type: place.types?.[0] ?? "place" },
    };
  }
  const chosen = candidates.find((candidate) => candidate.modernId === override.modern)
    ?? fail(`Override for ${place.friendly_id}: OpenBible does not list ${override.modern} (${override.site}) for it`);
  if (chosen.site !== override.site) fail(`Override for ${place.friendly_id}: ${override.modern} is "${chosen.site}", not "${override.site}"`);
  return { ...chosen, preferred: override.preferred, top: candidates[0] };
}

// ---------- shapes ----------
function perpendicular([x, y], [x1, y1], [x2, y2]) {
  const scale = Math.cos(((y1 + y2) / 2) * Math.PI / 180); // longitude degrees shrink away from the equator
  const dx = (x2 - x1) * scale, dy = y2 - y1, px = (x - x1) * scale, py = y - y1;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return Math.hypot(px, py);
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared));
  return Math.hypot(px - t * dx, py - t * dy);
}

/** Douglas–Peucker; keeps the first and last point (so rings stay closed). */
function simplifyLine(points, tolerance) {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let farthest = 0, index = -1;
    for (let i = first + 1; i < last; i++) {
      const distance = perpendicular(points[i], points[first], points[last]);
      if (distance > farthest) { farthest = distance; index = i; }
    }
    if (index > 0 && farthest > tolerance) { keep[index] = 1; stack.push([first, index], [index, last]); }
  }
  return points.filter((_, i) => keep[i]);
}

function roundLine(points) {
  const out = [];
  for (const [x, y] of points) {
    const p = [round4(x), round4(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
}

const linesOf = (geometry) => geometry.type === "LineString" ? [geometry.coordinates]
  : geometry.type === "MultiLineString" ? geometry.coordinates
    : geometry.type === "Polygon" ? geometry.coordinates
      : geometry.coordinates.flat(); // MultiPolygon
const vertexCount = (geometry) => linesOf(geometry).reduce((sum, line) => sum + line.length, 0);

function simplifyGeometry(geometry, tolerance) {
  const line = (points) => {
    const result = roundLine(simplifyLine(points, tolerance));
    return result.length >= 2 ? result : roundLine(points);
  };
  const ring = (points, required) => {
    let result = roundLine(simplifyLine(points, tolerance));
    if (result.length && (result[0][0] !== result.at(-1)[0] || result[0][1] !== result.at(-1)[1])) result.push(result[0]);
    if (result.length >= 4) return result;
    if (!required) return null; // a hole that collapsed: drop it
    result = roundLine(points);
    if (result[0][0] !== result.at(-1)[0] || result[0][1] !== result.at(-1)[1]) result.push(result[0]);
    return result;
  };
  const polygon = (rings) => rings.map((r, i) => ring(r, i === 0)).filter(Boolean);
  switch (geometry.type) {
    case "LineString": return { type: "LineString", coordinates: line(geometry.coordinates) };
    case "MultiLineString": return { type: "MultiLineString", coordinates: geometry.coordinates.map(line) };
    case "Polygon": return { type: "Polygon", coordinates: polygon(geometry.coordinates) };
    case "MultiPolygon": return { type: "MultiPolygon", coordinates: geometry.coordinates.map(polygon) };
    default: return fail(`Unexpected geometry type ${geometry.type}`);
  }
}

/** d3 draws a polygon's outer ring the other way round from GeoJSON's convention; fix anything that covers the globe. */
function windForD3(geometry) {
  const fix = (rings) => (geoArea({ type: "Polygon", coordinates: rings }) > 2 * Math.PI
    ? rings.map((r) => r.slice().reverse()) : rings);
  if (geometry.type === "Polygon") return { type: "Polygon", coordinates: fix(geometry.coordinates) };
  if (geometry.type === "MultiPolygon") return { type: "MultiPolygon", coordinates: geometry.coordinates.map(fix) };
  return geometry;
}

function tidyGeometry(geometry) {
  let tolerance = 0.0005; // about 50 m
  let result = simplifyGeometry(geometry, tolerance);
  while (vertexCount(result) > MAX_VERTICES && tolerance < 0.05) {
    tolerance *= 2;
    result = simplifyGeometry(geometry, tolerance);
  }
  return windForD3(result);
}

const geometryCache = new Map();
function openbibleGeometry(file) {
  if (!geometryCache.has(file)) {
    geometryCache.set(file, JSON.parse(fs.readFileSync(path.join(FILES.geometryDir, file), "utf8")));
  }
  return geometryCache.get(file);
}

function shapeFor(place, chosen) {
  const resolution = chosen.resolution;
  const [lon, lat] = parseLonLat(resolution.lonlat);
  const point = [round4(lon), round4(lat)];
  const kind = resolution.ancient_geometry;
  if (kind !== "polygon" && kind !== "path") return { point, kind: "point" };
  const roles = resolution.geojson_roles || {};
  const role = SHAPE_ROLES.find((name) => roles[name]?.id)
    ?? fail(`${place.friendly_id}: its ${kind} has no shape in geojson_roles`);
  const feature = openbibleGeometry(place.geojson_file).features.find((f) => f.properties?.id === roles[role].id)
    ?? fail(`${place.friendly_id}: ${place.geojson_file} has no feature ${roles[role].id}`);
  const expected = kind === "path" ? ["LineString", "MultiLineString"] : ["Polygon", "MultiPolygon"];
  if (!expected.includes(feature.geometry.type)) {
    fail(`${place.friendly_id}: expected a ${kind}, found ${feature.geometry.type} in ${place.geojson_file}`);
  }
  let geometry = tidyGeometry(feature.geometry);
  // OpenBible draws an uncertain region as nested confidence bands (10% … 90%). Keep them, outermost first,
  // so the map can shade them from "possible" to "most likely".
  const bands = feature.properties?.format === "isobands" && geometry.type === "MultiPolygon";
  if (bands) {
    const areaOf = (rings) => geoArea({ type: "Polygon", coordinates: rings });
    geometry = { type: "MultiPolygon", coordinates: [...geometry.coordinates].sort((a, b) => areaOf(b) - areaOf(a)) };
  }
  return {
    point,
    kind: kind === "path" ? "line" : "area",
    bands: bands || undefined,
    geometry,
    credit: roles[role].geometry_credit ?? resolution.geometry_credit ?? place.geometry_credit,
    sourceVertices: vertexCount(feature.geometry),
  };
}

// ---------- linking places to Strong's numbers ----------
// A spelling names a place only if translations use it for a real share of the place's mentions: the KJV's own
// spelling ("Melita" for Malta, 1 of 9) passes, a stray rendering ("Syrians" for Edom, 4 of 855) does not.
const NAME_SHARE = 0.1;

function nameIndexFor(place) {
  const counts = place.translation_name_counts || {};
  const friendly = place.friendly_id.replace(/ \d+$/, "");
  const names = new Set([...Object.keys(counts), friendly]);
  const most = Math.max(1, ...Object.values(counts));
  const byCompact = new Map();
  const share = new Map(); // full name or its distinctive core ("Mount Sinai" -> "sinai") -> share of mentions
  const keepShare = (key, value) => share.set(key, Math.max(share.get(key) ?? 0, value));
  for (const name of names) {
    const ws = words(name);
    if (!ws.length || (ws.length === 1 && GENERIC.has(ws[0]))) continue; // "River", "the Sea" alone name nothing
    const value = name === friendly ? 1 : (counts[name] ?? 0) / most;
    byCompact.set(ws.join(""), name);
    keepShare(ws.join(""), value);
    const core = ws.filter((w) => !GENERIC.has(w)).join("");
    if (core) keepShare(core, value);
  }
  const maxLength = Math.max(0, ...[...byCompact.keys()].map((k) => k.length));
  return { byCompact, share, maxLength, names: [...names] };
}

/** Runs of consecutive words in a verse (across phrase boundaries) that spell one of the place's names. */
function findNameRuns(verse, index) {
  const tokens = [];
  verse.phrases.forEach(([text], phraseIndex) => {
    const folded = fold(text);
    for (const m of folded.matchAll(/[A-Za-z]+/g)) {
      tokens.push({ raw: m[0], word: m[0].toLowerCase(), phraseIndex, folded, start: m.index, end: m.index + m[0].length });
    }
  });
  const runs = [];
  for (let a = 0; a < tokens.length; a++) {
    let spelled = "";
    for (let b = a; b < tokens.length; b++) {
      spelled += tokens[b].word;
      if (spelled.length > index.maxLength) break;
      if (!index.byCompact.has(spelled)) continue;
      const run = tokens.slice(a, b + 1);
      const distinctive = run.filter((t) => !GENERIC.has(t.word));
      runs.push({ run, capitalized: distinctive.some((t) => /^[A-Z]/.test(t.raw)) });
    }
  }
  // A capitalized match is the proper noun; lower-case matches count only when there is none ("valley of salt").
  const proper = runs.filter((r) => r.capitalized);
  return proper.length ? proper : runs;
}

/** The words of a run as the KJV prints them: "Beth-el", "Red sea", "mount Horeb". */
function runText(run) {
  const parts = [];
  for (const t of run) {
    const last = parts.at(-1);
    if (last && last.phraseIndex === t.phraseIndex) last.end = t.end;
    else parts.push({ phraseIndex: t.phraseIndex, folded: t.folded, start: t.start, end: t.end });
  }
  return parts.map((p) => p.folded.slice(p.start, p.end)).join(" ");
}

const usageWordsCache = new Map();
function usageWords(entry) {
  if (!usageWordsCache.has(entry.k)) {
    const list = (entry.v[5] || []).flatMap((u) => words(u)).filter((w) => w.length >= 3 && !STOP.has(w));
    usageWordsCache.set(entry.k, new Set(list));
  }
  return usageWordsCache.get(entry.k);
}

/** Proper-name spellings in an entry's KJV usage: "Abana", "Beth-el", "Red (sea)" -> "Red sea". */
function usageNames(entry) {
  return (entry.v[5] || [])
    .filter((u) => /^[A-Z]/.test(u) && !/^(Compare|See)\b/.test(u) && !/[HG]\d/.test(u))
    .map((u) => u.replace(/[()]/g, " ").replace(/\s+/g, " ").trim());
}

function isNamedBy(entry, index) {
  return usageNames(entry).some((u) => (index.share.get(compact(u)) ?? 0) >= NAME_SHARE);
}

// ---------- base map ----------
function featureBounds(feature) {
  const [[west, south], [east, north]] = geoBounds(feature);
  return west <= east ? { west, south, east, north } : { west: -180, south, east: 180, north }; // crosses 180°
}

function buildBaseMap(world, locations, waterFeatures) {
  const geometries = world.objects.countries.geometries;
  const features = topojson.feature(world, world.objects.countries).features;
  const bounds = features.map(featureBounds);
  const countryAt = (point) => {
    const i = features.findIndex((f, j) => {
      const b = bounds[j];
      return point[0] >= b.west && point[0] <= b.east && point[1] >= b.south && point[1] <= b.north && geoContains(f, point);
    });
    return i;
  };
  // The region the places cover, with room around it.
  const points = [...locations.values()].map((l) => l.point);
  const lons = points.map((p) => p[0]), lats = points.map((p) => p[1]);
  const region = {
    west: Math.max(-30, Math.min(...lons) - 8), east: Math.min(100, Math.max(...lons) + 8),
    south: Math.max(-12, Math.min(...lats) - 8), north: Math.min(62, Math.max(...lats) + 8),
  };
  const keep = new Set();
  for (const location of locations.values()) {
    const i = countryAt(location.point);
    if (i >= 0) {
      keep.add(i);
      const raw = features[i].properties.name;
      // Sites in Israel and the Palestinian territories (Jerusalem among them) show only their modern site name,
      // so the app does not take a side on contested borders.
      if (!NO_COUNTRY_LABEL.has(raw)) location.country = COUNTRY_LABELS[raw] ?? raw;
    }
  }
  const containing = keep.size;
  bounds.forEach((b, i) => {
    if (b.west >= region.west && b.east <= region.east && b.south >= region.south && b.north <= region.north) keep.add(i);
  });
  // Keep only the arcs (border lines) the kept countries use, renumbered.
  const arcMap = new Map(), arcs = [];
  const remap = (index) => {
    const original = index < 0 ? ~index : index;
    if (!arcMap.has(original)) { arcMap.set(original, arcs.length); arcs.push(world.arcs[original]); }
    const mapped = arcMap.get(original);
    return index < 0 ? ~mapped : mapped;
  };
  const remapArcs = (value) => (typeof value === "number" ? remap(value) : value.map(remapArcs));
  const kept = [...keep].sort((a, b) => a - b).map((i) => ({
    type: geometries[i].type, id: geometries[i].id, properties: { name: geometries[i].properties.name },
    arcs: remapArcs(geometries[i].arcs),
  }));
  const topology = { type: "Topology", bbox: world.bbox, transform: world.transform, arcs,
    objects: { countries: { type: "GeometryCollection", geometries: kept } } };
  return { map: { countries: topology, water: { type: "FeatureCollection", features: waterFeatures } },
    countries: kept.length, containing, region };
}

// ---------- output ----------
const isNumberList = (value) => Array.isArray(value) && value.length > 0
  && value.every((x) => typeof x === "number" || isNumberList(x));
const INLINE_KEYS = new Set(["meta", "places", "locations"]);

/** JSON.stringify(value, null, 2), except that inside the place data lists of numbers stay on one line. */
function serialize(value, indent = "", inline = false) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (!value.length) return "[]";
    if (inline && isNumberList(value)) return JSON.stringify(value);
    return `[\n${value.map((item) => inner + serialize(item, inner, inline)).join(",\n")}\n${indent}]`;
  }
  const keys = Object.keys(value).filter((key) => value[key] !== undefined);
  if (!keys.length) return "{}";
  return `{\n${keys.map((key) => `${inner}${JSON.stringify(key)}: ${serialize(value[key], inner, inline || INLINE_KEYS.has(key))}`)
    .join(",\n")}\n${indent}}`;
}

// ---------- main ----------
async function main() {
  const started = Date.now();
  const places = readPlaces(FILES.ancient).sort((a, b) => a.id.localeCompare(b.id));
  const { verses, occurrences } = readKjv();
  const dictionaryText = fs.readFileSync(FILES.dictionary, "utf8");
  const dictionary = JSON.parse(dictionaryText);
  // The writer must reproduce the current file exactly, so only place data can change.
  if (serialize(dictionary) !== dictionaryText) {
    fail("Formatting check failed: Strong_Dict.json would not be written back byte-for-byte");
  }
  for (const entry of dictionary.dictionary) delete entry.places; // rebuild from scratch
  delete dictionary.locations;
  if (dictionary.meta) delete dictionary.meta.places;
  if (dictionary.meta && !Object.keys(dictionary.meta).length) delete dictionary.meta;
  const strongs = new Map(dictionary.dictionary.map((entry) => [entry.k, entry]));
  const overrides = JSON.parse(fs.readFileSync(FILES.overrides, "utf8")).overrides;
  for (const id of Object.keys(overrides)) if (!places.some((p) => p.id === id)) fail(`Override for unknown place id ${id}`);

  // 1. Which places the KJV names, and where each one is.
  const kjvPlaces = [], noLocation = [];
  for (const place of places) {
    const kjvVerses = (place.verses || []).filter((v) => (v.translations || []).includes("kjv"));
    if (!kjvVerses.length) continue;
    for (const v of kjvVerses) if (!verses.has(v.osis)) fail(`${place.friendly_id}: verse ${v.osis} is not in the KJV text`);
    const chosen = chooseLocation(place, overrides[place.id]);
    if (!chosen) { noLocation.push(place); continue; }
    kjvPlaces.push({ place, kjvVerses, chosen });
  }

  // 2. Download the shapes those locations (and the orientation water) need.
  const water = places.filter((p) => WATER[p.id]).map((place) => ({ place, chosen: chooseLocation(place, overrides[place.id]) }));
  const needed = new Set([...kjvPlaces, ...water]
    .filter(({ chosen }) => ["polygon", "path"].includes(chosen.resolution.ancient_geometry))
    .map(({ place }) => place.geojson_file));
  const jobs = [...needed].sort().map((file) => ({ url: `${OPENBIBLE_RAW}/geometry/${file}`,
    file: path.join(FILES.geometryDir, file), validate: isFeatureCollection }));
  jobs.push({ url: WORLD_ATLAS_URL, file: FILES.worldAtlas, validate: isTopology });
  const fetched = await downloadAll(jobs);
  console.log(`Source files: ${jobs.length} needed, ${fetched} downloaded, ${jobs.length - fetched} already cached.`);

  // 3. Link each place to the Strong's numbers that name it, verse by verse.
  const links = new Map(); // Strong's number -> Map(place id -> { verses:Set, named })
  const locations = new Map();
  const unlinked = [], partial = [];
  for (const { place, kjvVerses, chosen } of kjvPlaces) {
    const index = nameIndexFor(place);
    const pairs = new Map(); // Strong's number -> { ks: Set of verse numbers, tagsName }
    const spellings = new Map(); // how the KJV writes this place's name -> number of times
    let matchedVerses = 0;
    for (const ref of kjvVerses) {
      const verse = verses.get(ref.osis);
      const runs = findNameRuns(verse, index);
      if (runs.length) matchedVerses++;
      for (const { run } of runs) {
        const runWords = new Set(run.map((t) => t.word));
        const spelled = titleCase(runText(run));
        spellings.set(spelled, (spellings.get(spelled) || 0) + 1);
        for (const phraseIndex of new Set(run.map((t) => t.phraseIndex))) {
          const numbers = verse.phrases[phraseIndex][1];
          // A phrase holding the name's distinctive word and a single Strong's number: that number IS the name,
          // even when the dictionary spells it differently ("Shihon" for Shion, "Gadarene" for Gadarenes).
          const tagsName = numbers.length === 1
            && run.some((t) => t.phraseIndex === phraseIndex && !GENERIC.has(t.word));
          for (const number of numbers) {
            const entry = strongs.get(number);
            if (!entry) continue;
            const overlap = [...usageWords(entry)].some((w) => runWords.has(w));
            if (!tagsName && !overlap && !isNamedBy(entry, index)) continue;
            if (!pairs.has(number)) pairs.set(number, { ks: new Set(), tagsName: false, spellings: new Map() });
            const pair = pairs.get(number);
            if (!pair.ks.has(verse.k)) pair.spellings.set(spelled, (pair.spellings.get(spelled) || 0) + 1);
            pair.ks.add(verse.k);
            pair.tagsName ||= tagsName;
          }
        }
      }
    }
    if (!pairs.size) { unlinked.push(place); continue; }
    if (matchedVerses < kjvVerses.length) partial.push({ place, matched: matchedVerses, total: kjvVerses.length });
    for (const [number, { ks, tagsName, spellings }] of pairs) {
      const entry = strongs.get(number);
      const concentrated = ks.size / (occurrences.get(number) || 1) >= 0.5; // most of its uses name this place
      const named = isNamedBy(entry, index)
        // e.g. G2063 "red": its definition names the Red Sea and every use of it is a Red Sea verse.
        || (concentrated && index.names.some((n) => /^[A-Z]/.test(n) && n.length >= 4 && (entry.v[4] || []).join(" ").includes(n)))
        // e.g. H7866 "Shihon": tags the name Shion, and that is its only use.
        || (concentrated && tagsName);
      // The link reads the way the KJV names the place with this word: "Dan" in Genesis 14:14, not OpenBible's "Laish".
      const said = [...spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      if (!links.has(number)) links.set(number, new Map());
      links.get(number).set(place.id, { verses: ks, named, said });
    }
    // Display name: OpenBible's name where the KJV uses it, spelled as the KJV does ("Dan", "Beth-el",
    // "Mount Horeb"); otherwise the KJV's most frequent name for the place ("Melita" for Malta).
    const friendly = place.friendly_id.replace(/ \d+$/, "");
    const friendlyWords = friendly.split(" ");
    const coreWords = friendlyWords.filter((w) => !GENERIC.has(w.toLowerCase()));
    const kjvSpellings = [...spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s]) => s);
    const asWritten = kjvSpellings.find((s) => compact(s) === compact(friendly));
    const coreAsWritten = coreWords.length
      ? kjvSpellings.find((s) => compact(s) === compact(coreWords.join(" "))) : undefined;
    let name = asWritten ?? kjvSpellings[0] ?? friendly;
    if (!asWritten && coreAsWritten) {
      const first = friendlyWords.indexOf(coreWords[0]);
      name = [...friendlyWords.slice(0, first), coreAsWritten, ...friendlyWords.slice(first + coreWords.length)].join(" ");
    }
    const shape = shapeFor(place, chosen);
    locations.set(place.id, {
      name, openbible: place.friendly_id, type: chosen.resolution.type ?? place.types?.[0] ?? "place",
      site: chosen.site, score: chosen.score ?? undefined, preferred: chosen.preferred, source: chosen.source,
      credit: shape.credit, point: shape.point, bands: shape.bands, geometry: shape.geometry,
      // for the report only
      _kind: shape.kind, _vertices: shape.geometry ? vertexCount(shape.geometry) : 1, _sourceVertices: shape.sourceVertices,
      _top: chosen.top, _numbers: [...pairs.keys()],
    });
  }

  // 4. Water for orientation.
  const waterFeatures = water.map(({ place, chosen }) => {
    const shape = shapeFor(place, chosen);
    if (!shape.geometry) fail(`Orientation water ${place.friendly_id} has no shape`);
    return { type: "Feature", properties: { name: chosen.site, kind: WATER[place.id] }, geometry: shape.geometry };
  });

  // 5. Base map (also gives each location its modern country).
  const world = JSON.parse(fs.readFileSync(FILES.worldAtlas, "utf8"));
  const base = buildBaseMap(world, locations, waterFeatures);

  // 6. Checks.
  const problems = [];
  const applied = [...locations.values()].filter((l) => l.preferred).length
    + noLocation.filter((p) => overrides[p.id]).length;
  if (applied !== Object.keys(overrides).length) problems.push(`Only ${applied} of ${Object.keys(overrides).length} overrides were applied`);
  for (const [id, l] of locations) {
    const [lon, lat] = l.point;
    if (!(lon >= POINT_RANGE.lon[0] && lon <= POINT_RANGE.lon[1] && lat >= POINT_RANGE.lat[0] && lat <= POINT_RANGE.lat[1])) {
      problems.push(`${l.openbible} (${id}) lies outside the expected area: ${l.point}`);
    }
    if (!l.geometry) continue;
    const parts = l.geometry.type.endsWith("LineString") ? linesOf(l.geometry) : [];
    if (parts.some((line) => line.length < 2)) problems.push(`${l.openbible}: a line has fewer than 2 points`);
    if (l.geometry.type.endsWith("Polygon")) {
      const rings = l.geometry.type === "Polygon" ? l.geometry.coordinates : l.geometry.coordinates.flat();
      if (rings.some((ring) => ring.length < 4)) problems.push(`${l.openbible}: a ring has fewer than 4 points`);
      const area = geoArea(l.geometry);
      if (!(area > 0 && area < 0.2)) problems.push(`${l.openbible}: area ${area.toFixed(3)} sr is not a sensible size`);
    }
  }
  if (problems.length) fail(`Build checks failed:\n  ${problems.join("\n  ")}`);

  // 7. Write the dictionary: links on each entry, every location once.
  let linkedEntries = 0;
  for (const entry of dictionary.dictionary) {
    const byPlace = links.get(entry.k);
    if (!byPlace) continue;
    linkedEntries++;
    entry.places = [...byPlace].map(([id, link]) => {
      const location = locations.get(id);
      return { id, name: link.said, site: location.site, point: location.point,
        verses: [...link.verses].sort((a, b) => a - b), named: link.named || undefined };
    }).sort((a, b) => Number(Boolean(b.named)) - Number(Boolean(a.named)) || b.verses.length - a.verses.length
      || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }
  const table = {};
  for (const id of [...locations.keys()].sort()) {
    const { _kind, _vertices, _sourceVertices, _top, _numbers, ...stored } = locations.get(id);
    table[id] = stored;
  }
  dictionary.meta = {
    ...(dictionary.meta || {}),
    places: {
      source: "OpenBible.info Bible Geocoding Data",
      url: "https://github.com/openbibleinfo/Bible-Geocoding-Data",
      commit: OPENBIBLE_COMMIT,
      license: "CC BY 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
      attribution: "Bible place locations: OpenBible.info, CC BY 4.0. Shapes credited \"osm\" are © OpenStreetMap contributors (ODbL).",
      changes: "Each place uses OpenBible's highest-rated modern site, except places marked \"preferred\" "
        + "(see scripts/places/location-overrides.json). Shapes are simplified.",
      built: "npm run places",
    },
  };
  const ordered = { meta: dictionary.meta, dictionary: dictionary.dictionary, locations: table };
  const output = serialize(ordered);
  fs.writeFileSync(FILES.dictionary, output);
  fs.mkdirSync(path.dirname(FILES.baseMap), { recursive: true });
  const mapText = JSON.stringify(base.map);
  fs.writeFileSync(FILES.baseMap, mapText);

  // 8. Report.
  const all = [...locations.values()];
  const shapes = all.filter((l) => l.geometry);
  const shapeBytes = shapes.reduce((sum, l) => sum + JSON.stringify(l.geometry).length, 0);
  const verseTotal = [...links.values()].reduce((sum, m) => sum + [...m.values()].reduce((s, l) => s + l.verses.size, 0), 0);
  note("# Strong's dictionary places: build report");
  note();
  note(`Source: OpenBible.info Bible Geocoding Data, commit ${OPENBIBLE_COMMIT} (CC BY 4.0). Built in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  note();
  note("## Summary");
  note(`- Places in ancient.json: ${places.length}; named in the KJV: ${kjvPlaces.length + noLocation.length}`);
  note(`- Places with a location and at least one Strong's link: ${locations.size} (${all.filter((l) => l._kind === "point").length} points, ${all.filter((l) => l._kind === "line").length} lines, ${all.filter((l) => l._kind === "area").length} areas)`);
  note(`- Strong's entries that now have places: ${linkedEntries}; verse links in total: ${verseTotal}`);
  note(`- Shapes: ${kb(shapeBytes)} of coordinates (${shapes.reduce((s, l) => s + l._vertices, 0)} points, simplified from ${shapes.reduce((s, l) => s + l._sourceVertices, 0)})`);
  note(`- Strong_Dict.json: ${kb(dictionaryText.length)} -> ${kb(output.length)}`);
  note(`- Base map: ${base.countries} countries (${base.containing} contain a place), region lon ${base.region.west}…${base.region.east}, lat ${base.region.south}…${base.region.north}; ${kb(mapText.length)}`);
  note();
  note("## Preferred locations (overrides)");
  note("| Place | Top-rated site (score) | Used instead (score) | Reason |");
  note("|---|---|---|---|");
  for (const l of all.filter((x) => x.preferred)) {
    const reason = overrides[places.find((p) => p.friendly_id === l.openbible).id].reason;
    note(`| ${l.openbible} | ${l._top ? `${l._top.site} (${l._top.score})` : "none"} | ${l.site} (${l.score ?? "custom"}) | ${reason} |`);
  }
  note();
  note(`## KJV-named places with no modern location (${noLocation.length})`);
  for (const p of noLocation) note(`- ${p.friendly_id}: ${(p.identifications[0]?.description || "").replace(/<[^>]+>/g, "")}`);
  note();
  note(`## Places the KJV text could not be linked to a Strong's number (${unlinked.length})`);
  for (const p of unlinked) note(`- ${p.friendly_id} (${(p.verses || []).filter((v) => (v.translations || []).includes("kjv")).map((v) => v.readable).join(", ")})`);
  note();
  note(`## Places linked in only some of their KJV verses (${partial.length})`);
  for (const { place, matched, total } of partial.sort((a, b) => a.matched / a.total - b.matched / b.total).slice(0, 60)) {
    note(`- ${place.friendly_id}: ${matched} of ${total}`);
  }
  if (partial.length > 60) note(`- …and ${partial.length - 60} more`);
  note();
  note("## Strong's numbers linked to 4 or more places");
  for (const [number, byPlace] of [...links].filter(([, m]) => m.size >= 4).sort((a, b) => b[1].size - a[1].size)) {
    const entry = strongs.get(number);
    note(`- ${number} ${entry.v[1]} (${byPlace.size}): ${[...byPlace].map(([id, l]) => `${locations.get(id).openbible}${l.named ? "" : "*"}`).join(", ")}`);
  }
  note("  (* = only in the verses where the word is part of that place's name)");
  note();
  note("## Largest shapes");
  for (const l of shapes.sort((a, b) => b._vertices - a._vertices).slice(0, 15)) note(`- ${l.openbible}: ${l._vertices} points (from ${l._sourceVertices})`);
  note();
  note("## Every place");
  note("| Place | KJV name | Type | Site | Country | Score | Shape | Strong's |");
  note("|---|---|---|---|---|---|---|---|");
  for (const l of all.sort((a, b) => a.openbible.localeCompare(b.openbible))) {
    note(`| ${l.openbible} | ${l.name} | ${l.type} | ${l.site} | ${l.country ?? "–"} | ${l.preferred ? `${l.score ?? "–"} (preferred)` : l.score} | ${l._kind} | ${l._numbers.sort().join(" ")} |`);
  }
  fs.mkdirSync(path.dirname(FILES.report), { recursive: true });
  fs.writeFileSync(FILES.report, `${report.join("\n")}\n`);
  console.log(report.slice(0, report.indexOf("## Preferred locations (overrides)")).join("\n"));
  console.log(`Full report: ${path.relative(ROOT, FILES.report)}`);
}

main().catch((error) => {
  console.error(`\nPlaces build failed: ${error.message}`);
  process.exit(1);
});
