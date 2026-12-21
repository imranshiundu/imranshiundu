import fs from "node:fs/promises";
import { getProfile, getRepositories, getLanguages, recentCommits } from "./github.mjs";
import { renderMix, escapeXml } from "./language-mix.mjs";
import { summarizeCalendar, renderSkyline } from "./generate-wrapped.mjs";

const chart = name => new URL(`../profile-3d-contrib/${name}.svg`, import.meta.url);
const activityPath = new URL("../docs/GITHUB_ACTIVITY.md", import.meta.url);

function updateActivity(page, profile, repos, commits) {
  const stars = repos.reduce((sum, repo) => sum + repo.stargazerCount, 0);
  const recent = commits.map(({repo, message}) =>
    `<code>${escapeXml(repo)}: ${escapeXml(message)}</code>`).join("<br/>\n");
  const markers = /<!-- GITHUB-SIGNAL:START -->[\s\S]*?<!-- GITHUB-SIGNAL:END -->/;
  if (!markers.test(page)) throw new Error("Missing activity block");
  return page.replace(markers, () => `<!-- GITHUB-SIGNAL:START -->
<table width="100%">
<tr>
<td align="center" width="33%"><strong>Public repositories</strong><br/>${profile.publicRepos}</td>
<td align="center" width="33%"><strong>Followers</strong><br/>${profile.followers}</td>
<td align="center" width="33%"><strong>Stars on original repositories</strong><br/>${stars}</td>
</tr>
</table>

<strong>Recent public commits</strong><br/>
${recent || "No recent public commits."}
<!-- GITHUB-SIGNAL:END -->`);
}

const today = new Date().toISOString().slice(0, 10);
const [profile, repos, activity] = await Promise.all([
  getProfile(today), getRepositories(), fs.readFile(activityPath, "utf8")
]);
const stats = summarizeCalendar(profile.days, today);
const languages = getLanguages(repos);
const mix = renderMix(languages);
const skyline = renderSkyline(stats);
const updated = updateActivity(activity, profile, repos, await recentCommits(repos));

// README.md always points at the same two files. Only publish complete generations.
await Promise.all([
  fs.writeFile(chart("language-pulse"), mix),
  fs.writeFile(chart("wrapped-current"), skyline),
  fs.writeFile(chart("language-pulse-mobile"), renderMix(languages, true)),
  fs.writeFile(chart("wrapped-current-mobile"), renderSkyline(stats, true)),
  fs.writeFile(activityPath, updated)
]);
console.log(`${today} • ${stats.total} contributions • ${repos.length} original public repos • ${languages.sizes.size} languages`);
