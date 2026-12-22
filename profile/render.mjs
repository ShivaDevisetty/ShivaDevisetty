import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";
import * as simpleIcons from "simple-icons";
import subsetFontModule from "subset-font";

const directory = dirname(fileURLToPath(import.meta.url));
const root = dirname(directory);
const config = JSON.parse(await readFile(join(directory, "config.json"), "utf8"));
// The stack comes from evidence (npm run inventory), never from a hand-written list.
const inventory = JSON.parse(await readFile(join(directory, "inventory.json"), "utf8"));
config.technologyStack = inventory.technologies
  .filter(({ status }) => config.inventory.displayStatuses.includes(status))
  .sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || b.score - a.score);

const data = JSON.parse(await readFile(join(directory, "data", "github.json"), "utf8"));
const cardsDirectory = join(directory, "cards");
const light = config.colors.light;
const dark = config.colors.dark;
const totalBytes = data.languages.reduce((sum, language) => sum + language.bytes, 0);

if (data.source !== "GitHub GraphQL API" || !data.fetchedAt || !data.profile?.login) {
  throw new Error("profile/data/github.json is not a complete live GitHub API response.");
}
if (data.profile.login !== config.identity.username) {
  throw new Error(`Fetched profile ${data.profile.login} does not match ${config.identity.username}.`);
}
if (!Number.isInteger(data.statistics?.totalContributions) || data.contributionDays.length === 0) {
  throw new Error("Live contribution data is required before SVG generation.");
}
if (!(totalBytes > 0) || data.languages.some(({ bytes }) => !Number.isInteger(bytes) || bytes < 0)) {
  throw new Error("GitHub language byte totals are unavailable or invalid.");
}

const subsetFont = typeof subsetFontModule === "function" ? subsetFontModule : subsetFontModule.default;
if (typeof subsetFont !== "function") {
  throw new Error("The installed subset-font package does not expose its documented function API.");
}

const escapeXml = (value) => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&apos;");
const svglLogoFiles = {
  "JavaScript": { light: "javascript.svg", dark: "javascript.svg" },
  "TypeScript": { light: "typescript.svg", dark: "typescript.svg" },
  "React": { light: "react_light.svg", dark: "react_dark.svg" },
  "Python": { light: "python.svg", dark: "python.svg" },
  "Playwright": { light: "playwright.svg", dark: "playwright.svg" },
  "Tailwind CSS": { light: "tailwindcss.svg", dark: "tailwindcss.svg" },
  "Next.js": { light: "nextjs_logo_light.svg", dark: "nextjs_logo_dark.svg" },
  "ESLint": { light: "eslint-icon-light.svg", dark: "eslint-icon-dark.svg" },
  "npm audit": { light: "npm.svg", dark: "npm.svg" },
  "Vite": { light: "vite.svg", dark: "vite.svg" },
  "Dart": { light: "dart.svg", dark: "dart.svg" },
  "SQL": { light: "sql-server.svg", dark: "sql-server.svg" },
  "Vitest": { light: "vitest.svg", dark: "vitest.svg" },
  "FastAPI": { light: "fastapi.svg", dark: "fastapi.svg" },
  "Shell": { light: "bash.svg", dark: "bash.svg" },
  "Flutter": { light: "flutter.svg", dark: "flutter.svg" },
  "PostgreSQL": { light: "postgresql.svg", dark: "postgresql.svg" },
  "Prisma": { light: "prisma.svg", dark: "prisma.svg" },
  "Vercel": { light: "vercel.svg", dark: "vercel_dark.svg" },
  "Zod": { light: "zod.svg", dark: "zod.svg" },
  "Java": { light: "java.svg", dark: "java.svg" },
  "Docker": { light: "docker.svg", dark: "docker.svg" },
  "Docker Compose": { light: "docker.svg", dark: "docker.svg" },
  "AWS": { light: "aws_light.svg", dark: "aws_dark.svg" },
  "C#": { light: "csharp.svg", dark: "csharp.svg" },
  "Microsoft Azure": { light: "azure.svg", dark: "azure.svg" },
  "Spring Boot": { light: "spring.svg", dark: "spring.svg" },
  "Kubernetes": { light: "kubernetes.svg", dark: "kubernetes.svg" },
  "Angular": { light: "angular.svg", dark: "angular.svg" },
  ".NET": { light: "dotnet.svg", dark: "dotnet.svg" },
};
const svglLogos = new Map();
await Promise.all(Object.entries(svglLogoFiles).flatMap(([, variants]) =>
  [...new Set([variants.light, variants.dark])].map(async (filename) => {
    if (!svglLogos.has(filename)) {
      svglLogos.set(filename, await readFile(join(directory, "logos", filename), "utf8"));
    }
  }),
));
function svglLogoMarkup(name, themeName, x, y, size) {
  const variants = svglLogoFiles[name];
  if (!variants) return null;
  const source = svglLogos.get(variants[themeName] || variants.light);
  if (!source) return null;
  const viewBoxMatch = source.match(/<svg[^>]*viewBox=["']([^"']+)["'][^>]*>/i);
  const openingMatch = source.match(/<svg[^>]*>/i);
  const closingIndex = source.lastIndexOf("</svg>");
  if (!viewBoxMatch || !openingMatch || closingIndex < 0) return null;
  const inner = source.slice(openingMatch[0].length, closingIndex);
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${escapeXml(viewBoxMatch[1])}" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true">${inner}</svg>`;
}
const formatNumber = (value) => new Intl.NumberFormat("en").format(value);
const compactNumber = (value) => new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
}).format(value);

function assertSafeUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} is not a valid URL.`);
  }
  if (!["https:", "mailto:"].includes(url.protocol)) {
    throw new Error(`${label} must use HTTPS or mailto.`);
  }
  return escapeXml(url.href);
}

