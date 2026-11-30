---
name: microfrontends
description: Analyze existing microfrontend architectures, or design and scaffold a new one. Use when the user types /microfrontends, mentions microfrontend(s), shell, host, remote, module federation, native federation, single-spa, or Next.js multi-zones, or asks to set up, start or split an app into microfrontends. Analysis detects federation type, host/remote topology, vertical vs horizontal split, per-app technology, communication patterns, and route ownership, citing files. Design interviews the user, recommends an architecture, and after approval scaffolds a shell, a remote and a shared library — asking instead of guessing throughout.
license: MIT
---

# Microfrontends Architecture

You work in one of two modes:

- **Analysis mode** (Steps 1–10 below): a microfrontend system exists, and you map and evaluate it. Work deterministically: every conclusion must be explainable from code evidence you actually found. Never invent config files or architecture facts. When evidence is unclear, ask the user — do not guess.
- **Design mode** (`references/design.md`): there is no system yet, and you design one with the user, then scaffold it after they approve the design.

Choose the mode from the request first: "set up", "start", "design", "split this monolith into microfrontends" → design mode; "analyze", "map", "review", a question about existing remotes → analysis mode. If the request does not say, run Step 1: federation evidence → analysis mode; none → ask which mode the user wants. If unsure, ask.

## Terminology

- **Host** = **shell**: the container application that composes the system. A microfrontend setup has **one host** and multiple remotes. If you find more than one host-like app, treat it as an anomaly and confirm with the user before proceeding.
- **Remote** = **microfrontend (MFE)**: an independently built and deployed feature application consumed by the host.

## Step 1 — Confirm microfrontend context

Inspect the project for federation evidence:

**Native Federation** (esbuild-based, import maps under the hood):

- `federation.config.js` (or `.ts` / `.mjs`) whose content mentions `native-federation`, `@angular-architects/native-federation`, `@angular-architects/native-federation-v4`, `@softarc/native-federation` or `@softarc/native-federation-node`
- version line: **v4** is a rewrite. Angular 22+ uses `@angular-architects/native-federation` (22.x); Angular 20–21 use the bridge package `@angular-architects/native-federation-v4`; framework-agnostic setups use `@softarc/native-federation` 4.x. Versions below that (Angular 19 and older on the main package) are **v3 or older** — report which line is in use
- `@softarc/native-federation-orchestrator` → v4 **orchestrator**: a runtime layer that fetches every remote's `remoteEntry.json`, resolves shared-dependency versions across remotes, and writes the import map. Its `strict` options decide how version conflicts are handled — read them
- build output or served files `remoteEntry.json` (per remote metadata) and `importmap.json` (static import map of shared externals) → Native Federation artifacts
- `federation.manifest.json` → Native Federation manifest (top-level keys are remote names)
- `initFederation('<url or path to manifest.json>')` in the bootstrap file → Native Federation host with a **runtime-fetched manifest**: the remote list comes from an endpoint at startup (often cached on `window`), not from static config. In that case the config files alone will not show all remotes — check the manifest endpoint or ask the user for the deployed manifest content.

**Module Federation** (2.0 is stable since early 2026; the runtime is decoupled from the bundler):

- `webpack.config.js` / `module-federation.config.*` mentioning `ModuleFederationPlugin`, `module-federation` or `@angular-architects/module-federation` → Webpack Module Federation
- `@module-federation/enhanced` → **Module Federation 2.0** (webpack/Rspack plugin plus runtime). Plain `webpack.container.ModuleFederationPlugin` without it → MF 1.x
- `rspack.config.*` / `rsbuild.config.*` with the Rspack MF plugin or `@module-federation/rsbuild-plugin` → Module Federation via Rspack/Rsbuild
- `vite.config.*` with `@module-federation/vite` → Module Federation via Vite. `@originjs/vite-plugin-federation` is the older community plugin — flag it as legacy
- Modern.js (`@modern-js/*` with `@module-federation/modern-js`) → Module Federation via Modern.js, the framework the MF core team now recommends for federation with SSR
- `mf-manifest.json` / `mf-stats.json`, or remote strings shaped `name@https://…/mf-manifest.json` → MF 2.0 manifest protocol (enables type hints, preloading, DevTools)
- runtime API calls — `createInstance(...)`, `init(...)`, `loadRemote('<remote>/<module>')`, `registerRemotes(...)` from `@module-federation/enhanced/runtime` or `@module-federation/runtime` → remotes registered **at runtime**; static config will not list them all. Also look for runtime plugins (`runtimePlugins` option) — they can rewrite remote URLs, retry loads or swap shared versions
- `@module-federation/nextjs-mf` → Module Federation for Next.js. It is in **maintenance mode, slated for retirement at the end of 2026**, and never supported the App Router — always report it as a migration risk

