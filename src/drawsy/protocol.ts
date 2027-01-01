export const MAX_BODY_BYTES = 12 * 1024 * 1024;
export const MAX_CANVAS_ASSET_BYTES = 8 * 1024 * 1024;
export const MAX_DIAGRAM_SOURCE_BYTES = 256 * 1024;
export const MAX_AGENT_GRANT_TTL_MS = 30 * 60 * 1000;
export const CANVAS_REQUEST_TIMEOUT_MS = 60_000;

export type JsonObject = Record<string, unknown>;

export type DrawsySurfaceKind =
  | "canvas"
  | "presentation"
  | "kanban"
  | "jira"
  | "neutral";

export type GenerationMode = "fast" | "draw";

export const parseGenerationMode = (value: unknown): GenerationMode => {
  if (value === undefined || value === "draw") return "draw";
  if (value === "fast") return "fast";
  throw new Error("generationMode must be 'fast' or 'draw'.");
};

export const surfaceSupportsLivePreview = (surfaceKind: DrawsySurfaceKind) =>
  surfaceKind === "canvas" || surfaceKind === "presentation";

export type CanvasSnapshot = {
  canvasId: string;
  canvasName: string;
  elements: unknown[];
  renderContext?: {
    theme: "light" | "dark";
    canvasBackgroundColor: string;
    themePreset?: string;
    renderedCanvasBackgroundColor?: string;
    renderedColors?: JsonObject;
  };
  selection?: { elementIds: string[] };
  activeTool?: string;
  currentStyle?: JsonObject;
  styleSummary?: Array<{ strokeColor: string; backgroundColor: string; count: number }>;
  relationships?: Array<{ arrowId: string; sourceId: string | null; targetId: string | null }>;
  viewport?: { x: number; y: number; width: number; height: number };
  appState?: JsonObject;
  files?: JsonObject;
};

export type CanvasOperations = {
  upsertElements: unknown[];
  deleteElementIds: string[];
  files: CanvasFile[];
  placeBelow?: Record<string, string>;
  existingElementsOnly?: true;
};

export type CanvasLayoutIssue = {
  kind:
    | "overlap"
    | "text_overflow"
    | "unbound_text"
    | "connector_collision"
    | "missing_binding"
    | "broken_binding"
    | "crowded_label"
    | "low_contrast";
  elementIds: string[];
  message: string;
};

export type CanvasControlTool =
  | "selection" | "lasso" | "rectangle" | "ellipse" | "diamond" | "line" | "arrow"
  | "freedraw" | "text" | "eraser" | "hand" | "frame" | "magicframe" | "embeddable"
  | "laser" | "bucketfill" | "table";
export type CanvasControlRequest =
  | { action: "set_viewport"; zoom: number; center?: [number, number] }
  | { action: "set_arrowhead"; end: "start" | "end"; arrowhead: string | null }
  | { action: "erase_area"; elementIds: string[]; points: [number, number][]; size: number }
  | { action: "set_arrow_type"; arrowType: "sharp" | "round" | "elbow" }
  | { action: "erase_objects"; elementIds: string[] }
  | { action: "set_eraser"; mode: "area" | "object"; size?: number }
  | (Omit<Extract<CanvasLibraryRequest, { action: "insert" }>, "action"> & {
      action: "insert_library";
    })
  | { action: "click"; x: number; y: number }
  | { action: "select"; elementIds: string[] }
  | { action: "clear_selection" }
  | { action: "set_tool"; tool: CanvasControlTool; shapeKind?: string }
  | { action: "drag"; tool?: CanvasControlTool; start: [number, number]; end: [number, number] }
  | { action: "draw_freehand"; points: [number, number][] }
  | { action: "gesture"; points: [number, number][]; tool?: CanvasControlTool }
  | { action: "type_text"; x: number; y: number; text: string }
  | { action: "set_style"; target?: "current" | "selection"; elementIds?: string[]; style: CanvasControlStyle };
export type CanvasControlStyle = {
  strokeColor?: string; backgroundColor?: string; fillStyle?: "hachure" | "cross-hatch" | "solid" | "zigzag" | "dots";
  dimensionality?: "2d" | "3d"; strokeWidth?: number; strokeStyle?: "solid" | "dashed" | "dotted";
  roughness?: number; opacity?: number; fontFamily?: number; fontSize?: number; textAlign?: "left" | "center" | "right";
};

export type CanvasConnectorRequest = {
  sourceId: string;
  targetId: string;
  route?: "straight" | "rounded" | "elbow" | "auto";
  waypoints?: [number, number][];
  arrowId?: string;
};

export type CanvasLabelRequest = {
  containerId: string;
  text: string;
  style?: {
    fontSize?: number;
    fontFamily?: number;
    strokeColor?: string;
    textAlign?: "left" | "center" | "right";
    verticalAlign?: "top" | "middle" | "bottom";
  };
};

export type CanvasDiagramCodeRequest = {
  format: "mermaid";
  source: string;
  operationId: string;
  replaceOperationId?: string;
  presentationFrame?:
    | { mode: "existing"; frameId: string }
    | { mode: "new"; width: number; height: number; name?: string };
};

export type CanvasLibraryRequest =
  | {
      action: "search";
      query?: string;
      source?: "public";
      cursor?: string;
      limit?: number;
    }
  | {
      action: "read";
      source: "public";
      packId: string;
      itemId?: string;
      cursor?: string;
      limit?: number;
    }
  | {
      action: "insert";
      source: "public";
      packId: string;
      itemId: string;
      x: number;
      y: number;
      operationId: string;
    };

