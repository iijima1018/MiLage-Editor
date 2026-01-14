const express = require('express');
const cors = require('cors');
const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3001;

// データベースファイルのパス
const dbPath = path.join(__dirname, 'melage.db');

let db = null;

const escapeSql = (value) => {
  if (value === null || value === undefined) return '';
  return String(value).replace(/'/g, "''");
};

const toInteger = (value, fallback = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

const ensureColumnExists = (dbInstance, tableName, columnName, definition) => {
  if (!dbInstance) return;
  try {
    const result = dbInstance.exec(`PRAGMA table_info(${tableName});`);
    const hasColumn = result.some((table) => Array.isArray(table.values) && table.values.some((row) => row[1] === columnName));
    if (!hasColumn) {
      dbInstance.run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition};`);
      console.log(`[Server] Added column ${columnName} to ${tableName}`);
    }
  } catch (error) {
    console.warn(`[Server] Failed to ensure column ${columnName} on ${tableName}:`, error);
  }
};

// データベースをファイルに保存
const saveDatabase = () => {
  if (!db) return;
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
    console.log('[Server] Database saved to file');
  } catch (error) {
    console.error('[Server] Failed to save database:', error);
  }
};

// シンプルなハッシュ関数（フロントエンドと同じ）
const hashPassword = (password) => {
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    const char = password.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16).padStart(8, '0');
};

// ミドルウェア
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// ========== ユーザー認証API ==========

// ユーザー登録
app.post('/api/auth/register', (req, res) => {
  const { username, password } = req.body;
  
  if (!username || username.length === 0) {
    return res.status(400).json({ success: false, error: 'ユーザー名を入力してください' });
  }
  if (!password || password.length < 4) {
    return res.status(400).json({ success: false, error: 'パスワードは4文字以上で入力してください' });
  }
  
  try {
    // 既存ユーザーチェック
    const existing = db.exec(`SELECT username FROM users WHERE username = '${username.replace(/'/g, "''")}'`);
    if (existing.length > 0 && existing[0].values.length > 0) {
      return res.status(400).json({ success: false, error: 'このユーザー名は既に使用されています' });
    }
    
    const passwordHash = hashPassword(password);
    db.run(`INSERT INTO users (username, password_hash) VALUES ('${username.replace(/'/g, "''")}', '${passwordHash}')`);
    saveDatabase();
    
    console.log(`[Server] User registered: ${username}`);
    res.json({ success: true });
  } catch (error) {
    console.error('[Server] Registration error:', error);
    res.status(500).json({ success: false, error: '登録に失敗しました' });
  }
});

// ログイン
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  
  try {
    const result = db.exec(`SELECT username, password_hash FROM users WHERE username = '${username.replace(/'/g, "''")}'`);
    if (result.length === 0 || result[0].values.length === 0) {
      return res.status(401).json({ success: false, error: 'ユーザー名またはパスワードが正しくありません' });
    }
    
    const user = {
      username: result[0].values[0][0],
      password_hash: result[0].values[0][1]
    };
    
    const passwordHash = hashPassword(password);
    if (user.password_hash !== passwordHash) {
      return res.status(401).json({ success: false, error: 'ユーザー名またはパスワードが正しくありません' });
    }
    
    console.log(`[Server] User logged in: ${username}`);
    res.json({ success: true });
  } catch (error) {
    console.error('[Server] Login error:', error);
    res.status(500).json({ success: false, error: '認証に失敗しました' });
  }
});

// ========== エディター状態API ==========

