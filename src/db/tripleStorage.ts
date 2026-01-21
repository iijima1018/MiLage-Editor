import initSqlJs, { Database } from 'sql.js';

export type TripleRecord = {
  tripleId: string;              // UUID
  username: string;
  slideIndex: number;
  startLine: number;
  endLine: number;
  subject: string;
  subjectPosition: number;
  predicate: string;
  object: string;
  objectPosition: number;
  visibility?: 'explicit' | 'implicit' | '';
  metaCognition: string;
  metaCognition1?: string;
  metaCognition2?: string;
  metaCognition3?: string;
  createdAt: string;
  updatedAt: string;
};

export type PeerTripleRecord = {
  ownUsername: string;
  peerUsername: string;
  tripleId: string; // UUID
  slideIndex?: number;
  startLine?: number;
  endLine?: number;
  selectedLines?: string; // カンマ区切りの行番号リスト（例: "1,3,5"）
  subject: string;
  subjectPosition: number;
  predicate: string;
  object: string;
  objectPosition: number;
  visibility?: 'explicit' | 'implicit' | '';
  metaCognition?: string;
  metaCognition1?: string;
  metaCognition2?: string;
  metaCognition3?: string;
  createdAt?: string;
  updatedAt?: string;
  isInference?: boolean;
};

const TRIPLE_TABLE = 'triple_records';
const PEER_TRIPLE_TABLE = 'peer_triple_records';
const PEER_EDGE_LINKS_TABLE = 'peer_edge_links';
const PEER_EDGE_META_TABLE = 'peer_edge_metacognition';
let dbPromise: Promise<Database> | null = null;

const normalizeVisibility = (value: unknown): 'explicit' | 'implicit' | '' => {
  return value === 'explicit' || value === 'implicit' ? value : '';
};

const hasWindow = typeof window !== 'undefined';

const ensureVisibilityColumn = (db: Database) => {
  try {
    const result = db.exec(`PRAGMA table_info(${TRIPLE_TABLE});`);
    const hasColumn = result.some((table) => Array.isArray(table.values) && table.values.some((row) => row[1] === 'visibility'));
    if (!hasColumn) {
      db.run(`ALTER TABLE ${TRIPLE_TABLE} ADD COLUMN visibility TEXT;`);
    }
  } catch (error) {
    console.warn('[tripleStorage] Failed to ensure visibility column', error);
  }
};

const ensurePeerInferenceFlagColumn = (db: Database) => {
  try {
    const result = db.exec(`PRAGMA table_info(${PEER_TRIPLE_TABLE});`);
    const hasColumn = result.some((table) => Array.isArray(table.values) && table.values.some((row) => row[1] === 'is_inference'));
    if (!hasColumn) {
      db.run(`ALTER TABLE ${PEER_TRIPLE_TABLE} ADD COLUMN is_inference INTEGER DEFAULT 0;`);
    }
  } catch (error) {
    console.warn('[tripleStorage] Failed to ensure peer inference flag column', error);
  }
};

const ensurePeerMetaCognitionColumn = (db: Database) => {
  try {
    const result = db.exec(`PRAGMA table_info(${PEER_TRIPLE_TABLE});`);
    const hasColumn = result.some((table) => Array.isArray(table.values) && table.values.some((row) => row[1] === 'meta_cognition'));
    if (!hasColumn) {
      db.run(`ALTER TABLE ${PEER_TRIPLE_TABLE} ADD COLUMN meta_cognition TEXT;`);
    }
  } catch (error) {
    console.warn('[tripleStorage] Failed to ensure peer meta_cognition column', error);
  }
};

