// APIサーバーのベースURL
// 本番環境では環境変数から取得するか、同じホストを使用
const getApiBaseUrl = (): string => {
  // 現在のホストからAPIサーバーのURLを構築（ポート3001）
  const protocol = window.location.protocol;
  const hostname = window.location.hostname;
  return `${protocol}//${hostname}:3001`;
};

const API_BASE_URL = getApiBaseUrl();

// ========== ユーザー認証API ==========

export const registerUserApi = async (username: string, password: string): Promise<{ success: boolean; userId?: string | null; error?: string }> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('[API] Register error:', error);
    return { success: false, error: 'サーバーに接続できません' };
  }
};

export const authenticateUserApi = async (username: string, password: string): Promise<{ success: boolean; userId?: string | null; error?: string }> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('[API] Login error:', error);
    return { success: false, error: 'サーバーに接続できません' };
  }
};

// ========== エディター状態API ==========

export type EditorStatePayload = {
  username: string;
  markdown?: string;
  semanticData: Record<string, any>;
  standaloneNodes?: string[];
  networkNodePositions?: Record<string, { x: number; y: number }>;
  currentSlideIndex: number;
  nodes?: Array<{ node_id: string; label: string; x?: number; y?: number; phase?: number }>;
  edges?: Array<{ edge_id: string; label: string; source_node_id: string; target_node_id: string; visibility?: string; phase?: number }>;
  edgePositions?: Array<{ edge_id: string; slide_id: number; highlight_line: number; phase?: number }>;
  edgeMetacognition?: Array<{ edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string; phase?: number }>;
  markdownLines?: Array<{ line_number: number; content: string; phase?: number }>;
};

export type PersistedEditorState = EditorStatePayload & {
  updatedAt: string;
};

export const saveEditorStateApi = async (payload: EditorStatePayload): Promise<{ success: boolean; error?: string }> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/editor/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('[API] Save error:', error);
    return { success: false, error: '保存に失敗しました' };
  }
};

export const loadEditorStateApi = async (username: string, phase?: number): Promise<PersistedEditorState | null> => {
  try {
    const phaseQuery = Number.isFinite(phase as number) ? `?phase=${Number(phase)}` : '';
    const response = await fetch(`${API_BASE_URL}/api/editor/load/${encodeURIComponent(username)}${phaseQuery}`);
    const data = await response.json();
    if (data.success && data.data) {
      return data.data;
    }
    return null;
  } catch (error) {
    console.error('[API] Load error:', error);
    return null;
  }
};

// ヘルスチェック（サーバーが起動しているか確認）
export const checkServerHealth = async (): Promise<boolean> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/health`);
    const data = await response.json();
    return data.status === 'ok';
  } catch (error) {
    return false;
  }
};

// ========== ユーザー一覧API ==========

export type UserInfo = {
  username: string;
  createdAt: string;
};

export const getUsersApi = async (): Promise<{ success: boolean; users?: UserInfo[]; error?: string }> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/users`);
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('[API] Get users error:', error);
    return { success: false, error: 'サーバーに接続できません' };
  }
};

// ========== ピア推察メタ認知知識API ==========

export type PeerTripleRecordPayload = {
  ownUsername: string;
  peerUsername: string;
  tripleId: string;
  slideIndex: number;
  startLine: number;
  endLine: number;
  selectedLines?: string; // カンマ区切りの行番号リスト（例: "1,3,5"）
  subject: string;
  subjectPosition: number;
  predicate: string;
  object: string;
  objectPosition: number;
  visibility: string;
  metaCognition: string;
  metaCognition1: string;
  metaCognition2: string;
  metaCognition3: string;
};

export const savePeerTripleRecordsApi = async ({ records }: { records: PeerTripleRecordPayload[] }): Promise<{ success: boolean; error?: string }> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/peer-triples/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ records })
    });
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('[API] Save peer triples error:', error);
    return { success: false, error: 'サーバーに接続できません' };
  }
};

export type PeerTripleRecordResponse = {
  success: boolean;
  records?: Array<PeerTripleRecordPayload & { createdAt?: string; updatedAt?: string }>;
  error?: string;
};

export type PeerInferenceAuthorsResponse = {
  success: boolean;
  users?: Array<{ username: string; createdAt?: string }>;
  error?: string;
};

export const loadPeerTripleRecordsApi = async (ownUsername: string, peerUsername: string): Promise<PeerTripleRecordResponse> => {
  try {
    const params = new URLSearchParams({ ownUsername, peerUsername });
    const response = await fetch(`${API_BASE_URL}/api/peer-triples/list?${params.toString()}`);
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('[API] Load peer triples error:', error);
    return { success: false, error: 'サーバーに接続できません' };
  }
};

export const loadPeerInferenceAuthorsApi = async (peerUsername: string): Promise<PeerInferenceAuthorsResponse> => {
  try {
    const params = new URLSearchParams({ peerUsername });
    const response = await fetch(`${API_BASE_URL}/api/peer-triples/authors?${params.toString()}`);
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('[API] Load peer inference authors error:', error);
    return { success: false, error: 'サーバーに接続できません' };
  }
};
