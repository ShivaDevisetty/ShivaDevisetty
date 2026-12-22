// Builds an evidence-based technology inventory from local clones of every public repository.
// Usage: node profile/inventory.mjs [clonesDirectory]
// Repository list comes from profile/data/github.json (written by fetch.mjs with full GraphQL pagination).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, lstatSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(readFileSync(join(directory, "config.json"), "utf8"));
const data = JSON.parse(readFileSync(join(directory, "data", "github.json"), "utf8"));
const settings = config.inventory;
const clones = resolve(process.argv[2] || join(directory, ".cache", "repos"));
const asOf = data.fetchedAt.slice(0, 10);
const cutoff = new Date(Date.parse(asOf) - 365 * 86_400_000).toISOString().slice(0, 10);
const identities = new Set(settings.authorIdentities.map((name) => name.toLowerCase()));

const git = (repo, ...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const ignored = /(^|\/)(node_modules|vendor|dist|build|target|\.claude|\.agents|\.next)\/|(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/;
const textFile = /\.(m?[jt]sx?|py|java|cs|go|dart|kt|swift|rb|sh|ps1|sql|tf|ya?ml|json|toml|xml|gradle|prisma|css|html|conf|csproj)$|(^|\/)(dockerfile[^/]*|[^/]*\.dockerfile|jenkinsfile[^/]*|vagrantfile|requirements[^/]*\.txt)$/i;

// [name, category, simple-icons export or null, fallback mark, { path, text, in, dep }]
// path/text = direct evidence. dep = dependency name; counts only when source code also imports it.
const L = "Programming Languages", F = "Frameworks & Libraries", C = "Cloud Platforms", D = "DevOps & CI/CD",
  K = "Containers & Orchestration", I = "Infrastructure as Code", B = "Databases", S = "Security & AppSec", T = "Development Tools";
const manifests = /(^|\/)(package\.json|requirements[^/]*\.txt|pubspec\.yaml|pom\.xml|[^/]*\.csproj|build\.gradle(\.kts)?)$/i;
const ci = /(^|\/)(\.github\/workflows\/[^/]+\.ya?ml|jenkinsfile[^/]*|azure-pipelines[^/]*\.ya?ml)$/i;
const rules = [
  ["TypeScript", L, "siTypescript", "TS", { path: /\.tsx?$/ }],
  ["JavaScript", L, "siJavascript", "JS", { path: /\.(m?js|jsx)$/ }],
  ["Python", L, "siPython", "PY", { path: /\.py$/ }],
  ["Java", L, "siOpenjdk", "JV", { path: /\.java$/ }],
  ["C#", L, null, "C#", { path: /\.cs$/ }],
  ["Go", L, "siGo", "GO", { path: /\.go$/ }],
  ["Dart", L, "siDart", "DART", { path: /\.dart$/ }],
  ["SQL", L, null, "SQL", { path: /\.sql$/ }],
  ["Shell", L, "siGnubash", "SH", { path: /\.sh$/ }],
  ["React", F, "siReact", "RE", { dep: "react" }],
  ["Next.js", F, "siNextdotjs", "NX", { dep: "next" }],
  ["Angular", F, "siAngular", "NG", { dep: "@angular/core" }],
  ["Flutter", F, "siFlutter", "FL", { text: /^\s*sdk:\s*flutter/m, in: /pubspec\.yaml$/ }],
  ["Tailwind CSS", F, "siTailwindcss", "TW", { text: /@import ["']tailwindcss|@tailwind /, in: /\.css$/ }],
  ["Zod", F, "siZod", "ZOD", { dep: "zod" }],
  ["Better Auth", F, "siBetterauth", "BA", { dep: "better-auth" }],
  ["FastAPI", F, "siFastapi", "FA", { text: /^\s*(from|import) fastapi/m, in: /\.py$/ }],
  [".NET", F, "siDotnet", ".NET", { path: /\.csproj$/ }],
  ["Spring Boot", F, "siSpringboot", "SB", { text: /spring-boot/, in: /pom\.xml$|\.gradle/ }],
  ["AWS", C, null, "AWS", { text: /provider\s+"aws"|\baws (s3|lambda|ecr|eks) |withAWS|AWSLambda|aws-actions\//i, in: /\.tf$|package\.json$|jenkinsfile[^/]*$|workflows\//i }],
  ["Microsoft Azure", C, null, "AZ", { text: /provider\s+"azurerm"|\baz (acr|aks|login|webapp)\b|AzureWebApp@|azureWebAppPublish|azure\/login@/i, in: /\.tf$|azure-pipelines|jenkinsfile|workflows\//i }],
  ["Google Cloud", C, "siGooglecloud", "GC", { text: /provider\s+"google"|\bgcloud |google-github-actions\//, in: /\.tf$|workflows\/|jenkinsfile/i }],
  ["Vercel", C, "siVercel", "VC", { path: /(^|\/)vercel\.json$|(^|\/)\.vercelignore$/ }],
  ["Cloudflare", C, "siCloudflare", "CF", { path: /(^|\/)wrangler\.(toml|jsonc?)$/ }],
  ["GitHub Actions", D, "siGithubactions", "GA", { path: /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/ }],
  ["Jenkins", D, "siJenkins", "JK", { path: /(^|\/)jenkinsfile[^/]*$/i }],
  ["Azure DevOps", D, null, "ADO", { path: /(^|\/)azure-pipelines[^/]*\.ya?ml$/i }],
  ["Maven", D, "siApachemaven", "MVN", { path: /(^|\/)pom\.xml$/ }],
  ["SonarQube", D, "siSonarqubeserver", "SQ", { text: /sonarqube|sonar:sonar|sonarsource\//i, in: ci }],
  ["Docker", K, "siDocker", "DK", { path: /(^|\/)(dockerfile[^/]*|[^/]*\.dockerfile)$/i }],
  ["Docker Compose", K, "siDocker", "DC", { path: /(^|\/)(docker-)?compose[^/]*\.ya?ml$/ }],
  ["Kubernetes", K, "siKubernetes", "K8S", { text: /^apiVersion:[\s\S]*?^kind:\s*(Deployment|Service|Pod|Ingress|StatefulSet)\b|\bkubectl (apply|create|rollout)/m, in: /\.ya?ml$|jenkinsfile/i }],
  ["Helm", K, "siHelm", "HM", { path: /(^|\/)Chart\.yaml$/ }],
  ["Terraform", I, "siTerraform", "TF", { path: /\.tf$/ }],
  ["Ansible", I, "siAnsible", "AN", { text: /^- (name:.*\n\s+)?hosts:/m, in: /\.ya?ml$/ }],
  ["Vagrant", I, "siVagrant", "VG", { path: /(^|\/)vagrantfile$/i }],
  ["PostgreSQL", B, "siPostgresql", "PG", { text: /provider\s*=\s*"postgresql"|image:\s*["']?postgres[:"'\n]/, in: /\.prisma$|compose[^/]*\.ya?ml$/ }],
  ["Prisma", B, "siPrisma", "PR", { path: /\.prisma$/ }],
  ["Neon", B, null, "NEON", { dep: "@neondatabase/serverless" }],
  ["Gitleaks", S, null, "GL", { text: /gitleaks/i, in: ci }],
  ["Dependabot", S, "siDependabot", "DB", { path: /(^|\/)\.github\/dependabot\.ya?ml$/ }],
  ["npm audit", S, "siNpm", "NPM", { text: /npm audit|pnpm audit/, in: ci }],
  ["Trivy", S, "siTrivy", "TV", { text: /\btrivy\b|aquasecurity\/trivy/i, in: ci }],
  ["Semgrep", S, null, "SG", { text: /semgrep/i, in: ci }],
  ["CodeQL", S, null, "QL", { text: /github\/codeql-action/, in: ci }],
  ["OWASP ZAP", S, null, "ZAP", { text: /zaproxy|owasp\/zap|zap-(baseline|full-scan)/i, in: ci }],
  ["Playwright", T, null, "PW", { dep: "@playwright/test" }],
  ["Vitest", T, "siVitest", "VT", { dep: "vitest" }],
  ["Vite", T, "siVite", "VI", { path: /(^|\/)vite\.config\.[mc]?[jt]s$/ }],
  ["ESLint", T, "siEslint", "ES", { path: /(^|\/)(eslint\.config\.[mc]?[jt]s|\.eslintrc[^/]*)$/ }],
];

if (!existsSync(clones)) mkdirSync(clones, { recursive: true });
const repositories = [];
const evidence = new Map(rules.map(([name]) => [name, new Map()]));
const declaredOnly = new Map();
const failures = [];

for (const repository of data.repositories) {
  const { name } = repository;
  if (!/^[A-Za-z0-9_.-]+$/.test(name) || name.startsWith("-") || /^\.+$/.test(name)) {
    failures.push(`${name}: unsafe name`);
    continue;
  }
  const path = join(clones, name);
  try {
    if (!existsSync(path)) execFileSync("git", ["clone", "-q", "--depth", "60", `https://github.com/${config.identity.username}/${name}`, path], { env: { ...process.env, GIT_LFS_SKIP_SMUDGE: "1" } });
    const authors = git(path, "log", "--format=%an").split("\n").filter(Boolean);
    const mine = authors.filter((author) => identities.has(author.toLowerCase())).length;
    const ownership = mine === 0 ? (repository.isFork ? "fork" : "copied") : mine / authors.length >= 0.5 ? "authored" : "shared";
    const lastCommit = git(path, "log", "-1", "--format=%cs").trim();
    repositories.push({ name, ownership, isFork: repository.isFork, lastCommit, commitsInspected: authors.length, commitsByYou: mine });

    const files = git(path, "ls-files", "-z").split("\0").filter((file) => file && !ignored.test(file));
    const cache = new Map();
    const read = (file) => {
      if (!cache.has(file)) {
        const full = join(path, file);
        let content = "";
        // lstat: never follow a symlink out of an untrusted clone.
        if (textFile.test(file) && existsSync(full)) {
          const stat = lstatSync(full);
          if (stat.isFile() && stat.size < 300_000) content = readFileSync(full, "utf8");
        }
        cache.set(file, content);
      }
      return cache.get(file);
    };
    // Very large copied repositories are only reference material, so sample them.
    const scanned = ownership === "authored" || ownership === "shared" ? files : files.slice(0, 1500);
    const sources = scanned.filter((file) => /\.(m?[jt]sx?)$/.test(file));
    for (const [tech, , , , rule] of rules) {
      let hits = [];
      if (rule.path) hits = scanned.filter((file) => rule.path.test(file));
      else if (rule.text) hits = scanned.filter((file) => rule.in.test(file) && rule.text.test(read(file)));
      else {
        const declared = scanned.filter((file) => manifests.test(file) && read(file).includes(`"${rule.dep}"`));
        if (declared.length) {
          const escaped = rule.dep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const imported = new RegExp(`(from\\s+|require\\(|import\\s+)["']${escaped}(/[^"']*)?["']`);
          hits = sources.filter((file) => imported.test(read(file)));
          if (!hits.length && ownership === "authored") declaredOnly.set(tech, [...(declaredOnly.get(tech) || []), name]);
        }
      }
      if (hits.length) evidence.get(tech).set(name, { ownership, lastCommit, files: hits.length, examples: hits.slice(0, 3) });
    }
  } catch (error) {
    failures.push(`${name}: ${error.message.split("\n")[0]}`);
  }
}
if (failures.length) throw new Error(`Refusing to write a partial inventory:\n${failures.join("\n")}`);

const technologies = rules.map(([name, category, icon, mark]) => {
  const all = [...evidence.get(name)].map(([repo, detail]) => ({ repo, ...detail }));
  const authored = all.filter((item) => item.ownership === "authored");
  const active = authored.filter((item) => item.lastCommit >= cutoff);
  const status = active.length ? "active" : authored.length ? "past"
    : all.some((item) => item.ownership === "shared") ? "needs-confirmation"
    : declaredOnly.has(name) ? "declared-only" : all.length ? "reference-only" : "none";
  const fileCount = authored.reduce((sum, item) => sum + item.files, 0);
  const score = Math.round((active.length * 10 + (authored.length - active.length) * 3 + Math.log2(1 + fileCount)) * 10) / 10;
  return { name, category, status, score, icon, mark, evidence: all, declaredOnlyIn: declaredOnly.get(name) || [] };
}).filter((technology) => technology.status !== "none")
  .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

const inventory = {
  asOf, activeSince: cutoff, repositoryCount: repositories.length,
  authorIdentities: settings.authorIdentities,
  excludedFromLanguageStats: repositories.filter((r) => r.ownership === "fork" || r.ownership === "copied").map((r) => r.name).sort(),
  repositories, technologies,
};
writeFileSync(join(directory, "inventory.json"), `${JSON.stringify(inventory, null, 2)}\n`);

const labels = { active: "Active", past: "Past (no commits in 12 months)", "needs-confirmation": "Needs your confirmation", "declared-only": "Declared dependency only", "reference-only": "Forked or copied code only" };
const lines = [`# Technology inventory (as of ${asOf})`, "",
  `${repositories.length} public repositories scanned. Active means a commit by you since ${cutoff}. Evidence is code or config; README text does not count. Only the newest 60 commits per repository were checked for authorship.`, "",
  `Author names counted as you: ${settings.authorIdentities.join(", ")}.`, ""];
for (const category of [L, F, C, D, K, I, B, S, T]) {
  lines.push(`## ${category}`, "", "| Technology | Status | Score | Evidence (repository: files) |", "|---|---|---|---|");
  for (const technology of technologies.filter((t) => t.category === category)) {
    const own = technology.evidence.filter((e) => e.ownership === "authored" || e.ownership === "shared");
    const shown = own.length ? own : technology.evidence;
    const list = shown.slice(0, 6).map((e) => `${e.repo}: ${e.files}`).join(", ") + (shown.length > 6 ? `, +${shown.length - 6} more` : "");
    lines.push(`| ${technology.name} | ${labels[technology.status]} | ${technology.score} | ${list || technology.declaredOnlyIn.join(", ")} |`);
  }
  lines.push("");
}
lines.push("## Repositories", "", "| Repository | Ownership | Last commit | Your commits / inspected |", "|---|---|---|---|");
for (const r of repositories) lines.push(`| ${r.name} | ${r.ownership} | ${r.lastCommit} | ${r.commitsByYou} / ${r.commitsInspected} |`);
writeFileSync(join(directory, "INVENTORY.md"), `${lines.join("\n")}\n`);

for (const status of Object.keys(labels)) console.log(`${status}: ${technologies.filter((t) => t.status === status).map((t) => `${t.name}(${t.score})`).join(", ")}`);
const counts = {};
for (const r of repositories) counts[r.ownership] = (counts[r.ownership] || 0) + 1;
console.log(counts);
