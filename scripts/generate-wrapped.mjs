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

function stat(x, label, value) {
  return `<g>
    <text class="label" x="${x}" y="190">${escapeXml(label)}</text>
    <text class="stat-value" x="${x}" y="218">${escapeXml(value)}</text>
  </g>`;
}

function monthBars(monthly) {
  const max = Math.max(...monthly, 1);
  const names = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
  const baseY = 344, maxH = 38, width = 42, gap = 12;
  return monthly.map((value, i) => {
    const h = Math.max(Math.round((value / max) * maxH), 3);
    const x = 36 + i * (width + gap);
    const hot = value === max;
    return `<g>
      <rect x="${x}" y="${baseY - h}" width="${width}" height="${h}" rx="3" fill="${hot ? "#a855f7" : "#475569"}" opacity="${hot ? 1 : 0.8}"/>
      <text class="month" x="${x + width / 2}" y="${baseY + 16}" text-anchor="middle">${names[i]}</text>
    </g>`;
  }).join("\n  ");
}

function noteLines(text) {
  const words = text.split(" ");
  const lines = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > 46 && current) {
      lines.push(current);
      current = word;
    } else {
      current = `${current} ${word}`.trim();
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

function render({ stats, counts, langs, topRepo, persona }) {
  const [archetype, roleNote] = persona;
  const note = noteLines(roleNote);
  const values = [
    ["Pull requests", fmt(counts.prs)],
    ["Longest streak", `${stats.maxStreak} days`],
    ["Busiest month", stats.busiestMonth],
    ["Top language", langs[0]?.name || "N/A"]
  ];
  const detail = [
    `Best day ${fmt(stats.maxDay)}`,
    `Busiest ${stats.busiestDay}`,
    `Top repo ${topRepo ? topRepo.name : "N/A"}`,
    `Reviews ${fmt(counts.reviews)}`
  ].join("  ·  ");

  return `<svg width="720" height="388" viewBox="0 0 720 388" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(username)}'s ${year} year wrapped: ${fmt(stats.total)} contributions, ${stats.maxStreak}-day streak, ${escapeXml(archetype)} archetype.">
  <defs>
    <linearGradient id="wbg" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0%" stop-color="#0d1117"/>
      <stop offset="100%" stop-color="#141824"/>
    </linearGradient>
    <style>
      .eyebrow{font:600 10px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#64748b;letter-spacing:1.6px}
      .handle{font:500 10px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#64748b}
      .display{font:700 46px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#f8fafc;letter-spacing:-1.5px}
      .hero-sub{font:400 13px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#94a3b8}
      .archetype{font:600 19px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#e2e8f0;letter-spacing:-.3px}
      .note{font:400 11px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#94a3b8}
      .label{font:600 9px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#64748b;letter-spacing:1.4px}
      .stat-value{font:600 18px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#e2e8f0;letter-spacing:-.3px}
      .detail{font:400 11px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#64748b}
      .month{font:600 9px Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#64748b}
    </style>
  </defs>

  <rect width="720" height="388" rx="20" fill="url(#wbg)"/>
  <rect x="1" y="1" width="718" height="386" rx="19" fill="none" stroke="#30363d"/>

  <circle cx="40" cy="40" r="3" fill="#a855f7"/>
  <text class="eyebrow" x="54" y="44">YEAR WRAPPED · ${year}</text>
  <text class="handle" x="684" y="44" text-anchor="end">@${escapeXml(username)}</text>

  <text class="display" x="36" y="113">${fmt(stats.total)}</text>
  <text class="hero-sub" x="36" y="139">contributions in ${year} · ${stats.activeDays} active days</text>

  <rect x="410" y="68" width="2" height="72" rx="1" fill="#a855f7" opacity=".8"/>
  <text class="label" x="426" y="80">ARCHETYPE</text>
  <text class="archetype" x="426" y="106">${escapeXml(archetype)}</text>
  ${note.map((line, i) => `<text class="note" x="426" y="${124 + i * 16}">${escapeXml(line)}</text>`).join("\n  ")}

  <line x1="36" y1="162" x2="684" y2="162" stroke="#30363d"/>
  ${values.map(([label, value], i) => stat(36 + i * 162, label, value)).join("\n  ")}
  <text class="detail" x="36" y="250">${escapeXml(detail)}</text>

  <text class="label" x="36" y="292">MONTHLY RHYTHM</text>
  ${monthBars(stats.monthly)}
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