function animationStyle(config) {
  const { durationSeconds, buildSeconds, holdSeconds, clearSeconds, easing } = config.animation;
  const allowedEasing = new Set(["linear", "ease", "ease-in", "ease-out", "ease-in-out"]);
  if (Math.abs(buildSeconds + holdSeconds + clearSeconds - durationSeconds) > 0.001) {
    throw new Error("Animation build, hold and clear times must add up to the configured cycle duration.");
  }
  if (durationSeconds < 10 || durationSeconds > 14) {
    throw new Error("Animation cycle duration must be between 10 and 14 seconds.");
  }
  if (holdSeconds - buildSeconds <= durationSeconds / 2) {
    throw new Error("The complete square composition must remain visible for most of each animation cycle.");
  }
  if (!allowedEasing.has(easing)) {
    throw new Error(`Unsupported animation easing: ${easing}.`);
  }
  const buildAt = (buildSeconds / durationSeconds) * 100;
  const holdAt = ((buildSeconds + holdSeconds) / durationSeconds) * 100;
  return `
    .square, .portrait-pixel, .logo-pixel {
      opacity: 0;
      animation-name: square-cycle;
      animation-duration: ${durationSeconds}s;
      animation-timing-function: ${escapeXml(easing)};
      animation-iteration-count: infinite;
      animation-fill-mode: both;
      transform-box: fill-box;
      transform-origin: center;
    }
    @keyframes square-cycle {
      0% { opacity: 0; transform: scale(.72); }
      ${buildAt.toFixed(3)}% { opacity: 1; transform: scale(1); }
      ${holdAt.toFixed(3)}% { opacity: 1; transform: scale(1); }
      100% { opacity: 0; transform: scale(.72); }
    }
    .cycle-path {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: path-cycle ${durationSeconds}s ${escapeXml(easing)} infinite;
    }
    @keyframes path-cycle {
      0%, 8% { stroke-dashoffset: 1; }
      ${buildAt.toFixed(3)}%, ${holdAt.toFixed(3)}% { stroke-dashoffset: 0; }
      100% { stroke-dashoffset: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      .square, .portrait-pixel, .logo-pixel {
        animation: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
      .cycle-path { animation: none !important; stroke-dashoffset: 0 !important; }
    }`;
}