export const parseCanvasLibraryRequest = (
  value: unknown
): CanvasLibraryRequest => {
  if (!isRecord(value)) throw new Error("Library request must be an object.");
  const boundedString = (key: string, max: number, required = false) => {
    const entry = value[key];
    if (entry === undefined && !required) return undefined;
    if (typeof entry !== "string" || !entry.trim() || entry.length > max)
      throw new Error(`Library ${key} is invalid.`);
    return entry.trim();
  };
  const pagination = () => {
    const cursor = boundedString("cursor", 4_096);
    const limit = value.limit;
    if (
      limit !== undefined &&
      (typeof limit !== "number" ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 50)
    )
      throw new Error("Library limit must be an integer from 1 to 50.");
    return {
      ...(cursor ? { cursor } : {}),
      ...(limit !== undefined ? { limit } : {})
    };
  };
  const source = value.source;
  if (source !== undefined && source !== "public")
    throw new Error("Only the public library catalog is available.");
  if (value.action === "search") {
    const query = boundedString("query", 256);
    return {
      action: "search",
      ...(query ? { query } : {}),
      source: "public",
      ...pagination()
    };
  }
  if (value.action === "read" || value.action === "insert") {
    const packId = boundedString("packId", 256, true)!;
    const itemId = boundedString("itemId", 256, value.action === "insert");
    if (value.action === "read") {
      return {
        action: "read",
        source: "public",
        packId,
        ...(itemId ? { itemId } : {}),
        ...pagination()
      };
    }
    const { x, y } = value;
    if (
      typeof x !== "number" ||
      !Number.isFinite(x) ||
      Math.abs(x) > 1_000_000 ||
      typeof y !== "number" ||
      !Number.isFinite(y) ||
      Math.abs(y) > 1_000_000
    )
      throw new Error("Library insertion coordinates are invalid.");
    const validOperationId = boundedString("operationId", 128, true)!;
    return {
      action: "insert",
      source: "public",
      packId,
      itemId: itemId!,
      x,
      y,
      operationId: validOperationId
    };
  }
  throw new Error("Library action is invalid.");
};

export type CanvasDiagramCodeResult = {
  outputKind: "editable-vector" | "image-fallback";
  diagramType: string;
  elementCount: number;
  elementIds: string[];
  bounds: CanvasContextBounds;
};

export type CanvasLayoutReport = {
  canvasId: string;
  elementCount: number;
  issues: CanvasLayoutIssue[];
};

export type CanvasFile = {
  id: string;
  mimeType: "image/png" | "image/jpeg" | "image/gif" | "image/webp";
  dataURL: string;
  created: number;
};

export type CanvasImageRequest = {
  sourcePath: string;
  x: number;
  y: number;
  maxWidth: number;
  maxHeight?: number;
  elementId?: string;
  frameId?: string | null;
};

export type CanvasContextBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CanvasContextRequest = {
  elementIds?: string[];
  bounds?: CanvasContextBounds;
  includeSourceImages: boolean;
  maxDimension: number;
};

export type CanvasContextReference = {
  id: string;
  elementIds: string[];
  bounds: CanvasContextBounds;
};

export type AgentContextCapture = CanvasContextReference & {
  previewPath: string;
  sourceImages: Array<{ id: string; path: string }>;
};

export type CanvasImageReplacement = {
  targetElementId: string;
  file: CanvasFile;
  naturalWidth: number;
  naturalHeight: number;
};

export type LivePreviewRequest = {
  previewId?: string;
  url: string;
  title?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
};

export type AgentMetadata = {
  model: string;
  modelDisplayName?: string;
  modelProvider: string;
  reasoningEffort: string | null;
  serviceTier: string | null;
};

export type AgentAccessMode = "workspace" | "readOnly";

export type AgentEngine = "codex" | "opencode" | "pi" | "omp" | "deepseek" | "antigravity" | "claude";

export type AgentModelOption = {
  id: string;
  model: string;
  providerId?: string;
  displayName: string;
  description: string;
  efforts: Array<{ id: string; description: string }>;
  defaultEffort: string;
  isDefault: boolean;
};

export type AgentApiKeyProviderOption = {
  id: string;
  name: string;
  label: string;
  fields: Array<{
    key: string;
    label: string;
    placeholder?: string;
    type: "text" | "select";
    options?: Array<{ label: string; value: string; hint?: string }>;
    when?: { key: string; op: "eq" | "neq"; value: string };
  }>;
};

export type AgentSkillOption = {
  name: string;
  displayName: string;
  description: string;
  path: string;
  iconUrl?: string;
  brandColor?: string;
};

/** Something the harness itself offers under a name, such as its own skills and slash commands. It runs when a message starts with it. */
export type AgentCommandOption = {
  name: string;
  description: string;
  /** What the harness expects after the name, in its own words. */
  hint?: string;
};

/** One of the harness's own session settings, such as its mode or agent. */
export type AgentOption = {
  id: string;
  name: string;
  description: string;
  value: string;
  choices: Array<{ value: string; name: string; description: string }>;
};

export type AgentPluginOption = {
  id: string;
  name: string;
  description: string;
  capabilities: string[];
  path: string;
  iconUrl?: string;
  brandColor?: string;
};

export type AgentRecoveryDiagnostic = {
  title?: string;
  message: string;
  links?: Array<{ label: string; url: string }>;
};

export type AgentMcpOption = {
  name: string;
  toolCount?: number;
  authStatus: string;
};

export type AgentControls = {
  accessMode?: AgentAccessMode;
  internetEnabled?: boolean;
  internetControl?: { canDisable: boolean; reason?: string };
  models: AgentModelOption[];
  skills: AgentSkillOption[];
  plugins: AgentPluginOption[];
  commands?: AgentCommandOption[];
  options?: AgentOption[];
  mcpServers: AgentMcpOption[];
  apiKeyProviders: AgentApiKeyProviderOption[];
};

export type AgentSettingsPatch = {
  model?: string;
  effort?: string;
  accessMode?: AgentAccessMode;
  internetEnabled?: boolean;
  modelProvider?: string;
  option?: { id: string; value: string };
};

export type AgentPromptTag = {
  name: string;
  path: string;
};

export type AgentTurnTags = {
  skills: AgentPromptTag[];
  plugins: AgentPromptTag[];
  /** Runs this command of the harness. The message then holds only what follows its name. */
  command?: string;
  /** Full paths of the files and folders the message names with @. */
  files?: string[];
};

export type ConnectorCapability =
  | "mail"
  | "calendar"
  | "drive"
  | "notion"
  | "slack"
  | "github"
  | "read-ai"
  | "fireflies"
  | "aws";

export type AgentConnectorSource = {
  connectionId: string;
  capability: ConnectorCapability;
  label: string;
  accountLabel: string;
};

export type AgentConnectorGrant = {
  connectionId: string;
  grant: string;
  expiresAt: number;
};

