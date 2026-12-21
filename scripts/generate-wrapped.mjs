// Year Wrapped card generator — inspired by the DevRewind slide story:
// a full-year contributions calendar (same public API DevRewind uses as its
// no-auth fallback), repo-activity language scoring, and persona casting.
// Renders profile-3d-contrib/wrapped-<year>.svg. Safe to run in Actions.
import fs from "node:fs/promises";

const username = process.env.GITHUB_USERNAME || "imranshiundu";
const githubToken = process.env.GITHUB_TOKEN || "";
const year = Number(process.env.WRAPPED_YEAR || new Date().getUTCFullYear());
const outPath = new URL(`../profile-3d-contrib/wrapped-${year}.svg`, import.meta.url);

const CONTRIB_API = "https://github-contributions-api.jogruber.de/v4";

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const fmt = (n) => Number(n || 0).toLocaleString("en-US");

async function githubFetch(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": `${username}-profile-bot`,
      ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {})
    }
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${path}`);
  return res.json();
}

async function getCalendar() {
  const res = await fetch(`${CONTRIB_API}/${username}?y=${year}`);
  if (!res.ok) throw new Error(`Contributions API ${res.status}`);
  const data = await res.json();
  return (data.contributions || []).map((day) => ({ date: day.date, count: day.count || 0 }));
}

function summarizeCalendar(days) {
  let total = 0, maxDay = 0, streak = 0, maxStreak = 0, activeDays = 0;
  const weekday = Array(7).fill(0);
  const monthly = Array(12).fill(0);
  for (const day of days) {
    if (!day.date.startsWith(String(year))) continue;
    total += day.count;
    maxDay = Math.max(maxDay, day.count);
    const dt = new Date(`${day.date}T00:00:00Z`);
    monthly[dt.getUTCMonth()] += day.count;
    weekday[dt.getUTCDay()] += day.count;
    if (day.count > 0) {
      activeDays += 1;
      streak += 1;
      maxStreak = Math.max(maxStreak, streak);
    } else {
      streak = 0;
    }
  }
  const dayNames = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return {
    total, maxDay, maxStreak, activeDays, weekday, monthly,
    weekendShare: total > 0 ? (weekday[0] + weekday[6]) / total : 0,
    busiestDay: dayNames[weekday.indexOf(Math.max(...weekday))],
    busiestMonth: monthNames[monthly.indexOf(Math.max(...monthly))]
  };
}

// DevRewind-style language scoring: +1 per repo, +1 if pushed in the story
// year, +0.5 per repo beyond the 3-repo diversity threshold.
function topLanguages(repos) {
  const map = new Map();
  for (const repo of repos) {
    if (repo.fork || !repo.language) continue;
    if (repo.owner?.login?.toLowerCase() !== username.toLowerCase()) continue;
    const active = String(repo.pushed_at || "").startsWith(String(year));
    const entry = map.get(repo.language) || { name: repo.language, weight: 0, count: 0 };
    entry.count += 1;
    entry.weight += 1 + (active ? 1 : 0);
    map.set(repo.language, entry);
  }
  for (const entry of map.values()) {
    if (entry.count >= 3) entry.weight += (entry.count - 3) * 0.5;
  }
  const top = [...map.values()].sort((a, b) => b.weight - a.weight).slice(0, 3);
  const sum = top.reduce((acc, l) => acc + l.weight, 0) || 1;
  return top.map((l) => ({ name: l.name, share: l.weight / sum }));
}

// Persona casting, adapted from DevRewind's castDeveloper thresholds.
function castPersona({ stats, counts, langs }) {
  const total = Math.max(stats.total, 1);
  if (counts.reviews / total > 0.1) return ["Review MVP", "More than one in ten contributions was a code review."];
  if (counts.prs / total > 0.2) return ["PR Boss", "Pull requests made up over a fifth of all contributions."];
  if (counts.issues / total > 0.15) return ["Eagle Eye", "Opening issues accounted for over 15% of contributions."];
  if (stats.activeDays >= 180) return ["Locked In", `Showed up on ${stats.activeDays} different days this year.`];
  if (stats.weekendShare > 0.35) return ["Weekend Warrior", "Over a third of contributions landed on weekends."];
  if (langs.filter((l) => l.share >= 0.2).length >= 3) return ["Triple Threat", "Three languages each hold at least 20% of the mix."];
  if (stats.total >= 1200) return ["Alpha Builder", `${fmt(stats.total)} contributions in a single year.`];
  if (stats.total >= 400) return ["On a Roll", `${fmt(stats.total)} contributions and counting.`];
  return ["Wildcard", "The year in code starts here."];
}

function render({ stats, counts, langs, topRepo, persona }) {
  const peak = Math.max(...stats.monthly);
  const skyline = stats.monthly.map((n, i) => {
    const h = Math.max(4, Math.round(n / peak * 136));
    const color = n === peak ? "#ff8049" : i % 2 ? "#126e79" : "#265571";
    const windows = Array.from({length: Math.max(0, Math.floor((h-6)/10))},
      (_,row) => `M7 ${9 + row * 10}h7m7 0h7m7 0h7`).join("");
    const month = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[i];
    return `<g transform="translate(${24+i*60} 276)">
      <g class="tower" style="animation-delay:${i*55}ms">
        <rect x="0" y="-${h}" width="49" height="${h}" fill="${color}" stroke="#0a0a1e" stroke-width="3"/>
