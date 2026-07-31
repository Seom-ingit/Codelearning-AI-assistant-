// ═══ state.js — 集中状态管理 ═══

export const AST_IDLE_MS = 30000;

export const state = {
  ws: null,
  editor: null,
  editorFallback: null,
  connected: false,
  analyzing: false,
  streamingBuffer: '',
  decorationIds: [],
  autoMode: true,
  delayMs: 2000,
  debounceTimer: null,
  astIdle: false,
  astIdleTimer: null,
  requestId: 0,
  lastSentId: 0,
  history: [],
  historyIdx: -1,
  shallowItems: [],
  shallowCollapsed: true,
  _pendingFindings: null,
  _pendingHints: null,
  _pendingPlan: null,
  _pendingSummary: null,
  treeRoots: [],
  activeTreeNode: null,
  treeContentCache: {},
  currentLearnTopic: null,
  currentLearnLang: null,
};