const getDatabase = async (): Promise<Database | null> => {
  if (!hasWindow) return null;
  if (!dbPromise) {
    dbPromise = (async () => {
      const SQL = await initSqlJs({
        locateFile: (file) => `${import.meta.env.BASE_URL}${file}`
      });
      const db = new SQL.Database();
      db.run(`CREATE TABLE IF NOT EXISTS ${TRIPLE_TABLE} (
        username TEXT NOT NULL,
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
        PRIMARY KEY (username, triple_id)
      );`);
      // peer_triple_records: own_username + peer_username + triple_id as composite primary key
      db.run(`CREATE TABLE IF NOT EXISTS ${PEER_TRIPLE_TABLE} (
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
      );`);
      db.run(`CREATE TABLE IF NOT EXISTS ${PEER_EDGE_LINKS_TABLE} (
        own_username TEXT NOT NULL,
        peer_username TEXT NOT NULL,
        edge_id TEXT NOT NULL,
        highlight_line INTEGER,
        visibility TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (own_username, peer_username, edge_id, highlight_line)
      );`);
      try {
        const info = db.exec(`PRAGMA table_info(${PEER_EDGE_LINKS_TABLE});`);
        const columns = info[0]?.values || [];
        const hasSlideId = columns.some((row: any) => row[1] === 'slide_id');
        if (hasSlideId) {
          db.run(`CREATE TABLE IF NOT EXISTS ${PEER_EDGE_LINKS_TABLE}_new (
            own_username TEXT NOT NULL,
            peer_username TEXT NOT NULL,
            edge_id TEXT NOT NULL,
            highlight_line INTEGER,
            visibility TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now')),
            PRIMARY KEY (own_username, peer_username, edge_id, highlight_line)
          );`);
          const rows = db.exec(`SELECT own_username, peer_username, edge_id, highlight_line, visibility, created_at, updated_at FROM ${PEER_EDGE_LINKS_TABLE};`);
          if (rows.length > 0) {
            rows[0].values.forEach((row: any) => {
              db.run(
                `INSERT OR REPLACE INTO ${PEER_EDGE_LINKS_TABLE}_new
                 (own_username, peer_username, edge_id, highlight_line, visibility, created_at, updated_at)
                 VALUES ($own, $peer, $edgeId, $line, $visibility, $createdAt, $updatedAt);`,
                {
                  $own: row[0],
                  $peer: row[1],
                  $edgeId: row[2],
                  $line: row[3],
                  $visibility: row[4],
                  $createdAt: row[5],
                  $updatedAt: row[6]
                }
              );
            });
          }
          db.run(`DROP TABLE ${PEER_EDGE_LINKS_TABLE};`);
          db.run(`ALTER TABLE ${PEER_EDGE_LINKS_TABLE}_new RENAME TO ${PEER_EDGE_LINKS_TABLE};`);
        }
      } catch (error) {
        console.warn('[tripleStorage] Failed to migrate peer_edge_links', error);
      }
      db.run(`CREATE TABLE IF NOT EXISTS ${PEER_EDGE_META_TABLE} (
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
      );`);
      ensureVisibilityColumn(db);
      ensurePeerInferenceFlagColumn(db);
      ensurePeerMetaCognitionColumn(db);
      return db;
    })();
  }
  return dbPromise;
};

export const savePeerTripleRecord = async (record: PeerTripleRecord) => {
  const db = await getDatabase();
  if (!db) return;
  try {
    const startLine = record.startLine !== undefined ? record.startLine : null;
    const endLine = record.endLine !== undefined ? record.endLine : startLine;
    const visibility = record.visibility ?? '';

    db.run(
      `DELETE FROM ${PEER_EDGE_LINKS_TABLE}
       WHERE own_username = $own AND peer_username = $peer AND edge_id = $edgeId;`,
      { $own: record.ownUsername, $peer: record.peerUsername, $edgeId: record.tripleId }
    );
    if (startLine !== null && startLine > 0) {
      const resolvedEnd = endLine && endLine > 0 ? endLine : startLine;
      for (let line = startLine; line <= resolvedEnd; line += 1) {
        db.run(
          `INSERT OR REPLACE INTO ${PEER_EDGE_LINKS_TABLE}
           (own_username, peer_username, edge_id, highlight_line, visibility, created_at, updated_at)
           VALUES ($own, $peer, $edgeId, $line, $visibility, datetime('now'), datetime('now'));`,
          {
            $own: record.ownUsername,
            $peer: record.peerUsername,
            $edgeId: record.tripleId,
            $line: line,
            $visibility: visibility ?? null
          }
        );
      }
    }

    db.run(
      `INSERT OR REPLACE INTO ${PEER_EDGE_META_TABLE}
       (own_username, peer_username, edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at)
       VALUES ($own, $peer, $edgeId, $meta, $meta1, $meta2, $meta3, datetime('now'), datetime('now'));`,
      {
        $own: record.ownUsername,
        $peer: record.peerUsername,
        $edgeId: record.tripleId,
        $meta: record.metaCognition ?? null,
        $meta1: record.metaCognition1 ?? null,
        $meta2: record.metaCognition2 ?? null,
        $meta3: record.metaCognition3 ?? null
      }
    );
  } catch (error) {
    console.warn('[tripleStorage] Failed to save peer triple record', error);
  }
};

