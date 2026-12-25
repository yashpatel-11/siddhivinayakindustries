const { normalizeWorkshop, parseBody, send, withApi } = require('./_db');

module.exports = withApi(async (req, res, db) => {
  const { method, query } = req;
  const workshop = normalizeWorkshop(query.workshop);

  if (method === 'GET') {
    if (query.action === 'party_parts' && query.party_id) {
      const r = await db.query(
        `SELECT p.id AS part_id, p.part_no, p.description, p.grade, p.hsn_code, p.unit, p.default_rate,
                COALESCE(SUM(ii.quantity), 0) AS total_inward,
                COALESCE(out_sub.total_outward, 0) AS total_outward,
                (COALESCE(SUM(ii.quantity), 0) - COALESCE(out_sub.total_outward, 0)) AS available_stock
         FROM inward_items ii
         JOIN inward_challans ic ON ii.inward_id = ic.id
         JOIN parts p ON ii.part_id = p.id
         LEFT JOIN (
           SELECT oi.part_id, SUM(oi.quantity + oi.waste_quantity) AS total_outward
           FROM outward_items oi
           JOIN outward_challans oc ON oi.outward_id = oc.id
           WHERE oc.party_id = $1 AND oc.workshop = $2
           GROUP BY oi.part_id
         ) out_sub ON p.id = out_sub.part_id
         WHERE ic.party_id = $1 AND ic.workshop = $2
         GROUP BY p.id, out_sub.total_outward
         ORDER BY p.part_no ASC`,
        [query.party_id, workshop]
      );
      return send(res, 200, { status: 'success', data: r.rows });
    }

    if (query.action === 'part_lots' && query.party_id && query.part_id) {
      const excludeOutwardId = query.exclude_outward_id ? Number(query.exclude_outward_id) : 0;
      const onlyAvailable = Boolean(query.only_available);
      const r = await db.query(
        `SELECT * FROM (
           SELECT CONCAT(ic.id, '_', ii.id) AS lot_key,
                  ii.id AS inward_item_id,
                  ic.id AS inward_challan_id,
                  ic.challan_no AS inward_challan_no,
                  ic.challan_date,
                  ii.part_id,
                  p.part_no,
                  p.description,
                  ii.grade,
                  ii.heat_no,
                  ii.batch_code,
                  ii.rate,
                  ii.quantity AS original_quantity,
                  COALESCE(out_sub.dispatched_qty, 0) AS dispatched_quantity,
                  COALESCE(out_sub.waste_qty, 0) AS waste_quantity,
                  COALESCE(out_sub.machine_rejection, 0) AS machine_rejection,
                  COALESCE(out_sub.forging_rejection, 0) AS forging_rejection,
                  GREATEST(0, ii.quantity - COALESCE(out_sub.dispatched_qty, 0) - COALESCE(out_sub.waste_qty, 0)) AS available_stock,
                  p.unit
           FROM inward_items ii
           JOIN inward_challans ic ON ii.inward_id = ic.id
           JOIN parts p ON ii.part_id = p.id
           LEFT JOIN (
             SELECT oi.inward_item_id,
                    SUM(oi.quantity) AS dispatched_qty,
                    SUM(oi.waste_quantity) AS waste_qty,
                    SUM(COALESCE(oi.machine_rejection, 0)) AS machine_rejection,
                    SUM(COALESCE(oi.forging_rejection, 0)) AS forging_rejection
             FROM outward_items oi
             JOIN outward_challans oc ON oi.outward_id = oc.id
             WHERE oc.workshop = $3 AND ($4 = 0 OR oi.outward_id != $4)
             GROUP BY oi.inward_item_id
           ) out_sub ON ii.id = out_sub.inward_item_id
           WHERE ic.party_id = $1 AND ii.part_id = $2 AND ic.workshop = $3
           ORDER BY ic.challan_date ASC, ic.id ASC
         ) lots
         ${onlyAvailable ? 'WHERE available_stock > 0' : ''}`,
        [query.party_id, query.part_id, workshop, excludeOutwardId]
      );
      return send(res, 200, { status: 'success', data: r.rows });
    }

    if (query.id) {
      const chRes = await db.query(
        `SELECT ic.*, p.name AS party_name, p.gstin AS party_gstin,
                p.address AS party_address, p.phone AS party_phone, p.state_code AS party_state_code
         FROM inward_challans ic
         JOIN parties p ON ic.party_id = p.id
         WHERE ic.id = $1`,
        [query.id]
      );
      if (!chRes.rows[0]) return send(res, 404, { status: 'error', message: 'Inward challan not found' });

      const itemRes = await db.query(
        `SELECT ii.*, p.part_no, p.description AS part_description, p.hsn_code, p.unit
         FROM inward_items ii
         JOIN parts p ON ii.part_id = p.id
         WHERE ii.inward_id = $1
         ORDER BY ii.id ASC`,
        [query.id]
      );
      return send(res, 200, { status: 'success', data: { ...chRes.rows[0], items: itemRes.rows } });
    }

    const r = await db.query(
      `SELECT ic.*,
              p.name AS party_name,
              p.gstin AS party_gstin,
              COUNT(ii.id) AS total_items,
              COALESCE(SUM(ii.quantity), 0) AS total_quantity,
              COALESCE(SUM(ii.amount), 0) AS total_amount,
              STRING_AGG(DISTINCT prt.part_no, ', ' ORDER BY prt.part_no) AS part_nos,
              STRING_AGG(DISTINCT NULLIF(TRIM(ii.heat_no), ''), ', ') AS heat_nos,
              STRING_AGG(DISTINCT NULLIF(TRIM(ii.batch_code), ''), ', ') AS batch_codes
       FROM inward_challans ic
       JOIN parties p ON ic.party_id = p.id
       LEFT JOIN inward_items ii ON ic.id = ii.inward_id
       LEFT JOIN parts prt ON ii.part_id = prt.id
       WHERE ic.workshop = $1
       GROUP BY ic.id, p.name, p.gstin
       ORDER BY ic.challan_date DESC, ic.id DESC`,
      [workshop]
    );
    return send(res, 200, { status: 'success', data: r.rows });
  }

  if (method === 'POST') {
    const data = parseBody(req);
    const ws = normalizeWorkshop(data.workshop || workshop);
    if (!data.challan_no || !String(data.challan_no).trim()) return send(res, 400, { status: 'error', message: 'Challan No is required' });
    if (!data.challan_date) return send(res, 400, { status: 'error', message: 'Challan Date is required' });
    if (!data.party_id) return send(res, 400, { status: 'error', message: 'Party is required' });
    if (!Array.isArray(data.items) || data.items.length === 0) {
      return send(res, 400, { status: 'error', message: 'At least one item is required in the inward challan' });
    }

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const chRes = await client.query(
        `INSERT INTO inward_challans (challan_no, challan_date, party_id, vehicle_no, eway_bill_no, process_required, remarks, workshop)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          String(data.challan_no).trim(),
          data.challan_date,
          data.party_id,
          data.vehicle_no ? String(data.vehicle_no).trim() : null,
          data.eway_bill_no ? String(data.eway_bill_no).trim() : null,
          data.process_required ? String(data.process_required).trim() : 'CNC TURNING',
          data.remarks ? String(data.remarks).trim() : null,
          ws
        ]
      );
      const inwardId = chRes.rows[0].id;

      for (const item of data.items) {
        const qty = Number(item.quantity || 0);
        if (!item.part_id || qty <= 0) continue;
        const rate = Number(item.rate || 0);
        const amount = item.amount !== undefined && item.amount !== '' ? Number(item.amount) : qty * rate;
        await client.query(
          `INSERT INTO inward_items (inward_id, part_id, grade, heat_no, batch_code, quantity, rate, amount)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            inwardId,
            item.part_id,
            item.grade ? String(item.grade).trim() : null,
            item.heat_no ? String(item.heat_no).trim() : null,
            item.batch_code ? String(item.batch_code).trim() : null,
            qty,
            rate,
            amount
          ]
        );
      }

      await client.query('COMMIT');
      return send(res, 201, { status: 'success', message: 'Inward Challan created successfully', data: { id: inwardId } });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  if (method === 'PUT') {
    const data = parseBody(req);
    if (!data.id) return send(res, 400, { status: 'error', message: 'Challan ID is required for editing' });
    if (!data.challan_no || !String(data.challan_no).trim()) return send(res, 400, { status: 'error', message: 'Challan No is required' });
    if (!data.challan_date) return send(res, 400, { status: 'error', message: 'Challan Date is required' });
    if (!data.party_id) return send(res, 400, { status: 'error', message: 'Party is required' });
    if (!Array.isArray(data.items) || data.items.length === 0) {
      return send(res, 400, { status: 'error', message: 'At least one item is required in the inward challan' });
    }

    const inwardId = Number(data.id);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE inward_challans
         SET challan_no = $1, challan_date = $2, party_id = $3, vehicle_no = $4,
             eway_bill_no = $5, process_required = $6, remarks = $7
         WHERE id = $8`,
        [
          String(data.challan_no).trim(),
          data.challan_date,
          data.party_id,
          data.vehicle_no ? String(data.vehicle_no).trim() : null,
          data.eway_bill_no ? String(data.eway_bill_no).trim() : null,
          data.process_required ? String(data.process_required).trim() : 'CNC TURNING',
          data.remarks ? String(data.remarks).trim() : null,
          inwardId
        ]
      );

      // Sync outward_items.inward_challan_no if challan_no was edited
      await client.query(
        `UPDATE outward_items oi
         SET inward_challan_no = $1
         FROM inward_items ii
         WHERE oi.inward_item_id = ii.id AND ii.inward_id = $2`,
        [String(data.challan_no).trim(), inwardId]
      );

      const existingRes = await client.query('SELECT id FROM inward_items WHERE inward_id = $1', [inwardId]);
      const existingIds = new Set(existingRes.rows.map(r => Number(r.id)));
      const keptIds = [];

      for (const item of data.items) {
        const qty = Number(item.quantity || 0);
        if (!item.part_id || qty <= 0) continue;
        const rate = Number(item.rate || 0);
        const amount = item.amount !== undefined && item.amount !== '' ? Number(item.amount) : qty * rate;
        const itemId = item.id ? Number(item.id) : null;

        if (itemId && existingIds.has(itemId)) {
          await client.query(
            `UPDATE inward_items
             SET part_id = $1, grade = $2, heat_no = $3, batch_code = $4, quantity = $5, rate = $6, amount = $7
             WHERE id = $8 AND inward_id = $9`,
            [
              item.part_id,
              item.grade ? String(item.grade).trim() : null,
              item.heat_no ? String(item.heat_no).trim() : null,
              item.batch_code ? String(item.batch_code).trim() : null,
              qty,
              rate,
              amount,
              itemId,
              inwardId
            ]
          );
          keptIds.push(itemId);
        } else {
          const ins = await client.query(
            `INSERT INTO inward_items (inward_id, part_id, grade, heat_no, batch_code, quantity, rate, amount)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
            [
              inwardId,
              item.part_id,
              item.grade ? String(item.grade).trim() : null,
              item.heat_no ? String(item.heat_no).trim() : null,
              item.batch_code ? String(item.batch_code).trim() : null,
              qty,
              rate,
              amount
            ]
          );
          keptIds.push(Number(ins.rows[0].id));
        }
      }

      const deleteIds = [...existingIds].filter(id => !keptIds.includes(id));
      if (deleteIds.length > 0) {
        await client.query('DELETE FROM inward_items WHERE id = ANY($1::int[])', [deleteIds]);
      }

      await client.query('COMMIT');
      return send(res, 200, { status: 'success', message: 'Inward Challan updated successfully', data: { id: inwardId } });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  if (method === 'DELETE') {
    const data = parseBody(req);
    const id = query.id || data.id;
    if (!id) return send(res, 400, { status: 'error', message: 'Challan ID is required' });
    await db.query('DELETE FROM inward_challans WHERE id = $1', [id]);
    return send(res, 200, { status: 'success', message: 'Inward Challan deleted successfully' });
  }

  return send(res, 405, { status: 'error', message: 'Method not allowed' });
});