function svgStart(theme, title, description, width, height) {
  const identifier = `profile-${theme === light ? "light" : "dark"}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  return `<svg id="${identifier}" class="profile-card" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${identifier}-title ${identifier}-description">
  <title id="${identifier}-title">${escapeXml(title)}</title>
  <desc id="${identifier}-description">${escapeXml(description)}</desc>
  <style>
    svg#${identifier}.profile-card {
      color-scheme: ${theme === light ? "light" : "dark"};
      --bg: ${theme.background};
      --fg: ${theme.text};
      --muted: ${theme.secondary};
      --border: ${theme.border};
      --sq0: ${theme.squares[0]};
      --sq1: ${theme.squares[1]};
      --sq2: ${theme.squares[2]};
      --sq3: ${theme.squares[3]};
      --sq4: ${theme.squares[4]};
    }
    text { font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; fill: var(--fg); }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .muted { fill: var(--muted); }
    .canvas { fill: var(--bg); }
    .panel { fill: var(--bg); stroke: var(--border); stroke-width: 1.5; }
    .square-fill-0 { fill: var(--sq0); }
    .square-fill-1 { fill: var(--sq1); }
    .square-fill-2 { fill: var(--sq2); }
    .square-fill-3 { fill: var(--sq3); }
    .square-fill-4 { fill: var(--sq4); }
    .accent { fill: var(--sq3); }
    .accent-stroke { stroke: var(--sq3); }
    ${animationStyle(config)}
  </style>
  <rect class="canvas" width="${width}" height="${height}" rx="18"/>`;
}

function svgEnd() {
  return "</svg>\n";
}

function deterministicOrder(index, length, seed) {
  let value = (index + seed) | 0;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = (value ^ (value >>> 16)) >>> 0;
  return value % Math.max(length, 1);
}

function square(className, x, y, size, index, length, themeIndex = 3, attributes = "") {
  const order = deterministicOrder(index, length, config.animation.seed);
  const delay = (order / Math.max(length - 1, 1)) * config.animation.buildSeconds;
  return `<rect class="${className} square-fill-${themeIndex}" x="${x}" y="${y}" width="${size}" height="${size}" rx="${Math.min(3, size / 5)}" style="animation-delay:${delay.toFixed(3)}s"${attributes}/>`;
}

function pixelGlyphs(text, x, y, cell, gap, colorOffset = 0) {
  const glyphs = {
    S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    V: ["10001", "10001", "10001", "10001", "01010", "01010", "00100"],
    A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  };
  const advance = 5 * cell + 4 * gap + gap * 2;
  const pixels = [];
  [...text].forEach((letter, letterIndex) => {
    const bitmap = glyphs[letter];
    if (!bitmap) throw new Error(`No 5×7 pixel glyph is defined for ${letter}.`);
    bitmap.forEach((row, rowIndex) => {
      [...row].forEach((bit, columnIndex) => {
        if (bit === "1") {
          const index = pixels.length;
          const shade = (letterIndex + rowIndex + columnIndex + colorOffset) % 5;
          pixels.push(square(
            "portrait-pixel",
            x + letterIndex * advance + columnIndex * (cell + gap),
            y + rowIndex * (cell + gap),
            cell,
            index,
            text.length * 22,
            shade,
          ));
        }
      });
    });
  });
  return pixels.join("");
}

async function makePortraits() {
  const source = join(directory, "avatar.jpg");
  const resized = await sharp(source)
    .rotate()
    .resize(40, 40, { fit: "cover", position: "top" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (resized.info.width !== 40 || resized.info.height !== 40 || resized.info.channels !== 1) {
    throw new Error("Portrait processing did not produce the expected 40×40 grayscale sample.");
  }

  const portraitPixels = {};
  for (const [themeName, theme] of Object.entries(config.colors)) {
    const rgb = Buffer.alloc(40 * 40 * 3);
    const colors = [];
    for (let index = 0; index < 40 * 40; index += 1) {
      const luminance = resized.data[index];
      const level = luminance < 40 ? 0 : luminance < 86 ? 1 : luminance < 137 ? 2 : luminance < 190 ? 3 : 4;
      const color = theme.portrait[level];
      colors.push(color);
      const offset = index * 3;
      rgb[offset] = Number.parseInt(color.slice(1, 3), 16);
      rgb[offset + 1] = Number.parseInt(color.slice(3, 5), 16);
      rgb[offset + 2] = Number.parseInt(color.slice(5, 7), 16);
    }
    const file = join(directory, `avatar-${themeName}.png`);
    await sharp(rgb, { raw: { width: 40, height: 40, channels: 3 } }).png().toFile(file);
    portraitPixels[themeName] = colors;
  }
  return portraitPixels;
}

function renderPortrait(pixels, theme, startIndex) {
  const cell = 4;
  const gap = 1;
  const size = cell + gap;
  return pixels.map((color, index) => {
    const x = 56 + (index % 40) * size;
    const y = 54 + Math.floor(index / 40) * size;
    return square(
      "portrait-pixel",
      x,
      y,
      cell,
      startIndex + index,
      1600,
      theme.portrait.indexOf(color),
      ` data-portrait-pixel="true"`,
    );
  }).join("");
}

function renderHeader(theme, themeName, portraitPixels) {
  const portrait = renderPortrait(portraitPixels[themeName], theme, 0);
  const name = pixelGlyphs(config.identity.displayName, 330, 66, 14, 3, 2);
  const location = config.identity.location?.trim();
  const focus = config.identity.focus.join("  ·  ");
  const roleY = location ? 232 : 258;
  return [
    svgStart(
      theme,
      `${config.identity.displayName} — animated pixel-art profile header`,
      `A 40 by 40 contribution-square portrait, pixel-art ${config.identity.displayName} heading, and ${config.identity.role}.`,
      1200,
      320,
    ),
    `<rect x="45" y="43" width="211" height="211" rx="18" class="panel"/>`,
    `<g aria-hidden="true">${portrait}</g>`,
    `<g aria-hidden="true">${name}</g>`,
    `<text x="330" y="${roleY}" font-size="24" font-weight="700">${escapeXml(config.identity.role)}</text>`,
    ...(location ? [`<text x="330" y="${roleY + 28}" class="muted" font-size="15">${escapeXml(location)}</text>`] : []),
    `<text x="330" y="292" class="muted mono" font-size="13">${escapeXml(focus)}</text>`,
    svgEnd(),
  ].join("\n");
}

function renderAbout(theme) {
  const entries = config.identity.about;
  const rowGap = 66;
  const startY = 76;
  const pathEnd = startY + rowGap * (entries.length - 1);
  const path = `<path class="cycle-path accent-stroke" d="M56 ${startY} V${pathEnd}" fill="none" stroke-width="3" pathLength="1"/>`;
  const timeline = entries.map((entry, index) => {
    const y = startY + index * rowGap;
    const node = Array.from({ length: 4 }, (_, squareIndex) =>
      square("square", 48 + (squareIndex % 2) * 8, y - 8 + Math.floor(squareIndex / 2) * 8, 6, index * 4 + squareIndex, entries.length * 4, (index + squareIndex) % 5),
    ).join("");
    const date = entry.date?.trim();
    return `<g aria-label="${escapeXml(entry.message)}">
      ${node}
      ${date ? `<text x="93" y="${y - 9}" class="muted mono" font-size="12">${escapeXml(date)}</text>` : ""}
      <text x="93" y="${y + (date ? 10 : 4)}" font-size="18" font-weight="700">${escapeXml(entry.message)}</text>
      <text x="93" y="${y + 27}" class="muted" font-size="14">${escapeXml(entry.description)}</text>
    </g>`;
  }).join("");
  return [
    svgStart(theme, "About — Git activity timeline", "A Git-log-inspired branch timeline for the configured current engineering projects and focus areas.", 1200, 340),
    `<text x="42" y="42" class="mono muted" font-size="13">profile.log · current focus</text>`,
    path,
    timeline,
    svgEnd(),
  ].join("\n");
}

function renderStack(theme, themeName) {
  const columns = 4;
  const cardWidth = 272;
  const cardHeight = 62;
  const gapX = 16;
  const gapY = 17;
  const startX = 24;
  const startY = 44;
  const rows = Math.ceil(config.technologyStack.length / columns);
  const content = config.technologyStack.map((technology, index) => {
    const svglMarkup = svglLogoMarkup(technology.name, themeName, 0, 0, 28);
    const icon = !svglMarkup && technology.icon ? simpleIcons[technology.icon] : null; // falls back to the text mark
    if (technology.icon && !icon?.path) {
      if (!svglMarkup && !technology.mark) {
        throw new Error(`simple-icons does not export ${technology.icon} for ${technology.name}.`);
      }
    }
    if (!svglMarkup && !icon && !technology.mark) {
      throw new Error(`${technology.name} needs either a Simple Icons logo or a configured wordmark.`);
    }
    const x = startX + (index % columns) * (cardWidth + gapX);
    const y = startY + Math.floor(index / columns) * (cardHeight + gapY);
    const iconMarkup = svglMarkup
      ? svglLogoMarkup(technology.name, themeName, x + 18, y + 17, 28)
      : icon
      ? `<svg x="${x + 18}" y="${y + 17}" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="${icon.path}" fill="#${icon.hex}"/></svg>`
      : `<text x="${x + 32}" y="${y + 39}" text-anchor="middle" class="mono accent" font-size="${technology.mark.length > 2 ? 10 : 13}" font-weight="800" aria-hidden="true">${escapeXml(technology.mark)}</text>`;
    const reveal = Array.from({ length: 3 }, (_, squareIndex) =>
      square("logo-pixel", x + 12 + squareIndex * 12, y + 12, 8, index * 3 + squareIndex, config.technologyStack.length * 3, (index + squareIndex) % 5),
    ).join("");
    return `<g aria-label="${escapeXml(technology.name)}">
      <rect class="panel" x="${x}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="11"/>
      ${reveal}
      ${iconMarkup}
      <text x="${x + 58}" y="${y + 38}" font-size="16" font-weight="600">${escapeXml(technology.name)}</text>
    </g>`;
  }).join("");
  const height = startY + rows * cardHeight + (rows - 1) * gapY + 20;
  return [
    svgStart(theme, "Technology stack", "Official SVGL and Simple Icons logos for the configured cloud, infrastructure, delivery, security, and development tools.", 1200, height),
    `<text x="${startX}" y="28" class="mono muted" font-size="12">TOOLS · PLATFORMS · PRACTICES</text>`,
    content,
    svgEnd(),
  ].join("\n");
}

function renderTechnologyGroup(theme, themeName, status, label) {
  const columns = 4;
  const cardWidth = 272;
  const cardHeight = 62;
  const gapX = 16;
  const gapY = 17;
  const startX = 24;
  const startY = 44;
  const technologies = config.technologyStack.filter((technology) => technology.status === status);
  const rows = Math.ceil(technologies.length / columns);
  const content = technologies.map((technology, index) => {
    const x = startX + (index % columns) * (cardWidth + gapX);
    const y = startY + Math.floor(index / columns) * (cardHeight + gapY);
    const svglMarkup = svglLogoMarkup(technology.name, themeName, x + 18, y + 17, 28);
    const icon = !svglMarkup && technology.icon ? simpleIcons[technology.icon] : null;
    const iconMarkup = svglMarkup
      || (icon
        ? `<svg x="${x + 18}" y="${y + 17}" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="${icon.path}" fill="#${icon.hex}"/></svg>`
        : `<text x="${x + 32}" y="${y + 39}" text-anchor="middle" class="mono accent" font-size="${technology.mark?.length > 2 ? 10 : 13}" font-weight="800" aria-hidden="true">${escapeXml(technology.mark || technology.name.slice(0, 3).toUpperCase())}</text>`);
    const reveal = Array.from({ length: 3 }, (_, squareIndex) =>
      square("logo-pixel", x + 12 + squareIndex * 12, y + 12, 8, index * 3 + squareIndex, technologies.length * 3, (index + squareIndex) % 5),
    ).join("");
    return `<g aria-label="${escapeXml(technology.name)}">
      <rect class="panel" x="${x}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="11"/>
      ${reveal}
      ${iconMarkup}
      <text x="${x + 58}" y="${y + 38}" font-size="16" font-weight="600">${escapeXml(technology.name)}</text>
    </g>`;
  }).join("");
  const height = startY + rows * cardHeight + (rows - 1) * gapY + 20;
  return [
    svgStart(theme, label, `Logo tiles for technologies in ${label}.`, 1200, height),
    `<text x="${startX}" y="28" class="mono muted" font-size="12">${escapeXml(label.toUpperCase())}</text>`,
    content,
    svgEnd(),
  ].join("\n");
}

function renderStats(theme) {
  const metrics = [
    { label: "COMMITS", value: data.statistics.commits, description: `${data.window.days}-day contributions` },
    { label: "PULL REQUESTS", value: data.statistics.pullRequests, description: `${data.window.days}-day contributions` },
    { label: "ISSUES", value: data.statistics.issues, description: `${data.window.days}-day contributions` },
    { label: "STARS", value: data.statistics.stars, description: "stars across public repos" },
    { label: "PUBLIC REPOSITORIES", value: data.statistics.publicRepositories, description: "owned public repositories" },
  ];
  const maxLog = Math.log1p(Math.max(...metrics.map(({ value }) => value), 1));
  const cardWidth = 220;
  const cardGap = 16;
  const startX = (1200 - (cardWidth * metrics.length + cardGap * (metrics.length - 1))) / 2;
  const cards = metrics.map(({ label, value, description }, metricIndex) => {
    const x = startX + metricIndex * (cardWidth + cardGap);
    const cell = 10;
    const gap = 4;
    const count = value === 0 ? 0 : Math.max(4, Math.round((Math.log1p(value) / maxLog) * 40));
    const blocks = Array.from({ length: count }, (_, index) => {
      const column = index % 4;
      const row = Math.floor(index / 4);
      return square("square", x + 74 + column * (cell + gap), 290 - row * (cell + gap), cell, metricIndex * 40 + index, metrics.length * 40, (metricIndex + row + column) % 5);
    }).join("");
    return `<g>
      <rect class="panel" x="${x}" y="42" width="${cardWidth}" height="266" rx="14"/>
      <text x="${x + 18}" y="76" class="mono muted" font-size="12">${escapeXml(label)}</text>
      <text x="${x + 18}" y="119" font-size="30" font-weight="700">${formatNumber(value)}</text>
      <text x="${x + 18}" y="145" class="muted" font-size="11">${escapeXml(description)}</text>
      ${blocks}
    </g>`;
  }).join("");
  return [
    svgStart(theme, "GitHub statistics", "Live GitHub counts for commit, pull request and issue contributions in the rolling 365-day window, plus public repository stars and repository count. Towers are logarithmically scaled; printed counts are exact.", 1200, 344),
    `<text x="24" y="27" class="mono muted" font-size="12">LIVE PUBLIC ACCOUNT DATA · ${escapeXml(data.fetchedAt.slice(0, 10))}</text>`,
    cards,
    `<text x="24" y="332" class="muted" font-size="11">Exact counts are labeled; square tower height is logarithmically normalized for readability.</text>`,
    svgEnd(),
  ].join("\n");
}

function roundedLanguageShares(languages) {
  const total = languages.reduce((sum, language) => sum + language.bytes, 0);
  if (total <= 0) throw new Error("Cannot calculate language percentages without GitHub language bytes.");
  const shares = languages.map((language) => {
    const raw = language.bytes * 100 / total;
    const floor = Math.floor(raw);
    return { ...language, raw, percentage: floor, remainder: raw - floor };
  });
  let remainder = 100 - shares.reduce((sum, language) => sum + language.percentage, 0);
  const order = [...shares].sort((left, right) =>
    right.remainder - left.remainder ||
    right.bytes - left.bytes ||
    left.name.localeCompare(right.name),
  );
  for (let index = 0; index < remainder; index += 1) {
    order[index].percentage += 1;
  }
  return shares;
}

function renderLanguages(theme) {
  const shares = roundedLanguageShares(data.languages);
  const visible = shares.filter((language) => language.percentage > 0);
  const columns = 2;
  const rows = Math.ceil(visible.length / columns);
  const height = Math.max(330, 100 + rows * 31);
  const gridX = 44;
  const gridY = 93;
  const cell = 17;
  const cellGap = 5;
  let cellIndex = 0;
  const cells = [];

  for (const language of shares) {
    const colorIndex = theme.squares.length - 1 - data.languages.findIndex((item) => item.name === language.name) % theme.squares.length;
    for (let percent = 0; percent < language.percentage; percent += 1) {
      const x = gridX + (cellIndex % 10) * (cell + cellGap);
      const y = gridY + Math.floor(cellIndex / 10) * (cell + cellGap);
      cells.push(square(
        "square language-square",
        x,
        y,
        cell,
        cellIndex,
        100,
        colorIndex,
        ` data-language="${escapeXml(language.name)}"`,
      ));
      cellIndex += 1;
    }
  }
  if (cellIndex !== 100) {
    throw new Error(`Language percentage rounding produced ${cellIndex} squares instead of exactly 100.`);
  }

  const legend = visible.map((language, index) => {
    const column = Math.floor(index / rows);
    const row = index % rows;
    const x = 292 + column * 432;
    const y = 91 + row * 31;
    const shade = theme.squares.length - 1 - data.languages.findIndex((item) => item.name === language.name) % theme.squares.length;
    return `${square("square", x, y - 12, 12, 100 + index, visible.length, shade)}
      <text x="${x + 22}" y="${y}" font-size="14">${escapeXml(language.name)}</text>
      <text x="${x + 396}" y="${y}" text-anchor="end" class="muted mono" font-size="13">${language.percentage}% · ${compactNumber(language.bytes)} bytes</text>`;
  }).join("");

  return [
    svgStart(theme, "Programming languages — 100-square distribution", "Exactly 100 animated squares represent 100 percentage points. Percentages are calculated from GitHub language bytes using the largest-remainder rounding method.", 1200, height),
    `<text x="32" y="37" font-size="20" font-weight="700">Public repository languages</text>`,
    `<text x="32" y="62" class="muted mono" font-size="12">${formatNumber(totalBytes)} GitHub-reported language bytes · largest-remainder rounding</text>`,
    `<g aria-label="Language grid with exactly 100 one-percent squares">${cells.join("")}</g>`,
    legend,
    svgEnd(),
  ].join("\n");
}

function renderStreak(theme) {
  const days = data.contributionDays;
  const byDate = new Map(days.map((day) => [day.date, day.count]));
  const weeks = [];
  for (let index = 0; index < days.length; index += 7) weeks.push(days.slice(index, index + 7));
  const cell = 12;
  const gap = 5;
  const left = 64;
  const top = 168;
  const maxWeekCount = Math.max(...weeks.map((week) => week.length));
  if (maxWeekCount !== 7 || weeks.length < 50 || weeks.length > 54) {
    throw new Error(`Contribution calendar has an unexpected shape (${weeks.length} weeks).`);
  }

  const level = (count) => count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 10 ? 3 : 4;
  const cells = [];
  const months = [];
  let lastMonth = "";
  weeks.forEach((week, weekIndex) => {
    const x = left + weekIndex * (cell + gap);
    for (const day of week) {
      const date = new Date(`${day.date}T00:00:00Z`);
      const row = (date.getUTCDay() + 6) % 7;
      const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(date);
      if (date.getUTCDate() === 1 && month !== lastMonth) {
        months.push(`<text x="${x}" y="${top - 12}" class="muted" font-size="11">${month}</text>`);
        lastMonth = month;
      }
      cells.push(square(
        "square",
        x,
        top + row * (cell + gap),
        cell,
        weekIndex * 7 + row,
        weeks.length * 7,
        level(day.count),
        "",
      ));
    }
  });

  const current = data.streaks.current;
  const longest = data.streaks.longest;
  const dayCount = (count) => `${count} ${count === 1 ? "day" : "days"}`;
  const currentText = current.count
    ? `${dayCount(current.count)} · ${current.startDate} – ${current.endDate}`
    : "0 days · no active streak";
  const longestText = longest.count
    ? `${dayCount(longest.count)} · ${longest.startDate} – ${longest.endDate}`
    : "0 days · no active streak";
  const labels = ["Mon", "Wed", "Fri"].map((label, index) => {
    const row = [0, 2, 4][index];
    return `<text x="20" y="${top + row * (cell + gap) + 10}" class="muted" font-size="10">${label}</text>`;
  }).join("");
  const legendX = 980;
  const legend = theme.squares.map((_, index) =>
    square("square", legendX + index * 20, 299, 12, 500 + index, 505, index),
  ).join("");

  return [
    svgStart(theme, "Contribution calendar and streaks", `GitHub contribution calendar for ${data.window.days} days, with ${data.statistics.totalContributions} total contributions. Current streak ${dayCount(current.count)}. Longest streak ${dayCount(longest.count)}, ${longest.startDate || "no active date"} to ${longest.endDate || "no active date"}. Dates are UTC.`, 1200, 334),
    `<text x="24" y="34" font-size="20" font-weight="700">Contribution activity</text>`,
    `<text x="24" y="58" class="muted mono" font-size="12">LAST ${data.window.days} DAYS · ${formatNumber(data.statistics.totalContributions)} CONTRIBUTIONS · UTC</text>`,
    `<rect class="panel" x="24" y="76" width="534" height="61" rx="10"/>`,
    `<text x="42" y="101" class="muted mono" font-size="11">CURRENT STREAK</text><text x="42" y="124" font-size="15" font-weight="700">${escapeXml(currentText)}</text>`,
    `<rect class="panel" x="576" y="76" width="600" height="61" rx="10"/>`,
    `<text x="594" y="101" class="muted mono" font-size="11">LONGEST STREAK</text><text x="594" y="124" font-size="15" font-weight="700">${escapeXml(longestText)}</text>`,
    `<g aria-label="UTC contribution calendar">${months.join("")}${labels}${cells.join("")}</g>`,
    `<text x="946" y="311" class="muted" font-size="10">Less</text>${legend}<text x="1088" y="311" class="muted" font-size="10">More</text>`,
    svgEnd(),
  ].join("\n");
}

function shorten(value, limit = 80) {
  if (!value) return "No GitHub description provided.";
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1).trimEnd()}…`;
}