export const loadPeerTripleRecords = async (ownUsername: string, peerUsername?: string): Promise<PeerTripleRecord[]> => {
  const db = await getDatabase();
  if (!db) return [];
  try {
    const linkParams: any = { $own: ownUsername };
    let linkQuery = `SELECT own_username, peer_username, edge_id, highlight_line, visibility, created_at, updated_at
      FROM ${PEER_EDGE_LINKS_TABLE} WHERE own_username = $own`;
    if (peerUsername) {
      linkQuery += ` AND peer_username = $peer`;
      linkParams.$peer = peerUsername;
    }
    linkQuery += ` ORDER BY updated_at DESC;`;
    const linkStmt = db.prepare(linkQuery);
    linkStmt.bind(linkParams);
    const linkMap = new Map<string, any>();
    while (linkStmt.step()) {
      const row: any = linkStmt.getAsObject();
      const edgeId = String(row.edge_id);
      const key = `${edgeId}`;
      const existing = linkMap.get(key);
      const line = Number(row.highlight_line) || 0;
      if (!existing) {
        linkMap.set(key, {
          ownUsername: String(row.own_username),
          peerUsername: String(row.peer_username),
          tripleId: edgeId,
          slideIndex: 0,
          startLine: line,
          endLine: line,
          visibility: normalizeVisibility(row.visibility),
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at)
        });
      } else {
        existing.startLine = Math.min(existing.startLine, line);
        existing.endLine = Math.max(existing.endLine, line);
        if (row.visibility) {
          existing.visibility = normalizeVisibility(row.visibility);
        }
        existing.updatedAt = String(row.updated_at || existing.updatedAt);
      }
    }
    linkStmt.free();

    const metaParams: any = { $own: ownUsername };
    let metaQuery = `SELECT own_username, peer_username, edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at
      FROM ${PEER_EDGE_META_TABLE} WHERE own_username = $own`;
    if (peerUsername) {
      metaQuery += ` AND peer_username = $peer`;
      metaParams.$peer = peerUsername;
    }
    metaQuery += ` ORDER BY updated_at DESC;`;
    const metaStmt = db.prepare(metaQuery);
    metaStmt.bind(metaParams);
    const metaMap = new Map<string, any>();
    while (metaStmt.step()) {
      const row: any = metaStmt.getAsObject();
      const edgeId = String(row.edge_id);
      metaMap.set(edgeId, {
        ownUsername: String(row.own_username),
        peerUsername: String(row.peer_username),
        tripleId: edgeId,
        metaCognition: row.meta_text ? String(row.meta_text) : undefined,
        metaCognition1: row.meta1 ? String(row.meta1) : undefined,
        metaCognition2: row.meta2 ? String(row.meta2) : undefined,
        metaCognition3: row.meta3 ? String(row.meta3) : undefined,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      });
    }
    metaStmt.free();

    const results: PeerTripleRecord[] = [];
    const linkEdgeIds = new Set<string>();
    linkMap.forEach((link) => {
      const edgeId = link.tripleId;
      linkEdgeIds.add(edgeId);
      const meta = metaMap.get(edgeId);
      results.push({
        ownUsername: link.ownUsername,
        peerUsername: link.peerUsername,
        tripleId: edgeId,
        slideIndex: link.slideIndex ?? 0,
        startLine: link.startLine ?? 0,
        endLine: link.endLine ?? 0,
        subject: '',
        subjectPosition: 0,
        predicate: '',
        object: '',
        objectPosition: 0,
        visibility: link.visibility || '',
        metaCognition: meta?.metaCognition,
        metaCognition1: meta?.metaCognition1,
        metaCognition2: meta?.metaCognition2,
        metaCognition3: meta?.metaCognition3,
        isInference: true,
        createdAt: meta?.createdAt || link.createdAt || '',
        updatedAt: meta?.updatedAt || link.updatedAt || ''
      });
    });
    metaMap.forEach((meta, edgeId) => {
      if (linkEdgeIds.has(edgeId)) {
        return;
      }
      results.push({
        ownUsername: meta.ownUsername || ownUsername,
        peerUsername: meta.peerUsername || peerUsername || '',
        tripleId: edgeId,
        slideIndex: 0,
        startLine: 0,
        endLine: 0,
        subject: '',
        subjectPosition: 0,
        predicate: '',
        object: '',
        objectPosition: 0,
        visibility: '',
        metaCognition: meta.metaCognition,
        metaCognition1: meta.metaCognition1,
        metaCognition2: meta.metaCognition2,
        metaCognition3: meta.metaCognition3,
        isInference: true,
        createdAt: meta.createdAt || '',
        updatedAt: meta.updatedAt || ''
      });
    });
    return results;
  } catch (error) {
    console.warn('[tripleStorage] Failed to load peer triple records', error);
    return [];
  }
};

