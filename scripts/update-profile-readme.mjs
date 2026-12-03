import fs from "node:fs/promises";

const username = process.env.GITHUB_USERNAME || "imranshiundu";
const githubToken = process.env.GITHUB_TOKEN || "";
const groqKey = process.env.GROQ_API_KEY || "";
const groqModel = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const nvidiaKey = process.env.NVIDIA_API_KEY || "";
const nvidiaModel = process.env.NVIDIA_MODEL || "moonshotai/kimi-k3.1-pro";

const activityPath = new URL("../docs/GITHUB_ACTIVITY.md", import.meta.url);
const statusSvgPath = new URL("../profile-3d-contrib/status-line.svg", import.meta.url);
const languageSvgPath = new URL("../profile-3d-contrib/language-pulse.svg", import.meta.url);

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

function sentenceCaseList(items) {
  return items.length > 0 ? items.join(", ") : "private systems";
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

async function nvidiaComplete(systemPrompt, userPrompt, maxTokens = 400, temperature = 0.3) {
  if (!nvidiaKey) return null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await nvidiaAttempt(systemPrompt, userPrompt, maxTokens, temperature);
    } catch (err) {
      console.warn("NVIDIA NIM call failed:", err.message);
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 4000));
    }
  }
  return null;
}

async function nvidiaAttempt(systemPrompt, userPrompt, maxTokens, temperature) {
    const res = await fetchWithTimeout("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${nvidiaKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: nvidiaModel,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
        temperature,
        max_tokens: maxTokens,
        chat_template_kwargs: { thinking: false }
      })
    }, 45000);
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    const message = data?.choices?.[0]?.message || {};
    const content = message.content?.trim() || "";
    if (content) return content.split("\n").filter(Boolean).pop()?.trim() || null;
    // If a model ignores the thinking flag, only use reasoning output when a
    // complete </think> block exists so we never publish raw chain-of-thought.
    const reasoning = message.reasoning_content?.trim() || "";
    if (reasoning.includes("</think>")) {
      const final = reasoning.split("</think>").pop()?.trim();
      return final?.split("\n").filter(Boolean).pop()?.trim() || null;
    }
    return null;
}

// NVIDIA NIM first (larger models), Groq as fallback.
async function aiComplete(systemPrompt, userPrompt, maxTokens, temperature) {
  return (await nvidiaComplete(systemPrompt, userPrompt, maxTokens, temperature))
    ?? (await groqComplete(systemPrompt, userPrompt, maxTokens, temperature));
}

async function groqComplete(systemPrompt, userPrompt, maxTokens = 90, temperature = 0.3) {
  if (!groqKey) return null;
  try {
    const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: groqModel,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
        temperature,
        max_tokens: maxTokens
      })
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch (err) {
    console.warn("Groq call failed:", err.message);
    return null;
  }
}