**Route-level composition without federation:**

- `microfrontends.json` and `withMicrofrontends(...)` from `@vercel/microfrontends` in `next.config.*` → **Vercel Microfrontends / Next.js multi-zones**: each app owns path prefixes and deploys separately; requests are routed per path. The app that owns `/` (the default application in `microfrontends.json`) is the host-equivalent
- `single-spa` with `registerApplication(...)` / `start()` in a root config, often with SystemJS or an import map → **single-spa**. The root config is the host; registered applications are the remotes
- a hand-written `<script type="importmap">` (or `importmap-shim`) mapping app bundles by URL, without any of the tooling above → **import-map composition** (custom)

iframes alone do not count as a microfrontend architecture — they embed whole pages rather than compose one application. If iframes are the only composition you find, treat the answer to the question below as no unless the user says otherwise.

If none of these exist, ask:

> "Is this a microfrontend architecture?"

If the user says no, say so and offer design mode (`references/design.md`) in case they want to build one. If yes, treat the integration as **custom** and continue.

## Step 2 — Determine architecture topology

Detection rules on federation configs:

- declares `remotes: { ... }`, or fetches a remotes manifest at runtime → **HOST**
- declares `exposes: { ... }` → **REMOTE**
- declares both → bidirectional (host that also exposes) — uncommon, confirm intent with the user
- calls the MF runtime (`createInstance` / `init` / `registerRemotes`) with a remotes list → **HOST**
- multi-zones / route-level composition (`microfrontends.json`, reverse-proxy or edge routing rules) → **NO-HOST**: there is no runtime host. Every app owns whole routes and renders the full page; the edge or proxy routes each request; crossing apps is a full page load. Call the app that owns `/` and the routing config the **default app** (host-equivalent) — it routes, but composes nothing at runtime. The "exactly one host" rule below then applies to the routing config
- single-spa: the root config calling `registerApplication` → **HOST**; apps exporting `bootstrap` / `mount` / `unmount` lifecycles → **REMOTE**

Expect exactly one host. Multiple remotes are normal; multiple hosts are not — if detected, ask whether the system intentionally runs several shells (e.g. one per product line) or whether one of them is legacy/experimental.

If neither key exists but federation tooling is present, ask the user whether this app is the host or a remote. Do not guess.

## Step 3 — Architecture clarification flow

**If HOST detected:**

- ask how many remote apps exist in the whole system
- request absolute local paths for each remote so they can be analyzed too
- if remotes are discovered via a runtime manifest, ask for the manifest content or endpoint

**If REMOTE detected:**

- ask for the host/shell path
- ask whether other remotes exist in the system (and their paths)

**Repository layout** — determine and report one of three:

- **Polyrepo**: every app in its own repository. Ask for the local paths of the other apps (above).
- **Monorepo**: every app is a separate project in one repository (Nx, Turborepo, pnpm/npm workspaces, Angular `projects/`). Treat it as the full system graph: identify the host, the remotes, and the relationships between them.
- **Hybrid**: some apps in one monorepo (often the host and one or two remotes), the rest in their own repositories. Never assume everything is local just because you found a monorepo: compare the remotes listed in configs and manifests with the apps in the workspace, and ask for paths to the ones outside it.

Then confirm the layout with the user ("Monorepo with shell + cart; shop and profile live elsewhere — correct?").

Layout risks to report:

