const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

let db;

function getDbFile() {
  const file = process.env.DB_FILE || './data/app.db';
  return path.isAbsolute(file) ? file : path.join(process.cwd(), file);
}

function ensureDir(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function initDb() {
  const dbFile = getDbFile();
  ensureDir(dbFile);

  db = new sqlite3.Database(dbFile);

  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    // Fichas por usuário
    db.run(`
      CREATE TABLE IF NOT EXISTS sheets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id)
      );
    `);

    // Campanhas (salas)
    db.run(`
      CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY,
        owner_user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        join_code TEXT UNIQUE NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(owner_user_id) REFERENCES users(id)
      );
    `);

    // Migração: cenário ativo da campanha (ignora erro se já existir)
    db.run(`ALTER TABLE campaigns ADD COLUMN active_scene_id TEXT NULL;`, [], () => {});

    db.run(`
      CREATE TABLE IF NOT EXISTS campaign_members (
        campaign_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL, -- GM | PLAYER
        created_at TEXT NOT NULL,
        PRIMARY KEY(campaign_id, user_id),
        FOREIGN KEY(campaign_id) REFERENCES campaigns(id),
        FOREIGN KEY(user_id) REFERENCES users(id)
      );
    `);

    // Cenários: podem ser pessoais (user_id) ou de campanha (campaign_id)
        db.run(`
  CREATE TABLE IF NOT EXISTS campaign_bans (
    campaign_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(campaign_id, user_id),
    FOREIGN KEY(campaign_id) REFERENCES campaigns(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

db.run(`
  CREATE TABLE IF NOT EXISTS handout_folders (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    parent_id TEXT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(campaign_id) REFERENCES campaigns(id)
  );
`);

db.run(`
  CREATE TABLE IF NOT EXISTS handouts (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    folder_id TEXT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL, -- markdown/text com links
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(campaign_id) REFERENCES campaigns(id)
  );
`);

db.run(`
  CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NULL,
    user_id TEXT NULL,
    kind TEXT NOT NULL, -- map | token | music | misc
    original_name TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
`);

db.run(`
  CREATE TABLE IF NOT EXISTS scene_snapshots (
    id TEXT PRIMARY KEY,
    scene_id TEXT NOT NULL,
    label TEXT NOT NULL,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(scene_id) REFERENCES scenes(id)
  );
`);

db.run(`
  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(campaign_id) REFERENCES campaigns(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

db.run(`
      CREATE TABLE IF NOT EXISTS scenes (
        id TEXT PRIMARY KEY,
        user_id TEXT NULL,
        campaign_id TEXT NULL,
        name TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id),
        FOREIGN KEY(campaign_id) REFERENCES campaigns(id)
      );
    `);
  });

  console.log('[DB] SQLite ok:', dbFile);
}

function getDb() {
  if (!db) throw new Error('DB não inicializado. Chame initDb() antes.');
  return db;
}

function run(sql, params = []) {
  const d = getDb();
  return new Promise((resolve, reject) => {
    d.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ changes: this.changes, lastID: this.lastID });
    });
  });
}

function get(sql, params = []) {
  const d = getDb();
  return new Promise((resolve, reject) => {
    d.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function all(sql, params = []) {
  const d = getDb();
  return new Promise((resolve, reject) => {
    d.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

module.exports = { initDb, getDb, run, get, all };
