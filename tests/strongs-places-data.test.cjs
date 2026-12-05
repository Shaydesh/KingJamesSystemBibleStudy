// Checks the place data `npm run places` writes into the Strong's dictionary and the map's base layer.
const { test, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const dictionaryText = fs.readFileSync(path.join(root, "src/data/Strong_Dict.json"), "utf8");
const data = JSON.parse(dictionaryText);
const entries = new Map(data.dictionary.map((entry) => [entry.k, entry]));
const baseMap = JSON.parse(fs.readFileSync(path.join(root, "src/data/map/countries.json"), "utf8"));

// Every KJV verse: "Exod.13.18" -> k, and k -> verse number.
const OSIS = "Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev".split(" ");
const FILES = "Genesis Exodus Leviticus Numbers Deuteronomy Joshua Judges Ruth 1Samuel 2Samuel 1Kings 2Kings 1Chronicles 2Chronicles Ezra Nehemiah Esther Job Psalms Proverbs Ecclesiastes SongofSolomon Isaiah Jeremiah Lamentations Ezekiel Daniel Hosea Joel Amos Obadiah Jonah Micah Nahum Habakkuk Zephaniah Haggai Zechariah Malachi Matthew Mark Luke John Acts Romans 1Corinthians 2Corinthians Galatians Ephesians Philippians Colossians 1Thessalonians 2Thessalonians 1Timothy 2Timothy Titus Philemon Hebrews James 1Peter 2Peter 1John 2John 3John Jude Revelation".split(" ");
const kOf = new Map();
const verseAt = new Map();
const textAt = new Map();
FILES.forEach((file, b) => {
  const book = JSON.parse(fs.readFileSync(path.join(root, "public/books", `${file}.json`), "utf8"));
  for (const chapter of book.chapters) {
    for (const verse of chapter.verses) {
      kOf.set(`${OSIS[b]}.${chapter.chapter}.${verse.verse}`, verse.k);
      verseAt.set(verse.k, verse.verse);
      textAt.set(verse.k, verse.text);
    }
  }
});

let geoArea;
before(async () => ({ geoArea } = await import("d3")));

/** The places a word links to in a verse, as the dialog would offer them. */
const linksIn = (number, ref) => (entries.get(number)?.places ?? []).filter((link) => link.verses.includes(kOf.get(ref)));
const location = (link) => data.locations[link.id];
const near = (point, [lon, lat], within = 0.05) =>
  Math.abs(point[0] - lon) <= within && Math.abs(point[1] - lat) <= within;

test("every place link points at a stored location and at real KJV verses", () => {
  let links = 0;
  for (const entry of data.dictionary) {
    for (const link of entry.places ?? []) {
      links++;
      const where = data.locations[link.id];
      assert.ok(where, `${entry.k} -> ${link.id} has a location`);
      assert.ok(link.name && link.site === where.site, `${entry.k} -> ${link.id} has a name and the location's site`);
      assert.deepEqual(link.point, where.point, `${entry.k} -> ${link.id} carries the location's coordinates`);
      assert.ok(link.verses.length > 0, `${entry.k} -> ${link.id} applies somewhere`);
      link.verses.forEach((k, i) => {
        assert.ok(verseAt.has(k), `${entry.k}: verse ${k} exists in the KJV`);
        if (i) assert.ok(k > link.verses[i - 1], `${entry.k}: verses are sorted and unique`);
      });
    }
  }
  assert.ok(links > 1500, `expected many links, found ${links}`);
  assert.ok(entries.size === 14197, "no entries lost or added");
});

test("every location is a sensible point or shape (shapes wound the way d3 draws them)", () => {
  const ids = Object.keys(data.locations);
  assert.ok(ids.length >= 1180, `expected about 1,188 places, found ${ids.length}`);
  for (const id of ids) {
    const { point, geometry, openbible } = data.locations[id];
    assert.ok(point[0] >= -20 && point[0] <= 80 && point[1] >= -5 && point[1] <= 55, `${openbible} point ${point}`);
    if (!geometry) continue;
    if (geometry.type.endsWith("LineString")) {
      const lines = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
      for (const line of lines) assert.ok(line.length >= 2, `${openbible}: a line has 2+ points`);
    } else {
      const rings = geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
      for (const ring of rings) {
        assert.ok(ring.length >= 4, `${openbible}: a ring has 4+ points`);
        assert.deepEqual(ring[0], ring.at(-1), `${openbible}: rings are closed`);
      }
      const area = geoArea(geometry);
      assert.ok(area > 0 && area < 0.2, `${openbible}: area ${area} sr (a shape wound the wrong way covers the globe)`);
    }
  }
  assert.match(data.meta.places.license, /CC BY 4\.0/);
  assert.match(data.meta.places.commit, /^[0-9a-f]{40}$/);
});

test("uncertain regions keep OpenBible's confidence bands, outermost first", () => {
  const banded = Object.values(data.locations).filter((l) => l.bands);
  assert.ok(banded.length >= 60, `expected about 80 banded regions, found ${banded.length}`);
  for (const l of banded) {
    assert.equal(l.geometry.type, "MultiPolygon", `${l.openbible} bands are areas`);
    const areas = l.geometry.coordinates.map((rings) => geoArea({ type: "Polygon", coordinates: rings }));
    areas.forEach((area, i) => { if (i) assert.ok(area <= areas[i - 1], `${l.openbible}: bands shrink toward the core`); });
  }
  const egypt = Object.values(data.locations).find((l) => l.openbible === "Egypt");
  assert.deepEqual([egypt.bands, egypt.geometry.coordinates.length], [true, 9]);
});

test("Mount Horeb, Mount Sinai and the Red Sea crossing use their Arabian locations", () => {
  const [horeb] = linksIn("H2722", "Exod.3.1");
  assert.equal(horeb.name, "Horeb");
  assert.deepEqual([location(horeb).site, location(horeb).country, location(horeb).preferred],
    ["Jabal al Lawz", "Saudi Arabia", "arabia"]);
  assert.ok(near(location(horeb).point, [35.31, 28.65]));

  const sinai = (entries.get("H5514").places ?? []).filter((link) => link.named).map((link) => location(link));
  assert.deepEqual(sinai.map((l) => l.name).sort(), ["Mount Sinai", "Wilderness of Sinai"]);
  for (const l of sinai) assert.deepEqual([l.site, l.preferred], ["Jabal al Lawz", "arabia"]);

  for (const [number, ref] of [["H5488", "Exod.13.18"], ["H3220", "Exod.13.18"], ["G2063", "Acts.7.36"]]) {
    const links = linksIn(number, ref);
    assert.deepEqual(links.map((l) => [l.name, location(l).site, location(l).preferred]),
      [["Red Sea", "Gulf of Aqaba", "arabia"]], `${number} in ${ref}`);
  }
  const preferred = Object.values(data.locations).filter((l) => l.preferred).map((l) => l.openbible).sort();
  assert.deepEqual(preferred, ["Mount Horeb", "Mount Paran", "Mount Sinai", "Red Sea 1", "Rithmah", "Wilderness of Sinai"]);
  const rithmah = Object.values(data.locations).find((l) => l.openbible === "Rithmah");
  assert.equal(rithmah.site, "Wadi er Retame");
  // Places the data offers no Arabian site for keep their top-rated location.
  const elim = Object.values(data.locations).find((l) => l.openbible === "Elim");
  assert.deepEqual([elim.site, elim.preferred], ["Wadi Gharandal", undefined]);
  const redSea3 = Object.values(data.locations).find((l) => l.openbible === "Red Sea 3");
  assert.deepEqual([redSea3.site, redSea3.preferred], ["Gulf of Suez", undefined]);
});

test("the verse decides which place a word means", () => {
  assert.deepEqual(linksIn("H5488", "Exod.2.3"), [], "the reeds (flags) of Exodus 2:3 are not the Red Sea");
  assert.deepEqual(linksIn("H1035", "Mic.5.2").map((l) => l.site), ["Bethlehem"]);
  assert.deepEqual(linksIn("H1035", "Judg.12.8").map((l) => l.site), ["Beit Lahm"]);
  assert.deepEqual(linksIn("H1835", "Gen.30.6"), [], "Dan the son of Jacob is not a place");
  const [dan] = linksIn("H1835", "Gen.14.14");
  assert.deepEqual([dan.name, location(dan).name, location(dan).site], ["Dan", "Dan", "Tel Dan"]);
  const [laish] = linksIn("H3919", "Judg.18.7");
  assert.deepEqual([laish.name, laish.id], ["Laish", dan.id],
    "the city's older name links to the same place, and reads as the KJV names it there");
  const [abana] = linksIn("H71", "2Kgs.5.12");
  assert.equal(kOf.get("2Kgs.5.12"), 9659);
  assert.deepEqual([abana.name, location(abana).type, location(abana).country, location(abana).credit],
    ["Abana", "river", "Syria", "osm"]);
  assert.ok(["LineString", "MultiLineString"].includes(location(abana).geometry.type));
  assert.ok(near(location(abana).point, [36.3, 33.51]));
  const [melita] = linksIn("G3194", "Acts.28.1");
  assert.deepEqual([melita.name, location(melita).site, location(melita).country], ["Melita", "Malta", "Malta"]);
  assert.ok(location(melita).geometry.type.endsWith("Polygon"));
  const [shushan] = linksIn("H7800", "Esth.1.2");
  assert.deepEqual([shushan.name, location(shushan).country], ["Shushan", "Iran"]);
});

test("proper names are offered without a verse; general words only where they are part of a name", () => {
  const jerusalem = entries.get("H3389").places.filter((link) => link.named);
  assert.deepEqual(jerusalem.map((link) => location(link).openbible), ["Jerusalem"]);
  assert.ok(near(location(jerusalem[0]).point, [35.23, 31.78]));
  assert.equal(location(jerusalem[0]).country, undefined, "no country label for Jerusalem");
  for (const general of ["H3220", "H2022", "H5104", "H4057", "H776"]) {
    assert.ok((entries.get(general).places ?? []).every((link) => !link.named), `${general} names no place by itself`);
  }
});

test("the base map covers every region the places are in, plus water for orientation", () => {
  const names = new Set(baseMap.countries.objects.countries.geometries.map((g) => g.properties.name));
  for (const country of ["Israel", "Palestine", "Jordan", "Egypt", "Saudi Arabia", "Iran", "Iraq", "Turkey", "Greece",
    "Italy", "Cyprus", "Malta", "Syria", "Lebanon"]) {
    assert.ok(names.has(country), `${country} is on the map`);
  }
  assert.deepEqual(baseMap.water.features.map((f) => f.properties.name).sort(),
    ["Dead Sea", "Euphrates River", "Jordan River", "Nile River", "Sea of Galilee", "Tigris River"]);
});

test("the place data stays small enough to download in the background", () => {
  const shapes = Object.values(data.locations).filter((l) => l.geometry);
  const shapeBytes = shapes.reduce((sum, l) => sum + JSON.stringify(l.geometry).length, 0);
  assert.ok(shapeBytes < 400_000, `shapes: ${shapeBytes} bytes`);
  assert.ok(dictionaryText.length < 7.5 * 1024 * 1024, `Strong_Dict.json: ${dictionaryText.length} bytes`);
  assert.ok(JSON.stringify(baseMap).length < 300_000, "base map under 300 KB");
});

test("Sacred Times verses carry the same verse numbers as the Bible text (the map links depend on them)", () => {
  const dir = path.join(root, "src/components/SacredTimes");
  const same = (text) => text.replace(/\\"/g, '"').replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  let checked = 0;
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".tsx"))) {
    const source = fs.readFileSync(path.join(dir, file), "utf8");
    for (const [block, name] of source.matchAll(/const (\w+): Verse = \{[\s\S]*?\n\};/g)) {
      const verse = block.match(/\bverse:\s*"(\d+)"/)[1];
      const text = block.match(/\btext:\s*"((?:[^"\\]|\\.)*)"/)[1];
      const k = Number(block.match(/\bk:\s*(\d+)/)[1]);
      assert.equal(verseAt.get(k), verse, `${file} ${name}: k ${k} is verse ${verse}`);
      assert.equal(same(textAt.get(k)), same(text), `${file} ${name}: k ${k} is this verse's text`);
      checked++;
    }
  }
  assert.equal(checked, 91, "every Sacred Times verse was checked");
});
