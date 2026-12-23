<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="profile/cards/header-dark.svg">
    <img src="profile/cards/header-light.svg" alt="Animated contribution-square portrait and pixel-art profile header">
  </picture>
</p>

<!-- PROFILE_ROLE_START -->
<p align="center"><strong>Cloud &amp; DevOps Engineer</strong><br><span class="muted">Cloud Architecture · Infrastructure as Code · Kubernetes · CI/CD · DevSecOps · Automation</span></p>
<!-- PROFILE_ROLE_END -->

## About

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/about-dark.svg">
  <img src="profile/cards/about-light.svg" alt="Git-log-inspired timeline of configured project activity and engineering focus">
</picture>

## Technology stack

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/stack-dark.svg">
  <img src="profile/cards/stack-light.svg" alt="Technologies evidenced by code or configuration in my public repositories">
</picture>

<!-- PROFILE_TECH_STACK_START -->
<p><img src="https://cdn.simpleicons.org/github/111827" alt="GitHub" width="18" height="18"> <strong>In current repositories</strong></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/current-stack-dark.svg">
  <img src="profile/cards/current-stack-light.svg" alt="Technology logo tiles for current repositories">
</picture>
<p><img src="https://cdn.simpleicons.org/git/111827" alt="Git" width="18" height="18"> <strong>Earlier work</strong></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/past-stack-dark.svg">
  <img src="profile/cards/past-stack-light.svg" alt="Technology logo tiles for earlier work">
</picture>
<!-- PROFILE_TECH_STACK_END -->

Generated from [the technology inventory](profile/INVENTORY.md). Refresh it with `npm run inventory`.

## GitHub statistics & language distribution

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="profile/cards/stats-dark.svg">
        <img src="profile/cards/stats-light.svg" alt="Animated GitHub contribution-square towers showing commit contributions, pull request contributions, issue contributions, repository stars, and public repositories">
      </picture>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="profile/cards/languages-dark.svg">
        <img src="profile/cards/languages-light.svg" alt="A 10 by 10 contribution-square grid showing programming language shares calculated from public repository language bytes">
      </picture>
    </td>
  </tr>
</table>

<!-- PROFILE_METRICS_START -->
<p><strong>365-day GitHub contributions:</strong> 823 commits · 0 pull-request contributions · 0 issue contributions · 837 total calendar contributions.</p>
<p><strong>Across owned public repositories:</strong> 8 stars · 54 public repositories.</p>
<p><strong>Language bytes:</strong> TypeScript 58% (7.3M bytes) · Dart 18% (2.3M bytes) · Python 11% (1.4M bytes) · JavaScript 10% (1.2M bytes) · CSS 2% (205.8K bytes) · HTML 1% (139.4K bytes). Data fetched 2026-12-23.</p>
<!-- PROFILE_METRICS_END -->

## Contribution streak

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/streak-dark.svg">
  <img src="profile/cards/streak-light.svg" alt="GitHub contribution calendar with total contributions, current streak, longest streak and its UTC date range">
</picture>

<!-- PROFILE_STREAK_START -->
<p><strong>Total contributions:</strong> 837 · <strong>Current streak:</strong> 2 days (2026-12-21 through 2026-12-22 UTC) · <strong>Longest streak:</strong> 10 days (2026-11-13 through 2026-11-22 UTC).</p>
<!-- PROFILE_STREAK_END -->

Contribution dates and streaks are interpreted in **UTC**. A current streak includes today when active; otherwise it counts backward from yesterday. The longest streak uses consecutive UTC calendar dates with one or more contributions.

## Featured projects

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/projects-dark.svg">
  <img src="profile/cards/projects-light.svg" alt="Individually linked project cards with live GitHub descriptions, languages and topics when available">
</picture>

<!-- PROFILE_PROJECTS_START -->
<ul>
  <li><a href="https://github.com/ShivaDevisetty/sarvam-maya-core"><strong>SARVIX CORE</strong></a> &mdash; sarvam-maya-core: My Universe!, My rules. A private personal dashboard (calendar, to-dos, notes, fitness, spending, net worth, contacts, travel, files, IDs) on Vercel, Neon and Google Drive. <small>Primary language: TypeScript.</small></li>
  <li><a href="https://github.com/ShivaDevisetty/creative-lab"><strong>Creative Lab</strong></a> &mdash; Visual and multimedia creation <small>Primary language: Python.</small></li>
  <li><a href="https://github.com/ShivaDevisetty/Portfolio-"><strong>Portfolio</strong></a> &mdash; No GitHub description provided. <small>No primary language reported.</small></li>
  <li><a href="https://github.com/ShivaDevisetty/sarvix-app"><strong>sarvix-app</strong></a> &mdash; Your whole world, one tap away. <small>No primary language reported.</small></li>
</ul>
<!-- PROFILE_PROJECTS_END -->

Each card links directly to its GitHub repository. The fourth card, when shown, is selected from public owned repositories with a GitHub description; its description, language and topics come from GitHub.

## Social links

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/links-dark.svg">
  <img src="profile/cards/links-light.svg" alt="Clickable cards for configured social and contact links">
</picture>

<!-- PROFILE_SOCIAL_START -->
<ul>
  <li><a href="https://github.com/ShivaDevisetty">GitHub</a></li>
</ul>
<!-- PROFILE_SOCIAL_END -->

Only contact details configured in `profile/config.json` are shown; blank values are omitted.

## Activity metrics & data notes

- **Commits**, **pull requests** and **issues** are GitHub contribution counts for the configured rolling 365-day window, not lifetime totals.
- **Stars** are the sum of `stargazerCount` across public repositories owned by this account.
- **Public repositories** is the public owner-repository count returned by GitHub.
- **Language shares** aggregate GitHub-reported language bytes across public repositories, excluding forked and copied ones listed in `profile/inventory.json`. Percentages use the largest-remainder method (floors first, then distributes remaining percentage points by descending fractional remainder); the grid always contains exactly 100 squares.
- **Contribution calendar and streaks** use GitHub GraphQL contribution-day counts and UTC dates. Streak start/end dates refer to the first and last active UTC calendar day.
- `profile/data/github.json` is fetched from GitHub. The update job fails on unavailable or malformed API data rather than replacing it with zeros or sample values.
- GitHub Actions uses its repository-scoped `GITHUB_TOKEN` to read public profile and repository data and write generated graphics. No token is written to the data file or SVGs.

## Local preview

From the repository root, run `npm ci`, fetch and render with `GITHUB_TOKEN="$(gh auth token)" npm run update`, then start the local preview with `npm run preview`. Open `http://127.0.0.1:4173/`. Use the theme buttons to jump between both complete themes and the reduced-motion checkbox to inspect the static accessible state.

## Animated footer

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/footer-dark.svg">
  <img src="profile/cards/footer-light.svg" alt="Animated git push origin main command, contribution-square progress bar, and Everything up-to-date status">
</picture>
