# Design mode — a new microfrontend architecture

Use this when there is no microfrontend system yet: an empty folder, a monolith about to be split, or a request like "set up a microfrontend architecture". You design first, get the design approved, and only then scaffold. The knowledge base at the end of `SKILL.md` is the source of every recommendation; cite the principle behind each decision.

## D1 — Interview

Ask in one batch, and skip what the user already told you:

1. **Teams and ownership** — how many teams, and which business areas does each own? (One remote per owned area, not per page.)
2. **Frameworks and versions** — which framework and version per app today, and will teams upgrade on their own schedule later? (This decides isolation, D2.)
3. **Composition** — are pages owned by one team each (vertical), or does one page combine pieces from several teams (horizontal)? Is there one shell around everything, or should every section be a separate site with no shared shell?
4. **Rendering** — client-side SPA, or do SEO / first-paint needs require server rendering?
5. **Repositories and deployment** — one repo per app (polyrepo), all apps in one repo (monorepo), or a mix (hybrid, e.g. shell and one remote together, the rest separate)? Does each remote deploy on its own pipeline, and where are bundles served from (CDN, container, Vercel)?
6. **Starting point** — greenfield, or migrating a monolith step by step?
7. **Shared concerns** — design system, authentication, translations, analytics: who owns each?
8. **Organisation scope** — the npm scope for internal packages (e.g. `@company`), used to name the shared library.

If an answer is unknown, use the default in D2 and list it as an open question.

## D2 — Decisions

Make each decision explicitly and give the reason.

**Federation approach**

| Situation                                                            | Choose                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Angular apps (Angular CLI, esbuild)                                  | **Native Federation** — `@angular-architects/native-federation` (Angular 22+), or `@angular-architects/native-federation-v4` (Angular 20–21). Add the v4 orchestrator when remotes share many dependencies                                                                                                       |
| React / Vue / mixed client-side apps on Rspack, webpack or Vite      | **Module Federation 2.0** — `@module-federation/enhanced` (Rspack/webpack), `@module-federation/rsbuild-plugin`, or `@module-federation/vite`, with `mf-manifest.json` remotes                                                                                                                                   |
| Server rendering with federation                                     | **Modern.js** with `@module-federation/modern-js`                                                                                                                                                                                                                                                                |
| Next.js apps, no-host route-level composition chosen (see Isolation) | **Vercel Microfrontends** (multi-zones, `microfrontends.json`). Never start on `@module-federation/nextjs-mf`: it is end of life and blocks the App Router. Remotes that need a host: build them as client-side apps (React on Rspack or Vite with Module Federation 2.0), or use Modern.js for server rendering |
| Framework-agnostic, import maps only                                 | `@softarc/native-federation` 4.x                                                                                                                                                                                                                                                                                 |
| An existing single-spa system                                        | Keep single-spa, but do not choose it for a new system: federation covers the same ground with more active tooling                                                                                                                                                                                               |

**Isolation — how apps on different frameworks or versions run together**

Each app bundles its own framework; the choice is how the shell mounts a remote.

1. **Web Components — the default.** Each remote exposes one generic entry (`./web-components` → `bootstrap.ts`) that calls `customElements.define('<prefix>-<remote>', …)` — in Angular via `createCustomElement` from `@angular/elements`. The shell mounts it through a wrapper component that loads the remote, creates the element, sets inputs as element properties, and listens to its CustomEvents. Each team runs its own framework and major version (e.g. an Angular 21 shell with an Angular 19 remote, or a React remote), and upgrades alone. The contract is a platform standard: element properties in, DOM events out.
2. **Mount/unmount contract — the alternative.** The remote exposes `mount(element, props)` / `unmount()` and boots its own framework inside them: the Module Federation bridge (`@module-federation/bridge-react` / `bridge-vue3`: `createBridgeComponent` in the remote, `createRemoteAppComponent` in the shell), single-spa lifecycles, or hand-written functions. Offer it only when the team already uses single-spa or the MF bridge, or wants to avoid custom-element constraints (one global tag registry, shadow DOM styling). Type and version the function contract, and keep DOM events for communication.
3. **Route-level composition (no host) — not recommended.** Suggest it only when the user wants no host at all and every route is a separate frontend: each app renders whole pages, the edge or a reverse proxy routes requests (Vercel `microfrontends.json`, nginx, CDN rules), and the app owning `/` is the default app. Say plainly why it is not recommended: every cross-app navigation is a full page load, the shared layout (header, nav, footer) is duplicated in every app through a shared package, and state crosses apps only through the URL and cookies. If chosen, the shell, wrapper, remote-loader and event-bus parts of this design do not apply.
4. **Never relaxed shared singletons.** Do not loosen `requiredVersion`, set `strictVersion: false`, or `shareAll` with relaxed versions to force one framework copy onto apps built for different versions. Strictly versioned singletons are acceptable only when the user confirms every app stays on the same framework and major version for good and accepts lockstep upgrades — say what that costs.

- Angular remotes are **zoneless** (`provideZonelessChangeDetection()`, no `zone.js` polyfill). Several Angular versions on one page cannot each load Zone.js.
- Tag names carry a team or app prefix. Suggest scoped custom element registries for shared design-system elements in different versions (Chrome/Edge 146+, Safari 26+; Firefox not settled).

**Split and routes**

