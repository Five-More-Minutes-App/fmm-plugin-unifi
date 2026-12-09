---
name: versioning
description: Version numbers for every Five More Minutes project (apps, Clocks, Windows/Mac program, Xbox, web apps, Hub, plugins). Use for every pull request (each one that changes something that ships bumps the version), before merging any pull request, Dependabot's included, whenever the owner says release, ship, publish, version or bump, before tagging and before a store submission. Semantic versions from 1.0.0; never reuse a number.
---

# Versioning

Every Five More Minutes project has a version `MAJOR.MINOR.PATCH`. It started at **1.0.0** (2026-12-03) and is **bumped in every
pull request that changes something that ships** (2026-12-09, the owner: "always bump"). The same rule in every repository; this
file is the same in all of them.

## The rule

Bumped in every pull request that changes something that ships (below), by this rule:

| Change | Bump | Example |
|---|---|---|
| A smaller fix: a bug, a wording, a layout, a dependency | **patch** (`.0.1`) | 1.0.0 → 1.0.1 |
| Something bigger: a new feature, a new screen, a changed behaviour parents or children will notice | **minor** (`.1.0`, patch back to 0) | 1.0.3 → 1.1.0 |
| A break with what came before | **major**, only when the owner says so | 1.4.2 → 2.0.0 |

## Never reuse a number

A version that has been used anywhere is used for good, even if what it was used for was withdrawn. Before setting a version,
check that it is higher than every one of these for the project:

- git tags (`gh api repos/Five-More-Minutes-App/<repo>/tags`) and GitHub releases, pre-releases included;
- the stores: **App Store Connect** (every version listed, including *Prepare for Submission*, *Pending Developer Release* and
  rejected ones: Apple refuses new builds for a version that is already approved), **Google Play** (versionName), **Partner
  Center** (Windows Store and Xbox: every submission must be higher than the last);
- the published Windows/Mac installers (`https://content.fivemoreminutes.app/downloads/latest.json`);
- the version in the repository itself.

If the number the rule gives is taken, take the next free one by the same rule and say so.

**Build numbers are not versions.** iOS build numbers (EAS `autoIncrement`), Play's `versionCode` and the fourth part of an
MSIX version are counted by the build tooling on their own. Never set them by hand and never put them in the version.

## When to bump: always

**Every pull request that changes something that ships bumps that project's version, in the same pull request.** Code,
dependencies, assets, translations, store or installer configuration: if a build of it can reach a family, it gets a number of its
own. The owner should never have to ask for a bump.

- Choose patch or minor by the rule above, and say which and why in the pull request ("Version: 1.0.1, patch: a fix").
- A pull request that changes nothing that ships (only docs, tests, CI, these skills) leaves the version alone and says so
  ("Version: unchanged, nothing that ships").
- A pull request that touches several projects bumps each of them.
- Bump from what `main` has when you open the pull request, and check again just before merging: if another pull request bumped
  the same project in the meantime, take the next free number by the same rule.
- Every place a project keeps its version (the table below) is changed together, to the same number.
- Dependabot pull requests count too: before merging one, push a commit to its branch with the patch bump.
- After a release (a tag, a store submission, a published installer), say which version went out where.

The parents' "What's new" log (fmm-app's `release-log` skill) has its own labels; this skill is about the shipped programs.

## Where each project keeps its version, and how a release goes out

| Project (repository) | Version lives in | A release is |
|---|---|---|
| Windows/Mac program (fmm-app `agent/`) | `version` in `agent/fmm-core`, `fmm-guard`, `fmm-agent`, `fmm-pairing` `Cargo.toml` (all four the same) and their entries in `agent/Cargo.lock` | merging the bump: `installers.yml` publishes the MSI/pkg and `latest.json` only for a version not published before (merges in between build but do not ship), and the computers update. The Store MSIX (`x.y.z.0`) is uploaded to Partner Center by the owner. |
| Xbox Clock (fmm-app `xbox/`) | `Version` of `<Identity>` in `xbox/FiveMoreMinutes.Xbox/Package.appxmanifest` (`x.y.z.0`) | `xbox.yml` builds it; Partner Center submission by the owner |
| Portal, Admin, Website, Marketplace, API (fmm-app `apps/`) | `"version"` in each `apps/*/package.json` (and its `package-lock.json`): bump the ones the pull request changes | deployed on every merge |
| Parent app (fmm-mobile) | `"version"` in `app.json` and `package.json` | every merge builds to TestFlight and Play internal testing; the owner picks the build for the store release. The App Store needs a version higher than any approved one. |
| iPhone/iPad Clock (fmm-ios-clock) | `version` in `app.config.js` and `"version"` in `package.json` | the `eas` workflow (profile `production-screen-time`) builds to TestFlight; the owner submits it in App Store Connect |
| Android TV / tablet Clock (fmm-android-tv) | `NAME` in `app/src/main/java/app/fivemoreminutes/tv/Version.java` and the `versionName` fallback in `app/build.gradle.kts` | tag `vX.Y.Z` (must equal `Version.java`): `release.yml` builds, signs and uploads to Play |
| Home Hub (fmm-hub) | `<Version>` in `src/FiveMoreMinutes.Hub/FiveMoreMinutes.Hub.csproj` | tag `vX.Y.Z`: `image.yml` publishes the image |
| Home Assistant plugin | `"version"` in `custom_components/five_more_minutes/manifest.json`, `pyproject.toml` and `fmm-plugin.json` | GitHub release `vX.Y.Z`, **not** a pre-release (HACS reads releases) |
| Homey plugin | `"version"` in `app.json`, `.homeycompose/app.json`, `package.json` and `fmm-plugin.json` | tag `vX.Y.Z`; Homey App Store publish by the owner |
| UniFi plugin, Node template | `"version"` in `package.json` and `fmm-plugin.json` | tag `vX.Y.Z` |
| Plugin registry | `"version"` in `package.json` (its `plugins/*/plugin.json` are copies of each plugin's manifest *as reviewed*: never bumped here by hand) | tag `vX.Y.Z` |
| Python template | `version` in `pyproject.toml` and `fmm-plugin.json` | tag `vX.Y.Z` |

## Where each project stood when this began (2026-12-03)

Most projects were set to **1.0.0**. Three had already used higher numbers and keep counting from there:

- Parent app: 1.3.0 live and 1.3.1 approved in the App Store, so it went to **1.3.2**.
- Home Assistant plugin: 1.1.0 and 1.1.1 released; stays **1.1.1** until its next release.
- Hub: tags v1.0.0 to v1.0.2 used; next is **1.0.3**.

The Clock for iPhone/iPad had 0.1.0 live and 0.2.0 being prepared; it went to 1.0.0, and to 1.0.1 on 2026-12-09 (a security fix
after 1.0.0 had gone to TestFlight). The Windows/Mac program had published installers up to 0.1.89; it went to 1.0.0 and then
1.0.1 (2026-12-09), the first version made for the Microsoft Store submission.