export type AgentConnectorTurn = {
  turnId: string;
  sources: AgentConnectorSource[];
  grants: AgentConnectorGrant[];
};

export type AiResourceId = "kanban" | "jira";

export type AgentResourceTurn = {
  turnId: string;
  resources: AiResourceId[];
  grant: string;
  expiresAt: number;
};

export type AgentUsage = {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cachedInputTokens?: number;
  reasoningTokens?: number;
  cacheWriteTokens?: number;
  costUsd?: number;
};

export type DrawsyAgentQuestion = {
  id: string;
  header?: string;
  question: string;
  detail?: string;
  options?: Array<{ label: string; description?: string }>;
  multiSelect?: boolean;
  allowCustom?: boolean;
  secret?: boolean;
  multiline?: boolean;
  defaultValue?: string;
  placeholder?: string;
  allowEmpty?: boolean;
};

export type DrawsyQuestionRequest = {
  turnId: string;
  requestId: string;
  questions: DrawsyAgentQuestion[];
};

export type DrawsySubagent = {
  id: string;
  label?: string;
  task?: string;
  status: "running" | "completed" | "failed" | "interrupted" | "unknown";
  detail?: string;
  activity?: string;
  output?: string;
  model?: string;
  modelProvider?: string;
  reasoningEffort?: string;
};

export type BridgeEvent =
  | { type: "subagent.updated"; data: DrawsySubagent }
  | { type: "question.request"; data: DrawsyQuestionRequest }
  | { type: "question.resolved"; data: { turnId: string; requestId: string } }
  | {
      type: "usage.recorded";
      data: {
        usageId: string;
        usage: AgentUsage;
        model?: string;
        modelProvider?: string;
      };
    }
  | {
      type: "session.ready";
      data: { folderName: string | null; agent: AgentMetadata; questions?: DrawsyQuestionRequest[]; subagents?: DrawsySubagent[]; turnStatus?: { turnId: string; status: string; error?: string } };
    }
  | { type: "session.closed"; data: { reason: "idle" } }
  | { type: "diagram.source"; data: { itemId: string; operationId?: string; source: string; status: "streaming" | "submitted" } }
  | { type: "assistant.delta"; data: { delta: string; itemId: string } }
  | {
      type: "assistant.final";
      data: {
        text: string;
        itemId: string;
        recovery?: AgentRecoveryDiagnostic;
      };
    }
  | {
      type: "turn.status";
      data: {
        status: string;
        error?: string;
        recovery?: AgentRecoveryDiagnostic;
      };
    }
  | {
      type: "tool.status";
      data: {
        itemId: string;
        tool: string;
        status: "inProgress" | "completed" | "failed" | "warning";
        message?: string;
        error?: string;
        recovery?: AgentRecoveryDiagnostic;
      };
    }
  | {
      type: "canvas.request";
      data: {
        requestId: string;
        action:
          | "read"
          | "capabilities"
          | "connector"
          | "label"
          | "diagram"
          | "apply"
          | "inspect"
          | "capture"
          | "replaceImage"
          | "preview"
          | "library"
          | "control";
        canvasId: string;
        operations?: CanvasOperations;
        connectorRequest?: CanvasConnectorRequest;
        labelRequest?: CanvasLabelRequest;
        diagramRequest?: CanvasDiagramCodeRequest;
        contextRequest?: CanvasContextRequest;
        imageReplacement?: CanvasImageReplacement;
        previewRequest?: LivePreviewRequest;
        libraryRequest?: CanvasLibraryRequest;
        controlRequest?: CanvasControlRequest;
      };
    }
  | {
      type: "error";
      data: {
        message: string;
        code: string;
        recovery?: AgentRecoveryDiagnostic;
      };
    };

export const isRecord = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const parseDrawsyTabId = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }
  if (
    typeof value !== "string" ||
    value.length < 16 ||
    value.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    throw new Error("drawsyTabId is invalid.");
  }
  return value;
};

export const parseDrawsyTabUrl = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string" || value.length > 2_048) {
    throw new Error("drawsyTabUrl is invalid.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("drawsyTabUrl is invalid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("drawsyTabUrl is invalid.");
  }
  return url.href;
};

const renderedElementType = (element: JsonObject) => {
  const type = typeof element.type === "string" ? element.type : "unknown";
  const rounded = isRecord(element.roundness);

  if (type === "ellipse") {
    if (element.dimensionality === "3d") {
      return "cylinder";
    }
    const width =
      typeof element.width === "number" ? Math.abs(element.width) : 0;
    const height =
      typeof element.height === "number" ? Math.abs(element.height) : 0;
    return width > 0 &&
      height > 0 &&
      Math.abs(width - height) / Math.max(width, height) <= 0.05
      ? "circle"
      : "ellipse";
  }
  if (type === "diamond") {
    return rounded ? "rounded diamond" : "diamond";
  }
  if (type === "rectangle") {
    if (typeof element.shapeKind === "string" && element.shapeKind.trim()) {
      return element.shapeKind;
    }
    return rounded ? "rounded rectangle" : "rectangle";
  }
  return type;
};

