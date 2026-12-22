import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { calculateStreaks } from "./streaks.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(directory, "config.json"), "utf8"));
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const apiUrl = "https://api.github.com/graphql";
const requestTimeoutMs = 30_000;
const maximumRetries = 2;

if (config.data.timezone !== "UTC") {
  throw new Error("Contribution-date and streak calculations currently require UTC.");
}
if (!Number.isInteger(config.data.contributionWindowDays) || config.data.contributionWindowDays < 365) {
  throw new Error("The contribution window must be configured as at least 365 days.");
}
if (!token) {
  throw new Error("GITHUB_TOKEN is required to fetch live GitHub data; no sample data will be generated.");
}

const profileQuery = `
  query Profile(
    $login: String!
    $from: DateTime!
    $to: DateTime!
    $after: String
  ) {
    user(login: $login) {
      login
      name
      url
      followers { totalCount }
      repositories(
        first: 100
        after: $after
        affiliations: OWNER
        privacy: PUBLIC
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          name
          description
          url
          isFork
          stargazerCount
          updatedAt
          owner { login }
          primaryLanguage { name }
          repositoryTopics(first: 10) {
            nodes { topic { name } }
          }
          languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name } }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        totalIssueContributions
        totalPullRequestContributions
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount } }
        }
      }
    }
  }
`;

const repositoryLanguagesQuery = `
  query RepositoryLanguages($owner: String!, $name: String!, $after: String) {
    repository(owner: $owner, name: $name) {
      languages(first: 100, after: $after, orderBy: { field: SIZE, direction: DESC }) {
        edges { size node { name } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function restProfile() {
  const url = `https://api.github.com/users/${encodeURIComponent(config.identity.username)}`;
  for (let attempt = 0; attempt <= maximumRetries; attempt += 1) {
    let response;
    let body;
    try {
      response = await fetch(url, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "User-Agent": `${config.identity.username}-profile-readme`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
      body = await response.json();
    } catch (error) {
      if (attempt === maximumRetries) {
        throw new Error(`GitHub profile REST request failed after ${attempt + 1} attempts: ${error.message}`);
      }
      await sleep(1000 * 2 ** attempt);
      continue;
    }

    const rateLimited = response.status === 429 || response.status === 403 && response.headers.has("x-ratelimit-reset");
    if (rateLimited || response.status >= 500) {
      if (attempt === maximumRetries) {
        throw new Error(`GitHub profile REST request failed after retries (${response.status}): ${body.message || response.statusText}`);
      }
      const delay = rateLimited ? retryDelay(response, attempt) : 1000 * 2 ** attempt;
      if (delay > 90_000) throw new Error(`GitHub profile REST rate limit is active; retry after ${Math.ceil(delay / 1000)} seconds.`);
      await sleep(delay);
      continue;
    }
    if (!response.ok) {
      throw new Error(`GitHub profile REST request failed (${response.status}): ${body.message || response.statusText}`);
    }
    if (body.login !== config.identity.username || !Number.isInteger(body.public_repos) || !Number.isInteger(body.followers)) {
      throw new Error("GitHub profile REST response did not contain the expected account counts.");
    }
    return {
      login: body.login,
      publicRepositoryCount: body.public_repos,
      followers: body.followers,
    };
  }
  throw new Error("GitHub profile REST request ended without a response.");
}

