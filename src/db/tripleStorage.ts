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
    // 既存のレコードを取得して、undefinedの値は既存の値を保持する
    let existingRecord: any = null;
    try {
      const stmt = db.prepare(
        `SELECT slide_index, start_line, end_line, visibility, created_at, meta_cognition FROM ${PEER_TRIPLE_TABLE} WHERE own_username = $own AND peer_username = $peer AND triple_id = $tripleId;`
      );
      stmt.bind({ $own: record.ownUsername, $peer: record.peerUsername, $tripleId: record.tripleId });
      if (stmt.step()) {
        existingRecord = stmt.getAsObject();
      }
      stmt.free();
    } catch (e) {
      // 既存レコードの取得に失敗しても続行
    }

    // 渡された値がundefinedの場合は既存の値を使用、既存もなければnull
    const resolvedSlideIndex = record.slideIndex !== undefined
      ? record.slideIndex
      : (existingRecord?.slide_index ?? null);
    const resolvedStartLine = record.startLine !== undefined
      ? record.startLine
      : (existingRecord?.start_line ?? null);
    const resolvedEndLine = record.endLine !== undefined
      ? record.endLine
      : (existingRecord?.end_line ?? null);
    const resolvedVisibility = record.visibility !== undefined
      ? record.visibility
      : (existingRecord?.visibility ?? null);
    const resolvedMetaCognition = record.metaCognition !== undefined
      ? record.metaCognition
      : (existingRecord?.meta_cognition ?? null);
    const resolvedCreatedAt = existingRecord?.created_at ?? null;

    if (resolvedCreatedAt) {
      // 既存レコードがある場合はUPDATE
      db.run(
        `UPDATE ${PEER_TRIPLE_TABLE} SET
          slide_index = $slideIndex,
          start_line = $startLine,
          end_line = $endLine,
          subject = $subject,
          subject_position = $subjectPosition,
          predicate = $predicate,
          object = $object,
          object_position = $objectPosition,
          visibility = $visibility,
          meta_cognition = $meta,
          meta_cognition_1 = $meta1,
          meta_cognition_2 = $meta2,
          meta_cognition_3 = $meta3,
          is_inference = $isInference,
          updated_at = datetime('now')
        WHERE own_username = $own AND peer_username = $peer AND triple_id = $tripleId;`,
        {
          $own: record.ownUsername,
          $peer: record.peerUsername,
          $tripleId: record.tripleId,
          $slideIndex: resolvedSlideIndex,
          $startLine: resolvedStartLine,
          $endLine: resolvedEndLine,
          $subject: record.subject,
          $subjectPosition: record.subjectPosition,
          $predicate: record.predicate,
          $object: record.object,
          $objectPosition: record.objectPosition,
          $visibility: resolvedVisibility,
          $meta: resolvedMetaCognition ?? null,
          $meta1: record.metaCognition1 ?? null,
          $meta2: record.metaCognition2 ?? null,
          $meta3: record.metaCognition3 ?? null,
          $isInference: record.isInference === false ? 0 : 1
        }
      );
    } else {
      // 新規レコードの場合はINSERT
      db.run(
        `INSERT INTO ${PEER_TRIPLE_TABLE}
         (own_username, peer_username, triple_id, slide_index, start_line, end_line, subject, subject_position, predicate, object, object_position, visibility, meta_cognition, meta_cognition_1, meta_cognition_2, meta_cognition_3, is_inference, created_at, updated_at)
         VALUES ($own, $peer, $tripleId, $slideIndex, $startLine, $endLine, $subject, $subjectPosition, $predicate, $object, $objectPosition, $visibility, $meta, $meta1, $meta2, $meta3, $isInference, datetime('now'), datetime('now'));`,
        {
          $own: record.ownUsername,
          $peer: record.peerUsername,
          $tripleId: record.tripleId,
          $slideIndex: resolvedSlideIndex,
          $startLine: resolvedStartLine,
          $endLine: resolvedEndLine,
          $subject: record.subject,
          $subjectPosition: record.subjectPosition,
          $predicate: record.predicate,
          $object: record.object,
          $objectPosition: record.objectPosition,
          $visibility: resolvedVisibility,
          $meta: resolvedMetaCognition ?? null,
          $meta1: record.metaCognition1 ?? null,
          $meta2: record.metaCognition2 ?? null,
          $meta3: record.metaCognition3 ?? null,
          $isInference: record.isInference === false ? 0 : 1
        }
      );
    }
  } catch (error) {
    console.warn('[tripleStorage] Failed to save peer triple record', error);
  }
};

