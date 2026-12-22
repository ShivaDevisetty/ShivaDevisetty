import { access, readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";

const directory = dirname(fileURLToPath(import.meta.url));
const root = dirname(directory);
const config = JSON.parse(await readFile(join(directory, "config.json"), "utf8"));
const data = JSON.parse(await readFile(join(directory, "data", "github.json"), "utf8"));
const packageJson = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const packageLock = JSON.parse(await readFile(join(root, "package-lock.json"), "utf8"));
const readme = await readFile(join(root, "README.md"), "utf8");
const cardDirectory = join(directory, "cards");
const requiredCards = [
  "header", "about", "stack", "current-stack", "past-stack", "stats", "languages", "streak", "projects", "links", "footer",
];
const errors = [];
const escapeXml = (value) => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&apos;");
const check = (condition, message) => {
  if (!condition) errors.push(message);
};

check(data.source === "GitHub GraphQL API", "Profile data is not labeled as live GitHub API data.");
check(data.profile?.login === config.identity.username, "Fetched profile username does not match config.");
check(Number.isFinite(Date.parse(data.fetchedAt)), "Profile data has no valid fetch timestamp.");
check(data.timezone === "UTC" && config.data.timezone === "UTC", "Contribution data and config must use UTC.");
check(data.contributionDays?.length >= 365, "Contribution calendar has fewer than 365 days.");
check(data.statistics?.totalContributions === data.contributionDays.reduce((sum, day) => sum + day.count, 0), "Contribution calendar does not match its reported total.");
check(
  config.animation.holdSeconds - config.animation.buildSeconds > config.animation.durationSeconds / 2,
  "The complete animated composition is not held for most of its cycle.",
);
for (const name of ["current", "longest"]) {
  const streak = data.streaks?.[name];
  if (streak?.count > 0) {
    check(Boolean(streak.startDate && streak.endDate), `${name} streak is missing its date range.`);
    check(
      Math.floor((Date.parse(`${streak.endDate}T00:00:00Z`) - Date.parse(`${streak.startDate}T00:00:00Z`)) / 86_400_000) + 1 === streak.count,
      `${name} streak dates do not match its length.`,
    );
  }
}
check(data.languages?.length > 0 && data.languages.every((language) => language.bytes >= 0), "Language byte data is missing or invalid.");
check(data.featuredProjects?.length >= 3 && data.featuredProjects.length <= 4, "Expected three or four live featured projects.");
check(!JSON.stringify(data).includes("sample data"), "Generated data unexpectedly contains a sample-data label.");

for (const project of data.featuredProjects) {
  check(project.url.startsWith("https://github.com/ShivaDevisetty/"), `Project URL is outside the configured account: ${project.url}`);
}

const imageReferences = [...readme.matchAll(/\b(?:src|srcset)="(profile\/cards\/[^"]+\.svg)"/g)].map((match) => match[1]);
for (const cardName of requiredCards) {
  for (const theme of ["light", "dark"]) {
    const relative = `profile/cards/${cardName}-${theme}.svg`;
    check(imageReferences.includes(relative), `README does not reference ${relative}.`);
    try {
      await access(join(root, relative));
    } catch {
      errors.push(`Missing generated card ${relative}.`);
    }
  }
}

const cardFiles = (await readdir(cardDirectory)).filter((name) => name.endsWith(".svg"));
check(cardFiles.length === 22, `Expected 22 light/dark SVG cards, found ${cardFiles.length}.`);
const statsSvg = await readFile(join(cardDirectory, "stats-light.svg"), "utf8");
check(statsSvg.includes(`${data.window.days}-day contributions`), "Contribution statistics are missing their rolling-window definition.");
check(statsSvg.includes("stars across public repos"), "Repository stars are incorrectly labeled as a contribution-window metric.");
check(statsSvg.includes("owned public repositories"), "Public repository count is missing its ownership definition.");
for (const file of cardFiles) {
  const path = join(cardDirectory, file);
  const svg = await readFile(path, "utf8");
  check(svg.startsWith("<svg "), `${file} is not an SVG document.`);
  check(svg.includes('role="img"') && svg.includes("aria-labelledby=") && svg.includes("<title") && svg.includes("<desc"), `${file} is missing accessible title/description metadata.`);
  check(svg.includes("@media (prefers-reduced-motion: reduce)"), `${file} does not support reduced motion.`);
  check(svg.includes("animation-duration: 12s"), `${file} does not use the configured 12-second animation cycle.`);
  check(svg.includes("animation-iteration-count: infinite"), `${file} does not repeat its square animation.`);
  try {
    const metadata = await sharp(Buffer.from(svg)).metadata();
    check(metadata.width > 0 && metadata.height > 0, `${file} has invalid SVG dimensions.`);
  } catch (error) {
    errors.push(`${file} failed SVG rendering validation: ${error.message}`);
  }
}

const languageSvg = await readFile(join(cardDirectory, "languages-light.svg"), "utf8");
const languageSquares = [...languageSvg.matchAll(/class="square language-square square-fill-\d"/g)].length;
check(languageSquares === 100, `Language grid has ${languageSquares} squares instead of exactly 100.`);
check(languageSvg.includes("largest-remainder"), "Language grid does not document its rounding method.");
const languageTotalBytes = data.languages.reduce((sum, language) => sum + language.bytes, 0);
const languageShares = data.languages.map((language) => {
  const raw = language.bytes * 100 / languageTotalBytes;
  const percentage = Math.floor(raw);
  return { name: language.name, bytes: language.bytes, percentage, remainder: raw - percentage };
});
let remainingShares = 100 - languageShares.reduce((sum, language) => sum + language.percentage, 0);
for (const language of [...languageShares].sort((left, right) =>
  right.remainder - left.remainder ||
  right.bytes - left.bytes ||
  left.name.localeCompare(right.name),
)) {
  if (remainingShares <= 0) break;
  language.percentage += 1;
  remainingShares -= 1;
}
const renderedLanguageCounts = new Map();
for (const [, language] of languageSvg.matchAll(/class="square language-square square-fill-\d"[^>]*data-language="([^"]+)"/g)) {
  renderedLanguageCounts.set(language, (renderedLanguageCounts.get(language) || 0) + 1);
}
for (const language of languageShares) {
  check(
    (renderedLanguageCounts.get(escapeXml(language.name)) || 0) === language.percentage,
    `The language grid does not match the rounded GitHub byte share for ${language.name}.`,
  );
}