export const loadPeerTripleRecordsTargetingUser = async (peerUsername: string, authorUsername?: string): Promise<PeerTripleRecord[]> => {
  const db = await getDatabase();
  if (!db) return [];
  try {
    const linkParams: any = { $peer: peerUsername };
    let linkQuery = `SELECT own_username, peer_username, edge_id, highlight_line, visibility, created_at, updated_at
      FROM ${PEER_EDGE_LINKS_TABLE} WHERE peer_username = $peer`;
    if (authorUsername) {
      linkQuery += ` AND own_username = $own`;
      linkParams.$own = authorUsername;
    }
    linkQuery += ` ORDER BY updated_at DESC;`;
    const linkStmt = db.prepare(linkQuery);
    linkStmt.bind(linkParams);
    const linkMap = new Map<string, any>();
    while (linkStmt.step()) {
      const row: any = linkStmt.getAsObject();
      const edgeId = String(row.edge_id);
      const key = `${edgeId}`;
      const existing = linkMap.get(key);
      const line = Number(row.highlight_line) || 0;
      if (!existing) {
        linkMap.set(key, {
          ownUsername: String(row.own_username),
          peerUsername: String(row.peer_username),
          tripleId: edgeId,
          slideIndex: 0,
          startLine: line,
          endLine: line,
          visibility: normalizeVisibility(row.visibility),
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at)
        });
      } else {
        existing.startLine = Math.min(existing.startLine, line);
        existing.endLine = Math.max(existing.endLine, line);
        if (row.visibility) {
          existing.visibility = normalizeVisibility(row.visibility);
        }
        existing.updatedAt = String(row.updated_at || existing.updatedAt);
      }
    }
    linkStmt.free();

    const metaParams: any = { $peer: peerUsername };
    let metaQuery = `SELECT own_username, peer_username, edge_id, meta_text, meta1, meta2, meta3, created_at, updated_at
      FROM ${PEER_EDGE_META_TABLE} WHERE peer_username = $peer`;
    if (authorUsername) {
      metaQuery += ` AND own_username = $own`;
      metaParams.$own = authorUsername;
    }
    metaQuery += ` ORDER BY updated_at DESC;`;
    const metaStmt = db.prepare(metaQuery);
    metaStmt.bind(metaParams);
    const metaMap = new Map<string, any>();
    while (metaStmt.step()) {
      const row: any = metaStmt.getAsObject();
      const edgeId = String(row.edge_id);
      metaMap.set(edgeId, {
        ownUsername: String(row.own_username),
        peerUsername: String(row.peer_username),
        tripleId: edgeId,
        metaCognition: row.meta_text ? String(row.meta_text) : undefined,
        metaCognition1: row.meta1 ? String(row.meta1) : undefined,
        metaCognition2: row.meta2 ? String(row.meta2) : undefined,
        metaCognition3: row.meta3 ? String(row.meta3) : undefined,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      });
    }
    metaStmt.free();

    const results: PeerTripleRecord[] = [];
    const linkEdgeIds = new Set<string>();
    linkMap.forEach((link) => {
      const edgeId = link.tripleId;
      linkEdgeIds.add(edgeId);
      const meta = metaMap.get(edgeId);
      results.push({
        ownUsername: link.ownUsername,
        peerUsername: link.peerUsername,
        tripleId: edgeId,
        slideIndex: link.slideIndex ?? 0,
        startLine: link.startLine ?? 0,
        endLine: link.endLine ?? 0,
        subject: '',
        subjectPosition: 0,
        predicate: '',
        object: '',
        objectPosition: 0,
        visibility: link.visibility || '',
        metaCognition: meta?.metaCognition,
        metaCognition1: meta?.metaCognition1,
        metaCognition2: meta?.metaCognition2,
        metaCognition3: meta?.metaCognition3,
        isInference: true,
        createdAt: meta?.createdAt || link.createdAt || '',
        updatedAt: meta?.updatedAt || link.updatedAt || ''
      });
    });
    metaMap.forEach((meta, edgeId) => {
      if (linkEdgeIds.has(edgeId)) return;
      results.push({
        ownUsername: meta.ownUsername || authorUsername || '',
        peerUsername: meta.peerUsername || peerUsername,
        tripleId: edgeId,
        slideIndex: 0,
        startLine: 0,
        endLine: 0,
        subject: '',
        subjectPosition: 0,
        predicate: '',
        object: '',
        objectPosition: 0,
        visibility: '',
        metaCognition: meta.metaCognition,
        metaCognition1: meta.metaCognition1,
        metaCognition2: meta.metaCognition2,
        metaCognition3: meta.metaCognition3,
        isInference: true,
        createdAt: meta.createdAt || '',
        updatedAt: meta.updatedAt || ''
      });
    });
    return results;
  } catch (error) {
    console.warn('[tripleStorage] Failed to load peer triple records targeting user', error);
    return [];
  }
};