export const addCanvasRenderSemantics = (value: unknown): unknown => {
  if (!isRecord(value) || !Array.isArray(value.elements)) {
    return value;
  }
  const renderContext = isRecord(value.renderContext)
    ? value.renderContext
    : {};
  const visibleElements = value.elements.filter(
    (element): element is JsonObject =>
      isRecord(element) &&
      element.isDeleted !== true &&
      typeof element.id === "string"
  );
  const appState = isRecord(value.appState) ? value.appState : {};
  const selection = isRecord(value.selection) && Array.isArray(value.selection.elementIds)
    ? value.selection.elementIds.filter((id): id is string => typeof id === "string")
    : isRecord(appState.selectedElementIds)
    ? Object.entries(appState.selectedElementIds)
        .filter(([, selected]) => selected === true)
        .map(([id]) => id)
    : [];
  const countColors = (key: "strokeColor" | "backgroundColor") => {
    const counts = new Map<string, number>();
    for (const element of visibleElements) {
      const color = element[key];
      if (typeof color === "string") {
        counts.set(color, (counts.get(color) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([color, count]) => ({ color, count }));
  };
  return {
    ...value,
    renderSemantics: {
      canvas: {
        theme:
          renderContext.theme === "dark" || renderContext.theme === "light"
            ? renderContext.theme
            : "unknown",
        backgroundColor:
          typeof renderContext.renderedCanvasBackgroundColor === "string"
            ? renderContext.renderedCanvasBackgroundColor
            : typeof renderContext.canvasBackgroundColor === "string"
              ? renderContext.canvasBackgroundColor
              : "unknown",
        themePreset:
          typeof renderContext.themePreset === "string"
            ? renderContext.themePreset
            : "unknown",
      },
      selection,
      styles: Array.isArray(value.styleSummary)
        ? { rendered: value.styleSummary }
        : {
            storedStrokeColors: countColors("strokeColor"),
            storedBackgroundColors: countColors("backgroundColor")
          },
      relationships: Array.isArray(value.relationships) ? value.relationships : visibleElements.flatMap((element) =>
        element.type === "arrow"
          ? [{
              arrowId: element.id,
              sourceId: isRecord(element.startBinding)
                ? element.startBinding.elementId ?? null
                : null,
              targetId: isRecord(element.endBinding)
                ? element.endBinding.elementId ?? null
                : null,
            }]
          : []
      ),
      elements: visibleElements.map((element) => ({
        id: element.id,
        renderedType: renderedElementType(element),
      })),
    },
  };
};

const CONNECTOR_CAPABILITIES = new Set<ConnectorCapability>([
  "mail",
  "calendar",
  "drive",
  "notion",
  "slack",
  "github",
  "read-ai",
  "fireflies",
  "aws",
]);

export const isConnectorCapability = (
  value: unknown
): value is ConnectorCapability =>
  typeof value === "string" &&
  CONNECTOR_CAPABILITIES.has(value as ConnectorCapability);

const boundedConnectorString = (
  value: unknown,
  label: string,
  maxLength: number
) => {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > maxLength ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new Error(`${label} is invalid.`);
  }
  return value.trim();
};

export const parseAgentConnectorTurn = (
  value: unknown
): AgentConnectorTurn | null => {
  if (value === undefined) return null;
  if (!isRecord(value)) {
    throw new Error("connectors must be an object.");
  }
  const allowedKeys = new Set(["turnId", "sources", "grants"]);
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw new Error("connectors contains an unknown field.");
  }
  const turnId = boundedConnectorString(value.turnId, "turnId", 256);
  if (
    !Array.isArray(value.sources) ||
    value.sources.length < 1 ||
    value.sources.length > 12
  ) {
    throw new Error("connectors.sources must contain 1 to 12 sources.");
  }
  const sources = value.sources.map((source): AgentConnectorSource => {
    if (
      !isRecord(source) ||
      Object.keys(source).some(
        (key) =>
          !["connectionId", "capability", "label", "accountLabel"].includes(key)
      ) ||
      !isConnectorCapability(source.capability)
    ) {
      throw new Error("A connected source is invalid.");
    }
    return {
      connectionId: boundedConnectorString(
        source.connectionId,
        "source connectionId",
        256
      ),
      capability: source.capability,
      label: boundedConnectorString(source.label, "source label", 64),
      accountLabel: boundedConnectorString(
        source.accountLabel,
        "source accountLabel",
        256
      ),
    };
  });
  if (
    new Set(
      sources.map((source) => `${source.connectionId}:${source.capability}`)
    ).size !== sources.length
  ) {
    throw new Error("Connected sources must be unique.");
  }
  if (
    !Array.isArray(value.grants) ||
    value.grants.length < 1 ||
    value.grants.length > 6
  ) {
    throw new Error("connectors.grants must contain 1 to 6 grants.");
  }
  const grants = value.grants.map((grant): AgentConnectorGrant => {
    if (
      !isRecord(grant) ||
      Object.keys(grant).some(
        (key) => !["connectionId", "grant", "expiresAt"].includes(key)
      ) ||
      typeof grant.expiresAt !== "number" ||
      !Number.isInteger(grant.expiresAt) ||
      grant.expiresAt <= Date.now() ||
      grant.expiresAt > Date.now() + MAX_AGENT_GRANT_TTL_MS
    ) {
      throw new Error("A connector grant is invalid or expired.");
    }
    return {
      connectionId: boundedConnectorString(
        grant.connectionId,
        "grant connectionId",
        256
      ),
      grant: boundedConnectorString(grant.grant, "connector grant", 8_192),
      expiresAt: grant.expiresAt,
    };
  });
  if (
    new Set(grants.map((grant) => grant.connectionId)).size !== grants.length
  ) {
    throw new Error("Connector grants must be unique per connection.");
  }
  const grantedConnections = new Set(grants.map((grant) => grant.connectionId));
  if (sources.some((source) => !grantedConnections.has(source.connectionId))) {
    throw new Error("Every connected source requires a matching grant.");
  }
  return { turnId, sources, grants };
};

const AI_RESOURCES = new Set<AiResourceId>(["kanban", "jira"]);

export const parseAgentResourceTurn = (
  value: unknown
): AgentResourceTurn | null => {
  if (value === undefined) return null;
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (key) => !["turnId", "resources", "grant", "expiresAt"].includes(key)
    ) ||
    !Array.isArray(value.resources) ||
    value.resources.length < 1 ||
    value.resources.length > AI_RESOURCES.size ||
    value.resources.some(
      (resource) =>
        typeof resource !== "string" ||
        !AI_RESOURCES.has(resource as AiResourceId)
    ) ||
    new Set(value.resources).size !== value.resources.length ||
    typeof value.expiresAt !== "number" ||
    !Number.isInteger(value.expiresAt) ||
    value.expiresAt <= Date.now() ||
    value.expiresAt > Date.now() + MAX_AGENT_GRANT_TTL_MS
  ) {
    throw new Error("A Drawsy resource grant is invalid or expired.");
  }
  return {
    turnId: boundedConnectorString(value.turnId, "resource turnId", 256),
    resources: value.resources as AiResourceId[],
    grant: boundedConnectorString(value.grant, "resource grant", 8_192),
    expiresAt: value.expiresAt,
  };
};