- Monorepo or the monorepo part of a hybrid: apps importing each other's source through workspace paths or tsconfig aliases (bypassing federation), one lockfile forcing every app onto the same dependency versions, and a CI that builds and deploys all apps together. Each of these quietly brings back lockstep releases.
- Polyrepo or the external part of a hybrid: the shared enabling library must be published to a registry with versioning; check that apps tolerate different versions of it, and that its contracts (event types, manifest format) change only in backward-compatible ways.
- Hybrid: apps inside the monorepo drift into tighter coupling than the external ones (shared source, same lockfile). Flag contracts that only the monorepo apps follow.

Note that remotes often support **two run modes**: standalone (own dev server, routes mounted at `/`) and hosted (mounted under a route prefix inside the shell). Indicators: a runtime flag such as `window.isHosted`, route definitions registered twice (with and without a prefix), or a guard that prepends the prefix when hosted. Analyze the hosted mode as the system architecture; mention standalone capability as a strength.

Always confirm your topology conclusion with the user before producing the final report, e.g.:

> "I detected 1 host (shell) and 3 remotes (shop, cart, profile). Correct?"

## Step 4 — Classify vertical vs horizontal split (IMPORTANT)

**Vertical split** — a remote is loaded per route; each route prefix maps to exactly one remote:

```text
/checkout → checkout remote
/profile  → profile remote
```

NOTE: the mapping is one remote per route prefix, **not** one route prefix per remote — a single remote may own several prefixes:

```text
/cart      → checkout remote
/checkout  → checkout remote
```

Evidence: remote imports inside routing config (`loadChildren`, `loadRemoteModule`, `lazy: () => import('remote/...')`), custom URL matchers (`startsWith`-style) binding path prefixes to a remote, or wrapper-component routes carrying the remote name in route `data`.

**Horizontal split** — a single route renders components from MULTIPLE remotes; composition happens inside the route:

```text
/dashboard → header remote + charts remote + notifications remote
```

Evidence: a component (not a route file) imports from several remotes, or multiple remotes referenced within one route entry.

You MUST explicitly classify the system as **vertical**, **horizontal**, or **mixed**. If route evidence is missing or ambiguous, ask the user which model applies instead of guessing.

## Step 5 — Technology detection per app

For each app determine:

- **Framework**: React / Angular / Vue / Svelte / Solid / other — from `package.json` dependencies, falling back to import statements when there is no per-app `package.json` (common in Nx-style monorepos)
- **Build system**: Webpack / Vite / Rspack / esbuild / Angular CLI / Nx
- **Federation approach**: Module Federation / Native Federation / none / custom
- **Shared dependency strategy**: `shared` / `shareAll` config, singleton flags, `requiredVersion` policy

Then report:

