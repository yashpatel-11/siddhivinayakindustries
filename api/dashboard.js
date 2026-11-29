const { normalizeWorkshop, send, withApi } = require('./_db');

module.exports = withApi(async (req, res, db) => {
  const workshop = normalizeWorkshop(req.query.workshop);

  const [
    partiesCountRes,
    partsCountRes,
    inCountRes,
    outCountRes,
    inTotalsRes,
    outTotalsRes,
    recentInRes,
    recentOutRes,
    topPartsRes
  ] = await Promise.all([
    db.query('SELECT COUNT(*) AS cnt FROM parties WHERE workshop = $1', [workshop]),
    db.query('SELECT COUNT(*) AS cnt FROM parts WHERE workshop = $1', [workshop]),
    db.query('SELECT COUNT(*) AS cnt FROM inward_challans WHERE workshop = $1', [workshop]),
    db.query('SELECT COUNT(*) AS cnt FROM outward_challans WHERE workshop = $1', [workshop]),
    db.query(
      `SELECT COALESCE(SUM(ii.quantity), 0) AS total_inward_qty,
              COALESCE(SUM(ii.amount), 0) AS total_inward_val
       FROM inward_items ii
       JOIN inward_challans ic ON ii.inward_id = ic.id
       WHERE ic.workshop = $1`,
      [workshop]
    ),
    db.query(
      `SELECT COALESCE(SUM(oi.quantity), 0) AS total_outward_qty,
              COALESCE(SUM(oi.waste_quantity), 0) AS total_waste_qty,
              COALESCE(SUM(oi.amount), 0) AS total_outward_val
       FROM outward_items oi
       JOIN outward_challans oc ON oi.outward_id = oc.id
       WHERE oc.workshop = $1`,
      [workshop]
    ),
    db.query(
      `SELECT ic.id, ic.challan_no, ic.challan_date, ic.vehicle_no, ic.process_required, ic.workshop,
              p.name AS party_name,
              COUNT(ii.id) AS item_count,
              COALESCE(SUM(ii.quantity), 0) AS total_qty
       FROM inward_challans ic
       JOIN parties p ON ic.party_id = p.id
       LEFT JOIN inward_items ii ON ic.id = ii.inward_id
       WHERE ic.workshop = $1
       GROUP BY ic.id, p.name
       ORDER BY ic.challan_date DESC, ic.id DESC
       LIMIT 5`,
      [workshop]
    ),
    db.query(
      `SELECT oc.id, oc.challan_no, oc.challan_date, oc.vehicle_no, oc.process_carried_out, oc.workshop,
              p.name AS party_name,
              COUNT(oi.id) AS item_count,
              COALESCE(SUM(oi.quantity), 0) AS total_qty
       FROM outward_challans oc
       JOIN parties p ON oc.party_id = p.id
       LEFT JOIN outward_items oi ON oc.id = oi.outward_id
       WHERE oc.workshop = $1
       GROUP BY oc.id, p.name
       ORDER BY oc.challan_date DESC, oc.id DESC
       LIMIT 5`,
      [workshop]
    ),
    db.query(
      `SELECT p.part_no, p.description, p.grade,
              COALESCE(inw.in_qty, 0) AS inward_qty,
              COALESCE(outw.out_qty, 0) AS outward_qty,
              (COALESCE(inw.in_qty, 0) - COALESCE(outw.out_qty, 0)) AS current_stock
       FROM parts p
       LEFT JOIN (
         SELECT ii.part_id, SUM(ii.quantity) AS in_qty
         FROM inward_items ii
         JOIN inward_challans ic ON ii.inward_id = ic.id
         WHERE ic.workshop = $1
         GROUP BY ii.part_id
       ) inw ON p.id = inw.part_id
       LEFT JOIN (
         SELECT oi.part_id, SUM(oi.quantity + oi.waste_quantity) AS out_qty
         FROM outward_items oi
         JOIN outward_challans oc ON oi.outward_id = oc.id
         WHERE oc.workshop = $1
         GROUP BY oi.part_id
       ) outw ON p.id = outw.part_id
       WHERE p.workshop = $1
       ORDER BY current_stock DESC, p.part_no ASC
       LIMIT 6`,
      [workshop]
    )
  ]);

  const totalInwardQty = Number(inTotalsRes.rows[0]?.total_inward_qty || 0);
  const totalOutwardQty = Number(outTotalsRes.rows[0]?.total_outward_qty || 0);
  const totalWasteQty = Number(outTotalsRes.rows[0]?.total_waste_qty || 0);

  return send(res, 200, {
    status: 'success',
    data: {
      kpis: {
        parties_count: Number(partiesCountRes.rows[0]?.cnt || 0),
        parts_count: Number(partsCountRes.rows[0]?.cnt || 0),
        inward_challans_count: Number(inCountRes.rows[0]?.cnt || 0),
        outward_challans_count: Number(outCountRes.rows[0]?.cnt || 0),
        total_inward_qty: totalInwardQty,
        total_outward_qty: totalOutwardQty,
        total_waste_qty: totalWasteQty,
        current_floor_stock: totalInwardQty - (totalOutwardQty + totalWasteQty),
        total_inward_value: Number(inTotalsRes.rows[0]?.total_inward_val || 0),
        total_outward_value: Number(outTotalsRes.rows[0]?.total_outward_val || 0)
      },
      recent_inwards: recentInRes.rows,
      recent_outwards: recentOutRes.rows,
      top_parts_stock: topPartsRes.rows
    }
  });
});
