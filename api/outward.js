const { normalizeWorkshop, parseBody, send, withApi } = require('./_db');

module.exports = withApi(async (req, res, db) => {
  const { method, query } = req;
  const workshop = normalizeWorkshop(query.workshop);

  if (method === 'GET') {
    if (query.id) {
      const chRes = await db.query(
        `SELECT oc.*, p.name AS party_name, p.gstin AS party_gstin,
                p.address AS party_address, p.phone AS party_phone, p.state_code AS party_state_code
         FROM outward_challans oc
         JOIN parties p ON oc.party_id = p.id
         WHERE oc.id = $1`,
        [query.id]
      );
      if (!chRes.rows[0]) return send(res, 404, { status: 'error', message: 'Outward challan not found' });

      const itemRes = await db.query(
        `SELECT oi.*, p.part_no, p.description AS part_description, p.grade AS default_grade, p.hsn_code, p.unit,
                CASE WHEN oi.inward_item_id IS NOT NULL AND ii.id IS NOT NULL THEN
                  GREATEST(0, ii.quantity - COALESCE((
                    SELECT SUM(oi2.quantity + oi2.waste_quantity)
                    FROM outward_items oi2
                    WHERE oi2.inward_item_id = oi.inward_item_id
                  ), 0))
                ELSE NULL END AS available_quantity
         FROM outward_items oi
         JOIN parts p ON oi.part_id = p.id
         LEFT JOIN inward_items ii ON oi.inward_item_id = ii.id
         WHERE oi.outward_id = $1
         ORDER BY oi.id ASC`,
        [query.id]
      );
      return send(res, 200, { status: 'success', data: { ...chRes.rows[0], items: itemRes.rows } });
    }

    const r = await db.query(
      `SELECT oc.*,
              p.name AS party_name,
              p.gstin AS party_gstin,
              COUNT(oi.id) AS total_items,
              COALESCE(SUM(oi.quantity), 0) AS total_quantity,
              COALESCE(SUM(oi.waste_quantity), 0) AS total_waste,
              COALESCE(SUM(oi.machine_rejection), 0) AS total_machine_rejection,
              COALESCE(SUM(oi.forging_rejection), 0) AS total_forging_rejection,
              COALESCE(SUM(oi.amount), 0) AS total_amount,
              STRING_AGG(DISTINCT prt.part_no, ', ' ORDER BY prt.part_no) AS part_nos,
              STRING_AGG(DISTINCT NULLIF(TRIM(oi.heat_no), ''), ', ') AS heat_nos,
              STRING_AGG(DISTINCT NULLIF(TRIM(oi.batch_code), ''), ', ') AS batch_codes,
              avail_sub.available_quantity
       FROM outward_challans oc
       JOIN parties p ON oc.party_id = p.id
       LEFT JOIN outward_items oi ON oc.id = oi.outward_id
       LEFT JOIN parts prt ON oi.part_id = prt.id
       LEFT JOIN LATERAL (
         SELECT SUM(lot_avail) AS available_quantity
         FROM (
           SELECT DISTINCT oi_d.inward_item_id,
                  GREATEST(0, ii.quantity - COALESCE((
                    SELECT SUM(oi2.quantity + oi2.waste_quantity)
                    FROM outward_items oi2
                    WHERE oi2.inward_item_id = oi_d.inward_item_id
                  ), 0)) AS lot_avail
           FROM outward_items oi_d
           JOIN inward_items ii ON oi_d.inward_item_id = ii.id
           WHERE oi_d.outward_id = oc.id AND oi_d.inward_item_id IS NOT NULL
         ) avail_lots
       ) avail_sub ON true
       WHERE oc.workshop = $1
       GROUP BY oc.id, p.name, p.gstin, avail_sub.available_quantity
       ORDER BY oc.challan_date DESC, oc.id DESC`,
      [workshop]
    );
    return send(res, 200, { status: 'success', data: r.rows });
  }

  if (method === 'POST') {
    const data = parseBody(req);
    const ws = normalizeWorkshop(data.workshop || workshop);

    let challanNo = data.challan_no ? String(data.challan_no).trim() : '';
    if (!challanNo) {
      const existing = await db.query(
        `SELECT challan_no FROM outward_challans WHERE workshop = $1 AND challan_no ~* '^J-[0-9]+$'`,
        [ws]
      );
      let maxNum = 0;
      for (const row of existing.rows) {
        const m = String(row.challan_no).match(/^J-(\d+)$/i);
        if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
      }
      challanNo = `J-${maxNum + 1}`;
    }

    if (!data.challan_date) return send(res, 400, { status: 'error', message: 'Challan Date is required' });
    if (!data.party_id) return send(res, 400, { status: 'error', message: 'Party is required' });
    if (!Array.isArray(data.items) || data.items.length === 0) {
      return send(res, 400, { status: 'error', message: 'At least one item is required in outward challan' });
    }

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const chRes = await client.query(
        `INSERT INTO outward_challans (challan_no, challan_date, party_id, vehicle_no, eway_bill_no, process_carried_out, remarks, workshop)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          challanNo,
          data.challan_date,
          data.party_id,
          data.vehicle_no ? String(data.vehicle_no).trim() : null,
          data.eway_bill_no ? String(data.eway_bill_no).trim() : null,
          data.process_carried_out ? String(data.process_carried_out).trim() : 'CNC TURNING',
          data.remarks ? String(data.remarks).trim() : null,
          ws
        ]
      );
      const outwardId = chRes.rows[0].id;

      await insertOutwardItems(client, outwardId, data.items);

      await client.query('COMMIT');
      return send(res, 201, { status: 'success', message: 'Outward Challan created successfully', data: { id: outwardId, challan_no: challanNo } });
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
      return send(res, 400, { status: 'error', message: 'At least one item is required in outward challan' });
    }

    const outwardId = Number(data.id);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE outward_challans
         SET challan_no = $1, challan_date = $2, party_id = $3, vehicle_no = $4,
             eway_bill_no = $5, process_carried_out = $6, remarks = $7
         WHERE id = $8`,
        [
          String(data.challan_no).trim(),
          data.challan_date,
          data.party_id,
          data.vehicle_no ? String(data.vehicle_no).trim() : null,
          data.eway_bill_no ? String(data.eway_bill_no).trim() : null,
          data.process_carried_out ? String(data.process_carried_out).trim() : 'CNC TURNING',
          data.remarks ? String(data.remarks).trim() : null,
          outwardId
        ]
      );

      await client.query('DELETE FROM outward_items WHERE outward_id = $1', [outwardId]);
      await insertOutwardItems(client, outwardId, data.items);

      await client.query('COMMIT');
      return send(res, 200, { status: 'success', message: 'Outward Challan updated successfully', data: { id: outwardId } });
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
    await db.query('DELETE FROM outward_challans WHERE id = $1', [id]);
    return send(res, 200, { status: 'success', message: 'Outward Challan deleted successfully' });
  }

  return send(res, 405, { status: 'error', message: 'Method not allowed' });
});