export const parseCanvasImageRequest = (value: unknown): CanvasImageRequest => {
  if (!isRecord(value)) {
    throw new Error("Canvas image request must be an object.");
  }
  const finiteWithin = (candidate: unknown, min: number, max: number) =>
    typeof candidate === "number" &&
    Number.isFinite(candidate) &&
    candidate >= min &&
    candidate <= max;
  if (typeof value.sourcePath !== "string" || !value.sourcePath.trim()) {
    throw new Error("sourcePath must be a non-empty string.");
  }
  if (
    !finiteWithin(value.x, -1_000_000, 1_000_000) ||
    !finiteWithin(value.y, -1_000_000, 1_000_000) ||
    !finiteWithin(value.maxWidth, Number.EPSILON, 100_000) ||
    (value.maxHeight !== undefined &&
      !finiteWithin(value.maxHeight, Number.EPSILON, 100_000)) ||
    (value.elementId !== undefined &&
      (typeof value.elementId !== "string" ||
        !value.elementId.trim() ||
        value.elementId.length > 128)) ||
    (value.frameId !== undefined &&
      value.frameId !== null &&
      (typeof value.frameId !== "string" ||
        !value.frameId.trim() ||
        value.frameId.length > 128))
  ) {
    throw new Error("Canvas image placement is invalid.");
  }
  return {
    sourcePath: value.sourcePath.trim(),
    x: value.x as number,
    y: value.y as number,
    maxWidth: value.maxWidth as number,
    ...(value.maxHeight === undefined
      ? {}
      : { maxHeight: value.maxHeight as number }),
    ...(value.elementId === undefined
      ? {}
      : { elementId: (value.elementId as string).trim() }),
    ...(value.frameId === undefined
      ? {}
      : {
          frameId:
            value.frameId === null ? null : (value.frameId as string).trim(),
        }),
  };
};

const finiteWithin = (candidate: unknown, min: number, max: number) =>
  typeof candidate === "number" &&
  Number.isFinite(candidate) &&
  candidate >= min &&
  candidate <= max;

export const parseLivePreviewRequest = (value: unknown): LivePreviewRequest => {
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (key) =>
        !["previewId", "url", "title", "x", "y", "width", "height"].includes(
          key
        )
    ) ||
    typeof value.url !== "string" ||
    !value.url.trim() ||
    value.url.length > 2_048
  ) {
    throw new Error("Live preview request is invalid.");
  }

  let url: URL;
  try {
    url = new URL(value.url.trim());
  } catch {
    throw new Error("Live preview URL is invalid.");
  }
  if (url.hostname === "0.0.0.0") url.hostname = "127.0.0.1";
  if (url.hostname === "[::]") url.hostname = "[::1]";
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password
  ) {
    throw new Error("Live previews must use a local loopback URL.");
  }
  url.hash = "";

  const optionalString = (candidate: unknown, maxLength: number) =>
    candidate === undefined ||
    (typeof candidate === "string" &&
      !!candidate.trim() &&
      candidate.length <= maxLength &&
      !/[\u0000-\u001f\u007f]/.test(candidate));
  if (
    !optionalString(value.previewId, 128) ||
    !optionalString(value.title, 120) ||
    (value.x !== undefined && !finiteWithin(value.x, -1_000_000, 1_000_000)) ||
    (value.y !== undefined && !finiteWithin(value.y, -1_000_000, 1_000_000)) ||
    (value.width !== undefined && !finiteWithin(value.width, 360, 4_000)) ||
    (value.height !== undefined && !finiteWithin(value.height, 260, 4_000))
  ) {
    throw new Error("Live preview placement is invalid.");
  }

  return {
    url: url.toString(),
    ...(value.previewId === undefined
      ? {}
      : { previewId: (value.previewId as string).trim() }),
    ...(value.title === undefined
      ? {}
      : { title: (value.title as string).trim() }),
    ...(value.x === undefined ? {} : { x: value.x as number }),
    ...(value.y === undefined ? {} : { y: value.y as number }),
    ...(value.width === undefined ? {} : { width: value.width as number }),
    ...(value.height === undefined ? {} : { height: value.height as number }),
  };
};

const parseContextBounds = (value: unknown): CanvasContextBounds => {
  if (
    !isRecord(value) ||
    !finiteWithin(value.x, -1_000_000, 1_000_000) ||
    !finiteWithin(value.y, -1_000_000, 1_000_000) ||
    !finiteWithin(value.width, Number.EPSILON, 2_000_000) ||
    !finiteWithin(value.height, Number.EPSILON, 2_000_000)
  ) {
    throw new Error("Canvas context bounds are invalid.");
  }
  return {
    x: value.x as number,
    y: value.y as number,
    width: value.width as number,
    height: value.height as number,
  };
};

const parseElementIds = (value: unknown) => {
  if (
    !Array.isArray(value) ||
    value.length > 250 ||
    value.some((id) => typeof id !== "string" || !id.trim() || id.length > 128)
  ) {
    throw new Error("Canvas context elementIds are invalid.");
  }
  return [...new Set(value.map((id) => (id as string).trim()))];
};

const canvasElementId = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 128;

export const parseCanvasConnectorRequest = (
  value: unknown
): CanvasConnectorRequest => {
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (key) => !["sourceId", "targetId", "route", "waypoints", "arrowId"].includes(key)
    ) ||
    !canvasElementId(value.sourceId) ||
    !canvasElementId(value.targetId) ||
    value.sourceId === value.targetId ||
    (value.arrowId !== undefined && !canvasElementId(value.arrowId)) ||
    (value.route !== undefined &&
      !["straight", "rounded", "elbow", "auto"].includes(value.route as string)) ||
    (value.waypoints !== undefined &&
      (!Array.isArray(value.waypoints) ||
        value.waypoints.length > 16 ||
        value.waypoints.some(
          (point) =>
            !Array.isArray(point) ||
            point.length !== 2 ||
            !point.every((coordinate) => finiteWithin(coordinate, -1_000_000, 1_000_000))
        )))
  ) {
    throw new Error("Canvas connector request is invalid.");
  }
  return value as CanvasConnectorRequest;
};

