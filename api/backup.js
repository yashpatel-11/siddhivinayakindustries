const { send, withApi } = require('./_db');

module.exports = withApi(async (req, res, db) => {
  const [partiesRes, partsRes, inChRes, inItRes, outChRes, outItRes] = await Promise.all([
    db.query('SELECT * FROM parties ORDER BY id ASC'),
    db.query('SELECT * FROM parts ORDER BY id ASC'),
    db.query(
      `SELECT ic.*, p.name AS party_name, p.gstin AS party_gstin,
              p.address AS party_address, p.phone AS party_phone, p.state_code AS party_state_code
       FROM inward_challans ic
       JOIN parties p ON ic.party_id = p.id
       ORDER BY ic.id ASC`
    ),
    db.query(
      `SELECT ii.*, prt.part_no, prt.description AS part_description, prt.unit, prt.hsn_code AS default_hsn
       FROM inward_items ii
       JOIN parts prt ON ii.part_id = prt.id
       ORDER BY ii.id ASC`
    ),
    db.query(
      `SELECT oc.*, p.name AS party_name, p.gstin AS party_gstin,
              p.address AS party_address, p.phone AS party_phone, p.state_code AS party_state_code
       FROM outward_challans oc
       JOIN parties p ON oc.party_id = p.id
       ORDER BY oc.id ASC`
    ),
    db.query(
      `SELECT oi.*, prt.part_no, prt.description AS part_description,
              prt.grade AS default_grade, prt.hsn_code, prt.unit
       FROM outward_items oi
       JOIN parts prt ON oi.part_id = prt.id
       ORDER BY oi.id ASC`
    )
  ]);

  const inItemsByCh = {};
  for (const it of inItRes.rows) {
    (inItemsByCh[it.inward_id] ||= []).push(it);
  }
  const outItemsByCh = {};
  for (const it of outItRes.rows) {
    (outItemsByCh[it.outward_id] ||= []).push(it);
  }

  const sv_inwards = inChRes.rows.map((ch) => {
    const items = inItemsByCh[ch.id] || [];
    return {
      ...ch,
      total_quantity: items.reduce((s, it) => s + Number(it.quantity || 0), 0),
      total_amount: items.reduce((s, it) => s + Number(it.amount || 0), 0),
      part_nos: [...new Set(items.map(it => it.part_no).filter(Boolean))].join(', '),
      items
    };
  });

  const sv_outwards = outChRes.rows.map((ch) => {
    const items = outItemsByCh[ch.id] || [];
    return {
      ...ch,
      total_quantity: items.reduce((s, it) => s + Number(it.quantity || 0), 0),
      total_waste: items.reduce((s, it) => s + Number(it.waste_quantity || 0), 0),
      total_machine_rejection: items.reduce((s, it) => s + Number(it.machine_rejection || 0), 0),
      total_forging_rejection: items.reduce((s, it) => s + Number(it.forging_rejection || 0), 0),
      total_amount: items.reduce((s, it) => s + Number(it.amount || 0), 0),
      part_nos: [...new Set(items.map(it => it.part_no).filter(Boolean))].join(', '),
      items
    };
  });

  return send(res, 200, {
    exported_at: new Date().toISOString(),
    sv_parties: partiesRes.rows,
    sv_parts: partsRes.rows,
    sv_inwards,
    sv_outwards
  });
});
