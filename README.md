# Rhizomatic Mapping app

A browser-based whiteboard for Rhizomatic Mapping, a visual method for strategic
thinking developed by Dr. Ravid Rovner. Content is placed on an open board and joined
by links, with no root and no hierarchy.

![An example map about shared living, with the legend on the left and the Analysis and Ideation panels on the right](docs/map.png)

Clicking a category, link type, item or marker highlights what belongs to it and
fades the rest. Here, the marker of one example shows the two items it describes:

![The same map with two items highlighted and a small card for the example "Small table"](docs/highlight.png)

**Status: phase 4 of 6, with the product owner's second round of feedback.** Maps are saved in your own browser.

## Run it

You need [Node.js](https://nodejs.org) 22 or later.

```bash
npm install
npm run dev
```

Then open the address it prints, usually http://localhost:5173.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app while you work on it |
| `npm test` | Runs the automated tests |
| `npm run build` | Builds the app into `dist/` for hosting |
| `npm run build:single` | Builds one self-contained HTML file in `dist-single/` |

## What works now

- Infinite canvas with pan, zoom, dot grid and mini-map
- Rectangles, thoughts, and images (upload, paste or drop), with adjustable size and text size
- Cropping images, and text below them
- Bold, italic, underline and strikethrough for an item's text
- Web addresses in an item's text open with a click
- Copying items with Ctrl+D, or Ctrl+C and Ctrl+V, also between maps
- Curved links that find new anchor points when a node moves
- Categories: drag them from the legend onto items, or right-click an item
- Automatic and chosen background colors
- Link types with color, thickness, line style and arrowheads, plus text labels and a thickness per link
- Links that end on other links, for commenting on a connection
- Question marks with notes and a list, and stars
- Filters: click categories, link types or an item to highlight what belongs to it
- Queries: most and least connected, floating islands, peninsulas, and least and most mapped categories
- Analysis panels: examples with images, audio, video, PDFs and web links, and lettered markers
- Panels can be dragged to a new place or out over the map, renamed with a double-click, or hidden with the Panels button
- Ideation panels: numbered markers, live lists of items, and new ideas
- Search by text, category or example, ignoring case and accents
- Multi-select, move, delete, undo and redo
- Automatic saving
- A home screen with the maps in this browser: open, add, duplicate or delete them
- An icon for each map
- A 600-node test map, linked from the home screen

## Phases

1. **Single-user map** (done)
2. **Legend** (done): categories, link types, labels, link-to-link, question marks, stars, search
3. **Views and queries** (done)
4. **Analysis and Ideation panels** (done)
5. Collaboration
6. PDF export

## How the code is organised

| Folder | Contents |
|---|---|
| `src/model` | The map's data (`mapDoc.ts`), saving (`storage.ts`), filters and queries |
| `src/geometry` | Text layout, link routing and view calculations, with no UI |
| `src/ui` | The interface |
| `src/dev` | The generated test map |

Decisions worth knowing before changing things:

- **Each map is a [Yjs](https://yjs.dev) document**, so live sync can be added in
  phase 5 without rebuilding it. Undo covers only the local user's actions.
- **Node size is calculated from content**, plus a size if the user chose one, so
  users can never disagree about it.
- **Earlier panel colors are converted** when a map opens (`EARLIER_PANEL_COLORS`).
- **Colors are stored by name**, so shades can be tuned in `src/model/palette.ts`.
- **Personal state stays out of the document**: view, tool and selection live in
  `src/ui/store.ts`.
- **Uploaded files are stored separately** (images up to 20 MB, other files up to 50 MB), to keep the document small enough to sync.
- **Panning and zooming skip React**, which keeps 600 nodes smooth.
