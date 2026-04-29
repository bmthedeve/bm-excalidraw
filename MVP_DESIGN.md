# Architecture Canvas MVP

## Product Shape

Build an Excalidraw-style architecture diagramming app with one major extension: every diagram component can carry editable architecture notes and metadata.

The MVP should feel like a drawing canvas first, not a documentation tool with a canvas attached. Notes should stay lightweight, discoverable, and optional.

## Core User Story

As an architect or engineer, I want to draw a system architecture diagram and attach notes to each component, so that anyone reviewing the diagram can understand ownership, purpose, risks, and implementation details without opening a separate document.

## MVP Scope

### Canvas

- Excalidraw-like freeform canvas.
- Basic shapes: rectangle, diamond, ellipse, arrow, line, text.
- Select, move, resize, delete, duplicate.
- Group and ungroup elements.
- Pan and zoom.
- Undo and redo.
- Save/load diagram state as JSON.

Preferred implementation path: use the official Excalidraw package or fork as the drawing foundation, then add our architecture-specific behavior around element metadata.

### Notes

Each diagram element or group can have an attached note.

Notes MVP behavior:

- Add/edit notes from a right sidebar when an element is selected.
- Show a note preview popover when hovering over an element.
- Global toggle: show/hide hover notes.
- Elements with notes show a small note badge.
- Empty notes do not show hover popovers.
- Notes are saved inside the diagram JSON.

Note content:

- Plain text for MVP.
- Markdown can be added in v2.

### Component Metadata

For MVP, support a small structured metadata set:

- Component name
- Owner
- Environment
- Criticality: low, medium, high
- Status: active, deprecated, planned
- Links

Metadata should be editable in the same right sidebar as notes.

### Search

Search should cover:

- Visible diagram text.
- Component notes.
- Component name.
- Owner.
- Links.

Search results should select/highlight matching components.

### Global Controls

Add a compact top toolbar control area:

- Show/hide note hover popovers.
- Show/hide note badges.
- Search.
- Export JSON.
- Import JSON.

## Non-Goals For MVP

- Real-time collaboration.
- Cloud sync.
- AI-generated architecture review.
- AWS/GCP/Azure import.
- Full Markdown editor.
- PDF export.
- Comment threads.
- Version history.
- Authentication.

These are valuable, but they will slow down the first working version.

## UX Design

### Main Layout

Use a three-zone app layout:

1. Top toolbar: drawing tools, undo/redo, search, notes toggles, import/export.
2. Full canvas: primary workspace.
3. Right sidebar: selected component details.

The right sidebar is hidden or collapsed when nothing is selected.

### Hover Notes

When note hover is enabled:

- Hovering over a component with notes opens a small popover near the cursor or element.
- Popover shows component name and note preview.
- Popover includes an edit button.
- Clicking edit opens/focuses the right sidebar.
- Popover should not block selecting or moving the element.

### Note Badge

Any element with notes gets a small badge near its top-right corner.

Badge behavior:

- Visible only when global note badges are enabled.
- Clicking the badge opens the right sidebar.
- Badge should scale gracefully with zoom.

### Sidebar

Selected component sidebar sections:

- Component name.
- Notes textarea.
- Owner.
- Environment.
- Criticality.
- Status.
- Links.

For multi-select:

- Show count of selected elements.
- Allow adding a shared note only if the selection is grouped.
- Otherwise show "Group elements to attach shared notes."

## Data Model

Store architecture metadata outside the raw Excalidraw element fields and map it by element id.

```ts
type ArchitectureDiagram = {
  excalidrawScene: unknown;
  architecture: {
    version: 1;
    elements: Record<string, ArchitectureElementMetadata>;
    settings: ArchitectureSettings;
  };
};

type ArchitectureElementMetadata = {
  elementId: string;
  name?: string;
  notes?: string;
  owner?: string;
  environment?: "dev" | "staging" | "prod" | "shared" | "";
  criticality?: "low" | "medium" | "high" | "";
  status?: "active" | "deprecated" | "planned" | "";
  links?: ArchitectureLink[];
  updatedAt?: string;
};

type ArchitectureLink = {
  label: string;
  url: string;
};

type ArchitectureSettings = {
  showHoverNotes: boolean;
  showNoteBadges: boolean;
};
```

## Suggested Tech Stack

### Frontend

- React.
- TypeScript.
- Excalidraw package as the drawing engine.
- Local state first.
- LocalStorage autosave for MVP.
- JSON import/export.

### Styling

- Plain CSS modules or Tailwind, depending on project preference.
- Keep UI utilitarian and compact.
- Avoid a marketing-style page. The first screen should be the editor.

## Initial Build Milestones

### Milestone 1: Editor Shell

- Create React app.
- Add Excalidraw canvas.
- Add top toolbar.
- Add right sidebar shell.
- Track selected elements.

### Milestone 2: Notes MVP

- Attach notes to selected element.
- Persist notes in app state.
- Show note badge.
- Show hover popover.
- Add global show/hide hover toggle.

### Milestone 3: Metadata

- Add name, owner, environment, criticality, status, links.
- Persist metadata.
- Display metadata in sidebar.

### Milestone 4: Search And Persistence

- Search notes and metadata.
- Select matching element.
- Export/import full architecture diagram JSON.
- Add localStorage autosave.

## V2 Candidates

- Markdown notes.
- Architecture layers.
- Connection metadata for arrows.
- Review comments.
- Decision log / ADR links.
- Presentation mode.
- Generated architecture docs.
- Cloud import.
- AI architecture review.

## MVP Success Criteria

The MVP is successful if a user can:

- Draw a small architecture diagram.
- Select a component and add notes.
- Hover over that component and see the notes.
- Disable hover notes globally.
- Reopen the app and keep their notes.
- Export and import a diagram with notes preserved.
- Search for text inside hidden notes and jump to the related component.