function renderProjects(theme) {
  const projects = data.featuredProjects;
  if (projects.length < 3 || projects.length > 4) {
    throw new Error(`Expected three configured projects and at most one discovered project; received ${projects.length}.`);
  }
  const columns = 2;
  const cardWidth = 552;
  const cardHeight = 142;
  const gapX = 20;
  const gapY = 18;
  const startX = 28;
  const startY = 56;
  const rows = Math.ceil(projects.length / columns);
  const height = startY + rows * cardHeight + (rows - 1) * gapY + 20;
  const cards = projects.map((project, index) => {
    const x = startX + (index % columns) * (cardWidth + gapX);
    const y = startY + Math.floor(index / columns) * (cardHeight + gapY);
    const url = assertSafeUrl(project.url, `Project URL ${project.name}`);
    const tags = [...project.topics.slice(0, 3), ...(project.primaryLanguage ? [project.primaryLanguage] : [])];
    const tagMarkup = tags.slice(0, 4).map((tag, tagIndex) => {
      const tx = x + 20 + tagIndex * 120;
      return `<rect class="square-fill-${tagIndex % 5}" x="${tx}" y="${y + 106}" width="110" height="22" rx="8"/>
        <text x="${tx + 8}" y="${y + 121}" class="mono" font-size="10">${escapeXml(shorten(tag, 16))}</text>`;
    }).join("");
    const squares = Array.from({ length: 8 }, (_, squareIndex) =>
      square("square", x + cardWidth - 37 + (squareIndex % 2) * 9, y + 20 + Math.floor(squareIndex / 2) * 9, 6, index * 8 + squareIndex, projects.length * 8, (index + squareIndex) % 5),
    ).join("");
    return `<a href="${url}" aria-label="Open ${escapeXml(project.displayName)} repository on GitHub">
      <rect class="panel" x="${x}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="13"/>
      ${squares}
      <text x="${x + 20}" y="${y + 34}" font-size="18" font-weight="700">${escapeXml(project.displayName)}</text>
      <text x="${x + 20}" y="${y + 60}" class="muted" font-size="13">${escapeXml(shorten(project.description, 68))}</text>
      <text x="${x + 20}" y="${y + 86}" class="mono muted" font-size="11">${escapeXml(project.primaryLanguage || "No primary language reported")} · ★ ${formatNumber(project.stars)}</text>
      ${tagMarkup}
    </a>`;
  }).join("");
  return [
    svgStart(theme, "Featured projects", "Individually linked cards for three configured repositories and, when available, one discovered public repository. All descriptions, primary languages and tags come from GitHub.", 1200, height),
    `<text x="28" y="34" font-size="20" font-weight="700">Selected repositories</text>`,
    cards,
    svgEnd(),
  ].join("\n");
}

