// frontend/src/services/api.js
// Live API client backed by Vercel Serverless + Neon PostgreSQL

const API_BASE = import.meta.env.VITE_API_URL || '/api';

// Clear legacy browser-only localStorage records so all devices stay synced via live database
const LEGACY_KEYS = ['sv_parties', 'sv_parts', 'sv_inwards', 'sv_outwards', 'sv_cleared_entries_v1'];
try {
  LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
} catch {
  // ignore storage access errors
}

let isLiveBackend = false;
const masterCache = new Map(); // Cache parties/parts per workshop for 60s across tab switches
const CACHE_TTL_MS = 60000;

function invalidateMasterCache(prefix) {
  for (const key of masterCache.keys()) {
    if (key.startsWith(prefix)) masterCache.delete(key);
  }
}
let currentWorkshop = 'siddhivinayak';
try {
  currentWorkshop = localStorage.getItem('sv_current_workshop') || 'siddhivinayak';
} catch {
  // ignore
}

export const matchWorkshop = (itemWs, targetWs) => {
  const normItem = String(itemWs || 'siddhivinayak').trim().toLowerCase();
  const normTarget = String(targetWs || 'siddhivinayak').trim().toLowerCase();
  if (normTarget === 'gayatri' || normTarget.includes('gayatri') || normTarget === 'gi') {
    return normItem.includes('gayatri') || normItem === 'gi';
  }
  return !normItem.includes('gayatri') && normItem !== 'gi';
};

export const formatDate = (val) => {
  if (!val) return '-';
  const m = String(val).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(val);
};

export const inDateRange = (dateStr, fromDate, toDate) => {
  if (!fromDate && !toDate) return true;
  const d = String(dateStr || '').slice(0, 10);
  if (!d) return false;
  if (fromDate && d < fromDate) return false;
  if (toDate && d > toDate) return false;
  return true;
};

