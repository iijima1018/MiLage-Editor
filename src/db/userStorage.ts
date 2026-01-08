import initSqlJs, { Database } from 'sql.js';

export type User = {
  username: string;
  passwordHash: string;
  createdAt: string;
};

const STORAGE_KEY = 'melage-editor/user-db';
const USER_TABLE = 'users';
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
  if (!hasWindow) {
    console.log('[userStorage] persistDatabase: no window');
    return;
  }
  try {
    const data = db.export();
    console.log('[userStorage] persistDatabase: exporting', data.length, 'bytes');
    const encoded = uint8ToBase64(data);
    console.log('[userStorage] persistDatabase: encoded length', encoded.length);
    window.localStorage.setItem(STORAGE_KEY, encoded);
    console.log('[userStorage] persistDatabase: saved to localStorage');
    // 確認
    const check = window.localStorage.getItem(STORAGE_KEY);
    console.log('[userStorage] persistDatabase: verification', check ? 'OK' : 'FAILED');
  } catch (error) {
    console.warn('[userStorage] Failed to persist database', error);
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
      console.log('[userStorage] getDatabase: stored data exists?', stored !== null, stored ? stored.length : 0);
      const db = stored ? new SQL.Database(base64ToUint8(stored)) : new SQL.Database();
      console.log('[userStorage] getDatabase: database created from', stored ? 'localStorage' : 'scratch');
      db.run(`CREATE TABLE IF NOT EXISTS ${USER_TABLE} (
        username TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );`);
      return db;
    })();
  }
  return dbPromise;
};

// シンプルなハッシュ関数（本番では bcrypt 等を使用すべき）
// crypto.subtleはHTTPS/localhostでのみ利用可能なため、常にフォールバック実装を使用
const hashPassword = async (password: string): Promise<string> => {
  // フォールバック: シンプルなハッシュ（開発用）
  // crypto.subtleは環境によって利用可否が変わるため、一貫性のためフォールバックのみ使用
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    const char = password.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // 32bit整数に変換
  }
  // プレフィックスなしで返す（一貫性のため）
  const result = Math.abs(hash).toString(16).padStart(8, '0');
  console.log('[userStorage] hashPassword result:', result);
  return result;
};

export const registerUser = async (username: string, password: string): Promise<{ success: boolean; error?: string }> => {
  const db = await getDatabase();
  if (!db) return { success: false, error: 'Database not available' };

  // ユーザー名の検証
  if (!username || username.length === 0) {
    return { success: false, error: 'ユーザー名を入力してください' };
  }
  if (!password || password.length < 4) {
    return { success: false, error: 'パスワードは4文字以上で入力してください' };
  }

  // 既存ユーザーチェック
  const existingUser = await getUserByUsername(username);
  if (existingUser) {
    return { success: false, error: 'このユーザー名は既に使用されています' };
  }

  try {
    const passwordHash = await hashPassword(password);
    console.log('[userStorage] Attempting to register user:', username);
    db.run(
      `INSERT INTO ${USER_TABLE} (username, password_hash, created_at)
       VALUES ($username, $passwordHash, datetime('now'));`,
      {
        $username: username,
        $passwordHash: passwordHash
      }
    );
    persistDatabase(db);
    return { success: true };
  } catch (error) {
    console.warn('[userStorage] Failed to register user', error);
    return { success: false, error: '登録に失敗しました' };
  }
};

export const authenticateUser = async (username: string, password: string): Promise<{ success: boolean; error?: string }> => {
  const db = await getDatabase();
  if (!db) return { success: false, error: 'Database not available' };

  try {
    console.log('[userStorage] Attempting to authenticate user:', username);
    const user = await getUserByUsername(username);
    console.log('[userStorage] User found:', user ? 'yes' : 'no');
    if (!user) {
      return { success: false, error: 'ユーザー名またはパスワードが正しくありません' };
    }

    const passwordHash = await hashPassword(password);
    console.log('[userStorage] Stored hash:', user.passwordHash);
    console.log('[userStorage] Input hash:', passwordHash);
    console.log('[userStorage] Hash match:', user.passwordHash === passwordHash);
    if (user.passwordHash !== passwordHash) {
      return { success: false, error: 'ユーザー名またはパスワードが正しくありません' };
    }

    return { success: true };
  } catch (error) {
    console.warn('[userStorage] Failed to authenticate user', error);
    return { success: false, error: '認証に失敗しました' };
  }
};

export const getUserByUsername = async (username: string): Promise<User | null> => {
  const db = await getDatabase();
  if (!db) return null;

  try {
    // デバッグ: 全ユーザーを確認
    const allUsers = db.exec(`SELECT username FROM ${USER_TABLE}`);
    console.log('[userStorage] All users in DB:', allUsers.length > 0 ? allUsers[0].values : 'none');
    
    const stmt = db.prepare(
      `SELECT username, password_hash, created_at FROM ${USER_TABLE} WHERE username = $username;`
    );
    stmt.bind({ $username: username });

    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return {
        username: String(row.username),
        passwordHash: String(row.password_hash),
        createdAt: String(row.created_at)
      };
    }
    stmt.free();
    return null;
  } catch (error) {
    console.warn('[userStorage] Failed to get user', error);
    return null;
  }
};

export const getAllUsers = async (): Promise<User[]> => {
  const db = await getDatabase();
  if (!db) return [];

  try {
    const stmt = db.prepare(
      `SELECT username, password_hash, created_at FROM ${USER_TABLE} ORDER BY created_at DESC;`
    );

    const users: User[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      users.push({
        username: String(row.username),
        passwordHash: String(row.password_hash),
        createdAt: String(row.created_at)
      });
    }
    stmt.free();
    return users;
  } catch (error) {
    console.warn('[userStorage] Failed to get users', error);
    return [];
  }
};