function renderLinks(theme) {
  const links = [
    ["GitHub", config.contact.social.github, simpleIcons.siGithub],
    ["LinkedIn", config.contact.social.linkedin, simpleIcons.siLinkedin],
    ["Instagram", config.contact.social.instagram, simpleIcons.siInstagram],
    ["Email", config.contact.email ? `mailto:${config.contact.email}` : "", null],
  ].filter(([, url]) => Boolean(url));
  if (links.length === 0) throw new Error("Configure at least one social link before rendering the links card.");

  const cardWidth = 220;
  const gap = 18;
  const startX = (1200 - (links.length * cardWidth + (links.length - 1) * gap)) / 2;
  const cards = links.map(([label, rawUrl, icon], index) => {
    const x = startX + index * (cardWidth + gap);
    const url = assertSafeUrl(rawUrl, `${label} URL`);
    const iconMarkup = icon?.path
      ? `<svg x="${x + 26}" y="69" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="${icon.path}" fill="#${icon.hex}"/></svg>`
      : `<svg x="${x + 26}" y="69" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="2" fill="none" stroke="var(--sq3)" stroke-width="2"/><path d="m3.5 6 8.5 7 8.5-7" fill="none" stroke="var(--sq3)" stroke-width="2"/></svg>`;
    const squares = Array.from({ length: 4 }, (_, squareIndex) =>
      square("logo-pixel", x + 18 + squareIndex * 8, 63, 5, index * 4 + squareIndex, links.length * 4, (index + squareIndex) % 5),
    ).join("");
    return `<a href="${url}" aria-label="Open ${label === "Email" ? "email" : label} contact">
      <rect class="panel" x="${x}" y="54" width="${cardWidth}" height="64" rx="12"/>
      ${squares}${iconMarkup}
      <text x="${x + 66}" y="94" font-size="15" font-weight="600">${escapeXml(label)}</text>
    </a>`;
  }).join("");
  return [
    svgStart(theme, "Social links", "Clickable cards for only the social and contact details configured by the profile owner.", 1200, 172),
    `<text x="24" y="32" class="mono muted" font-size="12">CONNECT · CONFIGURED LINKS ONLY</text>`,
    cards,
    svgEnd(),
  ].join("\n");
}