for (const theme of ["light", "dark"]) {
  const projectsSvg = await readFile(join(cardDirectory, `projects-${theme}.svg`), "utf8");
  for (const project of data.featuredProjects) {
    check(projectsSvg.includes(`href="${project.url}"`), `${theme} project card is not linked to ${project.url}.`);
    check(projectsSvg.includes(escapeXml(project.displayName)), `${theme} project card is missing ${project.displayName}.`);
  }
  const linksSvg = await readFile(join(cardDirectory, `links-${theme}.svg`), "utf8");
  for (const url of Object.values(config.contact.social).filter(Boolean)) {
    check(linksSvg.includes(`href="${url}"`), `${theme} social card is not linked to ${url}.`);
  }
  if (config.contact.email) {
    check(linksSvg.includes(`href="mailto:${config.contact.email}"`), `${theme} email card is not linked to the configured email.`);
  }
  check(!linksSvg.includes("linkedin.com") || Boolean(config.contact.social.linkedin), `${theme} LinkedIn card is not configured.`);
  check(!linksSvg.includes("instagram.com") || Boolean(config.contact.social.instagram), `${theme} Instagram card is not configured.`);
}

for (const theme of ["light", "dark"]) {
  const avatarPath = join(directory, `avatar-${theme}.png`);
  try {
    const metadata = await sharp(avatarPath).metadata();
    check(metadata.width === 40 && metadata.height === 40, `${theme} portrait is not exactly 40×40.`);
  } catch (error) {
    errors.push(`${theme} portrait failed image validation: ${error.message}`);
  }
  const header = await readFile(join(cardDirectory, `header-${theme}.svg`), "utf8");
  check(header.includes("40 by 40 contribution-square portrait"), `${theme} header is missing the processed portrait description.`);
  const portraitCells = [...header.matchAll(/data-portrait-pixel="true"/g)].length;
  check(portraitCells === 1600, `${theme} header has ${portraitCells} portrait pixels instead of 1,600.`);
  check(header.includes(config.colors[theme].background), `${theme} theme background is missing from the header.`);
}

