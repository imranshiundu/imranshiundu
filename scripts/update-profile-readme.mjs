import fs from "node:fs/promises";

const username = process.env.GITHUB_USERNAME || "imranshiundu";
const githubToken = process.env.GITHUB_TOKEN || "";

const readmePath = new URL("../README.md", import.meta.url);
const activityPath = new URL("../docs/GITHUB_ACTIVITY.md", import.meta.url);
const languageSvgPath = new URL("../profile-3d-contrib/language-pulse.svg", import.meta.url);

// streak-stats sends max-age=86400, so a changing URL is needed to make GitHub
// refetch the card instead of serving yesterday's cached SVG.
function renderStreakCard() {
  return `<img src="https://streak-stats.demolab.com?user=${username}&theme=dark&background=0D1117&ring=B794F4&fire=9F7AEA&currStreakLabel=E9D5FF&sideLabels=ffffff&currStreakNum=ffffff&sideNums=ffffff&dates=8B5CF6&refresh=${Date.now()}" width="100%" alt="Contribution Graph" />`;
}

const languagePalette = ["#8b5cf6", "#22c55e", "#38bdf8", "#f59e0b", "#ef4444", "#a855f7", "#14b8a6"];

async function fetchWithTimeout(url, options = {}, timeoutMs = 14000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function esc(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceBlock(source, name, replacement, required = true) {
  const start = `<!-- ${name}:START -->`;
  const end = `<!-- ${name}:END -->`;
  const pattern = new RegExp(`${esc(start)}[\\s\\S]*?${esc(end)}`);
  if (!pattern.test(source)) {
    if (required) throw new Error(`Missing markers for ${name}`);
    return source;
  }
  return source.replace(pattern, `${start}\n${replacement.trim()}\n${end}`);
}

async function githubFetch(path) {
  const res = await fetchWithTimeout(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": `${username}-profile-bot`,
      ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {})
    }
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${path}`);
  return res.json();
}

async function getAllPublicRepos() {
  const repos = [];
  for (let page = 1; page <= 5; page += 1) {
    const batch = await githubFetch(`/users/${username}/repos?sort=updated&per_page=100&type=public&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos.filter((repo) => !repo.fork && !repo.private);
}


function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function getRepoLanguages(repoName) {
  try {
    return await githubFetch(`/repos/${username}/${repoName}/languages`);
  } catch {
    return {};
  }
}

async function getLanguageTotals(ownRepos) {
  const languageTotals = {};
  const repos = ownRepos.slice(0, 120);
  const chunkSize = 10;

  for (let i = 0; i < repos.length; i += chunkSize) {
    const chunk = repos.slice(i, i + chunkSize);
    const results = await Promise.all(chunk.map((repo) => getRepoLanguages(repo.name)));
    results.forEach((languageMap) => {
      Object.entries(languageMap).forEach(([language, bytes]) => {
        languageTotals[language] = (languageTotals[language] || 0) + bytes;
      });
    });
  }

  return languageTotals;
}

// PushEvent payloads from /events/public can arrive with an empty commits array
// (GitHub strips payload details for some push types). Fall back to the commits
// API for recently pushed own repos so the activity block never goes blank.
async function getRecentCommitsFallback() {
  try {
    const pushed = await githubFetch(`/users/${username}/repos?sort=pushed&per_page=5&type=owner`);
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const perRepo = await Promise.all(
      pushed
        .filter((repo) => !repo.fork && repo.owner?.login?.toLowerCase() === username.toLowerCase())
        .slice(0, 5)
        .map(async (repo) => {
          try {
            const commits = await githubFetch(`/repos/${username}/${repo.name}/commits?author=${username}&since=${since}&per_page=5`);
            return (Array.isArray(commits) ? commits : [])
              .map((commit) => ({
                repo: repo.name,
                message: (commit.commit?.message || "").split("\n")[0],
                date: commit.commit?.author?.date || ""
              }))
              .filter((commit) =>
                commit.message &&
                !commit.message.startsWith("Merge") &&
                !commit.message.includes("[skip ci]") &&
                !commit.message.includes("generated")
              );
          } catch {
            return [];
          }
        })
    );
    return perRepo
      .flat()
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 8);
  } catch {
    return [];
  }
}

async function getPublicSignal() {
  try {
    const [user, ownRepos, events] = await Promise.all([
      githubFetch(`/users/${username}`),
      getAllPublicRepos(),
      githubFetch(`/users/${username}/events/public?per_page=50`)
    ]);

    const totalStars = ownRepos.reduce((sum, repo) => sum + (repo.stargazers_count || 0), 0);
    const languageTotals = await getLanguageTotals(ownRepos);

    const pushEvents = events.filter((event) =>
      event.type === "PushEvent" &&
      event.repo?.name?.startsWith(`${username}/`) &&
      event.repo?.name !== `${username}/${username}`
    );

    let recentCommits = pushEvents
      .flatMap((event) => {
        const repo = event.repo.name.replace(`${username}/`, "");
        return (event.payload?.commits || [])
          .filter((commit) => commit.message && !commit.message.startsWith("Merge") && !commit.message.includes("[skip ci]") && !commit.message.includes("generated"))
          .map((commit) => ({ repo, message: commit.message.split("\n")[0], date: event.created_at }));
      })
      .slice(0, 8);

    if (recentCommits.length === 0) {
      recentCommits = await getRecentCommitsFallback();
    }

    const activeRepos = [...new Set(pushEvents.map((event) => event.repo.name.replace(`${username}/`, "")))].slice(0, 4);

    return { publicRepos: user.public_repos, followers: user.followers, totalStars, languageTotals, recentCommits, activeRepos };
  } catch (err) {
    console.warn("GitHub signal failed:", err.message);
    return { publicRepos: "Unavailable", followers: "Unavailable", totalStars: "Unavailable", languageTotals: {}, recentCommits: [], activeRepos: [] };
  }
}


