// データベースの内容を確認するスクリプト
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'melage.db');

const main = async () => {
  if (!fs.existsSync(dbPath)) {
    console.log('データベースファイルが存在しません:', dbPath);
    return;
  }

  const SQL = await initSqlJs();
  const fileBuffer = fs.readFileSync(dbPath);
  const db = new SQL.Database(fileBuffer);

  console.log('=== ユーザー一覧 ===');
  const users = db.exec('SELECT username, created_at FROM users');
  if (users.length > 0) {
    console.log('列:', users[0].columns.join(', '));
    users[0].values.forEach((row, i) => {
      console.log(`${i + 1}:`, row.join(' | '));
    });
  } else {
    console.log('(ユーザーなし)');
  }

  console.log('\n=== エディター状態一覧 ===');
  const states = db.exec('SELECT username, LENGTH(markdown) as markdown_len, current_slide, updated_at FROM editor_state');
  if (states.length > 0) {
    console.log('列:', states[0].columns.join(', '));
    states[0].values.forEach((row, i) => {
      console.log(`${i + 1}:`, row.join(' | '));
    });
  } else {
    console.log('(データなし)');
  }

  console.log('\n=== ピア推察メタ認知知識 ===');
  const peerTriples = db.exec('SELECT own_username, peer_username, triple_id, visibility, meta_cognition_1, meta_cognition_2, meta_cognition_3, created_at FROM peer_triple_records LIMIT 20');
  if (peerTriples.length > 0) {
    console.log('列:', peerTriples[0].columns.join(', '));
    peerTriples[0].values.forEach((row, i) => {
      console.log(`${i + 1}:`, row.join(' | '));
    });
  } else {
    console.log('(データなし)');
  }

  db.close();
};

main().catch(console.error);