function retryDelay(response, attempt) {
  const retryAfter = Number(response.headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;

  const resetAt = Number(response.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(resetAt) && resetAt > 0) {
    return Math.max(1000, resetAt * 1000 - Date.now());
  }
  return Math.min(1000 * 2 ** attempt, 10_000);
}

async function graphQL(query, variables) {
  for (let attempt = 0; attempt <= maximumRetries; attempt += 1) {
    let response;
    let body;
    try {
      response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "User-Agent": `${config.identity.username}-profile-readme`,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
      body = await response.json();
    } catch (error) {
      if (attempt === maximumRetries) {
        throw new Error(`GitHub GraphQL request failed after ${attempt + 1} attempts: ${error.message}`);
      }
      await sleep(1000 * 2 ** attempt);
      continue;
    }

    const errors = Array.isArray(body.errors) ? body.errors : [];
    const isRateLimited =
      response.status === 429 ||
      response.status === 403 && response.headers.has("x-ratelimit-reset") ||
      errors.some((error) => /rate limit/i.test(error.message || ""));
    const isTransient = response.status >= 500;

    if (isRateLimited || isTransient) {
      if (attempt === maximumRetries) {
        const detail = errors.map((error) => error.message).join("; ");
        throw new Error(`GitHub API unavailable after retries (${response.status}): ${detail || response.statusText}`);
      }
      const delay = isRateLimited ? retryDelay(response, attempt) : 1000 * 2 ** attempt;
      if (delay > 90_000) {
        throw new Error(`GitHub API rate limit is active; retry after ${Math.ceil(delay / 1000)} seconds.`);
      }
      await sleep(delay);
      continue;
    }

    if (!response.ok || errors.length) {
      const detail = errors.map((error) => error.message).join("; ");
      throw new Error(`GitHub GraphQL request failed (${response.status}): ${detail || response.statusText}`);
    }

    return body.data;
  }
  throw new Error("GitHub GraphQL request ended without a response.");
}

function validateCalendar(calendar, expectedLastDate) {
  if (!Array.isArray(calendar?.weeks) || calendar.weeks.length === 0) {
    throw new Error("GitHub returned no contribution calendar; refusing to write incomplete data.");
  }
  const days = calendar.weeks
    .flatMap((week) => week.contributionDays || [])
    .map(({ date, contributionCount }) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(contributionCount) || contributionCount < 0) {
        throw new Error("GitHub returned an invalid contribution day.");
      }
      return { date, count: contributionCount };
    })
    .sort((left, right) => left.date.localeCompare(right.date));
  const uniqueDates = new Set(days.map((day) => day.date));
  if (days.length !== uniqueDates.size) {
    throw new Error("GitHub returned duplicate contribution dates.");
  }
  if (days.length < config.data.contributionWindowDays || days.at(-1)?.date !== expectedLastDate) {
    throw new Error("GitHub contribution calendar does not cover the configured window through its requested end date.");
  }
  for (let index = 1; index < days.length; index += 1) {
    const previous = Date.parse(`${days[index - 1].date}T00:00:00Z`);
    const current = Date.parse(`${days[index].date}T00:00:00Z`);
    if (current - previous !== 86_400_000) {
      throw new Error(`GitHub contribution calendar is missing a date between ${days[index - 1].date} and ${days[index].date}.`);
    }
  }
  const total = days.reduce((sum, day) => sum + day.count, 0);
  if (total !== calendar.totalContributions) {
    throw new Error(`Contribution calendar total mismatch: GitHub reported ${calendar.totalContributions}, days sum to ${total}.`);
  }
  return days;
}

async function fetchAllRepositories(from, to) {
  const repositories = [];
  let cursor = null;
  let expectedCount = null;
  let profile = null;

  do {
    const data = await graphQL(profileQuery, {
      login: config.identity.username,
      from,
      to,
      after: cursor,
    });
    const user = data?.user;
    if (!user) {
      throw new Error(`GitHub did not return the configured profile ${config.identity.username}.`);
    }
    if (!profile) {
      profile = {
        login: user.login,
        name: user.name,
        url: user.url,
        followers: user.followers?.totalCount,
        publicRepositoryCount: user.repositories?.totalCount,
        contributions: user.contributionsCollection,
      };
      if (!Number.isInteger(profile.followers) || !Number.isInteger(profile.publicRepositoryCount)) {
        throw new Error("GitHub omitted the follower or public repository count.");
      }
      if (!profile.contributions) {
        throw new Error("GitHub did not return the requested contribution statistics.");
      }
      expectedCount = profile.publicRepositoryCount;
    }
    repositories.push(...(user.repositories?.nodes || []));
    cursor = user.repositories?.pageInfo?.hasNextPage
      ? user.repositories.pageInfo.endCursor
      : null;
    if (user.repositories?.pageInfo?.hasNextPage && !cursor) {
      throw new Error("GitHub marked repository data as paginated but returned no cursor.");
    }
  } while (cursor);

  if (repositories.length !== expectedCount) {
    throw new Error(`Repository pagination incomplete: expected ${expectedCount}, received ${repositories.length}.`);
  }
  return { profile, repositories };
}