export const getNextOutwardChallanNo = (existingChallans = [], workshop = null) => {
  const ws = workshop || currentWorkshop;
  let maxNum = 0;
  if (Array.isArray(existingChallans)) {
    for (const ch of existingChallans) {
      if (!ch || !ch.challan_no) continue;
      if (!matchWorkshop(ch.workshop, ws)) continue;
      const match = String(ch.challan_no).trim().match(/^J[-]?\s*(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }
  }
  return `J-${maxNum + 1}`;
};

async function request(endpoint, options = {}) {
  const url = `${API_BASE}/${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {})
    }
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    isLiveBackend = false;
    throw new Error(data.message || `HTTP ${res.status}`);
  }

  isLiveBackend = true;
  return data;
}

export const api = {
  getBackendStatus: () => isLiveBackend,
  setLiveBackend: (val) => { isLiveBackend = val; },

  getCurrentWorkshop: () => currentWorkshop,
  setCurrentWorkshop: (ws) => {
    currentWorkshop = ws;
    try {
      localStorage.setItem('sv_current_workshop', ws);
    } catch {
      // ignore
    }
  },

  async checkHealth() {
    try {
      const json = await request('health', { method: 'GET' });
      return { online: true, details: json };
    } catch (e) {
      isLiveBackend = false;
      return { online: false, message: e.message || 'Database connection unavailable' };
    }
  },

  async downloadBackup() {
    const data = await request('backup', { method: 'GET' });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sv_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return { status: 'success', message: 'Backup downloaded from live database' };
  },

  async getDashboard(workshop = null) {
    const ws = workshop || currentWorkshop;
    const res = await request(`dashboard?workshop=${ws}`);
    return { ...res.data, isLive: true };
  },

  async getParties(workshop = null) {
    const ws = workshop || currentWorkshop;
    const key = `parties:${ws}`;
    const cached = masterCache.get(key);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.val;
    const res = await request(`parties?workshop=${ws}`);
    const val = { data: res.data, isLive: true };
    masterCache.set(key, { ts: Date.now(), val });
    return val;
  },

  async createParty(party, workshop = null) {
    const ws = party.workshop || workshop || currentWorkshop;
    const res = await request('parties', {
      method: 'POST',
      body: JSON.stringify({ ...party, workshop: ws })
    });
    invalidateMasterCache('parties:');
    return res;
  },

  async updateParty(party) {
    const res = await request('parties', {
      method: 'PUT',
      body: JSON.stringify(party)
    });
    invalidateMasterCache('parties:');
    return res;
  },

  async deleteParty(id) {
    const res = await request(`parties?id=${id}`, { method: 'DELETE' });
    invalidateMasterCache('parties:');
    return res;
  },

  async getParts(workshop = null) {
    const ws = workshop || currentWorkshop;
    const key = `parts:${ws}`;
    const cached = masterCache.get(key);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.val;
    const res = await request(`parts?workshop=${ws}`);
    const val = { data: res.data, isLive: true };
    masterCache.set(key, { ts: Date.now(), val });
    return val;
  },

  async createPart(part, workshop = null) {
    const ws = part.workshop || workshop || currentWorkshop;
    const res = await request('parts', {
      method: 'POST',
      body: JSON.stringify({ ...part, workshop: ws })
    });
    invalidateMasterCache('parts:');
    return res;
  },

  async updatePart(part) {
    const res = await request('parts', {
      method: 'PUT',
      body: JSON.stringify(part)
    });
    invalidateMasterCache('parts:');
    return res;
  },

  async deletePart(id) {
    const res = await request(`parts?id=${id}`, { method: 'DELETE' });
    invalidateMasterCache('parts:');
    return res;
  },

  async getInwards(workshop = null) {
    const ws = workshop || currentWorkshop;
    const res = await request(`inward?workshop=${ws}`);
    return { data: res.data, isLive: true };
  },

  async getInward(id) {
    const res = await request(`inward?id=${id}`);
    return { data: res.data, isLive: true };
  },

  async createInward(data) {
    const ws = data.workshop || currentWorkshop;
    return await request('inward', {
      method: 'POST',
      body: JSON.stringify({ ...data, workshop: ws })
    });
  },

  async updateInward(data) {
    const ws = data.workshop || currentWorkshop;
    return await request('inward', {
      method: 'PUT',
      body: JSON.stringify({ ...data, workshop: ws })
    });
  },

  async deleteInward(id) {
    return await request(`inward?id=${id}`, { method: 'DELETE' });
  },

  async getOutwards(workshop = null) {
    const ws = workshop || currentWorkshop;
    const res = await request(`outward?workshop=${ws}`);
    return { data: res.data, isLive: true };
  },

  async getOutward(id) {
    const res = await request(`outward?id=${id}`);
    return { data: res.data, isLive: true };
  },

  async createOutward(data) {
    const ws = data.workshop || currentWorkshop;
    return await request('outward', {
      method: 'POST',
      body: JSON.stringify({ ...data, workshop: ws })
    });
  },

  async updateOutward(data) {
    const ws = data.workshop || currentWorkshop;
    return await request('outward', {
      method: 'PUT',
      body: JSON.stringify({ ...data, workshop: ws })
    });
  },

  async deleteOutward(id) {
    return await request(`outward?id=${id}`, { method: 'DELETE' });
  },

  async getPartyParts(partyId, workshop = null) {
    const ws = workshop || currentWorkshop;
    const res = await request(`inward?action=party_parts&party_id=${partyId}&workshop=${ws}`);
    return { data: res.data, isLive: true };
  },

  async getInwardLots(partyId, partId, excludeOutwardId = null, workshop = null, onlyAvailable = false) {
    const ws = workshop || currentWorkshop;
    const query = `inward?action=part_lots&party_id=${partyId}&part_id=${partId}&workshop=${ws}${excludeOutwardId ? '&exclude_outward_id=' + excludeOutwardId : ''}${onlyAvailable ? '&only_available=1' : ''}`;
    const res = await request(query);
    return { data: res.data, isLive: true };
  },

  async getStock(type = 'part_wise', params = {}) {
    const ws = params.workshop || currentWorkshop;
    let query = `stock?type=${type}&workshop=${ws}`;
    if (params.party_id) query += `&party_id=${params.party_id}`;
    if (params.part_id) query += `&part_id=${params.part_id}`;
    if (params.from_date) query += `&from_date=${encodeURIComponent(params.from_date)}`;
    if (params.to_date) query += `&to_date=${encodeURIComponent(params.to_date)}`;

    const res = await request(query);
    return { data: res.data, current_balance: res.current_balance, isLive: true };
  }
};