function renderFooter(theme) {
  const blocks = Array.from({ length: 24 }, (_, index) => {
    const x = 34 + index * 19;
    const fill = index < 18 ? (index % 5) : 0;
    return square("square", x, 107, 12, index, 24, fill);
  }).join("");
  return [
    svgStart(theme, "Animated footer", "Animated git push origin main text, a decorative contribution-square progress bar, and the status Everything up-to-date.", 1200, 166),
    `<text x="34" y="51" class="mono muted" font-size="12">$</text>`,
    `<text x="54" y="51" class="mono" font-size="17">git push origin main</text>`,
    `<text x="34" y="83" font-size="19" font-weight="700">Everything up-to-date.</text>`,
    `<text x="34" y="149" class="muted" font-size="10">decorative square progress</text>`,
    blocks,
    svgEnd(),
  ].join("\n");
}

async function writeSubsetFont() {
  const fontPath = config.typography.fontPath;
  let source;
  try {
    source = await readFile(fontPath);
  } catch (error) {
    throw new Error(`Cannot read configured font for subset-font (${fontPath}): ${error.message}`);
  }
  const subset = await subsetFont(source, config.typography.previewCharacters, { targetFormat: "woff2" });
  const previewAssets = join(directory, "preview", "generated");
  await mkdir(previewAssets, { recursive: true });
  await writeFile(join(previewAssets, "profile-mono.woff2"), subset);
  return subset.length;
}

