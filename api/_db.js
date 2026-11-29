const { Pool, types } = require('pg');

// Preserve DATE as YYYY-MM-DD string (no UTC shift) and parse NUMERIC/BIGINT as JS numbers
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));

let pool;

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not configured.');
    }
    pool = new Pool({
      connectionString,
      ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
      max: 5
    });
  }
  return pool;
}

function normalizeWorkshop(ws) {
  const s = String(ws || 'siddhivinayak').trim().toLowerCase();
  return (s.includes('gayatri') || s === 'gi') ? 'gayatri' : 'siddhivinayak';
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return req.body;
}

function send(res, statusCode, payload) {
  res.status(statusCode).json(payload);
}

function withApi(handler) {
  return async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    if (req.method === 'OPTIONS') {
      return res.status(200).end();
    }
    try {
      const db = getPool();
      return await handler(req, res, db);
    } catch (err) {
      console.error('API Error:', err);
      return res.status(500).json({ status: 'error', message: err.message || 'Internal server error' });
    }
  };
}

module.exports = { getPool, normalizeWorkshop, parseBody, send, withApi };