export const loadPeerInferenceAuthorsForUser = async (peerUsername: string): Promise<{ username: string; createdAt: string }[]> => {
  const db = await getDatabase();
  if (!db) return [];
  try {
    const query = `SELECT own_username, MAX(updated_at) AS latest_at
      FROM (
        SELECT own_username, updated_at FROM ${PEER_EDGE_LINKS_TABLE} WHERE peer_username = $peer
        UNION ALL
        SELECT own_username, updated_at FROM ${PEER_EDGE_META_TABLE} WHERE peer_username = $peer
      )
      GROUP BY own_username
      ORDER BY latest_at DESC;`;
    const stmt = db.prepare(query);
    stmt.bind({ $peer: peerUsername });
    const results: { username: string; createdAt: string }[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      results.push({
        username: String(row.own_username),
        createdAt: String(row.latest_at || '')
      });
    }
    stmt.free();
    return results;
  } catch (error) {
    console.warn('[tripleStorage] Failed to load peer inference authors', error);
    return [];
  }
};

export const deletePeerTripleRecord = async (ownUsername: string, peerUsername: string, tripleId: string) => {
  const db = await getDatabase();
  if (!db) return;
  try {
    db.run(
      `DELETE FROM ${PEER_EDGE_LINKS_TABLE} WHERE own_username = $own AND peer_username = $peer AND edge_id = $edgeId;`,
      { $own: ownUsername, $peer: peerUsername, $edgeId: tripleId }
    );
    db.run(
      `DELETE FROM ${PEER_EDGE_META_TABLE} WHERE own_username = $own AND peer_username = $peer AND edge_id = $edgeId;`,
      { $own: ownUsername, $peer: peerUsername, $edgeId: tripleId }
    );
  } catch (error) {
    console.warn('[tripleStorage] Failed to delete peer triple record', error);
  }
};

export const deleteAllPeerTripleRecordsForPair = async (ownUsername: string, peerUsername: string) => {
  const db = await getDatabase();
  if (!db) return;
  try {
    db.run(
      `DELETE FROM ${PEER_EDGE_LINKS_TABLE} WHERE own_username = $own AND peer_username = $peer;`,
      { $own: ownUsername, $peer: peerUsername }
    );
    db.run(
      `DELETE FROM ${PEER_EDGE_META_TABLE} WHERE own_username = $own AND peer_username = $peer;`,
      { $own: ownUsername, $peer: peerUsername }
    );
  } catch (error) {
    console.warn('[tripleStorage] Failed to delete peer triple records for pair', error);
  }
};

export const saveTripleRecord = async (record: TripleRecord) => {
  const db = await getDatabase();
  if (!db) return;

  try {
    db.run(
      `INSERT OR REPLACE INTO ${TRIPLE_TABLE} 
       (username, triple_id, slide_index, start_line, end_line, subject, subject_position, 
        predicate, object, object_position, visibility, meta_cognition, meta_cognition_1, meta_cognition_2, meta_cognition_3, created_at, updated_at)
       VALUES ($username, $tripleId, $slideIndex, $startLine, $endLine, $subject, $subjectPosition, 
               $predicate, $object, $objectPosition, $visibility, $metaCognition, $meta1, $meta2, $meta3, datetime('now'), datetime('now'));`,
      {
        $username: record.username,
        $tripleId: record.tripleId,
        $slideIndex: record.slideIndex,
        $startLine: record.startLine,
        $endLine: record.endLine,
        $subject: record.subject,
        $subjectPosition: record.subjectPosition,
        $predicate: record.predicate,
        $object: record.object,
        $objectPosition: record.objectPosition,
        $visibility: record.visibility ?? null,
        $metaCognition: record.metaCognition,
        $meta1: record.metaCognition1 ?? null,
        $meta2: record.metaCognition2 ?? null,
        $meta3: record.metaCognition3 ?? null
      }
    );
  } catch (error) {
    console.warn('[tripleStorage] Failed to save triple record', error);
  }
};