async function getAiSnapshot(signal) {
  const fallback = `> Building and shipping practical systems across ${sentenceCaseList(signal.activeRepos)}.`;
  const result = await aiComplete(
    "Write one factual GitHub profile status line. Max 22 words. No emojis. No hype. Do not call the developer a founder. Do not mention location. No quotes.",
    `Developer: Imran Shiundu. Software engineer. Active repositories: ${signal.activeRepos.join(", ")}. Recent commits: ${signal.recentCommits.map((commit) => commit.message).slice(0, 4).join(" | ")}. Write one current status line.`
  );
  return result ? `> ${result.replace(/^>\s*/, "")}` : fallback;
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

function renderLanguageSvg(languageTotals) {
  const entries = Object.entries(languageTotals).filter(([, bytes]) => bytes > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);

  if (entries.length === 0) {
    return `<svg width="720" height="132" viewBox="0 0 720 132" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Language activity awaiting GitHub data">
  <rect width="720" height="132" rx="18" fill="#0d1117"/>
  <text x="28" y="42" fill="#f8fafc" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="18" font-weight="700">Language activity</text>
  <text x="28" y="70" fill="#94a3b8" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="13">Waiting for GitHub Actions to fetch public repository language data.</text>
  <rect x="28" y="92" width="664" height="12" rx="6" fill="#30363d"/>
</svg>\n`;
  }

  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
  let x = 28;
  const barY = 82;
  const barHeight = 18;
  const barWidth = 664;

  const segments = entries.map(([language, bytes], index) => {
    const width = Math.max((bytes / total) * barWidth, index === entries.length - 1 ? 0 : 18);
    const segment = `<rect x="${x.toFixed(2)}" y="${barY}" width="${width.toFixed(2)}" height="${barHeight}" rx="9" fill="${languagePalette[index % languagePalette.length]}"><animate attributeName="opacity" values="0.72;1;0.72" dur="${(2.4 + index * 0.24).toFixed(2)}s" repeatCount="indefinite"/></rect>`;
    x += width;
    return segment;
  }).join("\n  ");

  const labels = entries.map(([language, bytes], index) => {
    const pct = Math.round((bytes / total) * 100);
    const labelX = 30 + (index % 3) * 210;
    const labelY = 124 + Math.floor(index / 3) * 18;
    return `<g><circle cx="${labelX}" cy="${labelY - 4}" r="4" fill="${languagePalette[index % languagePalette.length]}"/><text x="${labelX + 10}" y="${labelY}" fill="#e2e8f0" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="12">${escapeXml(language)} ${pct}%</text></g>`;
  }).join("\n  ");

  return `<svg width="720" height="160" viewBox="0 0 720 160" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Language activity generated from public repository language data">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0d1117"/><stop offset="100%" stop-color="#161b22"/></linearGradient></defs>
  <rect width="720" height="160" rx="18" fill="url(#bg)"/>
  <text x="28" y="38" fill="#f8fafc" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="18" font-weight="700">Language activity</text>
  <text x="28" y="61" fill="#94a3b8" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="12">Generated from GitHub public repository language bytes</text>
  <rect x="28" y="82" width="664" height="18" rx="9" fill="#30363d"/>
  ${segments}
  ${labels}
</svg>\n`;
}

// The AI-written status line lives inside its own SVG card, not in README prose.
function renderStatusSvg(text) {
  const clean = String(text || "").replace(/^>\s*/, "").trim() || "Building and shipping practical software systems.";
  const maxChars = 96;
  const words = clean.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = `${line} ${word}`.trim();
    }
  }
  if (line) lines.push(line);
  const visible = lines.slice(0, 2);
  if (lines.length > 2) visible[1] = `${visible[1].slice(0, maxChars - 1).trimEnd()}…`;
  const height = 118 + (visible.length - 1) * 20;

  const texts = visible.map((content, i) =>
    `<text x="58" y="${64 + i * 20}" fill="#cbd5e1" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="14" font-weight="500">${escapeXml(content)}</text>`
  ).join("\n  ");

  return `<svg width="720" height="${height}" viewBox="0 0 720 ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Current status: ${escapeXml(clean)}">
  <defs>
    <linearGradient id="sbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0d1117"/>
      <stop offset="100%" stop-color="#161b22"/>
    </linearGradient>
    <linearGradient id="sbar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#a855f7"/>
      <stop offset="50%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#f59e0b"/>
    </linearGradient>
  </defs>
  <rect width="720" height="${height}" rx="18" fill="url(#sbg)"/>
  <rect x="1" y="1" width="718" height="${height - 2}" rx="17" fill="none" stroke="#334155" stroke-opacity=".45"/>
  <rect x="26" y="26" width="4" height="${height - 52}" rx="2" fill="url(#sbar)"/>
  <text x="58" y="40" fill="#94a3b8" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="10" font-weight="800" letter-spacing=".2em">CURRENT STATUS</text>
  ${texts}
</svg>
`;
}

async function main() {
  console.log("Fetching GitHub signal...");
  const [activityPage, signal] = await Promise.all([fs.readFile(activityPath, "utf8"), getPublicSignal()]);
  const aiSnapshot = await getAiSnapshot(signal);

  await fs.writeFile(languageSvgPath, renderLanguageSvg(signal.languageTotals), "utf8");
  await fs.writeFile(statusSvgPath, renderStatusSvg(aiSnapshot), "utf8");
  const updatedActivity = replaceBlock(activityPage, "GITHUB-SIGNAL", renderGithubSignal(signal), false);
  await fs.writeFile(activityPath, updatedActivity, "utf8");
  console.log("Docs activity and SVG cards refreshed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
