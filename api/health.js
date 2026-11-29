const { send, withApi } = require('./_db');

module.exports = withApi(async (req, res, db) => {
  await db.query('SELECT 1');
  return send(res, 200, { status: 'success', online: true, database: 'Neon PostgreSQL' });
});
