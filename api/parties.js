const { normalizeWorkshop, parseBody, send, withApi } = require('./_db');

module.exports = withApi(async (req, res, db) => {
  const { method, query } = req;

  if (method === 'GET') {
    if (query.id) {
      const r = await db.query('SELECT * FROM parties WHERE id = $1', [query.id]);
      if (!r.rows[0]) return send(res, 404, { status: 'error', message: 'Party not found' });
      return send(res, 200, { status: 'success', data: r.rows[0] });
    }
    const ws = query.workshop ? normalizeWorkshop(query.workshop) : null;
    const sql = `
      SELECT p.*,
             (SELECT COUNT(*) FROM inward_challans ic WHERE ic.party_id = p.id) AS total_inwards,
             (SELECT COUNT(*) FROM outward_challans oc WHERE oc.party_id = p.id) AS total_outwards
      FROM parties p
      ${ws ? 'WHERE p.workshop = $1' : ''}
      ORDER BY p.name ASC
    `;
    const r = await db.query(sql, ws ? [ws] : []);
    return send(res, 200, { status: 'success', data: r.rows });
  }

  if (method === 'POST') {
    const data = parseBody(req);
    if (!data.name || !String(data.name).trim()) {
      return send(res, 400, { status: 'error', message: 'Party name is required' });
    }
    const ws = normalizeWorkshop(data.workshop || query.workshop);
    const r = await db.query(
      `INSERT INTO parties (name, gstin, address, phone, state_code, workshop)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        String(data.name).trim(),
        data.gstin ? String(data.gstin).trim().toUpperCase() : null,
        data.address ? String(data.address).trim() : null,
        data.phone ? String(data.phone).trim() : null,
        data.state_code ? String(data.state_code).trim() : '24-Gujarat',
        ws
      ]
    );
    return send(res, 201, { status: 'success', message: 'Party created successfully', data: r.rows[0] });
  }

  if (method === 'PUT') {
    const data = parseBody(req);
    const id = data.id || query.id;
    if (!id) return send(res, 400, { status: 'error', message: 'Party ID is required for update' });
    if (!data.name || !String(data.name).trim()) {
      return send(res, 400, { status: 'error', message: 'Party name is required' });
    }
    const r = await db.query(
      `UPDATE parties
       SET name = $1, gstin = $2, address = $3, phone = $4, state_code = $5
       WHERE id = $6 RETURNING *`,
      [
        String(data.name).trim(),
        data.gstin ? String(data.gstin).trim().toUpperCase() : null,
        data.address ? String(data.address).trim() : null,
        data.phone ? String(data.phone).trim() : null,
        data.state_code ? String(data.state_code).trim() : '24-Gujarat',
        id
      ]
    );
    return send(res, 200, { status: 'success', message: 'Party updated successfully', data: r.rows[0] });
  }

  if (method === 'DELETE') {
    const data = parseBody(req);
    const id = query.id || data.id;
    if (!id) return send(res, 400, { status: 'error', message: 'Party ID is required' });
    await db.query('DELETE FROM parties WHERE id = $1', [id]);
    return send(res, 200, { status: 'success', message: 'Party deleted successfully' });
  }

  return send(res, 405, { status: 'error', message: 'Method not allowed' });
});
