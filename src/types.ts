export type ArchitectureEnvironment = "" | "dev" | "staging" | "prod" | "shared";
export type ArchitectureCriticality = "" | "low" | "medium" | "high";
export type ArchitectureStatus = "" | "active" | "deprecated" | "planned";

export type ArchitectureLink = {
  id: string;
  label: string;
  url: string;
};

export type ArchitectureElementMetadata = {
  elementId: string;
  name: string;
  notes: string;
  owner: string;
  environment: ArchitectureEnvironment;
  criticality: ArchitectureCriticality;
  status: ArchitectureStatus;
  links: ArchitectureLink[];
  updatedAt: string;
};

export type ArchitectureSettings = {
  showHoverNotes: boolean;
  showNoteBadges: boolean;
  showMinimap: boolean;
  pinHeader: boolean;
};

export type ArchitectureState = {
  version: 1;
  elements: Record<string, ArchitectureElementMetadata>;
  settings: ArchitectureSettings;
};

export type PersistedDiagram = {
  excalidrawScene: {
    elements: unknown[];
    appState?: Record<string, unknown>;
    files?: Record<string, unknown>;
  };
  architecture: ArchitectureState;
};

export type RawExcalidrawDiagram = {
  type?: string;
  version?: number;
  source?: string;
  elements?: unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
};

export const createEmptyMetadata = (
  elementId: string,
): ArchitectureElementMetadata => ({
  elementId,
  name: "",
  notes: "",
  owner: "",
  environment: "",
  criticality: "",
  status: "",
  links: [],
  updatedAt: new Date().toISOString(),
});

export const defaultArchitectureState: ArchitectureState = {
  version: 1,
  elements: {},
  settings: {
    showHoverNotes: true,
    showNoteBadges: true,
    showMinimap: true,
    pinHeader: false,
  },
};
