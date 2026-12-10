# Style parity tool

Compares a screen in the styled prototype with the same screen in the app. For when and why to use it, see "Matching the prototype" in [CLAUDE.md](../../CLAUDE.md).

```bash
npm run dev                    # in one terminal
npm run parity -- <map>        # in another
npm run parity -- <map> --list # print the text of the prototype elements that match listSelector
```

For each width (360, 375 and 440px), the tool:

1. Opens the prototype's `index.html` at a fixed commit. It downloads that commit once into `.cache/`.
2. Runs the map's `prototypeSetup` in the prototype to show the right screen.
3. Opens the map's app page on the dev server.
4. For each pair of elements, compares the computed styles (the list is `PROPS` in `run.mjs`) and the width and height. A size difference of 1px or less is ignored.
5. Saves screenshots of each pair and of the whole region to `out/<map>/`.

It prints a table for each difference, and exits with an error if there is one.

Maps, app pages and `src/parity/` are not committed (see `.gitignore`).

## Map

A map is `maps/<map>.mjs`. Its default export has these fields:

| Field | What it is |
|---|---|
| `appPage` | The app page's path on the dev server, for example `parity-coach.html?screen=log`. |
| `prototypeSetup` | A function that runs in the prototype page. It shows the screen to compare, for example by moving the `active` class to that screen. It can't use variables from the map file. |
| `ready` | `{ prototype, app }`: a selector for each page. The tool waits until it matches before it compares. |
| `region` | `{ prototype, app }`: the area to save as a whole-screen screenshot. |
| `frameWidth` | The prototype's phone width, usually 360. At this width, widths must match, even when a pair allows `width`. |
| `pairs` | The elements to compare. See below. |
| `listSelector` | Required for `--list`, and not used otherwise. A selector for the prototype elements whose text `--list` prints. |
| `prototypeSha` | Optional. A prototype commit to use instead of `PROTOTYPE_SHA` in `run.mjs`. |

Each pair has:

| Field | What it is |
|---|---|
| `name` | Used in the output and the screenshot file names. |
| `prototype` | A selector for the element in the prototype. The first match is used. |
| `app` | A selector for the same element in the app. CSS Module class names are hashed, so use ids, roles, tags, data attributes, or `[class*="_name_"]`. |
| `allow` | Optional. The properties that may differ, such as `"font-family"` or `"height"`. Give a comment with the reason for each one. |
| `widthDiffersAtFrame` | Optional. `true` lets `width` differ at `frameWidth` too. |

Example:

```js
// Prototype Log screen card vs the app's card (src/parity/logCard.tsx).
export default {
  appPage: "parity-log.html",
  prototypeSetup: () => {
    document.querySelectorAll(".screen.active").forEach((el) => el.classList.remove("active"));
    document.getElementById("log-screen").classList.add("active");
  },
  ready: { prototype: "#log-card h2", app: "#log-card h2" },
  region: { prototype: "#log-card", app: "#log-card" },
  listSelector: "#log-card *",
  frameWidth: 360,
  pairs: [
    {
      name: "title",
      prototype: "#log-card .card-title",
      app: "#log-card h2",
      // The prototype names the font directly; the app uses --font-display.
      // The first font is the same.
      allow: ["font-family"],
    },
  ],
};
```

## App page

An app page is two files:

- `parity-<name>.html` at the repo root. It loads the `.tsx` file:

  ```html
  <!doctype html>
  <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>DataGOAT style parity: log card</title>
    </head>
    <body>
      <div id="root"></div>
      <script type="module" src="/src/parity/logCard.tsx"></script>
    </body>
  </html>
  ```

- `src/parity/<name>.tsx`. It imports `../index.css` and renders the real components with fixed data, inside the app's own containers (for example the `App.module.css` and `AppShell.module.css` classes), so the styles they inherit are the same. Components that read a context need a fixed value for it. Wrap the components in a `MemoryRouter` if they render links.

The dev server serves the page with no config change. The production build leaves it out, because only `index.html` is a build input.
