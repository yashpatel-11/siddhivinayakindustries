-- PostgreSQL Schema for Siddhivinayak & Gayatri CNC Workshop System (Neon)

CREATE TABLE IF NOT EXISTS parties (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    gstin VARCHAR(20) DEFAULT NULL,
    address TEXT DEFAULT NULL,
    phone VARCHAR(100) DEFAULT NULL,
    state_code VARCHAR(50) DEFAULT '24-Gujarat',
    workshop VARCHAR(50) NOT NULL DEFAULT 'siddhivinayak',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_parties_name ON parties (name);
CREATE INDEX IF NOT EXISTS idx_parties_workshop ON parties (workshop);

CREATE TABLE IF NOT EXISTS parts (
    id SERIAL PRIMARY KEY,
    part_no VARCHAR(100) NOT NULL,
    description VARCHAR(255) NOT NULL,
    grade VARCHAR(100) DEFAULT NULL,
    hsn_code VARCHAR(20) DEFAULT '73261910',
    default_rate NUMERIC(10, 2) DEFAULT 0.00,
    unit VARCHAR(20) DEFAULT 'NOS',
    workshop VARCHAR(50) NOT NULL DEFAULT 'siddhivinayak',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (part_no, workshop)
);

CREATE INDEX IF NOT EXISTS idx_parts_no ON parts (part_no);
CREATE INDEX IF NOT EXISTS idx_parts_workshop ON parts (workshop);

CREATE TABLE IF NOT EXISTS inward_challans (
    id SERIAL PRIMARY KEY,
    challan_no VARCHAR(100) NOT NULL,
    challan_date DATE NOT NULL,
    party_id INTEGER NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
    vehicle_no VARCHAR(50) DEFAULT NULL,
    eway_bill_no VARCHAR(50) DEFAULT NULL,
    process_required VARCHAR(255) DEFAULT 'CNC TURNING',
    remarks TEXT DEFAULT NULL,
    workshop VARCHAR(50) NOT NULL DEFAULT 'siddhivinayak',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_inward_party_date ON inward_challans (party_id, challan_date);
CREATE INDEX IF NOT EXISTS idx_inward_challan_no ON inward_challans (challan_no);
CREATE INDEX IF NOT EXISTS idx_inward_workshop ON inward_challans (workshop);

CREATE TABLE IF NOT EXISTS inward_items (
    id SERIAL PRIMARY KEY,
    inward_id INTEGER NOT NULL REFERENCES inward_challans(id) ON DELETE CASCADE,
    part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE RESTRICT,
    grade VARCHAR(100) DEFAULT NULL,
    heat_no VARCHAR(100) DEFAULT NULL,
    batch_code VARCHAR(100) DEFAULT NULL,
    quantity NUMERIC(12, 3) NOT NULL,
    rate NUMERIC(10, 2) DEFAULT 0.00,
    amount NUMERIC(14, 2) DEFAULT 0.00
);

CREATE INDEX IF NOT EXISTS idx_inward_items_inward ON inward_items (inward_id);
CREATE INDEX IF NOT EXISTS idx_inward_items_part ON inward_items (part_id);

CREATE TABLE IF NOT EXISTS outward_challans (
    id SERIAL PRIMARY KEY,
    challan_no VARCHAR(100) NOT NULL,
    challan_date DATE NOT NULL,
    party_id INTEGER NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
    vehicle_no VARCHAR(50) DEFAULT NULL,
    eway_bill_no VARCHAR(50) DEFAULT NULL,
    process_carried_out VARCHAR(255) DEFAULT 'CNC TURNING',
    remarks TEXT DEFAULT NULL,
    workshop VARCHAR(50) NOT NULL DEFAULT 'siddhivinayak',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_outward_party_date ON outward_challans (party_id, challan_date);
CREATE INDEX IF NOT EXISTS idx_outward_challan_no ON outward_challans (challan_no);
CREATE INDEX IF NOT EXISTS idx_outward_workshop ON outward_challans (workshop);

CREATE TABLE IF NOT EXISTS outward_items (
    id SERIAL PRIMARY KEY,
    outward_id INTEGER NOT NULL REFERENCES outward_challans(id) ON DELETE CASCADE,
    part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE RESTRICT,
    inward_item_id INTEGER DEFAULT NULL,
    inward_challan_no VARCHAR(100) DEFAULT NULL,
    heat_no VARCHAR(100) DEFAULT NULL,
    batch_code VARCHAR(100) DEFAULT NULL,
    quantity NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
    machine_rejection NUMERIC(12, 3) DEFAULT 0.000,
    forging_rejection NUMERIC(12, 3) DEFAULT 0.000,
    waste_quantity NUMERIC(12, 3) DEFAULT 0.000,
    rate NUMERIC(10, 2) DEFAULT 0.00,
    amount NUMERIC(14, 2) DEFAULT 0.00
);

CREATE INDEX IF NOT EXISTS idx_outward_items_outward ON outward_items (outward_id);
CREATE INDEX IF NOT EXISTS idx_outward_items_part ON outward_items (part_id);
CREATE INDEX IF NOT EXISTS idx_outward_items_inward_item ON outward_items (inward_item_id);