function replaceGeneratedBlock(markdown, name, content) {
  const start = `<!-- PROFILE_${name}_START -->`;
  const end = `<!-- PROFILE_${name}_END -->`;
  if (markdown.split(start).length !== 2 || markdown.split(end).length !== 2) {
    throw new Error(`README must contain exactly one generated ${name} block.`);
  }
  const startIndex = markdown.indexOf(start);
  const endIndex = markdown.indexOf(end);
  if (endIndex <= startIndex) {
    throw new Error(`README generated ${name} block markers are out of order.`);
  }
  return `${markdown.slice(0, startIndex)}${start}\n${content}\n${end}${markdown.slice(endIndex + end.length)}`;
}

async function updateReadme() {
  const readmePath = join(root, "README.md");
  let markdown = await readFile(readmePath, "utf8");
  const focus = config.identity.focus.map(escapeXml).join(" · ");
  const location = config.identity.location?.trim();
  const role = `<p align="center"><strong>${escapeXml(config.identity.role)}</strong>${location ? ` · ${escapeXml(location)}` : ""}<br><span class="muted">${focus}</span></p>`;
  const stack = [
    '<p><img src="https://cdn.simpleicons.org/github/111827" alt="GitHub" width="18" height="18"> <strong>In current repositories</strong></p>',
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/current-stack-dark.svg">',
    '  <img src="profile/cards/current-stack-light.svg" alt="Technology logo tiles for current repositories">',
    "</picture>",
    '<p><img src="https://cdn.simpleicons.org/git/111827" alt="Git" width="18" height="18"> <strong>Earlier work</strong></p>',
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/past-stack-dark.svg">',
    '  <img src="profile/cards/past-stack-light.svg" alt="Technology logo tiles for earlier work">',
    "</picture>",
  ].join("\n");
  const shares = roundedLanguageShares(data.languages).filter((language) => language.percentage > 0);
  const languageText = shares.map((language) =>
    `${escapeXml(language.name)} ${language.percentage}% (${compactNumber(language.bytes)} bytes)`,
  ).join(" · ");
  const stats = `<p><strong>${data.window.days}-day GitHub contributions:</strong> ${formatNumber(data.statistics.commits)} commits · ${formatNumber(data.statistics.pullRequests)} pull-request contributions · ${formatNumber(data.statistics.issues)} issue contributions · ${formatNumber(data.statistics.totalContributions)} total calendar contributions.</p>
<p><strong>Across owned public repositories:</strong> ${formatNumber(data.statistics.stars)} stars · ${formatNumber(data.statistics.publicRepositories)} public repositories.</p>
<p><strong>Language bytes:</strong> ${languageText}. Data fetched ${escapeXml(data.fetchedAt.slice(0, 10))}.</p>`;
  const current = data.streaks.current;
  const longest = data.streaks.longest;
  const streakLabel = (streak) => streak.count
    ? `${streak.count} ${streak.count === 1 ? "day" : "days"} (${streak.startDate} through ${streak.endDate} UTC)`
    : "0 days (no active streak)";
  const streakText = `<p><strong>Total contributions:</strong> ${formatNumber(data.statistics.totalContributions)} · <strong>Current streak:</strong> ${streakLabel(current)} · <strong>Longest streak:</strong> ${streakLabel(longest)}.</p>`;
  const projects = `<ul>
${data.featuredProjects.map((project) => {
    const description = project.description?.trim() || "No GitHub description provided.";
    const language = project.primaryLanguage
      ? `Primary language: ${project.primaryLanguage}.`
      : "No primary language reported.";
    const topics = project.topics.length ? ` Topics: ${project.topics.slice(0, 3).join(", ")}.` : "";
    return `  <li><a href="${assertSafeUrl(project.url, `Project URL ${project.name}`)}"><strong>${escapeXml(project.displayName)}</strong></a> &mdash; ${escapeXml(description)} <small>${escapeXml(language)}${escapeXml(topics)}</small></li>`;
  }).join("\n")}
</ul>`;
  const social = [];
  const socialLabels = { github: "GitHub", linkedin: "LinkedIn", instagram: "Instagram" };
  for (const [label, url] of Object.entries(config.contact.social)) {
    if (url) social.push(`<li><a href="${assertSafeUrl(url, `${label} URL`)}">${socialLabels[label] || escapeXml(label)}</a></li>`);
  }
  if (config.contact.email?.trim()) {
    social.push(`<li><a href="${assertSafeUrl(`mailto:${config.contact.email}`, "Email address")}">Email</a></li>`);
  }
  const socialLinks = social.length ? `<ul>\n${social.map((item) => `  ${item}`).join("\n")}\n</ul>` : "<p>No social links are configured.</p>";

  markdown = replaceGeneratedBlock(markdown, "ROLE", role);
  markdown = replaceGeneratedBlock(markdown, "TECH_STACK", stack);
  markdown = replaceGeneratedBlock(markdown, "METRICS", stats);
  markdown = replaceGeneratedBlock(markdown, "STREAK", streakText);
  markdown = replaceGeneratedBlock(markdown, "PROJECTS", projects);
  markdown = replaceGeneratedBlock(markdown, "SOCIAL", socialLinks);
  await writeFile(readmePath, markdown, "utf8");
}

