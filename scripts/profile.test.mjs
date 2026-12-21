import { test } from "node:test";
import assert from "node:assert/strict";
import { getRepositories, getLanguages } from "./github.mjs";
import { mix, renderMix } from "./language-mix.mjs";
import { summarizeCalendar, renderSkyline } from "./generate-wrapped.mjs";

test("all repository pages count, including repositories past 120", async () => {
  const rows = Array.from({length: 122}, (_, i) => ({name: String(i)}));
  const repos = await getRepositories(async (_, {variables: {after}}) => {
    const start = Number(after);
    return {data: {user: {repositories: {
      nodes: rows.slice(start, start+50), totalCount: rows.length,
      pageInfo: {endCursor: String(start+50), hasNextPage: start+50 < rows.length}
    }}}};
  });
  assert.deepEqual(repos, rows);
});

function repo(sizes) {
  return {languages: {
    totalSize: Object.values(sizes).reduce((n, count) => n + count, 0),
    edges: Object.entries(sizes).map(([name, size]) => ({node: {name}, size}))
  }};
}

test("byte shares include smaller languages and sum to exactly 100%", () => {
  const data = getLanguages([repo({A: 3, B: 2, C: 2}), repo({A: 1, D: 1, E: 1, F: 1, G: 1, H: 1})]);
  const rows = mix(data);
  assert.equal(data.total, 13);
  assert.equal(rows[0].size, 4);
  assert.equal(rows.at(-1).name, "Other");
  assert.equal(rows.at(-1).size, 2);
  assert.equal(rows.reduce((sum, r) => sum + r.tenths, 0), 1000);
  assert.match(renderMix(getLanguages([repo({"A&B": 1})])), /A&amp;B 100\.0%/);
  assert.throws(() => getLanguages([]), /No language/);
});

const day = (date, contributionCount) => ({date, contributionCount});

test("January starts with a valid empty skyline and no future or prior contributions", () => {
  const stats = summarizeCalendar([day("2026-12-31",10), day("2027-01-01",0), day("2027-01-02",20)], "2027-01-01");
  assert.equal(stats.total, 0);
  assert.equal(stats.maxStreak, 0);
  const svg = renderSkyline(stats);
  assert.match(svg, /2027 contributions/);
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  assert.equal(svg.match(/class="amount"/g).length, 1);
});

test("leap day and consecutive activity across months count exactly once", () => {
  const days = Array.from({length:61}, (_, i) =>
    day(new Date(Date.UTC(2028, 0, i + 1)).toISOString().slice(0,10), i === 0 || i > 57 ? 2 : 0)
  );
  const stats = summarizeCalendar(days, "2028-03-01");
  assert.deepEqual(stats.monthly.slice(0,3), [2,4,2]);
  assert.equal(stats.activeDays, 4);
  assert.equal(stats.maxStreak, 3);
  assert.equal(stats.total, 8);
  assert.throws(() => summarizeCalendar(days.slice(1), "2028-03-01"), /Missing or invalid/);
});

test("phone artwork presents the same data as desktop", () => {
  const stats = summarizeCalendar([day("2029-01-01", 14)], "2029-01-01");
  const langs = getLanguages([repo({Python: 40, TypeScript: 80})]);
  for (const [render, input] of [[renderMix, langs], [renderSkyline, stats]]) {
    const desktop = render(input);
    const mobile = render(input, true);
    const labels = svg => svg.match(/<text [^>]+>[^<]+/g).map(t => t.split(">")[1]);
    assert.deepEqual(labels(mobile), labels(desktop));
    assert.notEqual(mobile.match(/viewBox="[^"]+"/)[0], desktop.match(/viewBox="[^"]+"/)[0]);
  }
});