// 保存
app.post('/api/editor/save', (req, res) => {
  const { username, markdown, semanticData, standaloneNodes, networkNodePositions, currentSlideIndex } = req.body;
  
  if (!username) {
    return res.status(400).json({ success: false, error: 'ユーザー名が必要です' });
  }
  
  try {
    const semanticBundle = {
      semanticData: semanticData || {},
      standaloneNodes: Array.isArray(standaloneNodes) ? standaloneNodes : [],
      networkNodePositions: networkNodePositions || {}
    };
    
    const escapedUsername = username.replace(/'/g, "''");
    const escapedMarkdown = (markdown || '').replace(/'/g, "''");
    const escapedSemantic = JSON.stringify(semanticBundle).replace(/'/g, "''");
    const slideIndex = Number.isFinite(currentSlideIndex) ? currentSlideIndex : 0;
    
    db.run(`
      INSERT OR REPLACE INTO editor_state (username, markdown, semantic_json, current_slide, created_at, updated_at)
      VALUES ('${escapedUsername}', '${escapedMarkdown}', '${escapedSemantic}', ${slideIndex}, datetime('now'), datetime('now'))
    `);
    saveDatabase();
    
    console.log(`[Server] Editor state saved for user: ${username}`);
    res.json({ success: true });
  } catch (error) {
    console.error('[Server] Save error:', error);
    res.status(500).json({ success: false, error: '保存に失敗しました' });
  }
});

// 読み込み
app.get('/api/editor/load/:username', (req, res) => {
  const { username } = req.params;
  
  try {
    const escapedUsername = username.replace(/'/g, "''");
    const result = db.exec(`SELECT * FROM editor_state WHERE username = '${escapedUsername}'`);
    
    if (result.length === 0 || result[0].values.length === 0) {
      return res.json({ success: true, data: null });
    }
    
    const columns = result[0].columns;
    const values = result[0].values[0];
    const row = {};
    columns.forEach((col, i) => {
      row[col] = values[i];
    });
    
    let semanticData = {};
    let standaloneNodes = [];
    let networkNodePositions = {};
    
    try {
      const parsed = row.semantic_json ? JSON.parse(row.semantic_json) : {};
      if (parsed && typeof parsed === 'object' && 'semanticData' in parsed) {
        semanticData = parsed.semanticData || {};
        standaloneNodes = Array.isArray(parsed.standaloneNodes) ? parsed.standaloneNodes : [];
        networkNodePositions = parsed.networkNodePositions || {};
      } else {
        semanticData = parsed || {};
      }
    } catch (e) {
      console.warn('[Server] Failed to parse semantic_json');
    }
    
    res.json({
      success: true,
      data: {
        username: row.username,
        markdown: row.markdown || '',
        semanticData,
        standaloneNodes,
        networkNodePositions,
        currentSlideIndex: row.current_slide || 0,
        updatedAt: row.updated_at
      }
    });
  } catch (error) {
    console.error('[Server] Load error:', error);
    res.status(500).json({ success: false, error: '読み込みに失敗しました' });
  }
});

// ユーザー一覧取得（メタ認知的推察活動用）
app.get('/api/users', (req, res) => {
  try {
    const result = db.exec(`SELECT username, created_at FROM users ORDER BY username`);
    if (result.length === 0 || result[0].values.length === 0) {
      return res.json({ success: true, users: [] });
    }
    
    const users = result[0].values.map(row => ({
      username: row[0],
      createdAt: row[1]
    }));
    
    res.json({ success: true, users });
  } catch (error) {
    console.error('[Server] Get users error:', error);
    res.status(500).json({ success: false, error: 'ユーザー一覧の取得に失敗しました' });
  }
});

// ピアの推察メタ認知知識を保存
app.post('/api/peer-triples/save', (req, res) => {
  const { records } = req.body || {};
  if (!Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ success: false, error: '保存するレコードがありません' });
  }

  try {
    let inserted = 0;
    records.forEach((record) => {
      if (!record || !record.ownUsername || !record.peerUsername || !record.tripleId) {
        return;
      }
      const sql = `
        INSERT OR REPLACE INTO peer_triple_records (
          own_username,
          peer_username,
          triple_id,
          slide_index,
          start_line,
          end_line,
          subject,
          subject_position,
          predicate,
          object,
          object_position,
          visibility,
          meta_cognition,
          meta_cognition_1,
          meta_cognition_2,
          meta_cognition_3,
          is_inference,
          created_at,
          updated_at
        ) VALUES (
          '${escapeSql(record.ownUsername)}',
          '${escapeSql(record.peerUsername)}',
          '${escapeSql(record.tripleId)}',
          ${toInteger(record.slideIndex)},
          ${toInteger(record.startLine)},
          ${toInteger(record.endLine)},
          '${escapeSql(record.subject)}',
          ${toInteger(record.subjectPosition)},
          '${escapeSql(record.predicate)}',
          '${escapeSql(record.object)}',
          ${toInteger(record.objectPosition)},
          '${escapeSql(record.visibility)}',
          '${escapeSql(record.metaCognition)}',
          '${escapeSql(record.metaCognition1)}',
          '${escapeSql(record.metaCognition2)}',
          '${escapeSql(record.metaCognition3)}',
          1,
          datetime('now'),
          datetime('now')
        )
      `;
      db.run(sql);
      inserted += 1;
    });

    if (inserted === 0) {
      return res.status(400).json({ success: false, error: '有効なレコードがありません' });
    }

    saveDatabase();
    res.json({ success: true, count: inserted });
  } catch (error) {
    console.error('[Server] Failed to save peer triple records:', error);
    res.status(500).json({ success: false, error: 'ピア推察データの保存に失敗しました' });
  }
});

// ピアの推察メタ認知知識を取得
app.get('/api/peer-triples/list', (req, res) => {
  const ownUsername = (req.query.ownUsername || req.query.own || '').trim();
  const peerUsername = (req.query.peerUsername || req.query.peer || '').trim();

  if (!ownUsername || !peerUsername) {
    return res.status(400).json({ success: false, error: 'ownUsername と peerUsername が必要です' });
  }

  try {
    const escapedOwn = escapeSql(ownUsername);
    const escapedPeer = escapeSql(peerUsername);
    const query = `
      SELECT own_username, peer_username, triple_id, slide_index, start_line, end_line,
             subject, subject_position, predicate, object, object_position,
             visibility, meta_cognition, meta_cognition_1, meta_cognition_2, meta_cognition_3,
             is_inference, created_at, updated_at
      FROM peer_triple_records
      WHERE own_username = '${escapedOwn}' AND peer_username = '${escapedPeer}'
      ORDER BY updated_at DESC
    `;
    const result = db.exec(query);
    const records = (result[0]?.values || []).map((row) => ({
      ownUsername: row[0],
      peerUsername: row[1],
      tripleId: row[2],
      slideIndex: toInteger(row[3], 0),
      startLine: toInteger(row[4], 0),
      endLine: toInteger(row[5], 0),
      subject: row[6] || '',
      subjectPosition: toInteger(row[7], 0),
      predicate: row[8] || '',
      object: row[9] || '',
      objectPosition: toInteger(row[10], 0),
      visibility: row[11] || '',
      metaCognition: row[12] || '',
      metaCognition1: row[13] || '',
      metaCognition2: row[14] || '',
      metaCognition3: row[15] || '',
      isInference: row[16] ? true : false,
      createdAt: row[17],
      updatedAt: row[18]
    }));

    return res.json({ success: true, records });
  } catch (error) {
    console.error('[Server] Failed to load peer triple records:', error);
    return res.status(500).json({ success: false, error: 'ピア推察データの取得に失敗しました' });
  }
});

// 推察結果の提供者一覧
app.get('/api/peer-triples/authors', (req, res) => {
  const peerUsername = (req.query.peerUsername || req.query.peer || '').trim();
  if (!peerUsername) {
    return res.status(400).json({ success: false, error: 'peerUsername が必要です' });
  }
  try {
    const escapedPeer = escapeSql(peerUsername);
    const query = `
      SELECT own_username, MAX(updated_at) AS latest_at
      FROM peer_triple_records
      WHERE peer_username = '${escapedPeer}'
      GROUP BY own_username
      ORDER BY latest_at DESC
    `;
    const result = db.exec(query);
    const users = (result[0]?.values || []).map((row) => ({
      username: row[0],
      createdAt: row[1]
    }));
    res.json({ success: true, users });
  } catch (error) {
    console.error('[Server] Failed to list peer inference authors:', error);
    res.status(500).json({ success: false, error: '推察ユーザー一覧の取得に失敗しました' });
  }
});

// ヘルスチェック
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// サーバー起動
const startServer = async () => {
  try {
    const SQL = await initSqlJs();
    
    // 既存のデータベースファイルがあれば読み込む
    if (fs.existsSync(dbPath)) {
      const fileBuffer = fs.readFileSync(dbPath);
      db = new SQL.Database(fileBuffer);
      console.log('[Server] Loaded existing database');
    } else {
      db = new SQL.Database();
      console.log('[Server] Created new database');
    }
    
    // テーブル作成
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        username TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);
    
    db.run(`
      CREATE TABLE IF NOT EXISTS editor_state (
        username TEXT PRIMARY KEY,
        markdown TEXT NOT NULL,
        semantic_json TEXT NOT NULL,
        current_slide INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS peer_triple_records (
        own_username TEXT NOT NULL,
        peer_username TEXT NOT NULL,
        triple_id TEXT NOT NULL,
        slide_index INTEGER,
        start_line INTEGER,
        end_line INTEGER,
        subject TEXT,
        subject_position INTEGER,
        predicate TEXT,
        object TEXT,
        object_position INTEGER,
        visibility TEXT,
        meta_cognition TEXT,
        meta_cognition_1 TEXT,
        meta_cognition_2 TEXT,
        meta_cognition_3 TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (own_username, peer_username, triple_id)
      )
    `);

    ensureColumnExists(db, 'peer_triple_records', 'meta_cognition', 'TEXT');
    ensureColumnExists(db, 'peer_triple_records', 'is_inference', 'INTEGER DEFAULT 1');
    
    saveDatabase();
    
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[Server] MeLAGE Editor API Server running on http://0.0.0.0:${PORT}`);
      console.log(`[Server] Database: ${dbPath}`);
    });
  } catch (error) {
    console.error('[Server] Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
