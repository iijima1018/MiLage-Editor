import initSqlJs, { Database } from 'sql.js';

export type EditorStatePayload = {
  markdown: string;
  semanticData: Record<string, any>;
  currentSlideIndex: number;
};

export type PersistedEditorState = EditorStatePayload & {
  updatedAt: string;
};

const STORAGE_KEY = 'melage-editor/sqlite-db';
const STATE_TABLE = 'editor_state';
let dbPromise: Promise<Database> | null = null;

const hasWindow = typeof window !== 'undefined';

const uint8ToBase64 = (bytes: Uint8Array) => {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
};

const base64ToUint8 = (base64: string) => {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

const persistDatabase = (db: Database) => {
  if (!hasWindow) return;
  try {
    const data = db.export();
    const encoded = uint8ToBase64(data);
    window.localStorage.setItem(STORAGE_KEY, encoded);
  } catch (error) {
    console.warn('[editorStorage] Failed to persist database', error);
  }
};

const getDatabase = async (): Promise<Database | null> => {
  if (!hasWindow) return null;
  if (!dbPromise) {
    dbPromise = (async () => {
      const SQL = await initSqlJs({
        locateFile: (file) => `${import.meta.env.BASE_URL}${file}`
      });
      const stored = window.localStorage.getItem(STORAGE_KEY);
      const db = stored ? new SQL.Database(base64ToUint8(stored)) : new SQL.Database();
      db.run(`CREATE TABLE IF NOT EXISTS ${STATE_TABLE} (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        markdown TEXT NOT NULL,
        semantic_json TEXT NOT NULL,
        current_slide INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );`);
      return db;
    })();
  }
  return dbPromise;
};

export const saveEditorState = async (payload: EditorStatePayload) => {
  const db = await getDatabase();
  if (!db) return;
  db.run(
    `INSERT INTO ${STATE_TABLE} (markdown, semantic_json, current_slide, created_at, updated_at)
     VALUES ($markdown, $semantic, $slide, datetime('now'), datetime('now'));`,
    {
      $markdown: payload.markdown,
      $semantic: JSON.stringify(payload.semanticData ?? {}),
      $slide: Number.isFinite(payload.currentSlideIndex) ? payload.currentSlideIndex : 0
    }
  );
  db.run(`DELETE FROM ${STATE_TABLE} WHERE id NOT IN (SELECT id FROM ${STATE_TABLE} ORDER BY id DESC LIMIT 25);`);
  persistDatabase(db);
};

export const loadLatestEditorState = async (): Promise<PersistedEditorState | null> => {
  const db = await getDatabase();
  if (!db) return null;
  const stmt = db.prepare(`SELECT markdown, semantic_json, current_slide, updated_at FROM ${STATE_TABLE} ORDER BY id DESC LIMIT 1;`);
  let result: PersistedEditorState | null = null;
  if (stmt.step()) {
    const row = stmt.getAsObject();
    result = {
      markdown: typeof row.markdown === 'string' ? row.markdown : '',
      semanticData: row.semantic_json ? JSON.parse(String(row.semantic_json)) : {},
      currentSlideIndex: typeof row.current_slide === 'number' ? row.current_slide : parseInt(String(row.current_slide || 0), 10) || 0,
      updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString()
    };
  }
  stmt.free();
  return result;
};
