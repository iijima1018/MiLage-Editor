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

const migrateUserScopedTable = (dbInstance, tableName, createSql, selectSql, mapRow) => {
  if (!dbInstance) return;
  try {
    const info = dbInstance.exec(`PRAGMA table_info(${tableName});`);
    const columns = info[0]?.values || [];
    const hasUserId = columns.some((row) => row[1] === 'user_id');
    const userIdPk = columns.some((row) => row[1] === 'user_id' && row[5] === 1);
    if (hasUserId && userIdPk) {
      return;
    }
    dbInstance.run(createSql.replace(/CREATE TABLE IF NOT EXISTS\s+([^\s]+)/i, 'CREATE TABLE IF NOT EXISTS $1_new'));
    const rows = dbInstance.exec(selectSql);
    if (rows.length > 0) {
      rows[0].values.forEach((row) => {
        mapRow(row);
      });
    }
    dbInstance.run(`DROP TABLE ${tableName}`);
    dbInstance.run(`ALTER TABLE ${tableName}_new RENAME TO ${tableName}`);
  } catch (error) {
    console.warn(`[Server] Failed to migrate ${tableName}`, error);
  }
};

const getUserIdByUsername = (dbInstance, username) => {
  if (!dbInstance || !username) return null;
  try {
    const result = dbInstance.exec(`SELECT user_id FROM users WHERE username = '${escapeSql(username)}'`);
    if (result.length === 0 || result[0].values.length === 0) return null;
    return result[0].values[0][0] || null;
  } catch (error) {
    console.warn('[Server] Failed to resolve user_id for username:', username, error);
    return null;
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

const generateUserId = () => {
  const timestamp = Date.now();
  const random = Math.random().toString(36).slice(2, 10);
  return `usr-${timestamp}-${random}`;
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
    const userId = generateUserId();
    db.run(`INSERT INTO users (username, user_id, password_hash) VALUES ('${username.replace(/'/g, "''")}', '${userId}', '${passwordHash}')`);
    saveDatabase();
    
    console.log(`[Server] User registered: ${username}`);
    res.json({ success: true, userId });
  } catch (error) {
    console.error('[Server] Registration error:', error);
    res.status(500).json({ success: false, error: '登録に失敗しました' });
  }
});

// ログイン
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  
  try {
    const result = db.exec(`SELECT username, user_id, password_hash FROM users WHERE username = '${username.replace(/'/g, "''")}'`);
    if (result.length === 0 || result[0].values.length === 0) {
      return res.status(401).json({ success: false, error: 'ユーザー名またはパスワードが正しくありません' });
    }
    
    const user = {
      username: result[0].values[0][0],
      user_id: result[0].values[0][1],
      password_hash: result[0].values[0][2]
    };
    
    const passwordHash = hashPassword(password);
    if (user.password_hash !== passwordHash) {
      return res.status(401).json({ success: false, error: 'ユーザー名またはパスワードが正しくありません' });
    }
    
    console.log(`[Server] User logged in: ${username}`);
    res.json({ success: true, userId: user.user_id });
  } catch (error) {
    console.error('[Server] Login error:', error);
    res.status(500).json({ success: false, error: '認証に失敗しました' });
  }
});

// ========== エディター状態API ==========