export const parseCanvasLabelRequest = (value: unknown): CanvasLabelRequest => {
  const style = isRecord(value) ? value.style : undefined;
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !["containerId", "text", "style"].includes(key)) ||
    !canvasElementId(value.containerId) ||
    typeof value.text !== "string" ||
    !value.text.trim() ||
    value.text.length > 20_000 ||
    (style !== undefined &&
      (!isRecord(style) ||
        Object.keys(style).some(
          (key) =>
            !["fontSize", "fontFamily", "strokeColor", "textAlign", "verticalAlign"].includes(key)
        ) ||
        (style.fontSize !== undefined && !finiteWithin(style.fontSize, 1, 256)) ||
        (style.fontFamily !== undefined && !finiteWithin(style.fontFamily, 1, 100)) ||
        (style.strokeColor !== undefined &&
          (typeof style.strokeColor !== "string" || style.strokeColor.length > 128)) ||
        (style.textAlign !== undefined &&
          !["left", "center", "right"].includes(style.textAlign as string)) ||
        (style.verticalAlign !== undefined &&
          !["top", "middle", "bottom"].includes(style.verticalAlign as string))))
  ) {
    throw new Error("Canvas label request is invalid.");
  }
  return value as CanvasLabelRequest;
};

export const parseCanvasDiagramCodeRequest = (
  value: unknown
): CanvasDiagramCodeRequest => {
  const frame = isRecord(value) ? value.presentationFrame : undefined;
  const validFrame =
    frame === undefined ||
    (isRecord(frame) &&
      (frame.mode === "existing"
        ? Object.keys(frame).every((key) => ["mode", "frameId"].includes(key)) &&
          typeof frame.frameId === "string" &&
          /^[A-Za-z0-9_-]{1,128}$/.test(frame.frameId)
        : frame.mode === "new"
        ? Object.keys(frame).every((key) => ["mode", "width", "height", "name"].includes(key)) &&
          finiteWithin(frame.width, 100, 100_000) &&
          finiteWithin(frame.height, 100, 100_000) &&
          (frame.name === undefined ||
            (typeof frame.name === "string" &&
              frame.name.trim().length > 0 &&
              frame.name.trim().length <= 100))
        : false));
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (key) =>
        !["format", "source", "operationId", "replaceOperationId", "presentationFrame"].includes(key)
    ) ||
    value.format !== "mermaid" ||
    typeof value.source !== "string" ||
    !value.source.trim() ||
    Buffer.byteLength(value.source, "utf8") > MAX_DIAGRAM_SOURCE_BYTES ||
    typeof value.operationId !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(value.operationId) ||
    (value.replaceOperationId !== undefined &&
      (typeof value.replaceOperationId !== "string" ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(value.replaceOperationId) ||
        value.replaceOperationId === value.operationId)) ||
    !validFrame
  ) {
    throw new Error("Diagram code request is invalid or exceeds 256 KiB.");
  }
  return {
    format: "mermaid",
    source: value.source,
    operationId: value.operationId,
    ...(typeof value.replaceOperationId === "string"
      ? { replaceOperationId: value.replaceOperationId }
      : {}),
    ...(isRecord(frame) && frame.mode === "existing"
      ? { presentationFrame: { mode: "existing" as const, frameId: frame.frameId as string } }
      : isRecord(frame) && frame.mode === "new"
      ? {
          presentationFrame: {
            mode: "new" as const,
            width: frame.width as number,
            height: frame.height as number,
            ...(typeof frame.name === "string" ? { name: frame.name.trim() } : {})
          }
        }
      : {})
  };
};

export const parseCanvasContextRequest = (
  value: unknown
): CanvasContextRequest => {
  if (!isRecord(value)) {
    throw new Error("Canvas context request must be an object.");
  }
  const hasElementIds = value.elementIds !== undefined;
  const hasBounds = value.bounds !== undefined;
  if (hasElementIds === hasBounds) {
    throw new Error("Choose either elementIds or bounds for canvas context.");
  }
  const elementIds = hasElementIds ? parseElementIds(value.elementIds) : null;
  if (elementIds && !elementIds.length) {
    throw new Error("Canvas context requires at least one element.");
  }
  const maxDimension = value.maxDimension ?? 2048;
  if (!finiteWithin(maxDimension, 256, 4096)) {
    throw new Error("Canvas context maxDimension must be 256 to 4096.");
  }
  return {
    ...(elementIds ? { elementIds } : {}),
    ...(hasBounds ? { bounds: parseContextBounds(value.bounds) } : {}),
    includeSourceImages: value.includeSourceImages !== false,
    maxDimension: maxDimension as number,
  };
};

export const parseCanvasContextReference = (
  value: unknown
): CanvasContextReference => {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(value.id)
  ) {
    throw new Error("Canvas context reference is invalid.");
  }
  return {
    id: value.id,
    elementIds: parseElementIds(value.elementIds),
    bounds: parseContextBounds(value.bounds),
  };
};