- Default **vertical**: each route prefix belongs to exactly one remote; a remote may own several prefixes. Use horizontal composition only for cross-cutting widgets (header, notifications), and keep those few.
- The shell owns the router entry: a URL matcher per prefix that loads the owning remote, plus an error route for a remote that fails to load.
- Every remote runs **standalone** (routes at `/`, own dev server) and **hosted** (mounted under its prefix; a runtime flag such as `window.isHosted` and a guard that prepends the prefix).

**Remote discovery**

- Remotes are listed in a **runtime manifest** per environment (`federation.manifest.json` for Native Federation, `mf-manifest.json` URLs or `registerRemotes` for Module Federation, `microfrontends.json` for multi-zones), never hard-coded in the shell build. A remote then deploys without rebuilding the shell.

**Communication**

- A thin **event-bus service pair** — one in the shell, one in each remote — over `CustomEvent`s dispatched on `window` or `document.body`.
- Two named channels (shell→remote, remote→shell) carrying a typed envelope `{ type, action, ...data }`. Event names are prefixed per app.
- Router sync events both ways, so the shell URL and each remote's router stay in step.
- Inputs at mount time as element properties; updates as targeted events. No shared store, no live state on `window`.

**Shared enabling library**

- One internal package, `@<scope>/microfrontends`, with three entry points:
  - `host` — remote wrapper component, remote loader/preloader with error fallback, route-prefix registration, shell side of the event bus
  - `remote` — bootstrap helpers (`bootstrapComponent` / `bootstrapModule` that define the custom element and handle hosted vs standalone), hosted-mode guard, remote side of the event bus
  - `shared` — typed event contracts, manifest types, constants
- The library holds the contracts; apps never import each other.

**Repository layout**

| Layout       | When                                                                       | How the shared library is distributed                                                                  | Guard against                                                                                       |
| ------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| **Polyrepo** | Teams own their release cycle fully; the default for independent teams     | Published to a registry (npm, GitHub Packages, Artifactory) with semver; apps upgrade when they choose | Breaking changes to contracts: keep event types and manifest format backward-compatible             |
| **Monorepo** | One team or a few close teams; fast refactors across apps matter more      | A workspace package (Nx library, pnpm/npm workspace)                                                   | Apps importing each other's source, one lockfile forcing shared versions, CI deploying all together |
| **Hybrid**   | Shell and closely related remotes together; other teams in their own repos | Published from the monorepo to a registry, so external remotes consume the same versioned package      | Monorepo apps relying on internals the external remotes cannot reach                                |

In a monorepo or hybrid, every app keeps its own build, its own deploy pipeline, and its own framework version where the workspace tool allows it — the repository is shared, the release cycle is not.

**Shell scope**

- The shell owns layout, top-level routing, auth session, and cross-cutting UI. No domain or feature code.

## D3 — Design document

Present the design in chat with these sections, then ask for approval before writing any file:

1. **Context** — interview answers and the defaults you assumed
2. **Decisions** — each decision from D2 with its reason (the knowledge-base principle)
3. **System map** — shell, remotes, shared library, and how they connect (a text diagram)
4. **Route ownership** — every route prefix and its remote
5. **Contracts** — custom-element tag names and properties, event channels and envelope types, manifest format
6. **Folder and repo layout** — polyrepo, monorepo or hybrid; where each app and the shared library live, and how the library is distributed
7. **Risks and open questions**

Change the design until the user approves it. Approval of the design is not approval to scaffold into a particular folder: confirm the target paths.

## D4 — Scaffolding

Scaffold the smallest system that proves the design: **the shell, one remote, and the shared library**. More remotes follow the same pattern once this one works.

1. **Look up current versions** with `npm view <package> version` before writing any `package.json`. Do not write versions from memory.
2. **Use the official generator** where one exists, and do not hand-write the config it produces:
   - Angular + Native Federation: `ng new <app>`, then `ng add @angular-architects/native-federation --project <app> --port <port> --type dynamic-host` for the shell and `--type remote` for a remote
   - Module Federation: `npm create module-federation@latest`
   - Vercel Microfrontends: the `microfrontends` CLI in `@vercel/microfrontends`, per its current docs
   - Otherwise the framework's own generator, then add the federation plugin by its documented setup.
3. **Never overwrite existing files.** Generate into empty target folders. In an existing repo, show the files you will add and ask first.
4. **Lay out the repositories as designed:** a workspace with every app and the library (monorepo); one folder per future repository (polyrepo), with the library consumed through a local link until it is published; or both (hybrid).
5. **Add the design on top of the generated apps:**
   - shared library with its `host`, `remote` and `shared` entry points
   - remote: the exposure for the chosen isolation approach (`./web-components` with the custom-element bootstrap, or `mount` / `unmount`), standalone and hosted routes, remote-side event bus
   - shell: wrapper component, the remote's route prefix with a URL matcher, an error route, shell-side event bus, runtime manifest per environment
   - one working example event each way (shell→remote and remote→shell)
6. **Prove it runs:**
   - build every app
   - serve the remote standalone and check its route renders
   - serve the shell and check the remote renders under its prefix, the example events arrive both ways, and the error route shows when the remote is stopped
   - report what you ran and what you saw; if a check could not run, say so
7. **Self-check with analysis mode:** run Steps 1–10 of `SKILL.md` on the scaffold. The report must match the approved design; fix any difference, or flag it to the user.
8. **Hand over** a short list: how to run each app standalone and hosted, how to add the next remote (copy the remote, add its manifest entry and route prefix), and the open questions from D3.
