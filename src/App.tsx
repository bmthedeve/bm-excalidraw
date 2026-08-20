import {
  Excalidraw,
  exportToBlob,
  sceneCoordsToViewportCoords,
} from "@excalidraw/excalidraw";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import {
  ArrowUp,
  Check,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileUp,
  Image,
  Map as MapIcon,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  PinOff,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { ChangeEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import appLogoUrl from "../bm-excalidraw logo background removed.png";
import {
  ArchitectureElementMetadata,
  ArchitectureState,
  PersistedDiagram,
  RawExcalidrawDiagram,
  createEmptyMetadata,
  defaultArchitectureState,
} from "./types";

const STORAGE_KEY = "architecture-canvas:v1";
const TOUR_STORAGE_KEY = "bm-excalidraw:product-tour:v1";
const DATABASE_NAME = "architecture-canvas";
const DATABASE_VERSION = 1;
const DIAGRAM_STORE = "diagrams";
const ACTIVE_DIAGRAM_ID = "active";

type SceneState = {
  elements: readonly OrderedExcalidrawElement[];
  appState: AppState | null;
  files: BinaryFiles | null;
};

type HoveredNote = {
  elementId: string;
  x: number;
  y: number;
};

const MINIMAP_WIDTH = 220;
const MINIMAP_HEIGHT = 150;
const MINIMAP_PADDING = 12;

const safeAppStateForExport = (appState: AppState | null) => {
  if (!appState) {
    return {};
  }

  const {
    collaborators,
    selectedElementIds,
    selectedGroupIds,
    resizingElement,
    ...rest
  } = appState;

  void collaborators;
  void selectedElementIds;
  void selectedGroupIds;
  void resizingElement;

  return rest;
};

const hasMetadataContent = (metadata?: ArchitectureElementMetadata) =>
  Boolean(
    metadata &&
      (metadata.name.trim() ||
        metadata.notes.trim() ||
        metadata.owner.trim() ||
        metadata.environment ||
        metadata.criticality ||
        metadata.status ||
        metadata.links.length),
  );

const hasNoteContent = (metadata?: ArchitectureElementMetadata) =>
  Boolean(metadata?.notes.trim());

const triggerDownload = (filename: string, data: Blob | string) => {
  const blob = typeof data === "string" ? new Blob([data], { type: "application/json" }) : data;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

const getElementLabel = (
  element: OrderedExcalidrawElement | undefined,
  metadata: ArchitectureElementMetadata | undefined,
) => {
  if (metadata?.name.trim()) {
    return metadata.name.trim();
  }

  if (element && "text" in element && typeof element.text === "string" && element.text.trim()) {
    return element.text.trim();
  }

  return "Architecture component";
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const highlightText = (text: string, query: string): ReactNode => {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return text;
  }

  const parts = text.split(new RegExp(`(${escapeRegExp(trimmedQuery)})`, "gi"));
  return parts.map((part, index) =>
    part.toLowerCase() === trimmedQuery.toLowerCase() ? (
      <mark key={`${part}-${index}`} className="search-highlight">
        {part}
      </mark>
    ) : (
      part
    ),
  );
};

const getMatchPreview = (
  element: OrderedExcalidrawElement,
  metadata: ArchitectureElementMetadata | undefined,
  query: string,
) => {
  const fields = [
    metadata?.notes,
    metadata?.name,
    metadata?.owner,
    metadata?.status,
    metadata?.environment,
    metadata?.criticality,
    "text" in element && typeof element.text === "string" ? element.text : "",
    ...(metadata?.links.flatMap((link) => [link.label, link.url]) ?? []),
  ].filter((value): value is string => Boolean(value?.trim()));

  const normalizedQuery = query.trim().toLowerCase();
  const match = fields.find((field) => field.toLowerCase().includes(normalizedQuery));
  return match ?? metadata?.owner ?? metadata?.status ?? element.type;
};

const findElementAtPoint = (
  elements: readonly OrderedExcalidrawElement[],
  x: number,
  y: number,
) => {
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element.isDeleted || element.type === "selection") {
      continue;
    }

    const minX = Math.min(element.x, element.x + element.width);
    const maxX = Math.max(element.x, element.x + element.width);
    const minY = Math.min(element.y, element.y + element.height);
    const maxY = Math.max(element.y, element.y + element.height);
    const padding = 8;

    if (
      x >= minX - padding &&
      x <= maxX + padding &&
      y >= minY - padding &&
      y <= maxY + padding
    ) {
      return element;
    }
  }

  return null;
};

const toViewportPoint = (
  element: OrderedExcalidrawElement,
  appState: AppState | null,
) => {
  if (!appState) {
    return { x: element.x + element.width, y: element.y };
  }

  return sceneCoordsToViewportCoords(
    {
      sceneX: element.x + element.width,
      sceneY: element.y,
    },
    {
      zoom: appState.zoom,
      offsetLeft: 0,
      offsetTop: 0,
      scrollX: appState.scrollX,
      scrollY: appState.scrollY,
    },
  );
};

const isPersistedDiagram = (diagram: unknown): diagram is PersistedDiagram =>
  Boolean(
    diagram &&
      typeof diagram === "object" &&
      "excalidrawScene" in diagram &&
      "architecture" in diagram,
  );

const normalizeImportedDiagram = (
  diagram: PersistedDiagram | RawExcalidrawDiagram,
): PersistedDiagram => {
  if (isPersistedDiagram(diagram)) {
    return {
      excalidrawScene: {
        elements: diagram.excalidrawScene?.elements ?? [],
        appState: diagram.excalidrawScene?.appState ?? {},
        files: diagram.excalidrawScene?.files ?? {},
      },
      architecture: {
        ...defaultArchitectureState,
        ...diagram.architecture,
        settings: {
          ...defaultArchitectureState.settings,
          ...diagram.architecture?.settings,
        },
        elements: diagram.architecture?.elements ?? {},
      },
    };
  }

  return {
    excalidrawScene: {
      elements: diagram.elements ?? [],
      appState: diagram.appState ?? {},
      files: diagram.files ?? {},
    },
    architecture: {
      ...defaultArchitectureState,
      settings: {
        ...defaultArchitectureState.settings,
      },
      elements: {},
    },
  };
};

const openDiagramDatabase = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(DIAGRAM_STORE)) {
        database.createObjectStore(DIAGRAM_STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const loadDiagramFromIndexedDb = async () => {
  const database = await openDiagramDatabase();

  return new Promise<PersistedDiagram | null>((resolve, reject) => {
    const transaction = database.transaction(DIAGRAM_STORE, "readonly");
    const store = transaction.objectStore(DIAGRAM_STORE);
    const request = store.get(ACTIVE_DIAGRAM_ID);

    request.onsuccess = () => {
      resolve(request.result ? normalizeImportedDiagram(request.result as PersistedDiagram) : null);
    };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
};

const saveDiagramToIndexedDb = async (diagram: PersistedDiagram) => {
  const database = await openDiagramDatabase();

  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(DIAGRAM_STORE, "readwrite");
    const store = transaction.objectStore(DIAGRAM_STORE);
    const request = store.put(diagram, ACTIVE_DIAGRAM_ID);

    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => reject(transaction.error);
  });
};

const loadDiagramFromLocalStorage = () => {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved ? normalizeImportedDiagram(JSON.parse(saved) as PersistedDiagram) : null;
};

const saveDiagramToLocalStorage = (diagram: PersistedDiagram) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(diagram));
};