export const parseCanvasOperations = (value: unknown): CanvasOperations => {
  if (!isRecord(value)) {
    throw new Error("Canvas operations must be an object.");
  }
  const upsertElements = value.upsertElements ?? [];
  const deleteElementIds = value.deleteElementIds ?? [];
  const files = value.files ?? [];
  if (!Array.isArray(upsertElements)) {
    throw new Error("upsertElements must be an array.");
  }
  if (
    !Array.isArray(deleteElementIds) ||
    deleteElementIds.some((id) => typeof id !== "string" || !id.trim())
  ) {
    throw new Error("deleteElementIds must contain non-empty strings.");
  }
  if (!Array.isArray(files) || files.length > 8) {
    throw new Error("files must be an array of at most 8 canvas assets.");
  }
  const parsedFiles = files.map((file) => {
    if (
      !isRecord(file) ||
      typeof file.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(file.id) ||
      (file.mimeType !== "image/png" &&
        file.mimeType !== "image/jpeg" &&
        file.mimeType !== "image/gif" &&
        file.mimeType !== "image/webp") ||
      typeof file.dataURL !== "string" ||
      !file.dataURL.startsWith(`data:${file.mimeType};base64,`) ||
      file.dataURL.length > Math.ceil((MAX_CANVAS_ASSET_BYTES * 4) / 3) + 64 ||
      typeof file.created !== "number" ||
      !Number.isFinite(file.created) ||
      file.created <= 0
    ) {
      throw new Error("files contains an invalid canvas image asset.");
    }
    return {
      id: file.id,
      mimeType: file.mimeType,
      dataURL: file.dataURL,
      created: file.created,
    } as CanvasFile;
  });
  if (new Set(parsedFiles.map((file) => file.id)).size !== parsedFiles.length) {
    throw new Error("files must contain unique ids.");
  }
  let placeBelow: Record<string, string> | undefined;
  if (value.placeBelow !== undefined) {
    if (!isRecord(value.placeBelow)) {
      throw new Error("placeBelow must be an object.");
    }
    const entries = Object.entries(value.placeBelow);
    if (entries.length > 64) {
      throw new Error("placeBelow must contain at most 64 entries.");
    }
    const upsertIds = new Set(
      upsertElements.flatMap((element) =>
        isRecord(element) && typeof element.id === "string" ? [element.id] : []
      )
    );
    for (const [newId, targetId] of entries) {
      if (
        !canvasElementId(newId) ||
        !canvasElementId(targetId) ||
        !upsertIds.has(newId) ||
        newId === targetId
      ) {
        throw new Error(
          "placeBelow must map new upsertElements ids to different existing element ids."
        );
      }
    }
    placeBelow = value.placeBelow as Record<string, string>;
  }
  return {
    upsertElements,
    deleteElementIds,
    files: parsedFiles,
    ...(placeBelow ? { placeBelow } : {})
  };
};