function renderRecentCommits(signal) {
  if (signal.recentCommits.length === 0) return "No recent public commits found.";
  return signal.recentCommits.slice(0, 4).map((commit) => `${commit.repo}: ${commit.message}`).join("<br/>\n");
}

function renderGithubSignal(signal) {
  const now = new Date().toUTCString();
  return `<table width="100%">
<tr>
<td align="center" width="33%"><strong>Public repositories</strong><br/>${signal.publicRepos}</td>
<td align="center" width="33%"><strong>Followers</strong><br/>${signal.followers}</td>
<td align="center" width="33%"><strong>Total stars</strong><br/>${signal.totalStars}</td>
</tr>
</table>

<strong>Recent public commits:</strong><br/>
${renderRecentCommits(signal)}

<sub>Auto-refreshed by GitHub Actions · ${now}</sub>`;
}

const FONT = "Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif";

function languageLabelStyle() {
  return `<style>
      .la-title{font:600 14px ${FONT};fill:#f8fafc;letter-spacing:-.3px}
      .la-sub{font:400 10px ${FONT};fill:#64748b;letter-spacing:.4px}
      .la-name{font:500 11px ${FONT};fill:#cbd5e1}
      .la-pct{font:500 11px ${FONT};fill:#64748b}
    </style>`;
}

function renderLanguageSvg(languageTotals) {
  const entries = Object.entries(languageTotals).filter(([, bytes]) => bytes > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);

  if (entries.length === 0) {
    return `<svg width="720" height="168" viewBox="0 0 720 168" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Language activity awaiting GitHub data">
  <defs>${languageLabelStyle()}</defs>
  <rect width="720" height="168" rx="18" fill="#0d1117"/>
  <text class="la-title" x="28" y="40">Language activity</text>
  <text class="la-sub" x="28" y="60">Waiting for public repository language data</text>
  <rect x="28" y="82" width="664" height="16" rx="8" fill="#30363d"/>
</svg>\n`;
  }

  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
  let x = 28;
  const barY = 82;
  const barHeight = 16;
  const barWidth = 664;

  const segments = entries.map(([language, bytes], index) => {
    const width = Math.max((bytes / total) * barWidth, index === entries.length - 1 ? 0 : 18);
    const segment = `<rect x="${x.toFixed(2)}" y="${barY}" width="${width.toFixed(2)}" height="${barHeight}" rx="8" fill="${languagePalette[index % languagePalette.length]}"><animate attributeName="opacity" values="0.78;1;0.78" dur="${(2.4 + index * 0.24).toFixed(2)}s" repeatCount="indefinite"/></rect>`;
    x += width;
    return segment;
  }).join("\n  ");

  const labels = entries.map(([language, bytes], index) => {
    const pct = Math.round((bytes / total) * 100);
    const labelX = 30 + (index % 3) * 220;
    const labelY = 120 + Math.floor(index / 3) * 22;
    return `<g><circle cx="${labelX}" cy="${labelY - 4}" r="3.5" fill="${languagePalette[index % languagePalette.length]}"/><text class="la-name" x="${labelX + 10}" y="${labelY}">${escapeXml(language)}<tspan class="la-pct" dx="6">${pct}%</tspan></text></g>`;
  }).join("\n  ");

  return `<svg width="720" height="168" viewBox="0 0 720 168" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Language activity generated from public repository language data">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0%" stop-color="#0d1117"/><stop offset="100%" stop-color="#161b22"/></linearGradient>${languageLabelStyle()}</defs>
  <rect width="720" height="168" rx="18" fill="url(#bg)"/>
  <rect x="1" y="1" width="718" height="166" rx="17" fill="none" stroke="#30363d"/>
  <text class="la-title" x="28" y="40">Language activity</text>
  <text class="la-sub" x="28" y="60">GITHUB PUBLIC REPOSITORY LANGUAGE BYTES</text>
  <rect x="28" y="82" width="664" height="16" rx="8" fill="#30363d"/>
  ${segments}
  ${labels}
</svg>\n`;
}

async function main() {
  console.log("Fetching GitHub signal...");
  const [readme, activityPage, signal] = await Promise.all([
    fs.readFile(readmePath, "utf8"), fs.readFile(activityPath, "utf8"), getPublicSignal()
  ]);

  await fs.writeFile(languageSvgPath, renderLanguageSvg(signal.languageTotals), "utf8");
  await fs.writeFile(readmePath, replaceBlock(readme, "STREAK-CARD", renderStreakCard(), false), "utf8");
  const updatedActivity = replaceBlock(activityPage, "GITHUB-SIGNAL", renderGithubSignal(signal), false);
  await fs.writeFile(activityPath, updatedActivity, "utf8");
  console.log("Docs activity and SVG cards refreshed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