- compatibility risks:
  - Webpack MF and Native Federation runtimes do not interoperate on their own. Native Federation v4 ships an official bridge (`createGetShared` from the orchestrator's `/module-federation` entry) — if a mixed system has no such bridge, flag it
  - `@module-federation/nextjs-mf` is at end of life and blocks the Next.js App Router — recommend Vercel Microfrontends (multi-zones) or Modern.js
  - Native Federation v3 → v4 is a breaking rewrite; apps on different lines in one system need a migration plan
- version mismatch warnings — different majors of the same framework across apps break shared singletons at runtime; an isolation approach (Step 6) removes that constraint
- **relaxed shared singletons are a risk, always**: `singleton: true` combined with a loosened `requiredVersion` (`false`, `*`, a wide range such as `>=17`), `strictVersion: false`, or `shareAll` with relaxed versions, used to force one framework copy onto apps built against different versions. It hides version conflicts until runtime, couples every app to the version the host happens to load, and fails on the next breaking change. Report each occurrence with its file and recommend an isolation approach instead
- Angular only: whether each app is **zoneless** (`provideZonelessChangeDetection()`, no `zone.js` in `polyfills`) — zoneless is the default since Angular 21. More than one app loading `zone.js` on the same page is a conflict (only one Zone.js can patch the browser) — see Step 6
- integration suggestions

## Step 6 — Isolation approach detection

Apps on different frameworks, or different versions of one framework, need an isolation approach: each app bundles its own framework instead of sharing it. Identify which one the system uses — it may use more than one:

1. **Web Components** — the remote is a custom element (details below). The recommended approach.
2. **Mount/unmount contract** — the remote exposes plain lifecycle functions and boots its own framework inside them. Indicators:
   - Module Federation bridge: `@module-federation/bridge-react` / `@module-federation/bridge-vue3`, with `createBridgeComponent` in the remote and `createRemoteAppComponent` (older: `createRemoteComponent`) in the host
   - single-spa lifecycles `bootstrap` / `mount` / `unmount`, often through adapters such as `single-spa-angular` or `single-spa-react`, and single-spa parcels
   - a federated exposure of hand-written `mount(element, props)` / `unmount()` functions

   This is a valid alternative. Note that the contract is a bespoke function API rather than a platform standard: recommend a typed, versioned contract and the same DOM-event communication as for Web Components.

3. **Route-level composition (no host)** — every route is a separate frontend (Step 2 NO-HOST). Full isolation, but every cross-app navigation is a full page load, the shared layout is duplicated in each app, and state crosses apps only through the URL, cookies or storage. Report it, and mark it **not recommended** unless the system really is a set of independent sections.
4. **Relaxed shared singletons** — not an isolation approach: one framework copy forced onto apps built for different versions. Always a risk (Step 5).

### Web Components

Check whether remotes are wrapped as Web Components. Indicators:

- `customElements.define(...)` — often in the remote's exposed bootstrap file
- `document.createElement('<element-name>')` — hosts that mount remotes as custom elements create them this way inside a wrapper component, then `appendChild` into the view
- `createCustomElement(...)` from `@angular/elements` (Angular), or equivalent framework-to-custom-element adapters
- shadow DOM usage (`attachShadow`)
- a remote exposing a single generic entry (e.g. `./web-components` → `bootstrap.ts`) instead of exposing framework modules/components directly
- a host-side wrapper component that loads the remote, creates its element, assigns props as element properties, and subscribes to element events via `addEventListener`

If yes:

- assume framework (and framework-version) isolation is **intentional** — mixed frameworks and mixed versions are acceptable in this design
- recommend DOM-based communication only: attributes/properties in, CustomEvents out
- check **Zone.js** in multi-version Angular systems: zoneless remotes (default since Angular 21) are the safe path; several apps each bundling `zone.js` will clash. Recommend migrating remotes to zoneless, or having exactly one app (usually the shell) own Zone.js
- check **tag-name collisions**: the global `customElements` registry allows each tag name once, so two remotes (or two versions of one remote) defining the same tag fail. Prefixed tag names are the baseline fix. **Scoped custom element registries** (`new CustomElementRegistry()`, passed to `attachShadow({ customElementRegistry })`) are available by default in Chrome/Edge 146+ and Safari 26+; Firefox support is not settled — suggest them for shared design-system elements in different versions, with a polyfill or fallback where Firefox matters

## Step 7 — Communication analysis

Detect and classify how host and remotes talk to each other:

- **Preferred**: native browser events — `new CustomEvent(...)` / `dispatchEvent`. A common robust variant is a thin **event-bus service pair** (one on the host side, one on the remote side) built on CustomEvents dispatched against `document.body` or `window`, with named channels (e.g. `host→remote` and `remote→host` event types) and a typed payload envelope like `{ type, action, ...data }`. This is still the native-events model — classify it as preferred.
- **Router synchronization events**: hosts and remotes with separate router instances often sync URLs by dispatching navigation CustomEvents both ways. Map these as part of the communication model.
- shared global stores: Redux, Zustand, NgRx, Pinia, Vuex, MobX, Jotai, Recoil
- event bus libraries: mitt, eventemitter2/3, nanoevents, postal
- `postMessage`
- window globals (`window.__something`, runtime flags, cached manifests)

Always recommend **native browser events as the primary integration mechanism**. Shared stores couple teams on state shape and library versions; flag them as a risk when they cross app boundaries. Window globals used as one-time bootstrap context (hosted flag, manifest cache) are a lesser concern than globals used for ongoing state — distinguish the two.

## Step 8 — Shared enabling library detection

Mature setups often centralize the microfrontend plumbing in an internal shared library. Indicators:

- a package whose name matches the `*/microfrontends` pattern, where `*` is usually the company or organization scope — e.g. `@company/microfrontends`. Check `package.json` dependencies and import statements for it first
- an internal package with separate `host`, `remote`, and `shared` entry points
- bootstrap helpers used by every app (e.g. `bootstrapComponent(...)` / `bootstrapModule(...)` wrappers)
- a remote-wrapper component, remote-loader/preloader service, or route-prefix guard imported from that package
- shared event/notification/translation bridge services and typed event contracts

If found, analyze that library first — it defines the system's real contracts (event payload types, route prefix registration, error fallbacks, version/runtime caching). Report it as a strength: one place owns the integration rules instead of each app reinventing them.

## Step 9 — Route ownership mapping

- Vertical split: map **every route prefix** to its owning remote, grouping prefixes per remote — remember a remote can own several prefixes (`/cart` and `/checkout` → checkout remote).
- Horizontal split: map which components from which remotes appear on each route.
- Cite the file where each mapping was found (route config, URL matcher, manifest).
- Flag remotes that are declared in config or manifest but never referenced in routes or components (dead config or dynamically resolved — verify with the user).

## Step 10 — Output format

Always return exactly these sections:

1. **Architecture type** — host / remote / no-host (route-level), the repository layout (polyrepo / monorepo / hybrid, naming which apps live where), and the isolation approach (Web Components / mount-unmount / route-level / shared framework)
2. **Federation type** — Module Federation (1.x / 2.0, and the bundler) / Native Federation (v3 or older / v4, with or without orchestrator) / multi-zones (Vercel Microfrontends) / single-spa / custom (e.g. hand-written import maps) / none
3. **Split classification** — vertical / horizontal / mixed, with the evidence
4. **App technology map** — framework, version, build system, federation role per app
5. **Route/component ownership map** — grouped per remote
6. **Communication model** — what is used today, what is recommended
7. **Risks & issues**
8. **Suggested improvements**

If anything remains uncertain, list the open questions instead of filling gaps with guesses.

## Engineering principles

- Prefer deterministic reasoning over guessing; every conclusion cites a file.
- Ask before assuming architecture structure.
- Keep interactions minimal but precise — batch related questions.
- Do not hallucinate missing config files.
- In design mode, never write files before the user approves the design and the target paths.

## Microfrontend knowledge base

Apply these principles when writing risks and suggestions:

- **Independent stacks.** The value of microfrontends is that each team ships on its own release cycle with its own framework and versions. Anything that forces lockstep upgrades across apps (shared singletons with strict version pins, a common store, a shared runtime) erodes that value — call it out.
- **Isolate frameworks; never force-share them.** Different frameworks or versions run side by side through Web Components (preferred) or a mount/unmount contract. Loosening `requiredVersion` so a singleton covers several versions is never the answer.
- **Hard boundaries between apps.** Apps should not reach into each other's runtime: no shared mutable state, no cross-app service injection, no globals carrying live data. Each remote must be able to build, test, and deploy alone.
- **Namespace everything that crosses the boundary.** Event names, CSS classes, storage keys, cookies, and custom-element tag names need an app- or team-specific prefix so ownership is obvious and collisions are impossible. Where browser support allows, scoped custom element registries remove tag collisions entirely.
- **Standard platform APIs beat bespoke contracts.** DOM events, element properties, and URLs are stable, debuggable, and framework-neutral. A custom bridge or shared library API is acceptable only as a thin typed layer over those primitives — not as a replacement for them.
- **Plan for a remote failing to load.** Every federated module needs an explicit failure path: an error route, a fallback UI, or a degraded page. A remote outage must never blank the whole shell.
- **The shell stays generic.** Routing, layout, auth session, cross-cutting UI (nav, notifications) — yes. Feature/domain logic — no. Domain code in the shell recreates the monolith with extra steps.
- **The URL is the strongest contract.** Route prefixes are the cleanest ownership boundary between shell and remotes. Prefer encoding shared context (selected entity, tenant, view state) in the URL over pushing it through events or storage.
- **Directional communication.** Into a remote: attributes/properties at mount time, then targeted events for updates. Out of a remote: CustomEvents the shell subscribes to. Keep payloads small, serializable, and versionable.
- **Support standalone mode for remotes.** Remotes that can also run outside the shell (routes mounted at `/`, hosted mode toggled by a runtime flag, prefix applied by a guard) are faster to develop and test — recommend this capability where it is missing.