const buildPersistedDiagram = (
  scene: SceneState,
  architecture: ArchitectureState,
): PersistedDiagram => ({
  excalidrawScene: {
    elements: [...scene.elements],
    appState: safeAppStateForExport(scene.appState),
    files: scene.files ?? {},
  },
  architecture,
});

const applyDiagramToEditor = (
  diagram: PersistedDiagram,
  setArchitecture: (architecture: ArchitectureState) => void,
  setInitialData: (initialData: ExcalidrawInitialDataState) => void,
  excalidrawApi?: ExcalidrawImperativeAPI | null,
) => {
  setArchitecture(diagram.architecture);
  setInitialData({
    elements: diagram.excalidrawScene.elements as ExcalidrawInitialDataState["elements"],
    appState: diagram.excalidrawScene.appState,
    files: diagram.excalidrawScene.files as BinaryFiles,
  });

  if (!excalidrawApi) {
    return;
  }

  excalidrawApi.updateScene({
    elements: diagram.excalidrawScene.elements as ExcalidrawInitialDataState["elements"],
    appState: diagram.excalidrawScene.appState as unknown as AppState,
    collaborators: new Map(),
  });

  if (diagram.excalidrawScene.files) {
    excalidrawApi.addFiles(
      Object.values(diagram.excalidrawScene.files) as BinaryFiles[keyof BinaryFiles][],
    );
  }
};

const isTextEditingTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
};