export const loadPeerTripleRecords = async (ownUsername: string, peerUsername?: string): Promise<PeerTripleRecord[]> => {
  const db = await getDatabase();
  if (!db) return [];
  try {
    let query = `SELECT own_username, peer_username, triple_id, slide_index, start_line, end_line, subject, subject_position, predicate, object, object_position, visibility, meta_cognition, meta_cognition_1, meta_cognition_2, meta_cognition_3, is_inference, created_at, updated_at FROM ${PEER_TRIPLE_TABLE} WHERE own_username = $own`;
    const params: any = { $own: ownUsername };
    if (peerUsername) {
      query += ` AND peer_username = $peer`;
      params.$peer = peerUsername;
    }
    query += ` AND is_inference = 1`;
    query += ` ORDER BY created_at DESC;`;
    const stmt = db.prepare(query);
    stmt.bind(params);
    const results: PeerTripleRecord[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      results.push({
        ownUsername: String(row.own_username),
        peerUsername: String(row.peer_username),
        tripleId: String(row.triple_id),
        slideIndex: Number(row.slide_index) || 0,
        startLine: Number(row.start_line) || 0,
        endLine: Number(row.end_line) || 0,
        subject: String(row.subject) || '',
        subjectPosition: Number(row.subject_position) || 0,
        predicate: String(row.predicate) || '',
        object: String(row.object) || '',
        objectPosition: Number(row.object_position) || 0,
        visibility: normalizeVisibility(row.visibility),
        metaCognition: row.meta_cognition ? String(row.meta_cognition) : undefined,
        metaCognition1: row.meta_cognition_1 ? String(row.meta_cognition_1) : undefined,
        metaCognition2: row.meta_cognition_2 ? String(row.meta_cognition_2) : undefined,
        metaCognition3: row.meta_cognition_3 ? String(row.meta_cognition_3) : undefined,
        isInference: row.is_inference ? Boolean(row.is_inference) : false,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      });
    }
    stmt.free();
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
    let query = `SELECT own_username, peer_username, triple_id, slide_index, start_line, end_line, subject, subject_position, predicate, object, object_position, visibility, meta_cognition, meta_cognition_1, meta_cognition_2, meta_cognition_3, is_inference, created_at, updated_at FROM ${PEER_TRIPLE_TABLE} WHERE peer_username = $peer`;
    const params: any = { $peer: peerUsername };
    if (authorUsername) {
      query += ` AND own_username = $own`;
      params.$own = authorUsername;
    }
    query += ` ORDER BY updated_at DESC;`;
    const stmt = db.prepare(query);
    stmt.bind(params);
    const results: PeerTripleRecord[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      results.push({
        ownUsername: String(row.own_username),
        peerUsername: String(row.peer_username),
        tripleId: String(row.triple_id),
        slideIndex: Number(row.slide_index) || 0,
        startLine: Number(row.start_line) || 0,
        endLine: Number(row.end_line) || 0,
        subject: String(row.subject) || '',
        subjectPosition: Number(row.subject_position) || 0,
        predicate: String(row.predicate) || '',
        object: String(row.object) || '',
        objectPosition: Number(row.object_position) || 0,
        visibility: normalizeVisibility(row.visibility),
        metaCognition: row.meta_cognition ? String(row.meta_cognition) : undefined,
        metaCognition1: row.meta_cognition_1 ? String(row.meta_cognition_1) : undefined,
        metaCognition2: row.meta_cognition_2 ? String(row.meta_cognition_2) : undefined,
        metaCognition3: row.meta_cognition_3 ? String(row.meta_cognition_3) : undefined,
        isInference: row.is_inference ? Boolean(row.is_inference) : false,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      });
    }
    stmt.free();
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
      FROM ${PEER_TRIPLE_TABLE}
      WHERE peer_username = $peer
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
      `DELETE FROM ${PEER_TRIPLE_TABLE} WHERE own_username = $own AND peer_username = $peer AND triple_id = $tripleId;`,
      { $own: ownUsername, $peer: peerUsername, $tripleId: tripleId }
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
      `DELETE FROM ${PEER_TRIPLE_TABLE} WHERE own_username = $own AND peer_username = $peer;`,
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
