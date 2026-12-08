# bm-excalidraw

**Sketch systems. Keep the context attached.**

bm-excalidraw is a browser-based architecture diagramming application built on
[Excalidraw](https://excalidraw.com/). It keeps Excalidraw's familiar freeform drawing
experience and adds structured, searchable architecture context to individual diagram
components.

Use it to create a system diagram and keep its notes, ownership, environment, status,
criticality, and supporting links beside the drawing instead of in a separate document.

## What makes it different from Excalidraw?

The drawing experience is powered by Excalidraw. bm-excalidraw adds an application layer
designed for software and infrastructure diagrams:

- **Component notes** — attach implementation details, assumptions, risks, or handoff
  information to a selected element.
- **Architecture metadata** — record a component name, owner, environment, criticality,
  lifecycle status, and related links.
- **Hover notes and badges** — reveal context from the canvas without permanently cluttering
  the diagram. Both can be toggled independently.
- **Metadata search** — search visible canvas text as well as names, notes, owners,
  environments, criticality, statuses, and links. Selecting a result navigates to the
  matching component.
- **Interactive minimap** — see the entire drawing and the current viewport in the
  bottom-right corner. Click or drag inside the minimap to navigate large diagrams.
- **Disappearing header** — the application header stays hidden to maximize canvas space.
  Move the pointer to the top edge to reveal it, or use the pin button to keep it visible.
- **First-run product tour** — new visitors receive a short guided introduction, including
  an interactive header-discovery step. The tour can be skipped at any time.
- **Portable diagram files** — import Excalidraw or bm-excalidraw JSON files, export a
  diagram with its attached context, or export the canvas as PNG.

## Component details

Select an element and open the details sidebar to attach:

| Field | Supported values or purpose |
| --- | --- |
| Name | Human-readable component name |
| Notes | Freeform architecture context |
| Owner | Responsible person or team |
| Environment | Dev, staging, production, or shared |
| Criticality | Low, medium, or high |
| Status | Active, deprecated, or planned |
| Links | Repositories, dashboards, runbooks, ADRs, and other references |

Metadata is stored separately from the raw Excalidraw elements and associated by element
ID. Exported bm-excalidraw JSON includes both the Excalidraw scene and this architecture
data.

## Navigation and controls

Move the pointer to the top edge of the application to reveal the header. From there you
can:

- search diagram text and architecture metadata;
- toggle hover notes, note badges, and the minimap;
- import JSON or `.excalidraw` files;
- export the complete diagram as JSON;
- export the visible drawing as PNG;
- open or close the component-details sidebar; and
- pin the header so it remains visible.

The minimap represents every non-deleted canvas element and outlines the current viewport.
Click a location to center the canvas there, or drag through the minimap to pan continuously.

### Keyboard shortcuts

bm-excalidraw preserves Excalidraw's drawing shortcuts and adds or explicitly supports:

| Shortcut | Action |
| --- | --- |
| `/` | Focus metadata search |
| `Esc` | Clear or leave search |
| `K` | Activate the laser pointer |
| `Ctrl/⌘ + O` | Import a diagram |
| `Ctrl/⌘ + \` | Toggle the component-details sidebar |

## Local-first persistence and privacy

No registration or backend service is required.

- Diagram data is autosaved locally using IndexedDB, with local storage as a fallback.
- The product-tour completion flag and UI preferences are stored in the current browser.
- Data does not automatically sync between browsers, devices, profiles, or private browsing
  sessions.
- Clearing site data can remove the autosaved diagram and make the first-run tour appear
  again.
- Export JSON regularly when you need a portable backup or want to share a diagram with
  someone else.

## Run locally

### Requirements

- Node.js 20.19 or newer (or Node.js 22.12+)
- npm

### Setup

```bash
git clone git@github.com:bmthedeve/bm-excalidraw.git
cd bm-excalidraw
npm install
npm run dev
```

Vite prints the local URL when the development server starts. By default, the application
binds to `127.0.0.1`.

### Production build

```bash
npm run build
npm run preview
```

The production bundle is generated in `dist/`. The repository tracks this directory for
its configured GitHub Pages deployment.

## Docker

The multi-stage Dockerfile builds the app with Node.js and serves the production bundle
with Nginx on port 80. No backend or volume is needed; diagrams remain in each visitor's
browser storage. Use HTTPS when deploying to a remote host so browser APIs such as
`crypto.randomUUID()` are available (localhost also works).

```bash
docker build -t bm-excalidraw:local .
docker run --rm -p 8080:80 --name bm-excalidraw bm-excalidraw:local
```

Open <http://localhost:8080>.

### Publish to Docker Hub

In Docker Hub, select **My Hub → Repositories → Create repository**, choose your personal
namespace, name it `bm-excalidraw`, and select **Public** visibility. Suggested description:
`Browser-based architecture diagrams with Excalidraw and structured component metadata.`

With Docker Desktop running and `docker login` completed, replace the username below
with your Docker ID (which may differ from your GitHub username):

```bash
export DOCKERHUB_USER=your-dockerhub-username
docker build -t "$DOCKERHUB_USER/bm-excalidraw:0.1.0" -t "$DOCKERHUB_USER/bm-excalidraw:latest" .
docker push "$DOCKERHUB_USER/bm-excalidraw:0.1.0"
docker push "$DOCKERHUB_USER/bm-excalidraw:latest"
```

The build above targets your machine's architecture. To publish one image supporting both
Intel/AMD Linux servers and Apple Silicon/ARM64, use this instead:

```bash
docker buildx build --platform linux/amd64,linux/arm64 \
  -t "$DOCKERHUB_USER/bm-excalidraw:0.1.0" \
  -t "$DOCKERHUB_USER/bm-excalidraw:latest" --push .
```

Anyone can then run the public image:

```bash
docker run --rm -p 8080:80 YOUR_DOCKERHUB_USERNAME/bm-excalidraw:latest
```

## Technology

- React
- TypeScript
- Vite
- `@excalidraw/excalidraw`
- Lucide icons
- IndexedDB and local storage

## Current scope

bm-excalidraw is intentionally local-first. It does not currently provide authentication,
cloud sync, real-time collaboration, comment threads, or server-side version history.
Excalidraw's standard drawing capabilities remain available underneath the
architecture-focused features described above.
