# Design mode — a new microfrontend architecture

Use this when there is no microfrontend system yet: an empty folder, a monolith about to be split, or a request like "set up a microfrontend architecture". You design first, get the design approved, and only then scaffold. The knowledge base at the end of `SKILL.md` is the source of every recommendation; cite the principle behind each decision.

## D1 — Interview

Ask in one batch, and skip what the user already told you:

1. **Teams and ownership** — how many teams, and which business areas does each own? (One remote per owned area, not per page.)
2. **Frameworks and versions** — which framework and version per app today, and will teams upgrade on their own schedule later? (This decides isolation, D2.)
3. **Composition** — are pages owned by one team each (vertical), or does one page combine pieces from several teams (horizontal)?
4. **Rendering** — client-side SPA, or do SEO / first-paint needs require server rendering?
5. **Repositories and deployment** — monorepo or one repo per app? Does each remote deploy on its own pipeline, and where are bundles served from (CDN, container, Vercel)?
6. **Starting point** — greenfield, or migrating a monolith step by step?
7. **Shared concerns** — design system, authentication, translations, analytics: who owns each?
8. **Organisation scope** — the npm scope for internal packages (e.g. `@company`), used to name the shared library.

If an answer is unknown, use the default in D2 and list it as an open question.

## D2 — Decisions

Make each decision explicitly and give the reason.

**Federation approach**

| Situation                                                       | Choose                                                                                                                                                                                                     |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Angular apps (Angular CLI, esbuild)                             | **Native Federation** — `@angular-architects/native-federation` (Angular 22+), or `@angular-architects/native-federation-v4` (Angular 20–21). Add the v4 orchestrator when remotes share many dependencies |
| React / Vue / mixed client-side apps on Rspack, webpack or Vite | **Module Federation 2.0** — `@module-federation/enhanced` (Rspack/webpack), `@module-federation/rsbuild-plugin`, or `@module-federation/vite`, with `mf-manifest.json` remotes                             |
| Server rendering with federation                                | **Modern.js** with `@module-federation/modern-js`                                                                                                                                                          |
| Next.js apps split by route                                     | **Vercel Microfrontends** (multi-zones, `microfrontends.json`). Never start on `@module-federation/nextjs-mf`: it is end of life and blocks the App Router                                                 |
| Framework-agnostic, import maps only                            | `@softarc/native-federation` 4.x                                                                                                                                                                           |
| An existing single-spa system                                   | Keep single-spa, but do not choose it for a new system: federation covers the same ground with more active tooling                                                                                         |

**Isolation — Web Components or shared framework**

- Default: **wrap every remote as a Web Component.** Each remote exposes one generic entry (`./web-components` → `bootstrap.ts`) that calls `customElements.define('<prefix>-<remote>', …)` — in Angular via `createCustomElement` from `@angular/elements`. The shell mounts it through a wrapper component that loads the remote, creates the element, sets inputs as element properties, and listens to its CustomEvents. This lets each team run its own framework and major version, and upgrade alone.
- Share framework singletons instead only when the user confirms all apps will stay on one framework and one major version for good, and accepts lockstep upgrades. Say what that costs.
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

**Shell scope**

- The shell owns layout, top-level routing, auth session, and cross-cutting UI. No domain or feature code.

## D3 — Design document

Present the design in chat with these sections, then ask for approval before writing any file:

1. **Context** — interview answers and the defaults you assumed
2. **Decisions** — each decision from D2 with its reason (the knowledge-base principle)
3. **System map** — shell, remotes, shared library, and how they connect (a text diagram)
4. **Route ownership** — every route prefix and its remote
5. **Contracts** — custom-element tag names and properties, event channels and envelope types, manifest format
6. **Folder and repo layout** — where each app and the shared library live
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
4. **Add the design on top of the generated apps:**
   - shared library with its `host`, `remote` and `shared` entry points
   - remote: the `./web-components` exposure, custom-element bootstrap, standalone and hosted routes, remote-side event bus
   - shell: wrapper component, the remote's route prefix with a URL matcher, an error route, shell-side event bus, runtime manifest per environment
   - one working example event each way (shell→remote and remote→shell)
5. **Prove it runs:**
   - build every app
   - serve the remote standalone and check its route renders
   - serve the shell and check the remote renders under its prefix, the example events arrive both ways, and the error route shows when the remote is stopped
   - report what you ran and what you saw; if a check could not run, say so
6. **Self-check with analysis mode:** run Steps 1–10 of `SKILL.md` on the scaffold. The report must match the approved design; fix any difference, or flag it to the user.
7. **Hand over** a short list: how to run each app standalone and hosted, how to add the next remote (copy the remote, add its manifest entry and route prefix), and the open questions from D3.