// 保存
app.post('/api/editor/save', (req, res) => {
  const { username, markdown, semanticData, standaloneNodes, networkNodePositions, currentSlideIndex, nodes, edges, edgePositions, edgeMetacognition, markdownLines } = req.body;
  
  if (!username) {
    return res.status(400).json({ success: false, error: 'ユーザー名が必要です' });
  }
  
  try {
    const normalizedMarkdownLines = Array.isArray(markdownLines) ? markdownLines : [];
    const fallbackMarkdownLines = (normalizedMarkdownLines.length === 0 && typeof markdown === 'string' && markdown.trim() !== '')
      ? markdown.split(/\r?\n/).map((line, idx) => ({ line_number: idx + 1, content: line }))
      : [];
    const persistedMarkdownLines = normalizedMarkdownLines.length > 0 ? normalizedMarkdownLines : fallbackMarkdownLines;
    
    const userId = getUserIdByUsername(db, username);
    if (!userId) {
      return res.status(400).json({ success: false, error: 'ユーザーが見つかりません' });
    }
    const escapedUserId = escapeSql(userId);
    const escapedUsername = escapeSql(username);
    const slideIndex = Number.isFinite(currentSlideIndex) ? currentSlideIndex : 0;
    db.run(`
      INSERT OR REPLACE INTO current_slide_state (user_id, current_slide, created_at, updated_at)
      VALUES ('${escapedUserId}', ${slideIndex}, datetime('now'), datetime('now'))
    `);

    db.run(`DELETE FROM nodes WHERE username = '${escapedUsername}'`);
    (Array.isArray(nodes) ? nodes : []).forEach((node) => {
      const nodeId = escapeSql(node?.node_id);
      const label = escapeSql(node?.label);
      if (!nodeId || !label) return;
      const xVal = Number.isFinite(Number(node?.x)) ? Number(node?.x) : null;
      const yVal = Number.isFinite(Number(node?.y)) ? Number(node?.y) : null;
      db.run(`
        INSERT OR REPLACE INTO nodes (node_id, username, label, x, y, created_at, updated_at)
        VALUES ('${nodeId}', '${escapedUsername}', '${label}', ${xVal === null ? 'NULL' : xVal}, ${yVal === null ? 'NULL' : yVal}, datetime('now'), datetime('now'))
      `);
    });

    db.run(`DELETE FROM edges WHERE username = '${escapedUsername}'`);
    (Array.isArray(edges) ? edges : []).forEach((edge) => {
      const edgeId = escapeSql(edge?.edge_id);
      if (!edgeId) return;
      const label = escapeSql(edge?.label);
      const sourceId = escapeSql(edge?.source_node_id);
      const targetId = escapeSql(edge?.target_node_id);
      const visibility = escapeSql(edge?.visibility);
      db.run(`
        INSERT OR REPLACE INTO edges (edge_id, username, label, source_node_id, target_node_id, visibility, created_at, updated_at)
        VALUES ('${edgeId}', '${escapedUsername}', '${label}', '${sourceId}', '${targetId}', '${visibility}', datetime('now'), datetime('now'))
      `);
    });

    db.run(`DELETE FROM edge_positions WHERE edge_id LIKE '${escapedUserId}_%'`);
    (Array.isArray(edgePositions) ? edgePositions : []).forEach((pos) => {
      const edgeId = escapeSql(pos?.edge_id);
      const highlightLine = Number.isFinite(Number(pos?.highlight_line)) ? Number(pos?.highlight_line) : null;
      if (!edgeId || highlightLine === null) return;
      db.run(`
        INSERT OR REPLACE INTO edge_positions (edge_id, highlight_line, created_at, updated_at)
        VALUES ('${edgeId}', ${highlightLine}, datetime('now'), datetime('now'))
      `);
    });

    db.run(`DELETE FROM edge_metacognition WHERE edge_id LIKE '${escapedUserId}_%'`);
    (Array.isArray(edgeMetacognition) ? edgeMetacognition : []).forEach((meta) => {
      const edgeId = escapeSql(meta?.edge_id);
      if (!edgeId) return;
      const metaText = escapeSql(meta?.meta_text);
      const meta1 = escapeSql(meta?.meta1);
      const meta2 = escapeSql(meta?.meta2);
      const meta3 = escapeSql(meta?.meta3);
      db.run(`
        INSERT OR REPLACE INTO edge_metacognition (edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at)
        VALUES ('${edgeId}', '${metaText}', '${meta1}', '${meta2}', '${meta3}', datetime('now'), datetime('now'))
      `);
    });

    db.run(`DELETE FROM markdown_lines WHERE user_id = '${escapedUserId}'`);
    persistedMarkdownLines.forEach((row) => {
      const lineNumber = Number.isFinite(Number(row?.line_number)) ? Number(row?.line_number) : null;
      if (lineNumber == null) return;
      const content = String(row?.content ?? '').replace(/'/g, "''");
      db.run(`
        INSERT OR REPLACE INTO markdown_lines (user_id, line_number, content, created_at, updated_at)
        VALUES ('${escapedUserId}', ${lineNumber}, '${content}', datetime('now'), datetime('now'))
      `);
    });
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
    const userId = getUserIdByUsername(db, username);
    if (!userId) {
      return res.json({ success: true, data: null });
    }
    const escapedUserId = escapeSql(userId);
    let semanticData = {};
    let standaloneNodes = [];
    let networkNodePositions = {};
    let nodes = [];
    let edges = [];
    let edgePositions = [];
    let edgeMetacognition = [];
    let markdownLines = [];
    let currentSlideIndex = 0;
    let updatedAt = null;
    
    try {
      const slideResult = db.exec(
        `SELECT current_slide, updated_at FROM current_slide_state WHERE user_id = '${escapedUserId}'`
      );
      if (slideResult.length > 0 && slideResult[0].values.length > 0) {
        currentSlideIndex = Number(slideResult[0].values[0][0]) || 0;
        updatedAt = slideResult[0].values[0][1] || null;
      }
    } catch (e) {
      console.warn('[Server] Failed to load current_slide_state');
    }

    try {
      const nodesResult = db.exec(`SELECT node_id, label, x, y FROM nodes WHERE username = '${escapedUsername}' ORDER BY rowid ASC`);
      if (nodesResult.length > 0 && nodesResult[0].values.length > 0) {
        nodes = nodesResult[0].values.map((row) => ({
          node_id: row[0],
          label: row[1],
          x: typeof row[2] === 'number' ? row[2] : undefined,
          y: typeof row[3] === 'number' ? row[3] : undefined
        }));
      }
    } catch (e) {
      console.warn('[Server] Failed to load nodes');
    }

    try {
      const edgesResult = db.exec(
        `SELECT edge_id, label, source_node_id, target_node_id, visibility FROM edges WHERE username = '${escapedUsername}' ORDER BY rowid ASC`
      );
      if (edgesResult.length > 0 && edgesResult[0].values.length > 0) {
        edges = edgesResult[0].values.map((row) => ({
          edge_id: row[0],
          label: row[1],
          source_node_id: row[2],
          target_node_id: row[3],
          visibility: row[4] || ''
        }));
      }
    } catch (e) {
      console.warn('[Server] Failed to load edges');
    }

    try {
      const positionsResult = db.exec(
        `SELECT edge_id, highlight_line FROM edge_positions WHERE edge_id LIKE '${escapedUserId}_%' ORDER BY rowid ASC`
      );
      if (positionsResult.length > 0 && positionsResult[0].values.length > 0) {
        edgePositions = positionsResult[0].values.map((row) => ({
          edge_id: row[0],
          slide_id: 0,
          highlight_line: row[1]
        }));
      }
    } catch (e) {
      console.warn('[Server] Failed to load edge_positions');
    }

    try {
      const metaResult = db.exec(
        `SELECT edge_id, meta_text, meta1, meta2, meta3 FROM edge_metacognition WHERE edge_id LIKE '${escapedUserId}_%' ORDER BY rowid ASC`
      );
      if (metaResult.length > 0 && metaResult[0].values.length > 0) {
        edgeMetacognition = metaResult[0].values.map((row) => ({
          edge_id: row[0],
          meta_text: row[1] || '',
          meta1: row[2] || '',
          meta2: row[3] || '',
          meta3: row[4] || ''
        }));
      }
    } catch (e) {
      console.warn('[Server] Failed to load edge_metacognition');
    }

    try {
      const markdownResult = db.exec(
        `SELECT line_number, content FROM markdown_lines WHERE user_id = '${escapedUserId}' ORDER BY line_number ASC`
      );
      if (markdownResult.length > 0 && markdownResult[0].values.length > 0) {
        markdownLines = markdownResult[0].values.map((value) => ({
          line_number: value[0],
          content: value[1]
        }));
      }
    } catch (e) {
      console.warn('[Server] Failed to load markdown_lines');
    }

    const hasData = nodes.length > 0 ||
      edges.length > 0 ||
      edgePositions.length > 0 ||
      edgeMetacognition.length > 0 ||
      markdownLines.length > 0 ||
      updatedAt;
    if (!hasData) {
      return res.json({ success: true, data: null });
    }

    const markdown = markdownLines.length > 0
      ? markdownLines
          .slice()
          .sort((a, b) => (a?.line_number ?? 0) - (b?.line_number ?? 0))
          .map((row) => String(row?.content ?? ''))
          .join('\n')
      : '';

    res.json({
      success: true,
      data: {
        username,
        markdown,
        semanticData,
        standaloneNodes,
        networkNodePositions,
        nodes,
        edges,
        edgePositions,
        edgeMetacognition,
        markdownLines,
        currentSlideIndex,
        updatedAt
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
      const escapedOwn = escapeSql(record.ownUsername);
      const escapedOwnUserId = escapeSql(getUserIdByUsername(db, record.ownUsername) || '');
      if (!escapedOwnUserId) {
        return;
      }
      const edgeId = escapeSql(record.tripleId);
      const startLine = toInteger(record.startLine, 0);

      db.run(
        `DELETE FROM peer_edge_links
         WHERE own_user_id = '${escapedOwnUserId}'
           AND edge_id = '${edgeId}'`
      );

      if (startLine > 0) {
        db.run(
          `INSERT OR REPLACE INTO peer_edge_links (
            own_user_id,
            edge_id,
            highlight_line,
            created_at,
            updated_at
          ) VALUES (
            '${escapedOwnUserId}',
            '${edgeId}',
            ${startLine},
            datetime('now'),
            datetime('now')
          )`
        );
      }

      db.run(
        `INSERT OR REPLACE INTO peer_edge_metacognition (
          own_user_id,
          edge_id,
          meta_text,
          meta1,
          meta2,
          meta3,
          created_at,
          updated_at
        ) VALUES (
          '${escapedOwnUserId}',
          '${edgeId}',
          '${escapeSql(record.metaCognition)}',
          '${escapeSql(record.metaCognition1)}',
          '${escapeSql(record.metaCognition2)}',
          '${escapeSql(record.metaCognition3)}',
          datetime('now'),
          datetime('now')
        )`
      );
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
    const ownUserId = getUserIdByUsername(db, ownUsername);
    if (!ownUserId) {
      return res.json({ success: true, records: [] });
    }
    const escapedOwnUserId = escapeSql(ownUserId);
    const metaQuery = `
      SELECT edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at
      FROM peer_edge_metacognition
      WHERE own_user_id = '${escapedOwnUserId}'
      ORDER BY updated_at DESC
    `;
    const metaResult = db.exec(metaQuery);
    const edgeIdFilter = (metaResult[0]?.values || [])
      .map((row) => row[0])
      .filter((edgeId) => edgeId)
      .map((edgeId) => `'${escapeSql(edgeId)}'`);
    const linkQuery = edgeIdFilter.length > 0
      ? `SELECT edge_id, highlight_line, created_at, updated_at
         FROM peer_edge_links
         WHERE own_user_id = '${escapedOwnUserId}' AND edge_id IN (${edgeIdFilter.join(',')})
         ORDER BY updated_at DESC`
      : `SELECT edge_id, highlight_line, created_at, updated_at
         FROM peer_edge_links
         WHERE own_user_id = '${escapedOwnUserId}'
         ORDER BY updated_at DESC`;
    const linkResult = db.exec(linkQuery);

    const linkMap = new Map();
    (linkResult[0]?.values || []).forEach((row) => {
      const edgeId = row[0];
      if (!edgeId) return;
      const key = String(edgeId);
      const line = toInteger(row[1], 0);
      const existing = linkMap.get(key);
      if (!existing) {
        linkMap.set(key, {
          ownUsername,
          peerUsername,
          startLine: line,
          endLine: line,
          visibility: '',
          createdAt: row[2],
          updatedAt: row[3]
        });
        return;
      }
      existing.startLine = Math.min(existing.startLine, line);
      existing.endLine = Math.max(existing.endLine, line);
      existing.updatedAt = row[3] || existing.updatedAt;
    });

    const metaMap = new Map();
    (metaResult[0]?.values || []).forEach((row) => {
      const edgeId = row[0];
      if (!edgeId) return;
      metaMap.set(String(edgeId), {
        ownUsername,
        peerUsername,
        metaCognition: row[1] || '',
        metaCognition1: row[2] || '',
        metaCognition2: row[3] || '',
        metaCognition3: row[4] || '',
        createdAt: row[5],
        updatedAt: row[6]
      });
    });

    const edgeIds = new Set([...linkMap.keys(), ...metaMap.keys()]);
    const records = Array.from(edgeIds).map((edgeId) => {
      const link = linkMap.get(edgeId);
      const meta = metaMap.get(edgeId);
      const updatedAt = meta?.updatedAt || link?.updatedAt || null;
      const createdAt = meta?.createdAt || link?.createdAt || null;
      return {
        ownUsername: link?.ownUsername || meta?.ownUsername || ownUsername,
        peerUsername: link?.peerUsername || meta?.peerUsername || peerUsername,
        tripleId: edgeId,
        slideIndex: 0,
        startLine: link?.startLine ?? 0,
        endLine: link?.endLine ?? 0,
        subject: '',
        subjectPosition: 0,
        predicate: '',
        object: '',
        objectPosition: 0,
        visibility: link?.visibility || '',
        metaCognition: meta?.metaCognition || '',
        metaCognition1: meta?.metaCognition1 || '',
        metaCognition2: meta?.metaCognition2 || '',
        metaCognition3: meta?.metaCognition3 || '',
        isInference: true,
        createdAt,
        updatedAt
      };
    });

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
      SELECT users.username, MAX(peer_edge_metacognition.updated_at) AS latest_at
      FROM peer_edge_metacognition
      LEFT JOIN users ON peer_edge_metacognition.own_user_id = users.user_id
      GROUP BY users.username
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
        user_id TEXT PRIMARY KEY,
        username TEXT UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);
    try {
      const userInfo = db.exec(`PRAGMA table_info(users);`);
      const columns = userInfo[0]?.values || [];
      const hasUserId = columns.some((row) => row[1] === 'user_id');
      const userIdPk = columns.some((row) => row[1] === 'user_id' && row[5] === 1);
      if (!hasUserId || !userIdPk) {
        db.run(`
          CREATE TABLE IF NOT EXISTS users_new (
            user_id TEXT PRIMARY KEY,
            username TEXT UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
          )
        `);
        const existingUsers = hasUserId
          ? db.exec(`SELECT username, user_id, password_hash, created_at FROM users`)
          : db.exec(`SELECT username, password_hash, created_at FROM users`);
        if (existingUsers.length > 0) {
          existingUsers[0].values.forEach((row) => {
            const username = row[0];
            const userId = hasUserId ? (row[1] || generateUserId()) : generateUserId();
            const passwordHash = hasUserId ? (row[2] || '') : (row[1] || '');
            const createdAt = hasUserId ? (row[3] || null) : (row[2] || null);
            db.run(
              `INSERT OR REPLACE INTO users_new (user_id, username, password_hash, created_at)
               VALUES ('${escapeSql(userId)}', '${escapeSql(username)}', '${escapeSql(passwordHash)}', ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"})`
            );
          });
        }
        db.run(`DROP TABLE users`);
        db.run(`ALTER TABLE users_new RENAME TO users`);
      }
    } catch (error) {
      console.warn('[Server] Failed to migrate users table', error);
    }
    try {
      db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_user_id ON users(user_id);`);
      db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);`);
    } catch (error) {
      console.warn('[Server] Failed to create users indexes', error);
    }
    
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

    const currentSlideSchema = `
      CREATE TABLE IF NOT EXISTS current_slide_state (
        user_id TEXT PRIMARY KEY,
        current_slide INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `;
    const nodesSchema = `
      CREATE TABLE IF NOT EXISTS nodes (
        node_id TEXT PRIMARY KEY,
        username TEXT,
        label TEXT NOT NULL,
        x REAL,
        y REAL,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `;
    const edgesSchema = `
      CREATE TABLE IF NOT EXISTS edges (
        edge_id TEXT PRIMARY KEY,
        username TEXT,
        label TEXT,
        source_node_id TEXT,
        target_node_id TEXT,
        visibility TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `;
    const edgePositionsSchema = `
      CREATE TABLE IF NOT EXISTS edge_positions (
        edge_id TEXT PRIMARY KEY,
        highlight_line INTEGER,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `;
    const edgeMetaSchema = `
      CREATE TABLE IF NOT EXISTS edge_metacognition (
        edge_id TEXT PRIMARY KEY,
        meta_text TEXT,
        meta1 TEXT,
        meta2 TEXT,
        meta3 TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `;
    const markdownSchema = `
      CREATE TABLE IF NOT EXISTS markdown_lines (
        user_id TEXT NOT NULL,
        line_number INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, line_number)
      )
    `;

    db.run(currentSlideSchema);
    db.run(nodesSchema);
    db.run(edgesSchema);
    db.run(edgePositionsSchema);
    db.run(edgeMetaSchema);
    db.run(markdownSchema);

    migrateUserScopedTable(
      db,
      'current_slide_state',
      currentSlideSchema,
      `SELECT current_slide_state.username, current_slide_state.current_slide, current_slide_state.created_at, current_slide_state.updated_at, users.user_id
       FROM current_slide_state
       JOIN users ON current_slide_state.username = users.username`,
      (row) => {
        const username = row[0];
        const slide = row[1] ?? 0;
        const createdAt = row[2] || null;
        const updatedAt = row[3] || null;
        const userId = row[4] || generateUserId();
        db.run(
          `INSERT OR REPLACE INTO current_slide_state_new (user_id, current_slide, created_at, updated_at)
           VALUES ('${escapeSql(userId)}', ${Number(slide) || 0}, ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"}, ${updatedAt ? `'${escapeSql(updatedAt)}'` : "datetime('now')"})`
        );
      }
    );

    try {
      const nodesInfo = db.exec(`PRAGMA table_info(nodes);`);
      const nodesColumns = nodesInfo[0]?.values || [];
      const hasNodeIdPk = nodesColumns.some((row) => row[1] === 'node_id' && row[5] === 1);
      const hasUserIdCol = nodesColumns.some((row) => row[1] === 'user_id');
      const hasUsernameCol = nodesColumns.some((row) => row[1] === 'username');
      if (!hasNodeIdPk || hasUserIdCol) {
        db.run(nodesSchema.replace(/CREATE TABLE IF NOT EXISTS\s+([^\s]+)/i, 'CREATE TABLE IF NOT EXISTS $1_new'));
        const baseSelect = [
          'nodes.node_id',
          'nodes.label',
          'nodes.x',
          'nodes.y',
          'nodes.created_at',
          'nodes.updated_at',
          hasUsernameCol ? 'nodes.username' : 'NULL AS username',
          'users.username AS resolved_username'
        ].join(', ');
        const joinClause = hasUserIdCol ? 'LEFT JOIN users ON nodes.user_id = users.user_id' : 'LEFT JOIN users ON 1=0';
        const nodesRows = db.exec(`SELECT ${baseSelect} FROM nodes ${joinClause}`);
        if (nodesRows.length > 0) {
          nodesRows[0].values.forEach((row) => {
            const nodeId = row[0];
            const label = row[1];
            const xVal = row[2];
            const yVal = row[3];
            const createdAt = row[4] || null;
            const updatedAt = row[5] || null;
            const existingUsername = row[6] || row[7] || null;
            if (!nodeId || !label) return;
            db.run(
              `INSERT OR REPLACE INTO nodes_new (node_id, username, label, x, y, created_at, updated_at)
               VALUES ('${escapeSql(nodeId)}', ${existingUsername ? `'${escapeSql(existingUsername)}'` : 'NULL'}, '${escapeSql(label)}', ${xVal == null ? 'NULL' : xVal}, ${yVal == null ? 'NULL' : yVal}, ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"}, ${updatedAt ? `'${escapeSql(updatedAt)}'` : "datetime('now')"})`
            );
          });
        }
        db.run(`DROP TABLE nodes`);
        db.run(`ALTER TABLE nodes_new RENAME TO nodes`);
      }
    } catch (error) {
      console.warn('[Server] Failed to migrate nodes', error);
    }

    try {
      const edgesInfo = db.exec(`PRAGMA table_info(edges);`);
      const edgesColumns = edgesInfo[0]?.values || [];
      const hasEdgeIdPk = edgesColumns.some((row) => row[1] === 'edge_id' && row[5] === 1);
      const hasUsernameCol = edgesColumns.some((row) => row[1] === 'username');
      const hasUserIdCol = edgesColumns.some((row) => row[1] === 'user_id');
      if (!hasEdgeIdPk || hasUserIdCol) {
        db.run(edgesSchema.replace(/CREATE TABLE IF NOT EXISTS\s+([^\s]+)/i, 'CREATE TABLE IF NOT EXISTS $1_new'));
        const baseSelect = [
          'edges.edge_id',
          'edges.label',
          'edges.source_node_id',
          'edges.target_node_id',
          'edges.visibility',
          'edges.created_at',
          'edges.updated_at',
          hasUsernameCol ? 'edges.username' : 'NULL AS username',
          'users.username AS resolved_username'
        ].join(', ');
        const joinClause = hasUserIdCol ? 'LEFT JOIN users ON edges.user_id = users.user_id' : 'LEFT JOIN users ON 1=0';
        const edgesRows = db.exec(`SELECT ${baseSelect} FROM edges ${joinClause}`);
        if (edgesRows.length > 0) {
          edgesRows[0].values.forEach((row) => {
            const edgeId = row[0];
            if (!edgeId) return;
            const label = row[1] || '';
            const sourceId = row[2] || '';
            const targetId = row[3] || '';
            const visibility = row[4] || '';
            const createdAt = row[5] || null;
            const updatedAt = row[6] || null;
            const existingUsername = row[7] || row[8] || null;
            db.run(
              `INSERT OR REPLACE INTO edges_new (edge_id, username, label, source_node_id, target_node_id, visibility, created_at, updated_at)
               VALUES ('${escapeSql(edgeId)}', ${existingUsername ? `'${escapeSql(existingUsername)}'` : 'NULL'}, '${escapeSql(label)}', '${escapeSql(sourceId)}', '${escapeSql(targetId)}', '${escapeSql(visibility)}', ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"}, ${updatedAt ? `'${escapeSql(updatedAt)}'` : "datetime('now')"})`
            );
          });
        }
        db.run(`DROP TABLE edges`);
        db.run(`ALTER TABLE edges_new RENAME TO edges`);
      }
    } catch (error) {
      console.warn('[Server] Failed to migrate edges', error);
    }

    try {
      const edgePosInfo = db.exec(`PRAGMA table_info(edge_positions);`);
      const edgePosColumns = edgePosInfo[0]?.values || [];
      const hasEdgeIdPk = edgePosColumns.some((row) => row[1] === 'edge_id' && row[5] === 1);
      const hasSlideId = edgePosColumns.some((row) => row[1] === 'slide_id');
      const hasUserIdCol = edgePosColumns.some((row) => row[1] === 'user_id');
      const hasUsernameCol = edgePosColumns.some((row) => row[1] === 'username');
      if (!hasEdgeIdPk || hasSlideId || hasUserIdCol || hasUsernameCol) {
        db.run(edgePositionsSchema.replace(/CREATE TABLE IF NOT EXISTS\s+([^\s]+)/i, 'CREATE TABLE IF NOT EXISTS $1_new'));
        const baseSelect = [
          'edge_positions.edge_id',
          'edge_positions.highlight_line',
          'edge_positions.created_at',
          'edge_positions.updated_at',
          hasUsernameCol ? 'edge_positions.username' : 'NULL AS username'
        ].join(', ');
        const edgePosRows = db.exec(`SELECT ${baseSelect} FROM edge_positions`);
        if (edgePosRows.length > 0) {
          edgePosRows[0].values.forEach((row) => {
            const edgeId = row[0];
            const highlightLine = row[1];
            const createdAt = row[2] || null;
            const updatedAt = row[3] || null;
            if (!edgeId || highlightLine == null) return;
            db.run(
              `INSERT OR REPLACE INTO edge_positions_new (edge_id, highlight_line, created_at, updated_at)
               VALUES ('${escapeSql(edgeId)}', ${Number(highlightLine)}, ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"}, ${updatedAt ? `'${escapeSql(updatedAt)}'` : "datetime('now')"})`
            );
          });
        }
        db.run(`DROP TABLE edge_positions`);
        db.run(`ALTER TABLE edge_positions_new RENAME TO edge_positions`);
      }
    } catch (error) {
      console.warn('[Server] Failed to migrate edge_positions', error);
    }

    try {
      const edgeMetaInfo = db.exec(`PRAGMA table_info(edge_metacognition);`);
      const edgeMetaColumns = edgeMetaInfo[0]?.values || [];
      const hasEdgeIdPk = edgeMetaColumns.some((row) => row[1] === 'edge_id' && row[5] === 1);
      const hasUserIdCol = edgeMetaColumns.some((row) => row[1] === 'user_id');
      const hasUsernameCol = edgeMetaColumns.some((row) => row[1] === 'username');
      if (!hasEdgeIdPk || hasUserIdCol || hasUsernameCol) {
        db.run(edgeMetaSchema.replace(/CREATE TABLE IF NOT EXISTS\s+([^\s]+)/i, 'CREATE TABLE IF NOT EXISTS $1_new'));
        const baseSelect = [
          'edge_metacognition.edge_id',
          'edge_metacognition.meta_text',
          'edge_metacognition.meta1',
          'edge_metacognition.meta2',
          'edge_metacognition.meta3',
          'edge_metacognition.created_at',
          'edge_metacognition.updated_at',
          hasUsernameCol ? 'edge_metacognition.username' : 'NULL AS username'
        ].join(', ');
        const edgeMetaRows = db.exec(`SELECT ${baseSelect} FROM edge_metacognition`);
        if (edgeMetaRows.length > 0) {
          edgeMetaRows[0].values.forEach((row) => {
            const edgeId = row[0];
            if (!edgeId) return;
            const metaText = row[1] || '';
            const meta1 = row[2] || '';
            const meta2 = row[3] || '';
            const meta3 = row[4] || '';
            const createdAt = row[5] || null;
            const updatedAt = row[6] || null;
            db.run(
              `INSERT OR REPLACE INTO edge_metacognition_new (edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at)
               VALUES ('${escapeSql(edgeId)}', '${escapeSql(metaText)}', '${escapeSql(meta1)}', '${escapeSql(meta2)}', '${escapeSql(meta3)}', ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"}, ${updatedAt ? `'${escapeSql(updatedAt)}'` : "datetime('now')"})`
            );
          });
        }
        db.run(`DROP TABLE edge_metacognition`);
        db.run(`ALTER TABLE edge_metacognition_new RENAME TO edge_metacognition`);
      }
    } catch (error) {
      console.warn('[Server] Failed to migrate edge_metacognition', error);
    }

    migrateUserScopedTable(
      db,
      'markdown_lines',
      markdownSchema,
      `SELECT markdown_lines.username, markdown_lines.line_number, markdown_lines.content, markdown_lines.created_at, markdown_lines.updated_at, users.user_id
       FROM markdown_lines
       JOIN users ON markdown_lines.username = users.username`,
      (row) => {
        const lineNumber = row[1];
        const content = row[2] || '';
        const createdAt = row[3] || null;
        const updatedAt = row[4] || null;
        const userId = row[5] || generateUserId();
        if (lineNumber == null) return;
        db.run(
          `INSERT OR REPLACE INTO markdown_lines_new (user_id, line_number, content, created_at, updated_at)
           VALUES ('${escapeSql(userId)}', ${Number(lineNumber)}, '${escapeSql(content)}', ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"}, ${updatedAt ? `'${escapeSql(updatedAt)}'` : "datetime('now')"})`
        );
      }
    );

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

    db.run(`
      CREATE TABLE IF NOT EXISTS peer_edge_links (
        own_user_id TEXT NOT NULL,
        edge_id TEXT NOT NULL,
        highlight_line INTEGER,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (own_user_id, edge_id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS peer_edge_metacognition (
        own_user_id TEXT NOT NULL,
        edge_id TEXT NOT NULL,
        meta_text TEXT,
        meta1 TEXT,
        meta2 TEXT,
        meta3 TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (own_user_id, edge_id)
      )
    `);

    try {
      const peerMetaInfo = db.exec(`PRAGMA table_info(peer_edge_metacognition);`);
      const peerMetaCols = peerMetaInfo[0]?.values || [];
      const hasOwnUserId = peerMetaCols.some((row) => row[1] === 'own_user_id');
      const hasPeerUsername = peerMetaCols.some((row) => row[1] === 'peer_username');
      const hasOwnUsername = peerMetaCols.some((row) => row[1] === 'own_username');
      const needsMigration = !hasOwnUserId || hasPeerUsername || hasOwnUsername;
      if (needsMigration) {
        db.run(`
          CREATE TABLE IF NOT EXISTS peer_edge_metacognition_new (
            own_user_id TEXT NOT NULL,
            edge_id TEXT NOT NULL,
            meta_text TEXT,
            meta1 TEXT,
            meta2 TEXT,
            meta3 TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now')),
            PRIMARY KEY (own_user_id, edge_id)
          )
        `);
        const oldRows = db.exec(
          `SELECT own_username, edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at
           FROM peer_edge_metacognition`
        );
        if (oldRows.length > 0) {
          oldRows[0].values.forEach((row) => {
            const own = row[0];
            const edgeId = row[1];
            if (!own || !edgeId) return;
            const ownUserId = getUserIdByUsername(db, own) || '';
            if (!ownUserId) return;
            const metaText = row[2] || '';
            const meta1 = row[3] || '';
            const meta2 = row[4] || '';
            const meta3 = row[5] || '';
            const createdAt = row[6] || null;
            const updatedAt = row[7] || null;
            db.run(
              `INSERT OR REPLACE INTO peer_edge_metacognition_new (own_user_id, edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at)
               VALUES ('${escapeSql(ownUserId)}', '${escapeSql(edgeId)}', '${escapeSql(metaText)}', '${escapeSql(meta1)}', '${escapeSql(meta2)}', '${escapeSql(meta3)}', ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"}, ${updatedAt ? `'${escapeSql(updatedAt)}'` : "datetime('now')"})`
            );
          });
        }
        db.run(`DROP TABLE peer_edge_metacognition`);
        db.run(`ALTER TABLE peer_edge_metacognition_new RENAME TO peer_edge_metacognition`);
      }
    } catch (error) {
      console.warn('[Server] Failed to migrate peer_edge_metacognition', error);
    }

    try {
      const peerLinksInfo = db.exec(`PRAGMA table_info(peer_edge_links);`);
      const peerLinksCols = peerLinksInfo[0]?.values || [];
      const hasPeerUsername = peerLinksCols.some((row) => row[1] === 'peer_username');
      const hasOwnUserId = peerLinksCols.some((row) => row[1] === 'own_user_id');
      const hasVisibility = peerLinksCols.some((row) => row[1] === 'visibility');
      const needsMigration = hasPeerUsername || !hasOwnUserId || hasVisibility;
      if (needsMigration) {
        db.run(`
          CREATE TABLE IF NOT EXISTS peer_edge_links_new (
            own_user_id TEXT NOT NULL,
            edge_id TEXT NOT NULL,
            highlight_line INTEGER,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now')),
            PRIMARY KEY (own_user_id, edge_id)
          )
        `);
        const oldRows = db.exec(
          `SELECT own_username, edge_id, MIN(highlight_line) AS highlight_line, MAX(created_at) AS created_at, MAX(updated_at) AS updated_at
           FROM peer_edge_links
           WHERE edge_id IS NOT NULL
           GROUP BY own_username, edge_id`
        );
        if (oldRows.length > 0) {
          oldRows[0].values.forEach((row) => {
            const own = row[0];
            const edgeId = row[1];
            const line = row[2];
            const createdAt = row[3] || null;
            const updatedAt = row[4] || null;
            if (!own || !edgeId || line == null) return;
            const ownUserId = getUserIdByUsername(db, own) || '';
            if (!ownUserId) return;
            db.run(
              `INSERT OR REPLACE INTO peer_edge_links_new (own_user_id, edge_id, highlight_line, created_at, updated_at)
               VALUES ('${escapeSql(ownUserId)}', '${escapeSql(edgeId)}', ${Number(line)}, ${createdAt ? `'${escapeSql(createdAt)}'` : "datetime('now')"}, ${updatedAt ? `'${escapeSql(updatedAt)}'` : "datetime('now')"})`
            );
          });
        }
        db.run(`DROP TABLE peer_edge_links`);
        db.run(`ALTER TABLE peer_edge_links_new RENAME TO peer_edge_links`);
      }
    } catch (error) {
      console.warn('[Server] Failed to migrate peer_edge_links', error);
    }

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
