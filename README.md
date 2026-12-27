# CharSheet Forge

A browser-based character sheet editor for Dungeons & Dragons 5e. Fill in an
official-style two-page character sheet in place, track hit points, spell slots
and equipment, and keep every character on your own device — no account and no
backend.

**Live:** <https://charsheet.georgemansbridge.com/>

## Features

- **Edit directly on the sheet** — inputs are positioned over the printed
  artwork of both sheet pages, so what you type is what you print.
- **Character library** — the home page lists every saved character with a
  quick edit/delete action.
- **Local-first storage** — the current sheet and named saves live in
  `localStorage`; nothing is uploaded anywhere.
- **Save, load and manage** — save under the character's name, then reload or
  delete entries from the toolbar.
- **File import/export** — download a gzipped `.json.gz` file and import it
  back later. Plain (non-gzipped) JSON from older versions is still accepted.
- **QR transfer** — export a sheet as one or more QR codes and scan them on
  another device. Modules render at whole-pixel scales that adapt to the
  display, and a zoom control trades data per code for larger, easier-to-scan
  modules.
- **Pan & zoom** — scroll, pinch or use the zoom controls; sheets re-render at
  the new scale so text stays crisp on desktop and mobile.
- **Spell slot tally** — click the printed tick targets to mark expended
  spell slots; the total is tracked alongside them.
- **Backward compatible** — sheets saved before the row lists were
  pre-populated are padded on load, so old saves and exports keep working.

## Tech stack

- [SvelteKit](https://svelte.dev/docs/kit) 2 + [Svelte](https://svelte.dev) 5
- TypeScript
- [Tailwind CSS](https://tailwindcss.com) 4 (with the typography and forms
  plugins)
- [Vite](https://vite.dev) 8
- Cloudflare Workers via
  [`@sveltejs/adapter-cloudflare`](https://svelte.dev/docs/kit/adapter-cloudflare)
  and the [Cloudflare CLI](https://developers.cloudflare.com/cf/)
- [Vitest](https://vitest.dev) (node + Playwright browser projects) and
  [Playwright](https://playwright.dev) for end-to-end tests

## Getting started

Requires **Node.js 22.17+** (SvelteKit 3) and npm.

```sh
npm install
npm run dev
```

The dev server runs at <http://localhost:5173>. Use `npm run dev -- --open` to
open it in a browser automatically.

## Scripts

| Script                | Description                                               |
| --------------------- | --------------------------------------------------------- |
| `npm run dev`         | Start the Vite dev server                                 |
| `npm run build`       | Build the production app                                  |
| `npm run preview`     | Build, then serve locally with `vite preview`             |
| `npm run check`       | Run `svelte-check` type checking                          |
| `npm run check:watch` | Type checking in watch mode                               |
| `npm run lint`        | Check formatting (Prettier) and lint (ESLint)             |
| `npm run format`      | Format the project with Prettier                          |
| `npm test`            | Run unit tests once                                       |
| `npm run test:unit`   | Run unit tests in watch mode                              |
| `npm run test:e2e`    | Run Playwright end-to-end tests                           |
| `npm run gen:wood`    | Regenerate `static/wood.svg`, the procedural wood texture |
| `npm run gen`         | Generate Cloudflare Worker types (`cf workers types`)     |
| `npm run deploy`      | Build and deploy to Cloudflare Workers                    |

Unit tests cover pure logic (sheet IO, QR chunks, spell slots, sheet
normalisation) and the pan/zoom component. The component project runs in a
headless Chromium browser, so install the browser once with:

```sh
npx playwright install chromium
```

End-to-end tests live in `tests/e2e` and start the dev server automatically.

## Project structure

```text
src/
  lib/                  Editor components, sheet model, and logic
    Page1.svelte        Sheet page 1 inputs
    Page2.svelte        Sheet page 2 inputs
    Input.svelte        Positioned field over the sheet artwork
    Menu.svelte         Save/load/import/export toolbar
    PanZoom.svelte      Pan and zoom canvas
    Qr*.svelte          QR export, import and scanner UI
    types.ts            CharacterSheet model, row counts, normalisation
    sheetIO.ts          Gzip JSON import/export
    qrCode.ts           QR chunk protocol and rendering
    spellSlots.ts       Printed spell slot tick geometry and logic
  routes/
    +page.svelte        Character library (home)
    editor/+page.svelte Sheet editor
static/                 Sheet artwork, wood texture, robots.txt
scripts/                Procedural texture generator
tests/                  Vitest unit/browser tests and Playwright e2e tests
```

## Data and privacy

Everything is stored client-side:

- The in-progress sheet is persisted under the `characterSheet` key.
- Named saves are persisted under the `saves` key.
- Exports are gzipped JSON (`.json.gz`); imports accept gzipped or plain JSON.
- QR transfer encodes the same gzipped payload as base64 across multiple
  tagged QR codes.

Clearing your browser's site data removes saved characters, so export anything
you want to keep.

## Deployment

The app is deployed to Cloudflare Workers, with the live build available at
<https://charsheet.georgemansbridge.com/>.

```sh
npm run deploy
```

This builds the app and runs `cf deploy --prebuilt`. Worker settings live in
[`cloudflare.config.ts`](./cloudflare.config.ts) (worker name `charactersheet`,
static assets served from the Cloudflare build output).
