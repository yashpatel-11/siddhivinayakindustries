const { normalizeWorkshop, send, withApi } = require('./_db');

function buildDateFilter(col, fromDate, toDate, params) {
  let sql = '';
  if (fromDate) {
    params.push(fromDate);
    sql += ` AND ${col} >= $${params.length}`;
  }
  if (toDate) {
    params.push(toDate);
    sql += ` AND ${col} <= $${params.length}`;
  }
  return sql;
}

module.exports = withApi(async (req, res, db) => {
  const { query } = req;
  const type = query.type || 'part_wise';
  const workshop = normalizeWorkshop(query.workshop);
  const fromDate = query.from_date ? String(query.from_date).trim() : null;
  const toDate = query.to_date ? String(query.to_date).trim() : null;

  if (type === 'part_wise') {
    const params = [workshop];
    const inDateSql = buildDateFilter('ic.challan_date', fromDate, toDate, params);
    const outDateSql = buildDateFilter('oc.challan_date', fromDate, toDate, params);

    const r = await db.query(
      `SELECT p.id AS part_id,
              p.part_no,
              p.description,
              p.grade,
              p.hsn_code,
              p.unit,
              p.default_rate,
              COALESCE(inw.total_inward, 0) AS total_inward,
              COALESCE(outw.total_outward, 0) AS total_outward,
              COALESCE(outw.total_waste, 0) AS total_waste,
              COALESCE(outw.total_machine_rejection, 0) AS total_machine_rejection,
              COALESCE(outw.total_forging_rejection, 0) AS total_forging_rejection,
              (COALESCE(inw.total_inward, 0) - COALESCE(outw.total_outward, 0) - COALESCE(outw.total_waste, 0)) AS current_stock,
              COALESCE(inw.distinct_parties, 0) AS parties_count
       FROM parts p
       LEFT JOIN (
         SELECT ii.part_id,
                SUM(ii.quantity) AS total_inward,
                COUNT(DISTINCT ic.party_id) AS distinct_parties
         FROM inward_items ii
         JOIN inward_challans ic ON ii.inward_id = ic.id
         WHERE ic.workshop = $1 ${inDateSql}
         GROUP BY ii.part_id
       ) inw ON p.id = inw.part_id
       LEFT JOIN (
         SELECT oi.part_id,
                SUM(oi.quantity) AS total_outward,
                SUM(oi.waste_quantity) AS total_waste,
                SUM(oi.machine_rejection) AS total_machine_rejection,
                SUM(oi.forging_rejection) AS total_forging_rejection
         FROM outward_items oi
         JOIN outward_challans oc ON oi.outward_id = oc.id
         WHERE oc.workshop = $1 ${outDateSql}
         GROUP BY oi.part_id
       ) outw ON p.id = outw.part_id
       WHERE p.workshop = $1
       ORDER BY current_stock DESC, p.part_no ASC`,
      params
    );
    return send(res, 200, { status: 'success', type: 'part_wise', data: r.rows });
  }

  if (type === 'party_wise') {
    const partiesRes = await db.query(
      'SELECT id, name, gstin, phone, address FROM parties WHERE workshop = $1 ORDER BY name ASC',
      [workshop]
    );

    const inParams = [workshop];
    const inDateSql = buildDateFilter('ic.challan_date', fromDate, toDate, inParams);
    const inRes = await db.query(
      `SELECT ic.party_id, ii.part_id, p.part_no, p.description, p.grade, p.unit,
              SUM(ii.quantity) AS inward_qty
       FROM inward_items ii
       JOIN inward_challans ic ON ii.inward_id = ic.id
       JOIN parts p ON ii.part_id = p.id
       WHERE ic.workshop = $1 ${inDateSql}
       GROUP BY ic.party_id, ii.part_id, p.part_no, p.description, p.grade, p.unit`,
      inParams
    );

    const outParams = [workshop];
    const outDateSql = buildDateFilter('oc.challan_date', fromDate, toDate, outParams);
    const outRes = await db.query(
      `SELECT oc.party_id, oi.part_id, p.part_no, p.description, p.grade, p.unit,
              SUM(oi.quantity) AS outward_qty,
              SUM(oi.waste_quantity) AS waste_qty,
              SUM(oi.machine_rejection) AS machine_rej_qty,
              SUM(oi.forging_rejection) AS forging_rej_qty
       FROM outward_items oi
       JOIN outward_challans oc ON oi.outward_id = oc.id
       JOIN parts p ON oi.part_id = p.id
       WHERE oc.workshop = $1 ${outDateSql}
       GROUP BY oc.party_id, oi.part_id, p.part_no, p.description, p.grade, p.unit`,
      outParams
    );

    const map = {};
    for (const row of inRes.rows) {
      const key = `${row.party_id}_${row.part_id}`;
      map[key] = {
        party_id: row.party_id,
        part_id: row.part_id,
        part_no: row.part_no,
        description: row.description,
        grade: row.grade,
        unit: row.unit,
        inward_qty: Number(row.inward_qty),
        outward_qty: 0,
        waste_qty: 0,
        machine_rej_qty: 0,
        forging_rej_qty: 0,
        current_stock: Number(row.inward_qty)
      };
    }

    for (const row of outRes.rows) {
      const key = `${row.party_id}_${row.part_id}`;
      if (!map[key]) {
        map[key] = {
          party_id: row.party_id,
          part_id: row.part_id,
          part_no: row.part_no,
          description: row.description,
          grade: row.grade,
          unit: row.unit,
          inward_qty: 0,
          outward_qty: 0,
          waste_qty: 0,
          machine_rej_qty: 0,
          forging_rej_qty: 0,
          current_stock: 0
        };
      }
      map[key].outward_qty += Number(row.outward_qty);
      map[key].waste_qty += Number(row.waste_qty);
      map[key].machine_rej_qty += Number(row.machine_rej_qty);
      map[key].forging_rej_qty += Number(row.forging_rej_qty);
      map[key].current_stock -= (Number(row.outward_qty) + Number(row.waste_qty));
    }

    const items = Object.values(map);
    const result = partiesRes.rows.map((party) => {
      const parts = items.filter((it) => Number(it.party_id) === Number(party.id));
      const totalStock = parts.reduce((acc, p) => acc + p.current_stock, 0);
      return {
        ...party,
        parts,
        total_parts_count: parts.length,
        total_stock_qty: totalStock
      };
    });

    return send(res, 200, { status: 'success', type: 'party_wise', data: result });
  }

  if (type === 'matrix') {
    const partyId = query.party_id || null;
    const partId = query.part_id || null;

    const inParams = [workshop];
    let inWhere = 'ic.workshop = $1';
    if (partyId) { inParams.push(partyId); inWhere += ` AND ic.party_id = $${inParams.length}`; }
    if (partId) { inParams.push(partId); inWhere += ` AND ii.part_id = $${inParams.length}`; }
    inWhere += buildDateFilter('ic.challan_date', fromDate, toDate, inParams);

    const outParams = [workshop];
    let outWhere = 'oc.workshop = $1';
    if (partyId) { outParams.push(partyId); outWhere += ` AND oc.party_id = $${outParams.length}`; }
    if (partId) { outParams.push(partId); outWhere += ` AND oi.part_id = $${outParams.length}`; }
    outWhere += buildDateFilter('oc.challan_date', fromDate, toDate, outParams);

    const [inRes, outRes] = await Promise.all([
      db.query(
        `SELECT ic.party_id, p_party.name AS party_name, ii.part_id, p.part_no,
                p.description AS part_description, p.grade, p.unit, SUM(ii.quantity) AS total_inward
         FROM inward_items ii
         JOIN inward_challans ic ON ii.inward_id = ic.id
         JOIN parties p_party ON ic.party_id = p_party.id
         JOIN parts p ON ii.part_id = p.id
         WHERE ${inWhere}
         GROUP BY ic.party_id, p_party.name, ii.part_id, p.part_no, p.description, p.grade, p.unit`,
        inParams
      ),
      db.query(
        `SELECT oc.party_id, p_party.name AS party_name, oi.part_id, p.part_no,
                p.description AS part_description, p.grade, p.unit,
                SUM(oi.quantity) AS total_outward,
                SUM(oi.waste_quantity) AS total_waste,
                SUM(oi.machine_rejection) AS total_machine_rejection,
                SUM(oi.forging_rejection) AS total_forging_rejection
         FROM outward_items oi
         JOIN outward_challans oc ON oi.outward_id = oc.id
         JOIN parties p_party ON oc.party_id = p_party.id
         JOIN parts p ON oi.part_id = p.id
         WHERE ${outWhere}
         GROUP BY oc.party_id, p_party.name, oi.part_id, p.part_no, p.description, p.grade, p.unit`,
        outParams
      )
    ]);

    const matrixMap = {};
    for (const ir of inRes.rows) {
      const key = `${ir.party_id}_${ir.part_id}`;
      matrixMap[key] = {
        party_id: ir.party_id,
        party_name: ir.party_name,
        part_id: ir.part_id,
        part_no: ir.part_no,
        part_description: ir.part_description,
        grade: ir.grade,
        unit: ir.unit,
        total_inward: Number(ir.total_inward),
        total_outward: 0,
        total_waste: 0,
        total_machine_rejection: 0,
        total_forging_rejection: 0,
        current_stock: Number(ir.total_inward)
      };
    }

    for (const or of outRes.rows) {
      const key = `${or.party_id}_${or.part_id}`;
      if (!matrixMap[key]) {
        matrixMap[key] = {
          party_id: or.party_id,
          party_name: or.party_name,
          part_id: or.part_id,
          part_no: or.part_no,
          part_description: or.part_description,
          grade: or.grade,
          unit: or.unit,
          total_inward: 0,
          total_outward: 0,
          total_waste: 0,
          total_machine_rejection: 0,
          total_forging_rejection: 0,
          current_stock: 0
        };
      }
      matrixMap[key].total_outward += Number(or.total_outward);
      matrixMap[key].total_waste += Number(or.total_waste);
      matrixMap[key].total_machine_rejection += Number(or.total_machine_rejection);
      matrixMap[key].total_forging_rejection += Number(or.total_forging_rejection);
      matrixMap[key].current_stock -= (Number(or.total_outward) + Number(or.total_waste));
    }

    return send(res, 200, { status: 'success', type: 'matrix', data: Object.values(matrixMap) });
  }

  if (type === 'ledger') {
    const partyId = query.party_id || null;
    const partId = query.part_id || null;

    const inParams = [workshop];
    let inWhere = 'ic.workshop = $1';
    if (partyId) { inParams.push(partyId); inWhere += ` AND ic.party_id = $${inParams.length}`; }
    if (partId) { inParams.push(partId); inWhere += ` AND ii.part_id = $${inParams.length}`; }

    const outParams = [workshop];
    let outWhere = 'oc.workshop = $1';
    if (partyId) { outParams.push(partyId); outWhere += ` AND oc.party_id = $${outParams.length}`; }
    if (partId) { outParams.push(partId); outWhere += ` AND oi.part_id = $${outParams.length}`; }

    const [inRes, outRes] = await Promise.all([
      db.query(
        `SELECT 'INWARD' AS doc_type, ic.id AS doc_id, ic.challan_no, ic.challan_date,
                ic.party_id, p_party.name AS party_name, ii.part_id, p.part_no,
                p.description AS part_description, ii.grade, ii.heat_no,
                ii.quantity AS qty_in, 0 AS qty_out, 0 AS qty_waste,
                0 AS qty_machine_rej, 0 AS qty_forging_rej,
                ic.vehicle_no, ic.process_required AS process_name
         FROM inward_items ii
         JOIN inward_challans ic ON ii.inward_id = ic.id
         JOIN parties p_party ON ic.party_id = p_party.id
         JOIN parts p ON ii.part_id = p.id
         WHERE ${inWhere}`,
        inParams
      ),
      db.query(
        `SELECT 'OUTWARD' AS doc_type, oc.id AS doc_id, oc.challan_no, oc.challan_date,
                oc.party_id, p_party.name AS party_name, oi.part_id, p.part_no,
                p.description AS part_description, p.grade, oi.heat_no,
                0 AS qty_in, oi.quantity AS qty_out, oi.waste_quantity AS qty_waste,
                oi.machine_rejection AS qty_machine_rej, oi.forging_rejection AS qty_forging_rej,
                oc.vehicle_no, oc.process_carried_out AS process_name
         FROM outward_items oi
         JOIN outward_challans oc ON oi.outward_id = oc.id
         JOIN parties p_party ON oc.party_id = p_party.id
         JOIN parts p ON oi.part_id = p.id
         WHERE ${outWhere}`,
        outParams
      )
    ]);

    const all = [...inRes.rows, ...outRes.rows].sort((a, b) =>
      String(a.challan_date || '').localeCompare(String(b.challan_date || '')) ||
      Number(a.doc_id || 0) - Number(b.doc_id || 0)
    );

    let balance = 0;
    const filtered = [];
    for (const tx of all) {
      balance += Number(tx.qty_in || 0) - (Number(tx.qty_out || 0) + Number(tx.qty_waste || 0));
      tx.running_balance = balance;
      const d = String(tx.challan_date || '').slice(0, 10);
      if (fromDate && d < fromDate) continue;
      if (toDate && d > toDate) continue;
      filtered.push(tx);
    }

    return send(res, 200, { status: 'success', type: 'ledger', current_balance: balance, data: filtered });
  }

  return send(res, 400, { status: 'error', message: "Invalid type specified. Use 'part_wise', 'party_wise', 'matrix', or 'ledger'." });
});