${windows ? `<path transform="translate(0 -${h})" stroke="${n===peak ? "#fff3b3" : "#8cead9"}" stroke-width="4" d="${windows}"/>` : ""}
        <text class="amount" x="24" y="-${h+9}">${fmt(n)}</text>
      </g>
      <text x="24" y="25" fill="${n===peak ? "#ffcf39" : "#fff7de"}">${month}</text>
    </g>`;
  }).join("\n");
  const label = `${year} on GitHub. ${fmt(stats.total)} contributions across ${stats.activeDays} active days. Longest streak of ${stats.maxStreak} days.`;
  const more = [`Most active month: ${stats.busiestMonth}`, `Pull requests: ${counts.prs}`,
    `Top language: ${langs[0]?.name ?? "unavailable"}`, topRepo?.name, persona[0]].filter(Boolean).join(". ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="322" viewBox="0 0 768 322" role="img" aria-label="${label}">
  <title>${label}</title><desc>${escapeXml(more)}</desc>
  <defs>
    <style>
      text{font:bold 17px monospace;text-anchor:middle}
      .metric{font:bold 44px sans-serif;letter-spacing:-1px}
      .amount{font-size:15px;fill:#e7dfed}
      @media(prefers-reduced-motion:no-preference){
        .tower{animation:rise .65s ease-out backwards}
        .star{animation:shine 2s ease-in-out alternate infinite}
      }
      @keyframes rise{from{transform:translateY(5px);opacity:.88}}
      @keyframes shine{to{opacity:.35}}
    </style>
    <pattern id="sky" width="86" height="68" patternUnits="userSpaceOnUse">
      <circle cx="7" cy="9" r="1.2" fill="#fff6d5" opacity=".38"/>
      <circle cx="46" cy="49" r=".9" fill="#ffca32" opacity=".6"/>
    </pattern>
  </defs>
  <rect width="768" height="322" rx="20" fill="#201e37"/>
  <rect width="768" height="322" rx="20" fill="url(#sky)"/>
  <g fill="#fff8e7">
    <text x="148" y="57" class="metric" fill="#ffcc34">${fmt(stats.total)}</text>
    <text x="148" y="84">${year} contributions</text>
    <text x="385" y="57" class="metric" fill="#91ebd4">${stats.activeDays}</text>
    <text x="385" y="84">active days</text>
    <text x="614" y="57" class="metric" fill="#91ebd4">${stats.maxStreak}d</text>
    <text x="614" y="84">best streak</text>
  </g>
  <path fill="#fcce46" stroke="#14152b" stroke-width="3" d="M693 123a37 37 0 1 0 25 52q-48 0-25-52Z"/>
  <path class="star" fill="#ffce36" d="M716 118l4 12 13 4-13 5-4 14-4-14-12-5 12-4ZM66 138l4 11 10 4-10 3-4 10-4-10-12-3 12-4Z"/>
  <path d="M0 276v-53h39v-15h17v20h21v-28h53v18h47v-13h29v-22h33v38h56v-23h37v-10h68v26h53v-25h33v-15h53v33h33v13h40v-17h61v28h65v-17h40v62Z" fill="#434466"/>
  ${skyline}
</svg>\n`;
}

async function main() {
  const [days, user, reposPage1, reposPage2, prs, issues, reviews] = await Promise.all([
    getCalendar(),
    githubFetch(`/users/${username}`),
    githubFetch(`/users/${username}/repos?per_page=100&sort=pushed&type=owner&page=1`).catch(() => []),
    githubFetch(`/users/${username}/repos?per_page=100&sort=pushed&type=owner&page=2`).catch(() => []),
    githubFetch(`/search/issues?q=author:${username}+type:pr+created:${year}-01-01..${year}-12-31&per_page=1`).catch(() => null),
    githubFetch(`/search/issues?q=author:${username}+type:issue+created:${year}-01-01..${year}-12-31&per_page=1`).catch(() => null),
    githubFetch(`/search/issues?q=reviewed-by:${username}+-author:${username}+type:pr+created:${year}-01-01..${year}-12-31&per_page=1`).catch(() => null)
  ]);

  const stats = summarizeCalendar(days);
  if (stats.total === 0) throw new Error(`No contribution data found for ${year}`);

  const repos = [...(reposPage1 || []), ...(reposPage2 || [])];
  const langs = topLanguages(repos);
  const topRepo = repos
    .filter((r) => !r.fork && !r.archived && !r.private && String(r.pushed_at || "").startsWith(String(year)))
    .sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0))[0] || null;

  const counts = {
    prs: prs?.total_count ?? 0,
    issues: issues?.total_count ?? 0,
    reviews: reviews?.total_count ?? 0
  };
  const persona = castPersona({ stats, counts, langs });

  await fs.writeFile(outPath, render({ stats, counts, langs, topRepo, persona }), "utf8");
  console.log(`Wrapped card written: profile-3d-contrib/wrapped-${year}.svg (${fmt(stats.total)} contributions, archetype: ${persona[0]})`);
}

main().catch((err) => {
  console.warn("Wrapped generation skipped:", err.message);
});
