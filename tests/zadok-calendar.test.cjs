const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, filename);
};

const calendarPath = require.resolve("../src/data/calendarCalculations.ts");
// The calendar start is a local date, so load the module as a reader in that zone would.
function calendarIn(timeZone) {
  process.env.TZ = timeZone;
  delete require.cache[calendarPath];
  return require(calendarPath);
}

// Zones where daylight saving is off on March 20 but on in summer (UK, EU, Israel)
// used to show the previous day and could get stuck on "Next" month.
const zones = ["UTC", "America/Los_Angeles", "America/New_York", "Europe/London",
  "Europe/Berlin", "Asia/Jerusalem", "Australia/Sydney"];

test("every date converts the same way in every timezone, across daylight-saving changes", () => {
  for (const zone of zones) {
    const { gregorianToZadok, zadokToGregorian, getDaysInMonth } = calendarIn(zone);
    for (let year = 5887; year <= 5888; year++) {
      for (let month = 1; month <= 12; month++) {
        // Day 1 round-tripping is what the Prev/Next month buttons rely on.
        for (let day = 1; day <= getDaysInMonth(month); day++) {
          const z = gregorianToZadok(zadokToGregorian(year, month, day));
          assert.deepEqual([z.year, z.month, z.day], [year, month, day], `${zone} ${year}/${month}/${day}`);
        }
      }
    }
    const summer = gregorianToZadok(new Date(2026, 6, 20));
    assert.deepEqual([summer.year, summer.month, summer.day], [5888, 5, 4], zone);
  }
});

test("known dates: the calendar start and the January 2026 alignment", () => {
  const { gregorianToZadok } = calendarIn("UTC");
  const start = gregorianToZadok(new Date(2019, 2, 20));
  assert.deepEqual([start.year, start.month, start.day, start.priestFamily, start.dayInRotation],
    [5881, 1, 1, "Gamul", 4]);
  const aligned = gregorianToZadok(new Date(2026, 0, 20));
  assert.deepEqual([aligned.year, aligned.month, aligned.day], [5887, 11, 5]);
});

test("a priest's course pauses during the 7-day intercalation and continues after it", () => {
  const { gregorianToZadok } = calendarIn("UTC");
  const schedule = Array.from({ length: 15 }, (_, i) => {
    const z = gregorianToZadok(new Date(2025, 2, 9 + i)); // Sun March 9 - Sun March 23, 2025
    return `${z.year}/${z.month}/${z.day} ${z.priestFamily} ${z.dayInRotation}`;
  });
  assert.deepEqual(schedule, [
    "5886/12/29 Gamul 1", "5886/12/30 Gamul 2", "5886/12/31 Gamul 3",
    // The 7 intercalation days: Gamul's course is paused on his 3rd day.
    "5886/12/32 Gamul 3", "5886/12/33 Gamul 3", "5886/12/34 Gamul 3", "5886/12/35 Gamul 3",
    "5886/12/36 Gamul 3", "5886/12/37 Gamul 3", "5886/12/38 Gamul 3",
    // ...so the Sabbath Year begins on Wednesday, Gamul's 4th day.
    "5887/1/1 Gamul 4", "5887/1/2 Gamul 5", "5887/1/3 Gamul 6", "5887/1/4 Gamul 7",
    "5887/1/5 Delaiah 1",
  ]);
});

test("each year begins on a Wednesday, on day 4 of the next course in the 6-year sequence", () => {
  const { gregorianToZadok, zadokToGregorian } = calendarIn("UTC");
  // restored7scalendar.com: years start with Gamul, Jedaiah, Mijamin, Shecaniah, Jeshebeab, Aphses.
  const sequence = ["Gamul", "Jedaiah", "Mijamin", "Shecaniah", "Jeshebeab", "Aphses"];
  for (let year = 5881; year <= 5900; year++) {
    const firstDay = zadokToGregorian(year, 1, 1);
    const z = gregorianToZadok(firstDay);
    assert.equal(firstDay.getDay(), 3, `${year} begins on a Wednesday`);
    assert.equal(z.priestFamily, sequence[(year - 5881) % 6], `${year} starting course`);
    assert.equal(z.dayInRotation, 4, `${year} begins on the course's 4th day`);
  }
});

test("for 30 years the rotation advances one day per day served and only pauses for intercalations", () => {
  const { gregorianToZadok } = calendarIn("UTC");
  let lastServed = gregorianToZadok(new Date(2019, 2, 20));
  let pausedDays = 0;
  for (let i = 1; i < 30 * 365; i++) {
    const today = gregorianToZadok(new Date(2019, 2, 20 + i));
    const label = `${today.year}/${today.month}/${today.day}`;
    if (today.month === 12 && today.day > 31) {
      pausedDays++;
      assert.deepEqual([today.priestFamilyIndex, today.dayInRotation],
        [lastServed.priestFamilyIndex, lastServed.dayInRotation], `${label} is paused`);
      continue;
    }
    const day = (lastServed.dayInRotation % 7) + 1;
    const course = day === 1 ? (lastServed.priestFamilyIndex + 1) % 24 : lastServed.priestFamilyIndex;
    assert.deepEqual([today.priestFamilyIndex, today.dayInRotation], [course, day], label);
    lastServed = today;
  }
  assert.equal(pausedDays, 4 * 7, "intercalations in 2025, 2032, 2039 and 2046");
});
