<p align="center">
  <img src="assets/hero.svg" alt="A browser window as the shell: its own navigation, two remotes plugged in, and a third being slotted into an empty route" width="400">
</p>

<h1 align="center">microfrontends</h1>

<p align="center"><i>One shell. Many remotes. Designed on purpose, mapped from the code.</i></p>

<p align="center">
  An agent skill for microfrontend architectures: it maps an existing system (federation type,
  host and remotes, route ownership, how the apps talk to each other), or designs a new one with
  you and scaffolds it.
</p>

Terminology the skill works with: **host = shell** (the container app; a system has exactly one) and **remote = microfrontend** (independently built and deployed feature apps; a system has many).

## Install

As a Claude Code plugin:

```text
/plugin install microfrontends --marketplace mkolew/microfrontends
```

Or from the [mkolew marketplace](https://github.com/mkolew/ai): `/plugin install microfrontends --marketplace mkolew/ai`.

With the `skills` installer (any agent):

```bash
npx skills@latest add mkolew/microfrontends
```

## Invoke

```text
/microfrontends                      installed as a skill file
/microfrontends:microfrontends       installed as a Claude Code plugin
```

Or just describe the task — the skill triggers on mentions of _microfrontend,
shell, host, remote, module federation, native federation, single-spa, Next.js
multi-zones_, or on a request to set up microfrontends:

```text
map the microfrontend architecture in this repo
which remote owns /checkout?
does our host and this remote agree on shared dependency versions?
set up a new microfrontend architecture for our three teams
split this Angular monolith into microfrontends
```

**Ready-made prompts:** [examples/prompts.md](examples/prompts.md) — copy-paste
prompts for the common cases (host with external remotes, monorepo system
graph, runtime manifest, communication-model-only, migration assessment,
pre-flight before adding a remote, a new architecture from scratch, splitting
a monolith).

## Design mode

When there is no microfrontend system yet, the skill designs one with you and then builds it:

1. **Interview** — teams and what they own, frameworks and versions (and whether teams will upgrade on their own), vertical or horizontal composition, one shell or none, server rendering, repository layout (polyrepo, monorepo or hybrid) and deployment, greenfield or monolith split, shared concerns, the npm scope for internal packages.
2. **Decisions** — federation approach (Native Federation for Angular, Module Federation 2.0 for Rspack/webpack/Vite, Modern.js for federated SSR), how apps on different frameworks or versions run together, zoneless Angular, vertical split by route, standalone and hosted remotes, a runtime remotes manifest, a CustomEvent bus pair with a typed envelope, a shared `@<scope>/microfrontends` library with `host`, `remote` and `shared` entry points, and how that library is distributed for the chosen repository layout.
   - **Web Components** are the default for framework and version isolation (an Angular 21 shell with an Angular 19 or React remote).
   - A **mount/unmount contract** (Module Federation bridge, single-spa) is the alternative when a team already uses one, or wants to avoid custom-element constraints.
   - **Route-level composition** (no host, every route a separate frontend, e.g. Vercel Microfrontends) is suggested only when you want no shell at all, and marked not recommended.
   - **Relaxed shared singletons** (loosened `requiredVersion`) are never recommended.
3. **Design document** — context, decisions with their reasons, system map, route ownership, contracts (tag names or mount functions, events, manifest), repository layout, risks and open questions. Nothing is written until you approve it.
4. **Scaffolding** — the shell, one remote and the shared library, with the official generators and current package versions, into empty folders only. It builds and serves the apps, checks the remote renders standalone and inside the shell, that events flow both ways and that the error route works, then runs analysis mode on the result to confirm it matches the design.

## Analysis workflow

For an existing system, the skill walks the agent through a deterministic, evidence-based workflow:

1. **Confirm microfrontend context** — detects Native Federation (v3 or v4, including the v4 orchestrator, `remoteEntry.json`/`importmap.json` and runtime-fetched manifests via `initFederation('<manifest url>')`), Module Federation 1.x and 2.0 (`@module-federation/enhanced`, `mf-manifest.json`, the runtime API, Webpack/Rspack/Rsbuild/Vite/Modern.js plugins, and the end-of-life `nextjs-mf`), Vercel Microfrontends / Next.js multi-zones (`microfrontends.json`), single-spa, and hand-written import maps. iframes alone do not count. If nothing is found, it asks instead of assuming.
2. **Determine topology** — `remotes:`/runtime manifest/MF runtime registration → host; `exposes:` → remote; the single-spa root config → host; multi-zones or proxy routing → no-host, with a default app that routes but composes nothing at runtime. A system is expected to have exactly one host and multiple remotes — multiple hosts get flagged and confirmed.
3. **Clarification flow** — for a host it asks how many remotes exist and where they live on disk; for a remote it asks for the host path; assumptions are always confirmed with the user. It identifies the repository layout — polyrepo, monorepo, or hybrid (some apps in a monorepo, the rest outside, whose paths it asks for) — and reports the coupling risks of each. Standalone-vs-hosted dual-mode remotes are recognized.
4. **Vertical vs horizontal split** — classifies whether each route prefix is owned by one remote (vertical — a single remote may own several prefixes, e.g. `/cart` and `/checkout` both belonging to the checkout remote), routes compose components from multiple remotes (horizontal), or both (mixed).
5. **Technology map** — framework, build system, federation approach, and shared-dependency strategy per app, with version-mismatch and compatibility warnings (MF ↔ Native Federation bridge, Native Federation v3 → v4, zoneless vs Zone.js in Angular apps). Relaxed shared singletons (loosened `requiredVersion`, `strictVersion: false`) are always reported as a risk.
6. **Isolation approach detection** — Web Components (recommended), a mount/unmount contract (Module Federation bridge, single-spa lifecycles, hand-written `mount`/`unmount`), or route-level composition (reported as not recommended). For Web Components: `customElements.define`, `document.createElement` of remote elements in a host wrapper, `createCustomElement` adapters, shadow DOM, or a single generic `./web-components` exposure mean framework isolation is intentional; the skill then recommends DOM-based communication only, checks for clashing Zone.js copies across Angular versions, and checks custom-element tag collisions (prefixes, or scoped custom element registries where browsers support them).
7. **Communication analysis** — classifies CustomEvents (including event-bus service pairs built on them and router-sync events), shared stores (Redux, NgRx, Zustand, …), event buses, `postMessage`, and window globals. Native browser events are always the primary recommendation.
8. **Shared enabling library detection** — looks for a package named on the `*/microfrontends` pattern (`*` is usually the company scope, e.g. `@company/microfrontends`) and for internal packages with host/remote/shared entry points that own the integration contracts; when found, that library is analyzed first.
9. **Route ownership mapping** — every route prefix mapped to its owning remote, grouped per remote, with the evidence file cited; declared-but-unreferenced remotes are flagged.
10. **Fixed 8-section report** — architecture type, federation type, split classification, technology map, ownership map, communication model, risks, and suggested improvements.

Core rule throughout: **ask instead of guessing** — every conclusion must cite a file.

## Example session

```text
You:   /microfrontends

Agent: Scanning for federation evidence...
       Found webpack.config.js with ModuleFederationPlugin declaring
       remotes: shop, cart — this app looks like a HOST (shell).

       How many remote apps exist in the whole system, and what are
       their absolute local paths?

You:   2 remotes: /Users/me/dev/shop and /Users/me/dev/cart

Agent: Analyzed both remotes. I detected 1 host and 2 remotes, with
       routes /shop → shop and /cart → cart (vertical split). Correct?

You:   yes

Agent: ## 1. Architecture type
       Host (shell) + 2 external remotes
       ## 2. Federation type
       Webpack Module Federation
       ## 3. Split classification
       Vertical — each route is owned by exactly one remote
       (evidence: src/routes.tsx)
       ## 4. App technology map
       - shell: React 18, Webpack 5, MF host
       - shop:  React 18, Webpack 5, MF remote (exposes ./ShopPage)
       - cart:  React 17, Webpack 5, MF remote (exposes ./CartPage)
       ## 5. Route ownership
       /shop → shop, /cart → cart
       ## 6. Communication model
       CustomEvents on window (src/events.ts) — keep as primary mechanism
       ## 7. Risks & issues
       - React 17 vs 18 major mismatch on shared singletons (cart)
       ## 8. Suggested improvements
       - Align React majors before sharing react as a singleton
       - Add error/loading fallbacks for both remotes
```

## Development

```bash
pnpm verify   # manifests, SKILL.md frontmatter, README links
```

## License

[MIT](LICENSE)