function App() {
  const [excalidrawApi, setExcalidrawApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [scene, setScene] = useState<SceneState>({
    elements: [],
    appState: null,
    files: null,
  });
  const [architecture, setArchitecture] = useState<ArchitectureState>(defaultArchitectureState);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [hoveredNote, setHoveredNote] = useState<HoveredNote | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [initialData, setInitialData] = useState<ExcalidrawInitialDataState | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [headerDiscovered, setHeaderDiscovered] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const excalidrawApiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const sceneRef = useRef(scene);
  const architectureRef = useRef(architecture);
  const searchQueryRef = useRef(searchQuery);

  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);

  useEffect(() => {
    architectureRef.current = architecture;
  }, [architecture]);

  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);

  useEffect(() => {
    let isMounted = true;

    const hydrate = async () => {
      try {
        const diagram = (await loadDiagramFromIndexedDb()) ?? loadDiagramFromLocalStorage();
        if (diagram && isMounted) {
          applyDiagramToEditor(diagram, setArchitecture, setInitialData);
        }
      } catch {
        try {
          const diagram = loadDiagramFromLocalStorage();
          if (diagram && isMounted) {
            applyDiagramToEditor(diagram, setArchitecture, setInitialData);
          }
        } catch {
          localStorage.removeItem(STORAGE_KEY);
        }
      } finally {
        if (isMounted) {
          setIsHydrated(true);
        }
      }
    };

    void hydrate();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    try {
      if (!localStorage.getItem(TOUR_STORAGE_KEY)) {
        setTourStep(0);
      }
    } catch {
      // If storage is unavailable, avoid showing the tour on every visit.
    }
  }, [isHydrated]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    if (!scene.elements.length && !Object.keys(architecture.elements).length) {
      return;
    }

    const diagram = buildPersistedDiagram(scene, architecture);
    const saveTimer = window.setTimeout(() => {
      void saveDiagramToIndexedDb(diagram).catch(() => {
        try {
          saveDiagramToLocalStorage(diagram);
        } catch {
          // IndexedDB is the primary persistence path for larger scenes.
        }
      });
    }, 250);

    return () => window.clearTimeout(saveTimer);
  }, [architecture, isHydrated, scene]);

  useEffect(() => {
    const handleShortcuts = (event: KeyboardEvent) => {
      const isSearchFocused = document.activeElement === searchInputRef.current;
      const isEscapeSearchExit =
        event.key === "Escape" &&
        (isSearchFocused || Boolean(searchQueryRef.current)) &&
        (isSearchFocused || !isTextEditingTarget(event.target));
      if (isEscapeSearchExit) {
        event.preventDefault();
        if (searchQueryRef.current) {
          setSearchQuery("");
          return;
        }

        searchInputRef.current?.blur();
        window.requestAnimationFrame(() => {
          canvasWrapRef.current?.focus({ preventScroll: true });
        });
        return;
      }

      const isOpenShortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "o";
      if (isOpenShortcut) {
        event.preventDefault();
        event.stopPropagation();
        importInputRef.current?.click();
        return;
      }

      const isSidebarShortcut = (event.metaKey || event.ctrlKey) && event.key === "\\";
      if (isSidebarShortcut) {
        event.preventDefault();
        event.stopPropagation();
        setSidebarOpen((isOpen) => !isOpen);
        return;
      }

      const isSearchShortcut =
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !isTextEditingTarget(event.target);
      if (isSearchShortcut) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      const isLaserShortcut =
        event.key.toLowerCase() === "k" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTextEditingTarget(event.target);
      if (isLaserShortcut) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.requestAnimationFrame(() => {
          excalidrawApiRef.current?.setActiveTool({ type: "laser" });
        });
      }
    };

    const preventBrowserPinchZoom = (event: WheelEvent) => {
      if (event.ctrlKey && canvasWrapRef.current?.contains(event.target as Node)) {
        event.preventDefault();
      }
    };

    window.addEventListener("keydown", handleShortcuts, { capture: true });
    window.addEventListener("wheel", preventBrowserPinchZoom, { capture: true, passive: false });
    return () => {
      window.removeEventListener("keydown", handleShortcuts, { capture: true });
      window.removeEventListener("wheel", preventBrowserPinchZoom, { capture: true });
    };
  }, []);

  const selectedElement = useMemo(
    () => scene.elements.find((element) => element.id === selectedElementId),
    [scene.elements, selectedElementId],
  );

  const selectedMetadata = selectedElementId
    ? architecture.elements[selectedElementId] ?? createEmptyMetadata(selectedElementId)
    : null;

  const hoveredElement = hoveredNote
    ? scene.elements.find((element) => element.id === hoveredNote.elementId)
    : undefined;
  const hoveredMetadata = hoveredNote ? architecture.elements[hoveredNote.elementId] : undefined;

  const searchableElements = useMemo(
    () =>
      scene.elements
        .map((element) => {
          const metadata = architecture.elements[element.id];
          const visibleText =
            "text" in element && typeof element.text === "string" ? element.text : "";
          return {
            element,
            metadata,
            haystack: [
              visibleText,
              metadata?.name,
              metadata?.notes,
              metadata?.owner,
              metadata?.environment,
              metadata?.criticality,
              metadata?.status,
              ...(metadata?.links.flatMap((link) => [link.label, link.url]) ?? []),
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase(),
          };
        })
        .filter(({ haystack }) => haystack),
    [architecture.elements, scene.elements],
  );

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return [];
    }
    return searchableElements.filter(({ haystack }) => haystack.includes(query));
  }, [searchQuery, searchableElements]);

  const minimapGeometry = useMemo(() => {
    const appState = scene.appState;
    if (!appState) {
      return null;
    }

    const zoom = appState.zoom.value;
    const viewportWidth = appState.width / zoom;
    const viewportHeight = appState.height / zoom;
    const viewportX = -appState.scrollX;
    const viewportY = -appState.scrollY;
    const visibleElements = scene.elements.filter((element) => !element.isDeleted);
    const minElementX = visibleElements.length
      ? Math.min(...visibleElements.map((element) => Math.min(element.x, element.x + element.width)))
      : viewportX;
    const minElementY = visibleElements.length
      ? Math.min(...visibleElements.map((element) => Math.min(element.y, element.y + element.height)))
      : viewportY;
    const maxElementX = visibleElements.length
      ? Math.max(...visibleElements.map((element) => Math.max(element.x, element.x + element.width)))
      : viewportX + viewportWidth;
    const maxElementY = visibleElements.length
      ? Math.max(...visibleElements.map((element) => Math.max(element.y, element.y + element.height)))
      : viewportY + viewportHeight;
    const scenePadding = Math.max(80, Math.min(viewportWidth, viewportHeight) * 0.08);
    const minX = Math.min(minElementX, viewportX) - scenePadding;
    const minY = Math.min(minElementY, viewportY) - scenePadding;
    const maxX = Math.max(maxElementX, viewportX + viewportWidth) + scenePadding;
    const maxY = Math.max(maxElementY, viewportY + viewportHeight) + scenePadding;
    const drawableWidth = MINIMAP_WIDTH - MINIMAP_PADDING * 2;
    const drawableHeight = MINIMAP_HEIGHT - MINIMAP_PADDING * 2;
    const scale = Math.min(drawableWidth / (maxX - minX), drawableHeight / (maxY - minY));
    const offsetX = (MINIMAP_WIDTH - (maxX - minX) * scale) / 2;
    const offsetY = (MINIMAP_HEIGHT - (maxY - minY) * scale) / 2;

    return {
      minX,
      minY,
      scale,
      offsetX,
      offsetY,
      viewportWidth,
      viewportHeight,
      viewportX,
      viewportY,
      visibleElements,
    };
  }, [scene.appState, scene.elements]);

  const updateSettings = (settings: Partial<ArchitectureState["settings"]>) => {
    setArchitecture((current) => ({
      ...current,
      settings: {
        ...current.settings,
        ...settings,
      },
    }));
  };

  const finishTour = () => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "complete");
    } catch {
      // The tour can still be dismissed for this session.
    }
    setTourStep(null);
  };

  const handleExcalidrawApi = useCallback((api: ExcalidrawImperativeAPI) => {
    excalidrawApiRef.current = api;
    setExcalidrawApi((current) => (current === api ? current : api));
  }, []);

  const navigateFromMinimap = useCallback((clientX: number, clientY: number, target: Element) => {
    if (!minimapGeometry || !excalidrawApiRef.current) {
      return;
    }

    const bounds = target.getBoundingClientRect();
    const sceneX = minimapGeometry.minX + (clientX - bounds.left - minimapGeometry.offsetX) / minimapGeometry.scale;
    const sceneY = minimapGeometry.minY + (clientY - bounds.top - minimapGeometry.offsetY) / minimapGeometry.scale;
    excalidrawApiRef.current.updateScene({
      appState: {
        scrollX: -(sceneX - minimapGeometry.viewportWidth / 2),
        scrollY: -(sceneY - minimapGeometry.viewportHeight / 2),
      },
    });
  }, [minimapGeometry]);

  const handleMinimapPointerDown = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    navigateFromMinimap(event.clientX, event.clientY, event.currentTarget);
  }, [navigateFromMinimap]);

  const handleMinimapPointerMove = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      navigateFromMinimap(event.clientX, event.clientY, event.currentTarget);
    }
  }, [navigateFromMinimap]);

  const handleCanvasChange = useCallback(
    (
      elements: readonly OrderedExcalidrawElement[],
      appState: AppState,
      files: BinaryFiles,
    ) => {
      setScene((current) => {
        if (
          current.elements === elements &&
          current.appState === appState &&
          current.files === files
        ) {
          return current;
        }

        return { elements, appState, files };
      });

      const selectedIds = Object.keys(appState.selectedElementIds ?? {});
      const nextSelectedId = selectedIds[selectedIds.length - 1] ?? null;
      setSelectedElementId((current) => (current === nextSelectedId ? current : nextSelectedId));
    },
    [],
  );

  const handlePointerUpdate = useCallback(
    (payload: {
      pointer: { x: number; y: number; tool: "pointer" | "laser" };
      button: "down" | "up";
    }) => {
      const currentScene = sceneRef.current;
      const currentArchitecture = architectureRef.current;
      const hitElement = findElementAtPoint(
        currentScene.elements,
        payload.pointer.x,
        payload.pointer.y,
      );

      if (!currentArchitecture.settings.showHoverNotes || !hitElement) {
        setHoveredNote((current) => (current === null ? current : null));
        return;
      }

      const metadata = currentArchitecture.elements[hitElement.id];
      if (!hasNoteContent(metadata)) {
        setHoveredNote((current) => (current === null ? current : null));
        return;
      }

      const point = currentScene.appState
        ? sceneCoordsToViewportCoords(
            {
              sceneX: payload.pointer.x,
              sceneY: payload.pointer.y,
            },
            {
              zoom: currentScene.appState.zoom,
              offsetLeft: 0,
              offsetTop: 0,
              scrollX: currentScene.appState.scrollX,
              scrollY: currentScene.appState.scrollY,
            },
          )
        : payload.pointer;

      setHoveredNote((current) => {
        const next = {
          elementId: hitElement.id,
          x: point.x,
          y: point.y,
        };

        if (
          current?.elementId === next.elementId &&
          current.x === next.x &&
          current.y === next.y
        ) {
          return current;
        }

        return next;
      });
    },
    [],
  );

  const updateSelectedMetadata = (patch: Partial<ArchitectureElementMetadata>) => {
    if (!selectedElementId) {
      return;
    }

    setArchitecture((current) => {
      const existing = current.elements[selectedElementId] ?? createEmptyMetadata(selectedElementId);
      return {
        ...current,
        elements: {
          ...current.elements,
          [selectedElementId]: {
            ...existing,
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
  };

  const addLink = () => {
    if (!selectedMetadata) {
      return;
    }

    updateSelectedMetadata({
      links: [
        ...selectedMetadata.links,
        { id: crypto.randomUUID(), label: "Link", url: "https://" },
      ],
    });
  };

  const updateLink = (
    linkId: string,
    patch: Partial<ArchitectureElementMetadata["links"][number]>,
  ) => {
    if (!selectedMetadata) {
      return;
    }

    updateSelectedMetadata({
      links: selectedMetadata.links.map((link) =>
        link.id === linkId ? { ...link, ...patch } : link,
      ),
    });
  };

  const removeLink = (linkId: string) => {
    if (!selectedMetadata) {
      return;
    }

    updateSelectedMetadata({
      links: selectedMetadata.links.filter((link) => link.id !== linkId),
    });
  };

  const focusElement = (elementId: string) => {
    const element = scene.elements.find((item) => item.id === elementId);
    if (!element || !excalidrawApi) {
      return;
    }

    excalidrawApi.updateScene({
      appState: {
        ...safeAppStateForExport(scene.appState),
        selectedElementIds: { [elementId]: true },
      },
    });
    excalidrawApi.scrollToContent([element], {
      fitToContent: true,
      animate: true,
    });
    setSelectedElementId(elementId);
    setSidebarOpen(true);
  };

  const exportJson = () => {
    const diagram: PersistedDiagram = {
      excalidrawScene: {
        elements: [...scene.elements],
        appState: safeAppStateForExport(scene.appState),
        files: scene.files ?? {},
      },
      architecture,
    };

    triggerDownload("bm-excalidraw.json", JSON.stringify(diagram, null, 2));
  };

  const exportPng = async () => {
    const blob = await exportToBlob({
      elements: [...scene.elements],
      appState: {
        ...safeAppStateForExport(scene.appState),
        exportBackground: true,
      },
      files: scene.files ?? {},
      mimeType: "image/png",
    });
    triggerDownload("bm-excalidraw.png", blob);
  };

  const importJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !excalidrawApi) {
      return;
    }

    const text = await file.text();
    const diagram = normalizeImportedDiagram(
      JSON.parse(text) as PersistedDiagram | RawExcalidrawDiagram,
    );
    applyDiagramToEditor(diagram, setArchitecture, setInitialData, excalidrawApi);
    await saveDiagramToIndexedDb(diagram).catch(() => saveDiagramToLocalStorage(diagram));
    event.target.value = "";
  };

  return (
    <main className="app-shell">
      <div
        className={[
          "header-shell",
          architecture.settings.pinHeader ? "pinned" : "",
          tourStep !== null && tourStep >= 2 ? "tour-open" : "",
        ].filter(Boolean).join(" ")}
        onMouseEnter={() => {
          if (tourStep === 1) {
            setHeaderDiscovered(true);
          }
        }}
      >
        <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <img src={appLogoUrl} alt="bm-excalidraw" />
          </div>
          <div>
            <h1>bm-excalidraw</h1>
            <p>Sketch systems. Keep the context attached.</p>
          </div>
        </div>

        <div className="toolbar-group search-box">
          <Search size={16} />
          <input
            ref={searchInputRef}
            aria-label="Search notes and metadata"
            placeholder="Search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          {searchQuery ? (
            <button className="icon-button subtle" onClick={() => setSearchQuery("")} title="Clear search">
              <X size={16} />
            </button>
          ) : null}
        </div>

        <div className="toolbar-group">
          <button
            className={architecture.settings.showHoverNotes ? "tool-button active" : "tool-button"}
            onClick={() => updateSettings({ showHoverNotes: !architecture.settings.showHoverNotes })}
            title="Toggle hover notes"
          >
            {architecture.settings.showHoverNotes ? <Eye size={16} /> : <EyeOff size={16} />}
            <span>Hover notes</span>
          </button>
          <button
            className={architecture.settings.showNoteBadges ? "tool-button active" : "tool-button"}
            onClick={() => updateSettings({ showNoteBadges: !architecture.settings.showNoteBadges })}
            title="Toggle note badges"
          >
            <StickyNote size={16} />
            <span>Badges</span>
          </button>
          <button
            className={architecture.settings.showMinimap ? "tool-button active" : "tool-button"}
            onClick={() => updateSettings({ showMinimap: !architecture.settings.showMinimap })}
            title="Toggle minimap"
            aria-pressed={architecture.settings.showMinimap}
          >
            <MapIcon size={16} />
            <span>Minimap</span>
          </button>
        </div>

        <div className="toolbar-group">
          <input
            ref={importInputRef}
            className="hidden-input"
            type="file"
            accept="application/json,.json,.excalidraw"
            onChange={importJson}
          />
          <button className="icon-button" onClick={() => importInputRef.current?.click()} title="Import JSON or Excalidraw file">
            <FileUp size={17} />
          </button>
          <button className="icon-button" onClick={exportJson} title="Export JSON">
            <FileDown size={17} />
          </button>
          <button className="icon-button" onClick={exportPng} title="Export PNG">
            <Image size={17} />
          </button>
        </div>

        <button
          className="icon-button"
          onClick={() => setSidebarOpen((open) => !open)}
          title={sidebarOpen ? "Hide details" : "Show details"}
        >
          {sidebarOpen ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
        </button>
        <button
          className={architecture.settings.pinHeader ? "icon-button header-pin active" : "icon-button header-pin"}
          onClick={() => updateSettings({ pinHeader: !architecture.settings.pinHeader })}
          title={architecture.settings.pinHeader ? "Unpin header" : "Pin header"}
          aria-label={architecture.settings.pinHeader ? "Unpin header" : "Pin header"}
          aria-pressed={architecture.settings.pinHeader}
        >
          {architecture.settings.pinHeader ? <PinOff size={17} /> : <Pin size={17} />}
        </button>
        </header>
      </div>

      <section className="workspace">
        <div ref={canvasWrapRef} className="canvas-wrap" tabIndex={-1}>
          {isHydrated ? (
            <Excalidraw
              excalidrawAPI={handleExcalidrawApi}
              initialData={initialData ?? undefined}
              onChange={handleCanvasChange}
              onPointerUpdate={handlePointerUpdate}
            />
          ) : (
            <div className="canvas-loading">Loading canvas</div>
          )}

          {architecture.settings.showNoteBadges
            ? scene.elements.map((element) => {
                const metadata = architecture.elements[element.id];
                if (!hasMetadataContent(metadata)) {
                  return null;
                }

                return (
                  <button
                    key={element.id}
                    className="note-badge"
                    style={(() => {
                      const point = toViewportPoint(element, scene.appState);
                      return {
                        left: point.x + 8,
                        top: point.y - 12,
                      };
                    })()}
                    onClick={() => focusElement(element.id)}
                    title="Open component notes"
                  >
                    <StickyNote size={14} />
                  </button>
                );
              })
            : null}

          {hoveredNote && hoveredMetadata ? (
            <div
              className="note-popover"
              style={{
                left: hoveredNote.x + 16,
                top: hoveredNote.y + 16,
              }}
            >
              <div className="note-popover-title">
                {highlightText(getElementLabel(hoveredElement, hoveredMetadata), searchQuery)}
              </div>
              <p>{highlightText(hoveredMetadata.notes, searchQuery)}</p>
              <button onClick={() => focusElement(hoveredNote.elementId)}>Edit notes</button>
            </div>
          ) : null}

          {searchQuery ? (
            <div className="search-results">
              <div className="search-results-header">
                <strong>{searchResults.length}</strong>
                <span>{searchResults.length === 1 ? "match" : "matches"}</span>
              </div>
              {searchResults.slice(0, 8).map(({ element, metadata }) => (
                <button key={element.id} onClick={() => focusElement(element.id)}>
                  <span>{highlightText(getElementLabel(element, metadata), searchQuery)}</span>
                  <small>{highlightText(getMatchPreview(element, metadata, searchQuery), searchQuery)}</small>
                </button>
              ))}
            </div>
          ) : null}

          {architecture.settings.showMinimap && minimapGeometry ? (
            <div className="minimap" role="region" aria-label="Canvas minimap">
              <div className="minimap-header">
                <span>Overview</span>
                <button
                  type="button"
                  onClick={() => updateSettings({ showMinimap: false })}
                  title="Hide minimap"
                  aria-label="Hide minimap"
                >
                  <X size={13} />
                </button>
              </div>
              <svg
                viewBox={`0 0 ${MINIMAP_WIDTH} ${MINIMAP_HEIGHT}`}
                onPointerDown={handleMinimapPointerDown}
                onPointerMove={handleMinimapPointerMove}
                aria-label="Drag the viewport to navigate the canvas"
              >
                {minimapGeometry.visibleElements.map((element) => (
                  <rect
                    key={element.id}
                    className="minimap-element"
                    x={minimapGeometry.offsetX + (Math.min(element.x, element.x + element.width) - minimapGeometry.minX) * minimapGeometry.scale}
                    y={minimapGeometry.offsetY + (Math.min(element.y, element.y + element.height) - minimapGeometry.minY) * minimapGeometry.scale}
                    width={Math.max(2, Math.abs(element.width) * minimapGeometry.scale)}
                    height={Math.max(2, Math.abs(element.height) * minimapGeometry.scale)}
                    rx="1.5"
                  />
                ))}
                <rect
                  className="minimap-viewport"
                  x={minimapGeometry.offsetX + (minimapGeometry.viewportX - minimapGeometry.minX) * minimapGeometry.scale}
                  y={minimapGeometry.offsetY + (minimapGeometry.viewportY - minimapGeometry.minY) * minimapGeometry.scale}
                  width={minimapGeometry.viewportWidth * minimapGeometry.scale}
                  height={minimapGeometry.viewportHeight * minimapGeometry.scale}
                  rx="2"
                />
              </svg>
            </div>
          ) : null}
        </div>

        {sidebarOpen ? (
          <aside className="sidebar">
            {selectedElementId && selectedMetadata ? (
              <>
                <div className="sidebar-header">
                  <div>
                    <span className="eyebrow">Selected component</span>
                    <h2>{getElementLabel(selectedElement, selectedMetadata)}</h2>
                  </div>
                  <button className="icon-button subtle" onClick={() => setSidebarOpen(false)} title="Close details">
                    <X size={17} />
                  </button>
                </div>

                <label className="field">
                  <span>Name</span>
                  <input
                    value={selectedMetadata.name}
                    placeholder="API gateway, Orders DB..."
                    onChange={(event) => updateSelectedMetadata({ name: event.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Notes</span>
                  <textarea
                    value={selectedMetadata.notes}
                    placeholder="Purpose, assumptions, risks, handoff details..."
                    onChange={(event) => updateSelectedMetadata({ notes: event.target.value })}
                  />
                  {searchQuery.trim() && selectedMetadata.notes.toLowerCase().includes(searchQuery.trim().toLowerCase()) ? (
                    <div className="note-match-preview">
                      {highlightText(selectedMetadata.notes, searchQuery)}
                    </div>
                  ) : null}
                </label>

                <div className="field-grid">
                  <label className="field">
                    <span>Owner</span>
                    <input
                      value={selectedMetadata.owner}
                      placeholder="Team or person"
                      onChange={(event) => updateSelectedMetadata({ owner: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Environment</span>
                    <select
                      value={selectedMetadata.environment}
                      onChange={(event) =>
                        updateSelectedMetadata({
                          environment: event.target.value as ArchitectureElementMetadata["environment"],
                        })
                      }
                    >
                      <option value="">Unset</option>
                      <option value="dev">Dev</option>
                      <option value="staging">Staging</option>
                      <option value="prod">Prod</option>
                      <option value="shared">Shared</option>
                    </select>
                  </label>
                </div>

                <div className="field-grid">
                  <label className="field">
                    <span>Criticality</span>
                    <select
                      value={selectedMetadata.criticality}
                      onChange={(event) =>
                        updateSelectedMetadata({
                          criticality: event.target.value as ArchitectureElementMetadata["criticality"],
                        })
                      }
                    >
                      <option value="">Unset</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Status</span>
                    <select
                      value={selectedMetadata.status}
                      onChange={(event) =>
                        updateSelectedMetadata({
                          status: event.target.value as ArchitectureElementMetadata["status"],
                        })
                      }
                    >
                      <option value="">Unset</option>
                      <option value="active">Active</option>
                      <option value="deprecated">Deprecated</option>
                      <option value="planned">Planned</option>
                    </select>
                  </label>
                </div>

                <div className="links-section">
                  <div className="section-title">
                    <span>Links</span>
                    <button className="small-button" onClick={addLink}>
                      <Plus size={14} />
                      <span>Add</span>
                    </button>
                  </div>

                  {selectedMetadata.links.length ? (
                    selectedMetadata.links.map((link) => (
                      <div className="link-row" key={link.id}>
                        <input
                          value={link.label}
                          aria-label="Link label"
                          onChange={(event) => updateLink(link.id, { label: event.target.value })}
                        />
                        <input
                          value={link.url}
                          aria-label="Link URL"
                          onChange={(event) => updateLink(link.id, { url: event.target.value })}
                        />
                        <button className="icon-button subtle" onClick={() => removeLink(link.id)} title="Remove link">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="empty-copy">Attach repository, dashboard, runbook, or ADR links.</p>
                  )}
                </div>

                <div className="sidebar-footer">
                  <Download size={15} />
                  <span>Autosaved locally. Export JSON to share with notes.</span>
                </div>
              </>
            ) : (
              <div className="empty-state">
                <StickyNote size={30} />
                <h2>Select a component</h2>
                <p>Attach notes, ownership, status, links, and other architecture context.</p>
              </div>
            )}
          </aside>
        ) : null}
      </section>

      {tourStep !== null ? (
        <div className={tourStep === 0 ? "product-tour-layer intro" : "product-tour-layer"}>
          {tourStep === 1 && !headerDiscovered ? (
            <div className="tour-top-hint" aria-hidden="true">
              <ArrowUp size={18} />
              <span>Move your cursor here</span>
            </div>
          ) : null}

          <section
            className={`tour-card tour-step-${tourStep}`}
            role="dialog"
            aria-modal={tourStep === 0}
            aria-labelledby="tour-title"
          >
            <div className="tour-progress" aria-label={`Tour step ${tourStep + 1} of 4`}>
              {[0, 1, 2, 3].map((step) => (
                <span key={step} className={step <= tourStep ? "active" : ""} />
              ))}
            </div>

            {tourStep === 0 ? (
              <>
                <span className="tour-eyebrow">Welcome to bm-excalidraw</span>
                <h2 id="tour-title">Excalidraw, with architecture context attached</h2>
                <p>
                  Draw with the familiar Excalidraw canvas, then add searchable notes,
                  ownership, environment, status, and useful links to each component.
                </p>
              </>
            ) : null}

            {tourStep === 1 ? (
              <>
                <span className="tour-eyebrow">A cleaner canvas</span>
                <h2 id="tour-title">The header stays out of your way</h2>
                <p>
                  Move your cursor to the very top of the window to reveal search, notes,
                  badges, minimap, import/export, and the header pin.
                </p>
                <div className={headerDiscovered ? "tour-success visible" : "tour-success"}>
                  <Check size={15} /> Header discovered
                </div>
              </>
            ) : null}

            {tourStep === 2 ? (
              <>
                <span className="tour-eyebrow">More than drawing</span>
                <h2 id="tour-title">Keep decisions beside the diagram</h2>
                <p>
                  Select an element and open its details to record notes, owner, environment,
                  criticality, status, and links. Hover notes and badges surface that context
                  without cluttering the drawing.
                </p>
              </>
            ) : null}

            {tourStep === 3 ? (
              <>
                <span className="tour-eyebrow">Navigate large systems</span>
                <h2 id="tour-title">Use the minimap to stay oriented</h2>
                <p>
                  The bottom-right overview shows the whole drawing and your current viewport.
                  Click or drag inside it to jump around. Toggle it from the header whenever you
                  need more room.
                </p>
                <small>This tour is remembered only in this browser—no account is required.</small>
              </>
            ) : null}

            <div className="tour-actions">
              <button className="tour-skip" type="button" onClick={finishTour}>Skip tour</button>
              {tourStep > 0 ? (
                <button className="tour-back" type="button" onClick={() => setTourStep(tourStep - 1)}>
                  Back
                </button>
              ) : null}
              <button
                className="tour-next"
                type="button"
                disabled={tourStep === 1 && !headerDiscovered}
                onClick={() => tourStep === 3 ? finishTour() : setTourStep(tourStep + 1)}
              >
                {tourStep === 3 ? "Start drawing" : "Next"}
                {tourStep === 3 ? <Check size={15} /> : <ChevronRight size={15} />}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

export default App;
