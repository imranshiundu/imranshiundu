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

function chip(x, y, label, value) {
  return `<g>
    <rect x="${x}" y="${y}" width="156" height="56" rx="12" fill="#ffffff" fill-opacity=".035" stroke="#334155" stroke-opacity=".55"/>
    <text x="${x + 14}" y="${y + 22}" fill="#94a3b8" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing=".14em">${escapeXml(label.toUpperCase())}</text>
    <text x="${x + 14}" y="${y + 44}" fill="#f1f5f9" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="16" font-weight="800">${escapeXml(value)}</text>
  </g>`;
}

function monthBars(monthly) {
  const max = Math.max(...monthly, 1);
  const names = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
  const baseY = 396, maxH = 44, width = 38, gap = 17;
  return monthly.map((value, i) => {
    const h = Math.max((value / max) * maxH, 2);
    const x = 36 + i * (width + gap);
    const hot = value === max;
    return `<g>
      <rect x="${x}" y="${baseY - h}" width="${width}" height="${h}" rx="4" fill="${hot ? "#a855f7" : "#38bdf8"}" opacity="${hot ? 0.95 : 0.38}"/>
      <text x="${x + width / 2}" y="${baseY + 14}" text-anchor="middle" fill="#64748b" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="9" font-weight="700">${names[i]}</text>
    </g>`;
  }).join("\n  ");
}

function render({ stats, counts, langs, topRepo, persona }) {
  const [archetype, roleNote] = persona;
  const noteLines = roleNote.length > 52 ? [roleNote.slice(0, roleNote.lastIndexOf(" ", 52)), roleNote.slice(roleNote.lastIndexOf(" ", 52) + 1)] : [roleNote];
  return `<svg width="720" height="432" viewBox="0 0 720 432" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(username)}'s ${year} year wrapped: ${fmt(stats.total)} contributions, ${stats.maxStreak}-day streak, ${escapeXml(archetype)} archetype.">
  <defs>
    <linearGradient id="wbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b0f19"/>
      <stop offset="58%" stop-color="#111827"/>
      <stop offset="100%" stop-color="#14101f"/>
    </linearGradient>
    <linearGradient id="waccent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#a855f7"/>
      <stop offset="50%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#f59e0b"/>
    </linearGradient>
    <style>
      .eyebrow{font:800 11px Inter,Segoe UI,Arial,sans-serif;fill:#94a3b8;letter-spacing:.2em}
      .big{font:800 54px Inter,Segoe UI,Arial,sans-serif;fill:url(#waccent);letter-spacing:-1px}
      .persona{font:800 24px Inter,Segoe UI,Arial,sans-serif;fill:#f8fafc}
    </style>
  </defs>

  <rect width="720" height="432" rx="24" fill="url(#wbg)"/>
  <rect x="1" y="1" width="718" height="430" rx="23" fill="none" stroke="#334155" stroke-opacity=".45"/>
  <circle cx="668" cy="30" r="80" fill="#8b5cf6" opacity=".1"/>
  <circle cx="40" cy="420" r="60" fill="#38bdf8" opacity=".05"/>

  <text class="eyebrow" x="36" y="46">${year} · YEAR WRAPPED</text>
  <text class="eyebrow" x="684" y="46" text-anchor="end">@${escapeXml(username)}</text>

  <text class="big" x="36" y="118">${fmt(stats.total)}</text>
  <text x="36" y="142" fill="#94a3b8" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="13" font-weight="600">contributions · ${stats.activeDays} active days</text>

  <text x="410" y="76" fill="#94a3b8" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing=".18em">ARCHETYPE</text>
  <text class="persona" x="410" y="102">${escapeXml(archetype)}</text>
  <text x="410" y="122" fill="#cbd5e1" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="11">${escapeXml(noteLines[0])}</text>
  ${noteLines[1] ? `<text x="410" y="136" fill="#cbd5e1" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="11">${escapeXml(noteLines[1])}</text>` : ""}

  ${chip(36, 162, "Pull requests", fmt(counts.prs))}
  ${chip(204, 162, "Reviews", fmt(counts.reviews))}
  ${chip(372, 162, "Longest streak", `${stats.maxStreak} days`)}
  ${chip(540, 162, "Best day", `${fmt(stats.maxDay)}`)}
  ${chip(36, 230, "Busiest month", escapeXml(stats.busiestMonth))}
  ${chip(204, 230, "Busiest day", escapeXml(stats.busiestDay))}
  ${chip(372, 230, "Top language", escapeXml(langs[0]?.name || "N/A"))}
  ${chip(540, 230, "Top repo", escapeXml(topRepo ? topRepo.name.slice(0, 14) : "N/A"))}

  <text x="36" y="322" fill="#94a3b8" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing=".18em">MONTHLY RHYTHM</text>
  ${monthBars(stats.monthly)}

  <rect x="36" y="416" width="648" height="2" rx="1" fill="url(#waccent)" opacity=".65"/>
</svg>
`;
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