async function fetchRemainingLanguages(repository) {
  const edges = [...(repository.languages?.edges || [])];
  let cursor = repository.languages?.pageInfo?.hasNextPage
    ? repository.languages.pageInfo.endCursor
    : null;

  while (cursor) {
    const data = await graphQL(repositoryLanguagesQuery, {
      owner: repository.owner.login,
      name: repository.name,
      after: cursor,
    });
    const languages = data?.repository?.languages;
    if (!languages) {
      throw new Error(`GitHub omitted language data for ${repository.owner.login}/${repository.name}.`);
    }
    edges.push(...languages.edges);
    cursor = languages.pageInfo?.hasNextPage ? languages.pageInfo.endCursor : null;
    if (languages.pageInfo?.hasNextPage && !cursor) {
      throw new Error(`GitHub omitted a language pagination cursor for ${repository.name}.`);
    }
  }
  return edges;
}

async function mapWithConcurrency(items, concurrency, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await callback(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

const now = new Date();
const to = now.toISOString();
const from = new Date(now.getTime() - config.data.contributionWindowDays * 86_400_000).toISOString();
const { profile, repositories: allRepositories } = await fetchAllRepositories(from, to);
const rest = await restProfile();
const rawRepositories = allRepositories.filter(
  (repository) => repository.owner?.login?.toLowerCase() === config.identity.username.toLowerCase(),
);
if (rawRepositories.length !== rest.publicRepositoryCount) {
  throw new Error(`GitHub repository count mismatch: GraphQL returned ${rawRepositories.length} owned public repositories; REST reports ${rest.publicRepositoryCount}.`);
}
if (profile.followers !== rest.followers) {
  throw new Error(`GitHub follower count mismatch: GraphQL reports ${profile.followers}; REST reports ${rest.followers}.`);
}
profile.publicRepositoryCount = rest.publicRepositoryCount;
profile.followers = rest.followers;
for (const repository of rawRepositories) {
  if (
    !repository.owner?.login ||
    !Number.isInteger(repository.stargazerCount) ||
    !repository.updatedAt ||
    !Array.isArray(repository.languages?.edges) ||
    !repository.languages?.pageInfo ||
    !Array.isArray(repository.repositoryTopics?.nodes)
  ) {
    throw new Error(`GitHub returned incomplete repository details for ${repository.name || "an owned repository"}.`);
  }
}

const languageEdges = await mapWithConcurrency(rawRepositories, 5, async (repository) => ({
  repository,
  edges: await fetchRemainingLanguages(repository),
}));

// Forked and copied code is not yours, so it is left out of the language shares.
const inventory = JSON.parse(await readFile(join(directory, "inventory.json"), "utf8"));
const excludedFromLanguages = new Set(inventory.excludedFromLanguageStats);
const knownRepositories = new Set(inventory.repositories.map(({ name }) => name));
const languageTotals = new Map();
for (const { repository, edges } of languageEdges) {
  repository.languages.edges = edges;
  if (excludedFromLanguages.has(repository.name) || (repository.isFork && !knownRepositories.has(repository.name))) continue;
  for (const { size, node } of edges) {
    if (!node?.name || !Number.isInteger(size) || size < 0) {
      throw new Error(`GitHub returned malformed language sizes for ${repository.name}.`);
    }
    languageTotals.set(node.name, (languageTotals.get(node.name) || 0) + size);
  }
}

const calendar = profile.contributions.contributionCalendar;
const contributionDays = validateCalendar(calendar, to.slice(0, 10));
const streaks = calculateStreaks(contributionDays, to.slice(0, 10));
const excludedProjects = new Set(config.featuredProjects.map((project) => project.repository));
excludedProjects.add(config.identity.username);
const relevanceTerms = [...config.featuredProjects.map((project) => project.displayName), ...config.identity.focus]
  .flatMap((value) => value.toLowerCase().match(/[a-z0-9]+/g) || [])
  .filter((word) => word.length >= 5);
const genericTopics = new Set(["config", "github-config", "profile", "readme", "template"]);
const fourthProject = rawRepositories
  .filter((repository) => !repository.isFork && repository.description?.trim() && !excludedProjects.has(repository.name))
  .map((repository) => {
    const searchable = `${repository.name} ${repository.description}`.toLowerCase();
    const relevance = relevanceTerms.filter((term) => searchable.includes(term)).length;
    const substantiveTopics = repository.repositoryTopics.nodes
      .filter(({ topic }) => !genericTopics.has(topic.name.toLowerCase())).length;
    const score = relevance * 100 + (repository.primaryLanguage ? 10 : 0) + substantiveTopics * 2 + Math.min(repository.stargazerCount, 5);
    return { repository, score };
  })
  .filter(({ score }) => score > 0)
  .sort((left, right) =>
    right.score - left.score ||
    right.repository.stargazerCount - left.repository.stargazerCount ||
    right.repository.updatedAt.localeCompare(left.repository.updatedAt) ||
    left.repository.name.localeCompare(right.repository.name),
  )[0]?.repository;
const selectedProjects = config.featuredProjects.map((project) => {
  const repository = rawRepositories.find((item) => item.name === project.repository);
  if (!repository || repository.url !== project.url) {
    throw new Error(`Required featured repository ${config.identity.username}/${project.repository} was not returned by GitHub at its configured URL.`);
  }
  return { ...repository, displayName: project.displayName };
});
if (fourthProject) selectedProjects.push({ ...fourthProject, displayName: fourthProject.name });

const publicRepositoryStars = rawRepositories.reduce((sum, repository) => sum + repository.stargazerCount, 0);
const totalContributions = contributionDays.reduce((sum, day) => sum + day.count, 0);
const output = {
  source: "GitHub GraphQL API",
  fetchedAt: now.toISOString(),
  timezone: config.data.timezone,
  window: { from, to, days: config.data.contributionWindowDays },
  profile: {
    login: profile.login,
    name: profile.name,
    url: profile.url,
    followers: profile.followers,
    publicRepositoryCount: profile.publicRepositoryCount,
  },
  statistics: {
    commits: profile.contributions.totalCommitContributions,
    pullRequests: profile.contributions.totalPullRequestContributions,
    issues: profile.contributions.totalIssueContributions,
    stars: publicRepositoryStars,
    publicRepositories: profile.publicRepositoryCount,
    totalContributions: calendar.totalContributions,
  },
  streaks,
  contributionDays,
  languages: [...languageTotals.entries()]
    .map(([name, bytes]) => ({ name, bytes }))
    .sort((left, right) => right.bytes - left.bytes || left.name.localeCompare(right.name)),
  repositories: rawRepositories.map((repository) => ({
    name: repository.name,
    description: repository.description,
    url: repository.url,
    isFork: repository.isFork,
    primaryLanguage: repository.primaryLanguage?.name || null,
    stars: repository.stargazerCount,
    updatedAt: repository.updatedAt,
    topics: repository.repositoryTopics.nodes.map(({ topic }) => topic.name),
  })),
  featuredProjects: selectedProjects.map((repository) => ({
    name: repository.name,
    displayName: repository.displayName,
    description: repository.description,
    url: repository.url,
    primaryLanguage: repository.primaryLanguage?.name || null,
    stars: repository.stargazerCount,
    topics: repository.repositoryTopics.nodes.map(({ topic }) => topic.name),
    isFourthProject: !config.featuredProjects.some((project) => project.repository === repository.name),
  })),
};

for (const metric of ["commits", "pullRequests", "issues", "stars", "publicRepositories", "totalContributions"]) {
  if (!Number.isInteger(output.statistics[metric]) || output.statistics[metric] < 0) {
    throw new Error(`GitHub returned an invalid ${metric} metric.`);
  }
}
if (totalContributions !== output.statistics.totalContributions) {
  throw new Error(`GitHub contribution total mismatch: calendar sums to ${totalContributions}.`);
}

const dataDirectory = join(directory, "data");
await mkdir(dataDirectory, { recursive: true });
await writeFile(join(dataDirectory, "github.json"), `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`Fetched live GitHub profile data for ${profile.login}: ${rawRepositories.length} public repositories, ${totalContributions} contributions.`);