export const parseCanvasControlRequest = (
  value: unknown
): CanvasControlRequest => {
  if (!isRecord(value) || typeof value.action !== "string") {
    throw new Error("Canvas control request must be an action object.");
  }
  const hasOnlyKeys = (...keys: string[]) =>
    Object.keys(value).every((key) => keys.includes(key));
  if (value.action === "insert_library") {
    if (!hasOnlyKeys("action", "source", "packId", "itemId", "x", "y", "operationId")) {
      throw new Error("Unexpected library placement fields.");
    }
    const placement = parseCanvasLibraryRequest({ ...value, action: "insert" });
    if (placement.action !== "insert") throw new Error("Invalid library placement.");
    return { ...placement, action: "insert_library" };
  }
  const isScenePoint = (point: unknown): point is [number, number] =>
    Array.isArray(point) &&
    point.length === 2 &&
    finiteWithin(point[0], -1_000_000, 1_000_000) &&
    finiteWithin(point[1], -1_000_000, 1_000_000);
  if (
    value.action === "set_viewport" &&
    hasOnlyKeys("action", "zoom", "center") &&
    finiteWithin(value.zoom, 0.1, 30) &&
    (value.center === undefined || isScenePoint(value.center))
  ) {
    return {
      action: "set_viewport",
      zoom: value.zoom as number,
      ...(value.center === undefined ? {} : { center: value.center })
    };
  }
  const isControlTool = (tool: unknown): tool is CanvasControlTool =>
    typeof tool === "string" &&
    [
      "selection",
      "lasso",
      "rectangle",
      "ellipse",
      "diamond",
      "line",
      "arrow",
      "freedraw",
      "text",
      "eraser",
      "hand",
      "frame",
      "magicframe",
      "embeddable",
      "laser",
      "bucketfill",
      "table"
    ].includes(tool);
  const isElementIdList = (ids: unknown): ids is string[] =>
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.length <= 100 &&
    ids.every(
      (id) => typeof id === "string" && id.trim().length > 0 && id.length <= 128
    ) &&
    new Set(ids).size === ids.length;
  if (value.action === "erase_objects" &&
      hasOnlyKeys("action", "elementIds") && isElementIdList(value.elementIds)) {
    return { action: "erase_objects", elementIds: value.elementIds };
  }
  if (value.action === "set_eraser" &&
      hasOnlyKeys("action", "mode", "size") &&
      (value.mode === "object" || value.mode === "area") &&
      (value.size === undefined ||
        (value.mode === "area" && finiteWithin(value.size, 8, 64) &&
          Number.isInteger(value.size)))) {
    return {
      action: "set_eraser",
      mode: value.mode,
      ...(value.size === undefined ? {} : { size: value.size as number })
    };
  }
  if (value.action === "set_arrow_type" &&
      hasOnlyKeys("action", "arrowType") &&
      (value.arrowType === "sharp" || value.arrowType === "round" || value.arrowType === "elbow")) {
    return { action: "set_arrow_type", arrowType: value.arrowType };
  }
  if (value.action === "erase_area" &&
      hasOnlyKeys("action", "elementIds", "points", "size") &&
      isElementIdList(value.elementIds) &&
      Array.isArray(value.points) && value.points.length >= 2 &&
      value.points.length <= 512 && value.points.every(isScenePoint) &&
      finiteWithin(value.size, 8, 64) && Number.isInteger(value.size)) {
    return {
      action: "erase_area",
      elementIds: value.elementIds,
      points: value.points,
      size: value.size as number
    };
  }
  if (value.action === "set_arrowhead" &&
      hasOnlyKeys("action", "end", "arrowhead") &&
      (value.end === "start" || value.end === "end") &&
      (value.arrowhead === null ||
        (typeof value.arrowhead === "string" && /^[a-z_]{1,64}$/.test(value.arrowhead)))) {
    return { action: "set_arrowhead", end: value.end, arrowhead: value.arrowhead };
  }
  const isCanvasColor = (color: unknown) =>
    typeof color === "string" &&
    (color === "transparent" ||
      /^#(?:[\da-fA-F]{3,4}|[\da-fA-F]{6}|[\da-fA-F]{8})$/.test(color));
  if (
    value.action === "click" &&
    hasOnlyKeys("action", "x", "y") &&
    finiteWithin(value.x, -1_000_000, 1_000_000) &&
    finiteWithin(value.y, -1_000_000, 1_000_000)
  ) {
    return { action: "click", x: value.x as number, y: value.y as number };
  }
  if (
    value.action === "select" &&
    hasOnlyKeys("action", "elementIds") &&
    isElementIdList(value.elementIds)
  ) {
    return { action: "select", elementIds: value.elementIds as string[] };
  }
  if (value.action === "clear_selection" && hasOnlyKeys("action")) {
    return { action: "clear_selection" };
  }
  if (
    value.action === "set_tool" &&
    hasOnlyKeys("action", "tool", "shapeKind") &&
    isControlTool(value.tool)
  ) {
    if (value.shapeKind !== undefined) {
      if (value.tool !== "rectangle" || typeof value.shapeKind !== "string" ||
          !value.shapeKind.trim() || value.shapeKind.length > 128) {
        throw new Error("A shape variant requires the rectangle tool and a valid shapeKind.");
      }
      return { action: "set_tool", tool: value.tool, shapeKind: value.shapeKind.trim() };
    }
    return { action: "set_tool", tool: value.tool };
  }
  if (
    value.action === "drag" &&
    hasOnlyKeys("action", "tool", "start", "end") &&
    (value.tool === undefined || isControlTool(value.tool)) &&
    isScenePoint(value.start) &&
    isScenePoint(value.end) &&
    Math.max(
      Math.abs(value.start[0] - value.end[0]),
      Math.abs(value.start[1] - value.end[1])
    ) <= 1_000_000 &&
    (value.start[0] !== value.end[0] || value.start[1] !== value.end[1]) &&
    (!(value.tool === "rectangle" || value.tool === "ellipse" || value.tool === "diamond" || value.tool === "frame" || value.tool === "magicframe" || value.tool === "embeddable") ||
      (value.start[0] !== value.end[0] && value.start[1] !== value.end[1]))
  ) {
    return value.tool === undefined
      ? { action: "drag", start: value.start, end: value.end }
      : {
          action: "drag",
          tool: value.tool,
          start: value.start,
          end: value.end
        };
  }
  if (
    value.action === "draw_freehand" &&
    hasOnlyKeys("action", "points") &&
    Array.isArray(value.points) &&
    value.points.length >= 2 &&
    value.points.length <= 512 &&
    value.points.every(
      (point) =>
        Array.isArray(point) &&
        point.length === 2 &&
        finiteWithin(point[0], -1_000_000, 1_000_000) &&
        finiteWithin(point[1], -1_000_000, 1_000_000)
    ) &&
    Math.max(...value.points.map((point) => point[0] as number)) -
      Math.min(...value.points.map((point) => point[0] as number)) <=
      1_000_000 &&
    Math.max(...value.points.map((point) => point[1] as number)) -
      Math.min(...value.points.map((point) => point[1] as number)) <=
      1_000_000
  ) {
    return {
      action: "draw_freehand",
      points: value.points as [number, number][]
    };
  }
  if (
    value.action === "gesture" &&
    hasOnlyKeys("action", "points", "tool") &&
    (value.tool === undefined || isControlTool(value.tool)) &&
    Array.isArray(value.points) &&
    value.points.length >= 2 &&
    value.points.length <= 512 &&
    value.points.every(isScenePoint) &&
    Math.max(...value.points.map((point) => point[0])) -
      Math.min(...value.points.map((point) => point[0])) <= 1_000_000 &&
    Math.max(...value.points.map((point) => point[1])) -
      Math.min(...value.points.map((point) => point[1])) <= 1_000_000
  ) {
    return value.tool === undefined
      ? { action: "gesture", points: value.points }
      : { action: "gesture", points: value.points, tool: value.tool };
  }
  if (
    value.action === "type_text" &&
    hasOnlyKeys("action", "x", "y", "text") &&
    finiteWithin(value.x, -1_000_000, 1_000_000) &&
    finiteWithin(value.y, -1_000_000, 1_000_000) &&
    typeof value.text === "string" &&
    value.text.trim().length > 0 &&
    value.text.length <= 4_000
  ) {
    return {
      action: "type_text",
      x: value.x as number,
      y: value.y as number,
      text: value.text
    };
  }
  if (
    value.action === "set_style" &&
    hasOnlyKeys("action", "target", "elementIds", "style") &&
    (value.target === undefined ||
      value.target === "current" ||
      value.target === "selection") &&
    !(value.target === "current" && value.elementIds !== undefined) &&
    (value.elementIds === undefined || isElementIdList(value.elementIds)) &&
    isRecord(value.style) &&
    Object.keys(value.style).length > 0 &&
    Object.keys(value.style).every((key) =>
      [
        "strokeColor",
        "backgroundColor",
        "fillStyle",
        "dimensionality",
        "strokeWidth",
        "strokeStyle",
        "roughness",
        "opacity",
        "fontFamily",
        "fontSize",
        "textAlign"
      ].includes(key)
    ) &&
    (value.style.strokeColor === undefined || isCanvasColor(value.style.strokeColor)) &&
    (value.style.backgroundColor === undefined || isCanvasColor(value.style.backgroundColor)) &&
    (value.style.fillStyle === undefined ||
      ["hachure", "cross-hatch", "solid", "zigzag", "dots"].includes(value.style.fillStyle as string)) &&
    (value.style.dimensionality === undefined ||
      value.style.dimensionality === "2d" ||
      value.style.dimensionality === "3d") &&
    (value.style.strokeWidth === undefined || finiteWithin(value.style.strokeWidth, 1, 24)) &&
    (value.style.strokeStyle === undefined ||
      ["solid", "dashed", "dotted"].includes(value.style.strokeStyle as string)) &&
    (value.style.roughness === undefined || finiteWithin(value.style.roughness, 0, 3)) &&
    (value.style.opacity === undefined || finiteWithin(value.style.opacity, 0, 100)) &&
    (value.style.fontFamily === undefined ||
      [1, 2, 3, 5, 6, 7, 8, 9, 10].includes(value.style.fontFamily as number)) &&
    (value.style.fontSize === undefined || finiteWithin(value.style.fontSize, 1, 512)) &&
    (value.style.textAlign === undefined ||
      ["left", "center", "right"].includes(value.style.textAlign as string))
  ) {
    const parsed: Extract<CanvasControlRequest, { action: "set_style" }> = {
      action: "set_style" as const,
      style: value.style as CanvasControlStyle
    };
    if (value.target !== undefined) parsed.target = value.target as "current" | "selection";
    if (value.elementIds !== undefined) parsed.elementIds = value.elementIds as string[];
    return parsed;
  }
  throw new Error("Canvas control request is invalid.");
};
