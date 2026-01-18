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
    
    const escapedUsername = username.replace(/'/g, "''");
    const slideIndex = Number.isFinite(currentSlideIndex) ? currentSlideIndex : 0;
    db.run(`
      INSERT OR REPLACE INTO current_slide_state (username, current_slide, created_at, updated_at)
      VALUES ('${escapedUsername}', ${slideIndex}, datetime('now'), datetime('now'))
    `);

    db.run(`DELETE FROM nodes WHERE username = '${escapedUsername}'`);
    (Array.isArray(nodes) ? nodes : []).forEach((node) => {
      const nodeId = escapeSql(node?.node_id);
      const label = escapeSql(node?.label);
      if (!nodeId || !label) return;
      const xVal = Number.isFinite(Number(node?.x)) ? Number(node?.x) : null;
      const yVal = Number.isFinite(Number(node?.y)) ? Number(node?.y) : null;
      db.run(`
        INSERT OR REPLACE INTO nodes (username, node_id, label, x, y, created_at, updated_at)
        VALUES ('${escapedUsername}', '${nodeId}', '${label}', ${xVal === null ? 'NULL' : xVal}, ${yVal === null ? 'NULL' : yVal}, datetime('now'), datetime('now'))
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
        INSERT OR REPLACE INTO edges (username, edge_id, label, source_node_id, target_node_id, visibility, created_at, updated_at)
        VALUES ('${escapedUsername}', '${edgeId}', '${label}', '${sourceId}', '${targetId}', '${visibility}', datetime('now'), datetime('now'))
      `);
    });

    db.run(`DELETE FROM edge_positions WHERE username = '${escapedUsername}'`);
    (Array.isArray(edgePositions) ? edgePositions : []).forEach((pos) => {
      const edgeId = escapeSql(pos?.edge_id);
      const slideId = Number.isFinite(Number(pos?.slide_id)) ? Number(pos?.slide_id) : null;
      const highlightLine = Number.isFinite(Number(pos?.highlight_line)) ? Number(pos?.highlight_line) : null;
      if (!edgeId || slideId === null || highlightLine === null) return;
      db.run(`
        INSERT OR REPLACE INTO edge_positions (username, edge_id, slide_id, highlight_line, created_at, updated_at)
        VALUES ('${escapedUsername}', '${edgeId}', ${slideId}, ${highlightLine}, datetime('now'), datetime('now'))
      `);
    });

    db.run(`DELETE FROM edge_metacognition WHERE username = '${escapedUsername}'`);
    (Array.isArray(edgeMetacognition) ? edgeMetacognition : []).forEach((meta) => {
      const edgeId = escapeSql(meta?.edge_id);
      if (!edgeId) return;
      const metaText = escapeSql(meta?.meta_text);
      const meta1 = escapeSql(meta?.meta1);
      const meta2 = escapeSql(meta?.meta2);
      const meta3 = escapeSql(meta?.meta3);
      db.run(`
        INSERT OR REPLACE INTO edge_metacognition (username, edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at)
        VALUES ('${escapedUsername}', '${edgeId}', '${metaText}', '${meta1}', '${meta2}', '${meta3}', datetime('now'), datetime('now'))
      `);
    });

    db.run(`DELETE FROM markdown_lines WHERE username = '${escapedUsername}'`);
    persistedMarkdownLines.forEach((row) => {
      const lineNumber = Number.isFinite(Number(row?.line_number)) ? Number(row?.line_number) : null;
      if (lineNumber == null) return;
      const content = String(row?.content ?? '').replace(/'/g, "''");
      db.run(`
        INSERT OR REPLACE INTO markdown_lines (username, line_number, content, created_at, updated_at)
        VALUES ('${escapedUsername}', ${lineNumber}, '${content}', datetime('now'), datetime('now'))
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
    const escapedUsername = username.replace(/'/g, "''");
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
        `SELECT current_slide, updated_at FROM current_slide_state WHERE username = '${escapedUsername}'`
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
        `SELECT edge_id, slide_id, highlight_line FROM edge_positions WHERE username = '${escapedUsername}' ORDER BY rowid ASC`
      );
      if (positionsResult.length > 0 && positionsResult[0].values.length > 0) {
        edgePositions = positionsResult[0].values.map((row) => ({
          edge_id: row[0],
          slide_id: row[1],
          highlight_line: row[2]
        }));
      }
    } catch (e) {
      console.warn('[Server] Failed to load edge_positions');
    }

    try {
      const metaResult = db.exec(
        `SELECT edge_id, meta_text, meta1, meta2, meta3 FROM edge_metacognition WHERE username = '${escapedUsername}' ORDER BY rowid ASC`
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
        `SELECT line_number, content FROM markdown_lines WHERE username = '${escapedUsername}' ORDER BY line_number ASC`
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
      const escapedPeer = escapeSql(record.peerUsername);
      const edgeId = escapeSql(record.tripleId);
      const slideIndex = Number.isFinite(Number(record.slideIndex)) ? Number(record.slideIndex) : null;
      const startLine = toInteger(record.startLine, 0);
      const endLine = toInteger(record.endLine, startLine);
      const visibility = escapeSql(record.visibility);

      if (slideIndex !== null) {
        db.run(
          `DELETE FROM peer_edge_links
           WHERE own_username = '${escapedOwn}'
             AND peer_username = '${escapedPeer}'
             AND edge_id = '${edgeId}'
             AND slide_id = ${slideIndex}`
        );
      } else {
        db.run(
          `DELETE FROM peer_edge_links
           WHERE own_username = '${escapedOwn}'
             AND peer_username = '${escapedPeer}'
             AND edge_id = '${edgeId}'`
        );
      }

      if (slideIndex !== null && startLine > 0) {
        const resolvedEnd = endLine > 0 ? endLine : startLine;
        for (let line = startLine; line <= resolvedEnd; line += 1) {
          db.run(
            `INSERT OR REPLACE INTO peer_edge_links (
              own_username,
              peer_username,
              edge_id,
              slide_id,
              highlight_line,
              visibility,
              created_at,
              updated_at
            ) VALUES (
              '${escapedOwn}',
              '${escapedPeer}',
              '${edgeId}',
              ${slideIndex},
              ${line},
              '${visibility}',
              datetime('now'),
              datetime('now')
            )`
          );
        }
      }

      db.run(
        `INSERT OR REPLACE INTO peer_edge_metacognition (
          own_username,
          peer_username,
          edge_id,
          meta_text,
          meta1,
          meta2,
          meta3,
          created_at,
          updated_at
        ) VALUES (
          '${escapedOwn}',
          '${escapedPeer}',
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
    const escapedOwn = escapeSql(ownUsername);
    const escapedPeer = escapeSql(peerUsername);
    const linkQuery = `
      SELECT own_username, peer_username, edge_id, slide_id, highlight_line, visibility, created_at, updated_at
      FROM peer_edge_links
      WHERE own_username = '${escapedOwn}' AND peer_username = '${escapedPeer}'
      ORDER BY updated_at DESC
    `;
    const metaQuery = `
      SELECT own_username, peer_username, edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at
      FROM peer_edge_metacognition
      WHERE own_username = '${escapedOwn}' AND peer_username = '${escapedPeer}'
      ORDER BY updated_at DESC
    `;
    const linkResult = db.exec(linkQuery);
    const metaResult = db.exec(metaQuery);

    const linkMap = new Map();
    (linkResult[0]?.values || []).forEach((row) => {
      const edgeId = row[2];
      if (!edgeId) return;
      const key = String(edgeId);
      const slideId = toInteger(row[3], 0);
      const line = toInteger(row[4], 0);
      const visibility = row[5] || '';
      const existing = linkMap.get(key);
      if (!existing) {
        linkMap.set(key, {
          ownUsername: row[0],
          peerUsername: row[1],
          slideIndex: slideId,
          startLine: line,
          endLine: line,
          visibility,
          createdAt: row[6],
          updatedAt: row[7]
        });
        return;
      }
      if (existing.slideIndex !== slideId) {
        return;
      }
      existing.startLine = Math.min(existing.startLine, line);
      existing.endLine = Math.max(existing.endLine, line);
      if (visibility) {
        existing.visibility = visibility;
      }
      existing.updatedAt = row[7] || existing.updatedAt;
    });

    const metaMap = new Map();
    (metaResult[0]?.values || []).forEach((row) => {
      const edgeId = row[2];
      if (!edgeId) return;
      metaMap.set(String(edgeId), {
        ownUsername: row[0],
        peerUsername: row[1],
        metaCognition: row[3] || '',
        metaCognition1: row[4] || '',
        metaCognition2: row[5] || '',
        metaCognition3: row[6] || '',
        createdAt: row[7],
        updatedAt: row[8]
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
        slideIndex: link?.slideIndex ?? 0,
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
      SELECT own_username, MAX(updated_at) AS latest_at
      FROM (
        SELECT own_username, updated_at FROM peer_edge_links WHERE peer_username = '${escapedPeer}'
        UNION ALL
        SELECT own_username, updated_at FROM peer_edge_metacognition WHERE peer_username = '${escapedPeer}'
      )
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
      CREATE TABLE IF NOT EXISTS current_slide_state (
        username TEXT PRIMARY KEY,
        current_slide INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS nodes (
        username TEXT NOT NULL,
        node_id TEXT NOT NULL,
        label TEXT NOT NULL,
        x REAL,
        y REAL,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (username, node_id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS edges (
        username TEXT NOT NULL,
        edge_id TEXT NOT NULL,
        label TEXT,
        source_node_id TEXT,
        target_node_id TEXT,
        visibility TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (username, edge_id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS edge_positions (
        username TEXT NOT NULL,
        edge_id TEXT NOT NULL,
        slide_id INTEGER,
        highlight_line INTEGER,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (username, edge_id, slide_id, highlight_line)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS edge_metacognition (
        username TEXT NOT NULL,
        edge_id TEXT NOT NULL,
        meta_text TEXT,
        meta1 TEXT,
        meta2 TEXT,
        meta3 TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (username, edge_id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS markdown_lines (
        username TEXT NOT NULL,
        line_number INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (username, line_number)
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

    db.run(`
      CREATE TABLE IF NOT EXISTS peer_edge_links (
        own_username TEXT NOT NULL,
        peer_username TEXT NOT NULL,
        edge_id TEXT NOT NULL,
        slide_id INTEGER,
        highlight_line INTEGER,
        visibility TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (own_username, peer_username, edge_id, slide_id, highlight_line)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS peer_edge_metacognition (
        own_username TEXT NOT NULL,
        peer_username TEXT NOT NULL,
        edge_id TEXT NOT NULL,
        meta_text TEXT,
        meta1 TEXT,
        meta2 TEXT,
        meta3 TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (own_username, peer_username, edge_id)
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
