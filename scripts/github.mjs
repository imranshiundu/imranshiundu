const username = process.env.GITHUB_USERNAME || "imranshiundu";

async function github(path, query) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("The refresh needs a GitHub token.");
  const response = await fetch(`https://api.github.com${path}`, {
    method: query ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "profile-refresh"
    },
    body: query && JSON.stringify(query),
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error(`GitHub returned ${response.status} at ${path}`);
  const json = await response.json();
  if (json.errors?.length) throw new Error(json.errors.map(e => e.message).join("\n"));
  return json;
}

const repoQuery = `query ($login: String!, $after: String) {
  user(login: $login) {
    repositories(first: 50, after: $after, affiliations: OWNER, privacy: PUBLIC,
                 isFork: false, orderBy: {field: NAME, direction: ASC}) {
      pageInfo { endCursor hasNextPage }
      totalCount
      nodes {
        name stargazerCount pushedAt isEmpty
        languages(first: 100, orderBy: {field: SIZE, direction: DESC}) {
          totalSize
          edges { size node { name } }
        }
      }
    }
  }
}`;

export async function getRepositories(request = github) {
  const repos = new Map();
  let after = null;
  for (;;) {
    const result = await request("/graphql", { query: repoQuery, variables: { login: username, after } });
    const page = result.data.user.repositories;
    for (const repo of page.nodes) repos.set(repo.name, repo);
    if (!page.pageInfo.hasNextPage) {
      if (repos.size !== page.totalCount) throw new Error("Incomplete repository list");
      return [...repos.values()];
    }
    after = page.pageInfo.endCursor;
  }
}

// The denominator includes every byte, even when a repository uses more than
// 100 languages. Bytes beyond that page contribute to the Other slice.
export function getLanguages(repos) {
  const sizes = new Map();
  let total = 0;
  for (const {languages} of repos) {
    if (!Number.isSafeInteger(languages.totalSize)) throw new Error("Missing byte count");
    total += languages.totalSize;
    for (const {node, size} of languages.edges) {
      sizes.set(node.name, (sizes.get(node.name) || 0) + size);
    }
  }
  if (!total || !sizes.size) throw new Error("No language data");
  return { sizes, total };
}

export async function getProfile(today) {
  const query = `query ($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      followers { totalCount }
      repositories(affiliations: OWNER, privacy: PUBLIC) { totalCount }
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar { weeks { contributionDays { date contributionCount } } }
      }
    }
  }`;
  const variables = {
    login: username,
    from: today.slice(0, 4) + "-01-01T00:00:00Z",
    to: today + "T23:59:59Z"
  };
  const {data: {user}} = await github("/graphql", {query, variables});
  return {
    publicRepos: user.repositories.totalCount,
    followers: user.followers.totalCount,
    days: user.contributionsCollection.contributionCalendar.weeks.flatMap(w => w.contributionDays)
  };
}

export async function recentCommits(repos) {
  const recent = repos.filter(r => !r.isEmpty && r.pushedAt)
    .sort((a, b) => b.pushedAt.localeCompare(a.pushedAt)).slice(0, 5);
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const lists = await Promise.all(recent.map(async repo => {
    const commits = await github(`/repos/${username}/${repo.name}/commits?author=${username}&since=${since}&per_page=5`);
    return commits.map(({commit}) => ({
      repo: repo.name,
      date: commit.author.date,
      message: commit.message.split("\n")[0]
    }));
  }));
  return lists.flat().filter(c => !/^Merge|\[skip ci\]/.test(c.message))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
}