export const loadTripleRecords = async (username: string): Promise<TripleRecord[]> => {
  const db = await getDatabase();
  if (!db) return [];

  try {
    const stmt = db.prepare(
      `SELECT username, triple_id, slide_index, start_line, end_line, subject, subject_position, 
              predicate, object, object_position, visibility, meta_cognition, meta_cognition_1, meta_cognition_2, meta_cognition_3, 
              created_at, updated_at 
       FROM ${TRIPLE_TABLE} 
       WHERE username = $username
       ORDER BY created_at DESC;`
    );
    stmt.bind({ $username: username });

    const records: TripleRecord[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      records.push({
        tripleId: String(row.triple_id),
        username: String(row.username),
        slideIndex: Number(row.slide_index) || 0,
        startLine: Number(row.start_line) || 0,
        endLine: Number(row.end_line) || 0,
        subject: String(row.subject) || '',
        subjectPosition: Number(row.subject_position) || 0,
        predicate: String(row.predicate) || '',
        object: String(row.object) || '',
        objectPosition: Number(row.object_position) || 0,
        visibility: normalizeVisibility(row.visibility),
        metaCognition: String(row.meta_cognition) || '',
        metaCognition1: row.meta_cognition_1 ? String(row.meta_cognition_1) : undefined,
        metaCognition2: row.meta_cognition_2 ? String(row.meta_cognition_2) : undefined,
        metaCognition3: row.meta_cognition_3 ? String(row.meta_cognition_3) : undefined,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      });
    }
    stmt.free();
    return records;
  } catch (error) {
    console.warn('[tripleStorage] Failed to load triple records', error);
    return [];
  }
};

export const deleteTripleRecord = async (username: string, tripleId: string) => {
  const db = await getDatabase();
  if (!db) return;

  try {
    db.run(
      `DELETE FROM ${TRIPLE_TABLE} WHERE username = $username AND triple_id = $tripleId;`,
      {
        $username: username,
        $tripleId: tripleId
      }
    );
  } catch (error) {
    console.warn('[tripleStorage] Failed to delete triple record', error);
  }
};

export const deleteAllTripleRecords = async (username: string) => {
  const db = await getDatabase();
  if (!db) return;

  try {
    db.run(
      `DELETE FROM ${TRIPLE_TABLE} WHERE username = $username;`,
      { $username: username }
    );
  } catch (error) {
    console.warn('[tripleStorage] Failed to delete all triple records', error);
  }
};

export const getTripleRecord = async (username: string, tripleId: string): Promise<TripleRecord | null> => {
  const db = await getDatabase();
  if (!db) return null;

  try {
    const stmt = db.prepare(
      `SELECT username, triple_id, slide_index, start_line, end_line, subject, subject_position, 
              predicate, object, object_position, visibility, meta_cognition, meta_cognition_1, meta_cognition_2, meta_cognition_3, 
              created_at, updated_at 
       FROM ${TRIPLE_TABLE} 
       WHERE username = $username AND triple_id = $tripleId;`
    );
    stmt.bind({ $username: username, $tripleId: tripleId });

    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return {
        tripleId: String(row.triple_id),
        username: String(row.username),
        slideIndex: Number(row.slide_index) || 0,
        startLine: Number(row.start_line) || 0,
        endLine: Number(row.end_line) || 0,
        subject: String(row.subject) || '',
        subjectPosition: Number(row.subject_position) || 0,
        predicate: String(row.predicate) || '',
        object: String(row.object) || '',
        objectPosition: Number(row.object_position) || 0,
        visibility: normalizeVisibility(row.visibility),
        metaCognition: String(row.meta_cognition) || '',
        metaCognition1: row.meta_cognition_1 ? String(row.meta_cognition_1) : undefined,
        metaCognition2: row.meta_cognition_2 ? String(row.meta_cognition_2) : undefined,
        metaCognition3: row.meta_cognition_3 ? String(row.meta_cognition_3) : undefined,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      };
    }
    stmt.free();
    return null;
  } catch (error) {
    console.warn('[tripleStorage] Failed to get triple record', error);
    return null;
  }
};
