-- FmoLogs v2 标准 SQLite 表结构规范（跨语言唯一事实来源：TS / Go / Kotlin）
-- 与 IndexedDB (FmoLogsV2) ObjectStore 保持一一对应。

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS qso_logs (
  id TEXT PRIMARY KEY NOT NULL,
  dedup_key TEXT NOT NULL UNIQUE,
  match_key TEXT NOT NULL,
  dedup_policy TEXT NOT NULL,

  timestamp INTEGER NOT NULL CHECK (timestamp >= 1 AND timestamp <= 2147483647),
  utc_date TEXT NOT NULL,
  from_callsign TEXT NOT NULL,
  to_callsign TEXT NOT NULL,
  from_grid TEXT NOT NULL DEFAULT '',
  to_grid TEXT NOT NULL DEFAULT '',
  freq_hz INTEGER NULL CHECK (freq_hz IS NULL OR freq_hz >= 1),
  mode TEXT NOT NULL DEFAULT '',
  relay_name TEXT NOT NULL DEFAULT '',
  relay_admin TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL DEFAULT '',

  source_type TEXT NOT NULL,
  source_types_json TEXT NOT NULL,
  source_uid TEXT NULL,
  source_record_id TEXT NULL,
  source_address_ids_json TEXT NOT NULL DEFAULT '[]',
  raw_ext_json TEXT NULL,

  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_qso_match_key ON qso_logs (match_key);
CREATE INDEX IF NOT EXISTS idx_qso_from_ts ON qso_logs (from_callsign, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_qso_from_date ON qso_logs (from_callsign, utc_date);
CREATE INDEX IF NOT EXISTS idx_qso_from_to ON qso_logs (from_callsign, to_callsign);
CREATE INDEX IF NOT EXISTS idx_qso_source_uid ON qso_logs (source_type, source_uid);
CREATE INDEX IF NOT EXISTS idx_qso_timestamp ON qso_logs (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_qso_utc_date ON qso_logs (utc_date);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  uid TEXT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sources_type ON sources (type);
CREATE INDEX IF NOT EXISTS idx_sources_uid ON sources (uid);
CREATE INDEX IF NOT EXISTS idx_sources_enabled ON sources (enabled);

CREATE TABLE IF NOT EXISTS sync_cursors (
  source_id TEXT PRIMARY KEY NOT NULL,
  cursor_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sync_cursors_updated ON sync_cursors (updated_at);

CREATE TABLE IF NOT EXISTS quarantine_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT NOT NULL,
  source_id TEXT NULL,
  reason_code TEXT NOT NULL,
  reason TEXT NOT NULL,
  raw_payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quarantine_source_type ON quarantine_logs (source_type);
CREATE INDEX IF NOT EXISTS idx_quarantine_created_at ON quarantine_logs (created_at);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL
);