const sourcePhoto = join(directory, "avatar.jpg");
const sourceMetadata = await sharp(sourcePhoto).metadata();
check(sourceMetadata.format === "jpeg" && sourceMetadata.width > 0 && sourceMetadata.height > 0, "Original supplied portrait is not a readable JPEG.");
check(readme.includes("GitHub Actions uses its repository-scoped"), "README is missing the token scope/data limitation note.");
check(readme.includes("UTC"), "README is missing the contribution timezone interpretation.");
check(readme.includes("largest-remainder"), "README is missing the language rounding definition.");
check(readme.includes("No token is written"), "README is missing the token exposure note.");
check(readme.includes('src="https://cdn.simpleicons.org/github/111827"') && readme.includes('src="https://cdn.simpleicons.org/git/111827"'), "Technology history sections are missing their heading logos.");

const preview = await readFile(join(directory, "preview", "index.html"), "utf8");
check(preview.includes("Preview reduced motion"), "Local preview is missing the reduced-motion control.");
check(preview.includes("Light theme") && preview.includes("Dark theme"), "Local preview does not show both themes.");
check(preview.includes("data-motion=\"reduce\""), "Local preview cannot simulate reduced motion.");
await access(join(directory, "preview", "server.mjs"));
await access(join(directory, "preview", "generated", "profile-mono.woff2"));
await access(join(root, ".github", "workflows", "profile-cards.yml"));
const dependencyNames = ["sharp", "simple-icons", "subset-font"];
for (const name of dependencyNames) {
  const declared = packageJson.dependencies[name];
  const locked = packageLock.packages?.[`node_modules/${name}`]?.version;
  check(/^\d+\.\d+\.\d+$/.test(declared || ""), `${name} is not pinned to an exact semantic version.`);
  check(locked === declared, `${name} lockfile version does not match the package manifest.`);
}
const workflow = await readFile(join(root, ".github", "workflows", "profile-cards.yml"), "utf8");
check(workflow.includes('cron: "17 6 * * *"'), "Workflow does not have a daily schedule.");
check(workflow.includes("workflow_dispatch:"), "Workflow does not support manual dispatch.");
check(workflow.includes("contents: write") && workflow.includes("npm ci") && workflow.includes("npm test"), "Workflow is missing repository write permission, npm ci or its streak tests.");
const triggerPaths = workflow.split("    paths:\n")[1]?.split("\n\npermissions:")[0] || "";
check(!triggerPaths.includes("profile/cards/"), "Workflow may retrigger itself from generated card changes.");
check([...readme.matchAll(/<img\b[^>]*>/g)].every(([tag]) => /\balt="[^"]+"/.test(tag)), "README contains an image without meaningful alt text.");

if (errors.length) {
  console.error(`Validation failed (${errors.length} issue${errors.length === 1 ? "" : "s"}):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Validated ${cardFiles.length} SVGs, ${languageSquares} language squares, ${data.featuredProjects.length} live project links, ${Object.values(config.contact.social).filter(Boolean).length} social links, 40×40 portraits, themes, animations and README references.`);
}