const portraitPixels = await makePortraits();
await mkdir(cardsDirectory, { recursive: true });
const renderers = {
  header: (theme, name) => renderHeader(theme, name, portraitPixels),
  about: (theme) => renderAbout(theme),
  stack: (theme, name) => renderStack(theme, name),
  "current-stack": (theme, name) => renderTechnologyGroup(theme, name, "active", "In current repositories"),
  "past-stack": (theme, name) => renderTechnologyGroup(theme, name, "past", "Earlier work"),
  stats: (theme) => renderStats(theme),
  languages: (theme) => renderLanguages(theme),
  streak: (theme) => renderStreak(theme),
  projects: (theme) => renderProjects(theme),
  links: (theme) => renderLinks(theme),
  footer: (theme) => renderFooter(theme),
};

const assets = [];
for (const [themeName, theme] of Object.entries(config.colors)) {
  for (const [cardName, render] of Object.entries(renderers)) {
    const svg = render(theme, themeName);
    assets.push([join(cardsDirectory, `${cardName}-${themeName}.svg`), svg]);
  }
}
await Promise.all(assets.map(([path, svg]) => writeFile(path, svg.replace(/[ \t]+$/gm, ""), "utf8")));
const subsetBytes = await writeSubsetFont();
await updateReadme();
console.log(`Rendered ${assets.length} themed SVG cards from GitHub data; generated 40×40 light/dark portraits and a ${subsetBytes}-byte local preview font.`);