async function insertOutwardItems(client, outwardId, items) {
  for (const item of items) {
    if (!item.part_id) continue;
    const qty = Number(item.quantity || 0);
    const mRej = Number(item.machine_rejection || 0);
    const fRej = Number(item.forging_rejection || 0);
    // Allow rejection-only dispatches (qty === 0 when mRej > 0 or fRej > 0)
    if (qty <= 0 && mRej <= 0 && fRej <= 0) continue;

    const wasteQty = item.waste_quantity !== undefined && item.waste_quantity !== '' && Number(item.waste_quantity) > 0
      ? Number(item.waste_quantity)
      : (mRej + fRej);
    const rate = Number(item.rate || 0);
    const amount = item.amount !== undefined && item.amount !== '' ? Number(item.amount) : qty * rate;

    await client.query(
      `INSERT INTO outward_items
       (outward_id, part_id, inward_item_id, inward_challan_no, heat_no, batch_code, quantity, machine_rejection, forging_rejection, waste_quantity, rate, amount)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        outwardId,
        item.part_id,
        item.inward_item_id || null,
        item.inward_challan_no ? String(item.inward_challan_no).trim() : null,
        item.heat_no ? String(item.heat_no).trim() : null,
        item.batch_code ? String(item.batch_code).trim() : null,
        qty,
        mRej,
        fRej,
        wasteQty,
        rate,
        amount
      ]
    );
  }
}
