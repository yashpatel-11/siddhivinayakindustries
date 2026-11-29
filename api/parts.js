const { normalizeWorkshop, parseBody, send, withApi } = require('./_db');

module.exports = withApi(async (req, res, db) => {
  const { method, query } = req;

  if (method === 'GET') {
    if (query.id) {
      const r = await db.query('SELECT * FROM parts WHERE id = $1', [query.id]);
      if (!r.rows[0]) return send(res, 404, { status: 'error', message: 'Part not found' });
      return send(res, 200, { status: 'success', data: r.rows[0] });
    }

    const ws = query.workshop ? normalizeWorkshop(query.workshop) : null;
    const params = ws ? [ws] : [];
    const sql = `
      SELECT p.*,
             COALESCE(inw.total_inward, 0) AS total_inward,
             COALESCE(outw.total_outward, 0) AS total_outward,
             (COALESCE(inw.total_inward, 0) - COALESCE(outw.total_outward, 0)) AS current_stock
      FROM parts p
      LEFT JOIN (
        SELECT ii.part_id, SUM(ii.quantity) AS total_inward
        FROM inward_items ii
        JOIN inward_challans ic ON ii.inward_id = ic.id
        ${ws ? 'WHERE ic.workshop = $1' : ''}
        GROUP BY ii.part_id
      ) inw ON p.id = inw.part_id
      LEFT JOIN (
        SELECT oi.part_id, SUM(oi.quantity + oi.waste_quantity) AS total_outward
        FROM outward_items oi
        JOIN outward_challans oc ON oi.outward_id = oc.id
        ${ws ? 'WHERE oc.workshop = $1' : ''}
        GROUP BY oi.part_id
      ) outw ON p.id = outw.part_id
      ${ws ? 'WHERE p.workshop = $1' : ''}
      ORDER BY p.part_no ASC
    `;
    const r = await db.query(sql, params);
    return send(res, 200, { status: 'success', data: r.rows });
  }

  if (method === 'POST') {
    const data = parseBody(req);
    if (!data.part_no || !String(data.part_no).trim() || !data.description || !String(data.description).trim()) {
      return send(res, 400, { status: 'error', message: 'Part number and description are required' });
    }
    const ws = normalizeWorkshop(data.workshop || query.workshop);
    const partNo = String(data.part_no).trim();

    const dup = await db.query('SELECT id FROM parts WHERE part_no = $1 AND workshop = $2', [partNo, ws]);
    if (dup.rows[0]) {
      return send(res, 400, { status: 'error', message: 'Part number already exists in this workshop' });
    }

    const r = await db.query(
      `INSERT INTO parts (part_no, description, grade, hsn_code, default_rate, unit, workshop)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        partNo,
        String(data.description).trim(),
        data.grade ? String(data.grade).trim() : null,
        data.hsn_code ? String(data.hsn_code).trim() : '73261910',
        data.default_rate !== '' && data.default_rate !== undefined && data.default_rate !== null ? Number(data.default_rate) : 0,
        data.unit ? String(data.unit).trim() : 'NOS',
        ws
      ]
    );
    return send(res, 201, { status: 'success', message: 'Part created successfully', data: r.rows[0] });
  }

  if (method === 'PUT') {
    const data = parseBody(req);
    const id = data.id || query.id;
    if (!id) return send(res, 400, { status: 'error', message: 'Part ID is required' });
    if (!data.part_no || !String(data.part_no).trim() || !data.description || !String(data.description).trim()) {
      return send(res, 400, { status: 'error', message: 'Part number and description are required' });
    }
    const partNo = String(data.part_no).trim();
    const existing = await db.query('SELECT workshop FROM parts WHERE id = $1', [id]);
    const ws = existing.rows[0]?.workshop || normalizeWorkshop(data.workshop || query.workshop);

    const dup = await db.query('SELECT id FROM parts WHERE part_no = $1 AND workshop = $2 AND id != $3', [partNo, ws, id]);
    if (dup.rows[0]) {
      return send(res, 400, { status: 'error', message: 'Another part with this part number already exists' });
    }

    const r = await db.query(
      `UPDATE parts
       SET part_no = $1, description = $2, grade = $3, hsn_code = $4, default_rate = $5, unit = $6
       WHERE id = $7 RETURNING *`,
      [
        partNo,
        String(data.description).trim(),
        data.grade ? String(data.grade).trim() : null,
        data.hsn_code ? String(data.hsn_code).trim() : '73261910',
        data.default_rate !== '' && data.default_rate !== undefined && data.default_rate !== null ? Number(data.default_rate) : 0,
        data.unit ? String(data.unit).trim() : 'NOS',
        id
      ]
    );
    return send(res, 200, { status: 'success', message: 'Part updated successfully', data: r.rows[0] });
  }

  if (method === 'DELETE') {
    const data = parseBody(req);
    const id = query.id || data.id;
    if (!id) return send(res, 400, { status: 'error', message: 'Part ID is required' });
    try {
      await db.query('DELETE FROM parts WHERE id = $1', [id]);
      return send(res, 200, { status: 'success', message: 'Part deleted successfully' });
    } catch (err) {
      if (err.code === '23503') {
        return send(res, 400, { status: 'error', message: 'Cannot delete part because it is referenced in inward or outward challans.' });
      }
      throw err;
    }
  }

  return send(res, 405, { status: 'error', message: 'Method not allowed' });
});
