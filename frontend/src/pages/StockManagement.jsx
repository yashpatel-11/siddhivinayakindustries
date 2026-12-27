// frontend/src/pages/StockManagement.jsx
import React, { useState, useEffect } from 'react';
import { 
  Boxes, 
  Users, 
  Layers, 
  History, 
  Search, 
  Filter, 
  ArrowDownLeft, 
  ArrowUpRight, 
  Printer, 
  Download,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Calendar,
  X
} from 'lucide-react';
import { api, formatDate } from '../services/api';
import DateInput from '../components/DateInput';
import { exportPartyWiseToExcel, exportFullInventoryExcel } from '../utils/excelExport';

const sumFields = (rows, outKey, mRejKey, fRejKey) =>
  rows.reduce(
    (acc, r) => ({
      dispatch: acc.dispatch + Number(r[outKey] || 0),
      mRej: acc.mRej + Number(r[mRejKey] || 0),
      fRej: acc.fRej + Number(r[fRejKey] || 0)
    }),
    { dispatch: 0, mRej: 0, fRej: 0 }
  );

export default function StockManagement({ onNavigateWithData, currentWorkshop = 'siddhivinayak' }) {
  const [subTab, setSubTab] = useState('part_wise'); // 'part_wise' | 'party_wise' | 'matrix' | 'ledger'
  const [partWiseData, setPartWiseData] = useState([]);
  const [partyWiseData, setPartyWiseData] = useState([]);
  const [matrixData, setMatrixData] = useState([]);
  const [ledgerData, setLedgerData] = useState({ current_balance: 0, data: [] });
  const [loading, setLoading] = useState(true);

  // Expanded lots in Party-wise view
  const [expandedPartLots, setExpandedPartLots] = useState({});
  const [loadingLots, setLoadingLots] = useState({});

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [selectedPartId, setSelectedPartId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [partiesList, setPartiesList] = useState([]);
  const [partsList, setPartsList] = useState([]);

  useEffect(() => {
    loadMasters();
  }, [currentWorkshop]);

  useEffect(() => {
    loadStockData();
  }, [subTab, selectedPartyId, selectedPartId, fromDate, toDate, currentWorkshop]);

  const loadMasters = async () => {
    const [pRes, partsRes] = await Promise.all([
      api.getParties(currentWorkshop),
      api.getParts(currentWorkshop)
    ]);
    setPartiesList(pRes.data || []);
    setPartsList(partsRes.data || []);
  };

  const loadStockData = async () => {
    setLoading(true);
    try {
      if (subTab === 'part_wise' || subTab === 'date_wise') {
        const res = await api.getStock('part_wise', { workshop: currentWorkshop, from_date: fromDate, to_date: toDate });
        setPartWiseData(res.data || []);
      } else if (subTab === 'party_wise') {
        const res = await api.getStock('party_wise', { workshop: currentWorkshop, from_date: fromDate, to_date: toDate });
        setPartyWiseData(res.data || []);
      } else if (subTab === 'matrix') {
        const res = await api.getStock('matrix', {
          party_id: selectedPartyId,
          part_id: selectedPartId,
          from_date: fromDate,
          to_date: toDate,
          workshop: currentWorkshop
        });
        setMatrixData(res.data || []);
      } else if (subTab === 'ledger') {
        const res = await api.getStock('ledger', {
          party_id: selectedPartyId,
          part_id: selectedPartId,
          from_date: fromDate,
          to_date: toDate,
          workshop: currentWorkshop
        });
        setLedgerData(res || { current_balance: 0, data: [] });
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  // Filtered views
  const filteredPartWise = partWiseData.filter(p => 
    p.part_no.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (p.grade && p.grade.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const filteredPartyWise = partyWiseData.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.gstin && p.gstin.toLowerCase().includes(searchQuery.toLowerCase()));
    if (!matchesSearch) return false;
    return (fromDate || toDate) ? (p.parts || []).length > 0 : true;
  });

  const filteredDateWiseParts = filteredPartWise.filter(p =>
    Number(p.total_outward || 0) > 0 ||
    Number(p.total_machine_rejection || 0) > 0 ||
    Number(p.total_forging_rejection || 0) > 0
  );

  const periodTotals =
    subTab === 'part_wise'
      ? sumFields(filteredPartWise, 'total_outward', 'total_machine_rejection', 'total_forging_rejection')
      : subTab === 'date_wise'
      ? sumFields(filteredDateWiseParts, 'total_outward', 'total_machine_rejection', 'total_forging_rejection')
      : subTab === 'party_wise'
      ? sumFields(filteredPartyWise.flatMap(p => p.parts || []), 'outward_qty', 'machine_rej_qty', 'forging_rej_qty')
      : subTab === 'matrix'
      ? sumFields(matrixData, 'total_outward', 'total_machine_rejection', 'total_forging_rejection')
      : sumFields(ledgerData.data || [], 'qty_out', 'qty_machine_rej', 'qty_forging_rej');
  const totalOutwardSum = periodTotals.dispatch + periodTotals.mRej + periodTotals.fRej;

  const handleExportPartyWiseExcel = async (specificPartNo = null) => {
    let pWise = partyWiseData;
    if (!pWise || pWise.length === 0) {
      try {
        const res = await api.getStock('party_wise', { workshop: currentWorkshop });
        pWise = res.data || [];
        setPartyWiseData(pWise);
      } catch (err) {
        console.error("Failed to load party-wise data for export:", err);
      }
    }
    exportPartyWiseToExcel(pWise, matrixData, specificPartNo);
  };

  const handleExportCSV = () => {
    let rows = [];
    let headers = [];

    if (subTab === 'part_wise') {
      headers = ['Part No', 'Description', 'Grade', 'HSN Code', 'Inward Qty', 'Outward Qty', 'Machine Rej', 'Forging Rej', 'Current Stock', 'Unit'];
      rows = filteredPartWise.map(p => [
        `"${p.part_no}"`, `"${p.description}"`, `"${p.grade || ''}"`, `"${p.hsn_code || ''}"`,
        p.total_inward, p.total_outward, p.total_machine_rejection || 0, p.total_forging_rejection || 0, p.current_stock, `"${p.unit || 'NOS'}"`
      ]);
    } else if (subTab === 'party_wise') {
      headers = ['Party Name', 'Part No', 'Description', 'Inward Qty', 'Outward Qty', 'Machine Rej', 'Forging Rej', 'Current Stock'];
      filteredPartyWise.forEach(party => {
        party.parts?.forEach(pt => {
          rows.push([
            `"${party.name}"`, `"${pt.part_no}"`, `"${pt.description}"`,
            pt.inward_qty, pt.outward_qty, pt.machine_rej_qty || 0, pt.forging_rej_qty || 0, pt.current_stock
          ]);
        });
      });
    } else if (subTab === 'date_wise') {
      headers = ['Part No', 'Description', 'Grade', 'Dispatch Qty', 'Machine Rej Qty', 'Forging Rej Qty', 'Sum (Dispatch + Rej)', 'Unit'];
      rows = filteredDateWiseParts.map(p => {
        const outQty = Number(p.total_outward || 0);
        const mRej = Number(p.total_machine_rejection || 0);
        const fRej = Number(p.total_forging_rejection || 0);
        return [`"${p.part_no}"`, `"${p.description}"`, `"${p.grade || ''}"`, outQty, mRej, fRej, outQty + mRej + fRej, `"${p.unit || 'NOS'}"`];
      });
    }

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `stock_report_${currentWorkshop}_${subTab}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const togglePartLots = async (partyId, partId) => {
    const key = `${partyId}_${partId}`;
    if (expandedPartLots[key]) {
      setExpandedPartLots(prev => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      return;
    }

    setLoadingLots(prev => ({ ...prev, [key]: true }));
    try {
      const res = await api.getInwardLots(partyId, partId, null, currentWorkshop);
      setExpandedPartLots(prev => ({
        ...prev,
        [key]: res.data || []
      }));
    } catch (e) {
      console.error("Failed to load part lots:", e);
    } finally {
      setLoadingLots(prev => ({ ...prev, [key]: false }));
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Header & Sub-Tabs Navigation */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                {currentWorkshop === 'gayatri' ? 'Gayatri Industries' : 'Siddhivinayak Industries'}
              </span>
              <span className="text-xs text-slate-500">Live Inventory • CNC Material Balance</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 mt-1">
              Stock Management
            </h1>
            <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
              Maintain inventory part-wise, party-wise, and audit complete inward/outward movement history for {currentWorkshop === 'gayatri' ? 'Gayatri Industries' : 'Siddhivinayak Industries'}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => handleExportPartyWiseExcel()}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg text-xs font-medium shadow-sm transition whitespace-nowrap cursor-pointer"
              title="Download stock report party-wise in Excel (.xlsx)"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Export Party-wise Excel</span>
            </button>
            <button
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Export CSV</span>
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg text-xs font-medium transition no-print whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Sub-Tabs Selector */}
        <div className="flex overflow-x-auto gap-2 pt-4 pb-1 snap-x">
          <button
            onClick={() => setSubTab('part_wise')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all shrink-0 snap-start cursor-pointer ${
              subTab === 'part_wise'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 bg-slate-50 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Boxes className="w-4 h-4 shrink-0" />
            <span>Part-wise Stock</span>
          </button>

          <button
            onClick={() => setSubTab('party_wise')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all shrink-0 snap-start cursor-pointer ${
              subTab === 'party_wise'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 bg-slate-50 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>Party-wise Stock</span>
          </button>

          <button
            onClick={() => setSubTab('date_wise')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all shrink-0 snap-start cursor-pointer ${
              subTab === 'date_wise'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 bg-slate-50 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Calendar className="w-4 h-4 shrink-0" />
            <span>Date-wise Dispatch</span>
          </button>

          <button
            onClick={() => setSubTab('matrix')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all shrink-0 snap-start cursor-pointer ${
              subTab === 'matrix'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 bg-slate-50 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <span>Cross Matrix</span>
          </button>

          <button
            onClick={() => setSubTab('ledger')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all shrink-0 snap-start cursor-pointer ${
              subTab === 'ledger'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 bg-slate-50 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <History className="w-4 h-4 shrink-0" />
            <span>Transaction Ledger</span>
          </button>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={
              subTab === 'part_wise' || subTab === 'date_wise' ? "Search by part no, description, grade..." :
              subTab === 'party_wise' ? "Search by customer name, GSTIN..." :
              "Search stock..."
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        {(subTab === 'matrix' || subTab === 'ledger') && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedPartyId}
              onChange={(e) => setSelectedPartyId(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-3 py-2 focus:ring-2 focus:ring-sky-500 text-slate-700 bg-white"
            >
              <option value="">All Parties</option>
              {partiesList.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>

            <select
              value={selectedPartId}
              onChange={(e) => setSelectedPartId(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-3 py-2 focus:ring-2 focus:ring-sky-500 text-slate-700 bg-white"
            >
              <option value="">All Parts</option>
              {partsList.map(p => (
                <option key={p.id} value={p.id}>{p.part_no} - {p.description}</option>
              ))}
            </select>
          </div>
        )}

        {/* Date Range Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-medium text-slate-500">From</span>
            <DateInput
              value={fromDate}
              max={toDate || undefined}
              onChange={setFromDate}
              showIcon={false}
              className="w-24 text-xs text-slate-800 bg-transparent focus:outline-none font-mono"
              aria-label="From Date"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-medium text-slate-500">To</span>
            <DateInput
              value={toDate}
              min={fromDate || undefined}
              onChange={setToDate}
              showIcon={false}
              className="w-24 text-xs text-slate-800 bg-transparent focus:outline-none font-mono"
              aria-label="To Date"
            />
          </div>

          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => { setFromDate(''); setToDate(''); }}
              className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-2.5 py-1.5 rounded-lg transition"
              title="Clear date filter"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Dispatch & Rejection Totals Summary */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-sky-600" />
            <span>
              {fromDate || toDate
                ? `Selected Period Summary (${fromDate || 'Start'} to ${toDate || 'Today'})`
                : 'Overall Dispatch & Rejection Summary (All Dates)'}
            </span>
          </div>
          {loading && <span className="text-xs text-slate-400">Updating...</span>}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5">
            <div className="text-xs font-medium text-indigo-700">Dispatch Quantity</div>
            <div className="text-xl font-bold font-mono tabular-nums text-indigo-950 mt-1">
              {periodTotals.dispatch.toLocaleString()} <span className="text-xs font-sans font-normal text-indigo-600">NOS</span>
            </div>
          </div>

          <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
            <div className="text-xs font-medium text-amber-700">Machine Rejection Qty</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-950 mt-1">
              {periodTotals.mRej.toLocaleString()} <span className="text-xs font-sans font-normal text-amber-600">NOS</span>
            </div>
          </div>

          <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-3.5">
            <div className="text-xs font-medium text-rose-700">Forging Rejection Qty</div>
            <div className="text-xl font-bold font-mono tabular-nums text-rose-950 mt-1">
              {periodTotals.fRej.toLocaleString()} <span className="text-xs font-sans font-normal text-rose-600">NOS</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 text-white">
            <div className="text-xs font-medium text-slate-300">Dispatch + Rejection Sum</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
              {totalOutwardSum.toLocaleString()} <span className="text-xs font-sans font-normal text-slate-400">NOS</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Dispatch + M/C Rej + Forging Rej
            </div>
          </div>
        </div>
      </div>

      {/* ==================== VIEW 1: PART-WISE STOCK ==================== */}
      {subTab === 'part_wise' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-50/50">
              <div>
                <span className="font-semibold text-slate-900 text-sm">
                  Part-wise Inventory Summary ({filteredPartWise.length} Components)
                </span>
                <div className="text-xs text-slate-500">
                  Formula: Current Stock = Total Inward - (Total Dispatched + Scrap)
                </div>
              </div>

              <button
                onClick={() => handleExportPartyWiseExcel()}
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium shadow-sm transition whitespace-nowrap cursor-pointer"
                title="Download complete stock breakdown by party/customer as Excel (.xlsx)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>Export Party-wise Excel</span>
              </button>
            </div>

            {/* Mobile Card View */}
            <div className={`md:hidden divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
              {filteredPartWise.length > 0 ? (
                filteredPartWise.map((part) => {
                  const stock = Number(part.current_stock || 0);
                  const inQty = Number(part.total_inward || 0);
                  const outQty = Number(part.total_outward || 0);
                  const mRej = Number(part.total_machine_rejection || 0);
                  const fRej = Number(part.total_forging_rejection || 0);
                  const isPositive = stock > 0;
                  const unit = part.unit || 'NOS';

                  return (
                    <div key={part.part_id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 font-mono text-sm truncate">{part.part_no}</div>
                          <div className="text-xs text-slate-500 line-clamp-1">{part.description}</div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded font-mono text-[10px] font-medium">{part.grade || '-'}</span>
                            <span className="text-[10px] font-mono text-slate-400">HSN {part.hsn_code || '73261910'}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">Stock</div>
                          <div className={`text-lg font-bold font-mono tabular-nums whitespace-nowrap ${isPositive ? 'text-slate-900' : 'text-slate-400'}`}>
                            {stock.toLocaleString()} <span className="text-[11px] font-sans font-normal text-slate-500">{unit}</span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-center bg-slate-50 rounded-xl p-2 text-xs">
                        <div>
                          <div className="text-[10px] text-slate-500">Inward</div>
                          <div className="font-mono font-semibold text-emerald-700 tabular-nums">+{inQty.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Dispatched</div>
                          <div className="font-mono font-semibold text-indigo-700 tabular-nums">-{outQty.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">M/C Rej</div>
                          <div className="font-mono font-medium text-amber-700 tabular-nums">{mRej > 0 ? `-${mRej.toLocaleString()}` : '0'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Forg Rej</div>
                          <div className="font-mono font-medium text-rose-700 tabular-nums">{fRej > 0 ? `-${fRej.toLocaleString()}` : '0'}</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {isPositive ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                            In Stock ({part.parties_count || 1} Party)
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 whitespace-nowrap">
                            Balanced / Nil
                          </span>
                        )}
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleExportPartyWiseExcel(part.part_no)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg transition whitespace-nowrap"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Excel</span>
                          </button>
                          <button
                            onClick={() => {
                              setSelectedPartId(part.part_id);
                              setSubTab('ledger');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 px-2.5 py-1 rounded-lg transition whitespace-nowrap"
                          >
                            <span>Ledger</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-slate-400 text-sm">
                  {loading ? 'Loading stock data...' : 'No parts matching search criteria.'}
                </div>
              )}
            </div>

            <div className={`hidden md:block overflow-x-auto ${loading ? 'opacity-60 transition-opacity' : ''}`}>
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase font-semibold border-b border-slate-200 whitespace-nowrap">
                    <th className="py-3 px-4">Part Number & Details</th>
                    <th className="py-3 px-4 text-center">Grade</th>
                    <th className="py-3 px-4 text-center">HSN Code</th>
                    <th className="py-3 px-4 text-right">Inward Qty</th>
                    <th className="py-3 px-4 text-right">Dispatched Qty</th>
                    <th className="py-3 px-4 text-right">Machine Rej</th>
                    <th className="py-3 px-4 text-right">Forging Rej</th>
                    <th className="py-3 px-4 text-right font-bold text-slate-900">Current Stock</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPartWise.length > 0 ? (
                    filteredPartWise.map((part) => {
                      const stock = Number(part.current_stock || 0);
                      const inQty = Number(part.total_inward || 0);
                      const outQty = Number(part.total_outward || 0);
                      const mRej = Number(part.total_machine_rejection || 0);
                      const fRej = Number(part.total_forging_rejection || 0);
                      const isPositive = stock > 0;

                      return (
                        <tr key={part.part_id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900 font-mono text-sm whitespace-nowrap">{part.part_no}</div>
                            <div className="text-xs text-slate-500">{part.description}</div>
                          </td>
                          <td className="py-3.5 px-4 text-center font-mono text-xs whitespace-nowrap">
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-medium">
                              {part.grade || '-'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center font-mono text-xs text-slate-600 whitespace-nowrap">
                            {part.hsn_code || '73261910'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-emerald-700 font-medium tabular-nums whitespace-nowrap">
                            +{inQty.toLocaleString()} <span className="text-xs font-sans text-slate-500 font-normal">{part.unit || 'NOS'}</span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-indigo-700 font-medium tabular-nums whitespace-nowrap">
                            -{outQty.toLocaleString()} <span className="text-xs font-sans text-slate-500 font-normal">{part.unit || 'NOS'}</span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-amber-700 tabular-nums whitespace-nowrap">
                            {mRej > 0 ? `-${mRej.toLocaleString()}` : '0'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-rose-700 tabular-nums whitespace-nowrap">
                            {fRej > 0 ? `-${fRej.toLocaleString()}` : '0'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-sm tabular-nums whitespace-nowrap">
                            <span className={isPositive ? 'text-slate-900' : 'text-slate-400'}>
                              {stock.toLocaleString()}
                            </span>
                            <span className="text-xs font-sans text-slate-500 font-normal ml-1">{part.unit || 'NOS'}</span>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            {isPositive ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                In Stock ({part.parties_count || 1} Party)
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                                Balanced / Nil
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center space-x-1.5">
                              <button
                                onClick={() => handleExportPartyWiseExcel(part.part_no)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg transition cursor-pointer"
                                title={`Download party-wise breakdown Excel for ${part.part_no}`}
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Party Excel</span>
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedPartId(part.part_id);
                                  setSubTab('ledger');
                                }}
                                className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-800 bg-sky-50 hover:bg-sky-100 px-2 py-1 rounded-lg transition cursor-pointer"
                              >
                                <span>Ledger</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="10" className="py-8 text-center text-slate-400 text-sm">
                        {loading ? 'Loading stock data...' : 'No parts matching search criteria.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 2: PARTY-WISE STOCK ==================== */}
      {subTab === 'party_wise' && (
        <div className="space-y-6">
          {filteredPartyWise.length > 0 ? (
            filteredPartyWise.map((party) => {
              const parts = party.parts || [];
              const totalStock = Number(party.total_stock_qty || 0);

              return (
                <div key={party.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  
                  {/* Party Banner */}
                  <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-sky-400 bg-sky-950 px-2.5 py-0.5 rounded border border-sky-800 whitespace-nowrap">
                          Jobwork Client
                        </span>
                        {party.gstin && (
                          <span className="text-xs font-mono text-slate-300">GSTIN: {party.gstin}</span>
                        )}
                      </div>
                      <h2 className="text-base sm:text-lg font-bold text-white mt-1">{party.name}</h2>
                      <p className="text-xs text-slate-400 line-clamp-2 max-w-xl" title={party.address}>{party.address}</p>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-4 w-full lg:w-auto pt-2 lg:pt-0 border-t border-slate-700/60 lg:border-t-0">
                      <div className="lg:text-right">
                        <div className="text-[11px] text-slate-400 uppercase tracking-wider font-medium">
                          Total Floor Stock
                        </div>
                        <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-sky-300 whitespace-nowrap">
                          {totalStock.toLocaleString()}
                          <span className="text-xs font-sans font-normal text-slate-300 ml-1">NOS</span>
                        </div>
                      </div>

                      <button
                        onClick={() => onNavigateWithData('outward', {
                          openCreate: true,
                          party_id: party.id
                        })}
                        className="bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium px-3.5 py-2 rounded-lg transition shadow-sm inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        <span>Create Outward Dispatch</span>
                      </button>
                    </div>
                  </div>

                  {/* Components List for this party */}
                  <div className="p-3 sm:p-4 overflow-x-auto">
                    {parts.length > 0 ? (
                      <table className="w-full text-left text-sm border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase bg-slate-50/50 whitespace-nowrap">
                            <th className="py-2.5 px-3">Part Number</th>
                            <th className="py-2.5 px-3">Description</th>
                            <th className="py-2.5 px-3 text-center">Grade</th>
                            <th className="py-2.5 px-3 text-right">Inward Material</th>
                            <th className="py-2.5 px-3 text-right">Dispatched</th>
                            <th className="py-2.5 px-3 text-right">Machine Rej</th>
                            <th className="py-2.5 px-3 text-right">Forging Rej</th>
                            <th className="py-2.5 px-3 text-right font-semibold">Stock Balance</th>
                            <th className="py-2.5 px-3 text-center">Quick Dispatch</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {parts.map((pt, idx) => {
                            const cur = Number(pt.current_stock || 0);
                            const lotKey = `${party.id}_${pt.part_id}`;
                            const isExpanded = !!expandedPartLots[lotKey];
                            const lots = expandedPartLots[lotKey] || [];
                            const isLoading = !!loadingLots[lotKey];

                            return (
                              <React.Fragment key={idx}>
                                <tr className="hover:bg-slate-50 transition">
                                  <td className="py-3 px-3 font-semibold font-mono text-slate-900 whitespace-nowrap">{pt.part_no}</td>
                                  <td className="py-3 px-3 text-slate-600 text-xs min-w-[140px]">{pt.description}</td>
                                  <td className="py-3 px-3 text-center font-mono text-xs text-slate-700 whitespace-nowrap">{pt.grade || '-'}</td>
                                  <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">+{Number(pt.inward_qty).toLocaleString()}</td>
                                  <td className="py-3 px-3 text-right font-mono text-indigo-700 tabular-nums whitespace-nowrap">-{Number(pt.outward_qty).toLocaleString()}</td>
                                  <td className="py-3 px-3 text-right font-mono text-amber-700 tabular-nums whitespace-nowrap">{Number(pt.machine_rej_qty || 0) > 0 ? `-${Number(pt.machine_rej_qty).toLocaleString()}` : '0'}</td>
                                  <td className="py-3 px-3 text-right font-mono text-rose-700 tabular-nums whitespace-nowrap">{Number(pt.forging_rej_qty || 0) > 0 ? `-${Number(pt.forging_rej_qty).toLocaleString()}` : '0'}</td>
                                  <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                    {cur.toLocaleString()} <span className="text-xs font-sans text-slate-500 font-normal">{pt.unit || 'NOS'}</span>
                                  </td>
                                  <td className="py-3 px-3 text-center whitespace-nowrap">
                                    <div className="flex items-center justify-center space-x-1.5">
                                      <button
                                        onClick={() => togglePartLots(party.id, pt.part_id)}
                                        className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium px-2.5 py-1 rounded-lg transition inline-flex items-center gap-1 cursor-pointer"
                                        title="View Inward Challan lots for this component"
                                      >
                                        <span>Challans</span>
                                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                                      </button>
                                      {cur > 0 ? (
                                        <button
                                          onClick={() => onNavigateWithData('outward', {
                                            openCreate: true,
                                            party_id: party.id,
                                            part_id: pt.part_id,
                                            quantity: cur
                                          })}
                                          className="text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium px-2.5 py-1 rounded-lg transition cursor-pointer"
                                        >
                                          Dispatch
                                        </button>
                                      ) : (
                                        <span className="text-xs text-slate-400">Balanced</span>
                                      )}
                                    </div>
                                  </td>
                                </tr>

                                {/* Expanded Inward Challans Sub-table */}
                                {isExpanded && (
                                  <tr className="bg-slate-50/75 border-b border-indigo-100">
                                    <td colSpan="9" className="p-3 pl-6">
                                      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs space-y-2">
                                        <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                                          <span>Inward Challan Lots for {pt.part_no}:</span>
                                          <span className="text-slate-400 font-normal">Select a challan to dispatch outward</span>
                                        </div>
                                        {isLoading ? (
                                          <div className="py-2 text-xs text-slate-400">Loading challans...</div>
                                        ) : lots.length === 0 ? (
                                          <div className="py-2 text-xs text-slate-400">No inward challans found for this part.</div>
                                        ) : (
                                          <div className="overflow-x-auto">
                                            <table className="w-full text-left text-xs border-collapse">
                                              <thead>
                                                <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                                                  <th className="py-2 px-2.5">Inward Challan #</th>
                                                  <th className="py-2 px-2.5">Dated</th>
                                                  <th className="py-2 px-2.5">Heat No</th>
                                                  <th className="py-2 px-2.5 text-right">Inward Qty</th>
                                                  <th className="py-2 px-2.5 text-right">Dispatched</th>
                                                  <th className="py-2 px-2.5 text-right">Machine Rej</th>
                                                  <th className="py-2 px-2.5 text-right">Forging Rej</th>
                                                  <th className="py-2 px-2.5 text-right font-semibold text-emerald-800">Available Qty</th>
                                                  <th className="py-2 px-2.5 text-center">Action</th>
                                                </tr>
                                              </thead>
                                              <tbody className="divide-y divide-slate-100">
                                                {lots.map((lot, lIdx) => (
                                                  <tr key={lIdx} className="hover:bg-slate-50">
                                                    <td className="py-2 px-2.5 font-mono font-semibold text-slate-800">
                                                      #{lot.inward_challan_no}
                                                    </td>
                                                    <td className="py-2 px-2.5 text-slate-500">{formatDate(lot.challan_date)}</td>
                                                    <td className="py-2 px-2.5 font-mono text-slate-600">{lot.heat_no || '-'}</td>
                                                    <td className="py-2 px-2.5 text-right font-mono text-slate-700 tabular-nums">{Number(lot.original_quantity).toLocaleString()}</td>
                                                    <td className="py-2 px-2.5 text-right font-mono text-slate-500 tabular-nums">{Number(lot.dispatched_quantity).toLocaleString()}</td>
                                                    <td className="py-2 px-2.5 text-right font-mono text-amber-700 tabular-nums">
                                                      {Number(lot.machine_rejection || 0) > 0 ? `-${Number(lot.machine_rejection).toLocaleString()}` : '0'}
                                                    </td>
                                                    <td className="py-2 px-2.5 text-right font-mono text-rose-700 tabular-nums">
                                                      {Number(lot.forging_rejection || 0) > 0 ? `-${Number(lot.forging_rejection).toLocaleString()}` : '0'}
                                                    </td>
                                                    <td className="py-2 px-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                                                      {Number(lot.available_stock).toLocaleString()} <span className="text-[10px] font-sans text-slate-400 font-normal">{lot.unit || 'NOS'}</span>
                                                    </td>
                                                    <td className="py-2 px-2.5 text-center">
                                                      {Number(lot.available_stock) > 0 ? (
                                                        <button
                                                          onClick={() => onNavigateWithData('outward', {
                                                            openCreate: true,
                                                            party_id: party.id,
                                                            part_id: pt.part_id,
                                                            inward_item_id: lot.inward_item_id,
                                                            inward_challan_no: lot.inward_challan_no,
                                                            quantity: lot.available_stock
                                                          })}
                                                          className="bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium px-2.5 py-1 rounded-md shadow-xs transition"
                                                        >
                                                          Dispatch Challan
                                                        </button>
                                                      ) : (
                                                        <span className="text-[10px] text-slate-400">Complete</span>
                                                      )}
                                                    </td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <div className="py-6 text-center text-slate-400 text-xs">
                        No active stock for this party. Receive material using "Create Inward Challan".
                      </div>
                    )}
                  </div>

                </div>
              );
            })
          ) : (
            <div className="bg-white rounded-2xl p-12 text-center text-slate-400 text-sm border border-slate-200">
              No parties found.
            </div>
          )}
        </div>
      )}

      {/* ==================== VIEW 2.5: DATE-WISE PART DISPATCH ==================== */}
      {subTab === 'date_wise' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 bg-slate-50/50">
            <div>
              <span className="font-semibold text-slate-900 text-sm">
                Part-wise Dispatch & Rejection Summary ({filteredDateWiseParts.length} Parts)
              </span>
              <div className="text-xs text-slate-500">
                {fromDate || toDate
                  ? `Showing part-wise totals from ${fromDate || 'Start'} to ${toDate || 'Today'}`
                  : 'Select From & To dates above to filter part-wise dispatch and rejection sums'}
              </div>
            </div>
          </div>

          {/* Mobile Card View */}
          <div className={`md:hidden divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
            {filteredDateWiseParts.length > 0 ? (
              <>
                {filteredDateWiseParts.map((part) => {
                  const outQty = Number(part.total_outward || 0);
                  const mRej = Number(part.total_machine_rejection || 0);
                  const fRej = Number(part.total_forging_rejection || 0);
                  const rowSum = outQty + mRej + fRej;
                  const unit = part.unit || 'NOS';

                  return (
                    <div key={part.part_id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 font-mono text-sm truncate">{part.part_no}</div>
                          <div className="text-xs text-slate-500 line-clamp-1">{part.description}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-mono text-[11px] font-medium">
                            {part.grade || '-'}
                          </span>
                          <button
                            onClick={() => {
                              setSelectedPartId(part.part_id);
                              setSubTab('ledger');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 px-2 py-1 rounded-lg transition"
                          >
                            <span>Ledger</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-center bg-slate-50 rounded-xl p-2 text-xs">
                        <div>
                          <div className="text-[10px] text-slate-500">Dispatch</div>
                          <div className="font-mono font-semibold text-indigo-700 tabular-nums">{outQty.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">M/C Rej</div>
                          <div className="font-mono font-medium text-amber-700 tabular-nums">{mRej.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Forg Rej</div>
                          <div className="font-mono font-medium text-rose-700 tabular-nums">{fRej.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Total Sum</div>
                          <div className="font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {rowSum.toLocaleString()} <span className="text-[10px] font-sans font-normal text-slate-500">{unit}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="p-4 bg-slate-100/90 border-t-2 border-slate-200 grid grid-cols-4 gap-2 text-center text-xs font-bold">
                  <div>
                    <div className="text-[10px] text-slate-500 font-medium">Disp Sum</div>
                    <div className="font-mono text-indigo-800 tabular-nums">{periodTotals.dispatch.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 font-medium">M/C Rej</div>
                    <div className="font-mono text-amber-800 tabular-nums">{periodTotals.mRej.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 font-medium">Forg Rej</div>
                    <div className="font-mono text-rose-800 tabular-nums">{periodTotals.fRej.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 font-medium">Grand Sum</div>
                    <div className="font-mono text-emerald-700 tabular-nums">{totalOutwardSum.toLocaleString()}</div>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-slate-400 text-sm">
                {loading ? 'Loading dispatch summary...' : 'No dispatches or rejections found for the selected date range.'}
              </div>
            )}
          </div>

          <div className={`hidden md:block overflow-x-auto ${loading ? 'opacity-60 transition-opacity' : ''}`}>
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase font-semibold border-b border-slate-200 whitespace-nowrap">
                  <th className="py-3 px-4">Part Number & Details</th>
                  <th className="py-3 px-4 text-center">Grade</th>
                  <th className="py-3 px-4 text-right">Dispatch Qty</th>
                  <th className="py-3 px-4 text-right">Machine Rej Qty</th>
                  <th className="py-3 px-4 text-right">Forging Rej Qty</th>
                  <th className="py-3 px-4 text-right font-bold text-slate-900">Sum (Disp + Rej)</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDateWiseParts.length > 0 ? (
                  filteredDateWiseParts.map((part) => {
                    const outQty = Number(part.total_outward || 0);
                    const mRej = Number(part.total_machine_rejection || 0);
                    const fRej = Number(part.total_forging_rejection || 0);
                    const rowSum = outQty + mRej + fRej;

                    return (
                      <tr key={part.part_id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900 font-mono text-sm whitespace-nowrap">{part.part_no}</div>
                          <div className="text-xs text-slate-500">{part.description}</div>
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono text-xs whitespace-nowrap">
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-medium">
                            {part.grade || '-'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-indigo-700 font-semibold tabular-nums whitespace-nowrap">
                          {outQty.toLocaleString()} <span className="text-xs font-sans text-slate-500 font-normal">{part.unit || 'NOS'}</span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-amber-700 font-medium tabular-nums whitespace-nowrap">
                          {mRej.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-rose-700 font-medium tabular-nums whitespace-nowrap">
                          {fRej.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 text-sm tabular-nums whitespace-nowrap">
                          {rowSum.toLocaleString()} <span className="text-xs font-sans text-slate-500 font-normal">{part.unit || 'NOS'}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <button
                            onClick={() => {
                              setSelectedPartId(part.part_id);
                              setSubTab('ledger');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-800 bg-sky-50 hover:bg-sky-100 px-2.5 py-1 rounded-lg transition cursor-pointer"
                          >
                            <span>Ledger</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="7" className="py-8 text-center text-slate-400 text-sm">
                      {loading ? 'Loading dispatch summary...' : 'No dispatches or rejections found for the selected date range.'}
                    </td>
                  </tr>
                )}
              </tbody>
              {filteredDateWiseParts.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100/90 border-t-2 border-slate-200 font-bold text-xs">
                    <td colSpan="2" className="py-3 px-4 text-right uppercase tracking-wider text-slate-700">
                      Total Sum ({filteredDateWiseParts.length} Parts):
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-indigo-800 tabular-nums text-sm whitespace-nowrap">
                      {periodTotals.dispatch.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-amber-800 tabular-nums text-sm whitespace-nowrap">
                      {periodTotals.mRej.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-rose-800 tabular-nums text-sm whitespace-nowrap">
                      {periodTotals.fRej.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums text-sm whitespace-nowrap">
                      {totalOutwardSum.toLocaleString()} <span className="text-xs font-sans font-normal text-slate-500">NOS</span>
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ==================== VIEW 3: CROSS MATRIX ==================== */}
      {subTab === 'matrix' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
            <span className="font-semibold text-slate-800 text-sm">
              Party × Part Cross Stock Matrix ({matrixData.length} records)
            </span>
            <span className="text-xs text-slate-500">
              Use party or part dropdown above to filter specific relationships
            </span>
          </div>

          <div className={`overflow-x-auto ${loading ? 'opacity-60 transition-opacity' : ''}`}>
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase font-semibold border-b border-slate-200 whitespace-nowrap">
                  <th className="py-3 px-4">Party / Customer Name</th>
                  <th className="py-3 px-4">Part No & Description</th>
                  <th className="py-3 px-4 text-center">Grade</th>
                  <th className="py-3 px-4 text-right">Inward Qty</th>
                  <th className="py-3 px-4 text-right">Dispatched Qty</th>
                  <th className="py-3 px-4 text-right">Machine Rej</th>
                  <th className="py-3 px-4 text-right">Forging Rej</th>
                  <th className="py-3 px-4 text-right font-bold text-slate-900">Current Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrixData.length > 0 ? (
                  matrixData.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 px-4 font-medium text-slate-900">{row.party_name}</td>
                      <td className="py-3.5 px-4">
                        <div className="font-mono font-semibold text-slate-900 whitespace-nowrap">{row.part_no}</div>
                        <div className="text-xs text-slate-500">{row.part_description}</div>
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono text-xs text-slate-600 whitespace-nowrap">{row.grade || '-'}</td>
                      <td className="py-3.5 px-4 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">+{Number(row.total_inward).toLocaleString()}</td>
                      <td className="py-3.5 px-4 text-right font-mono text-indigo-700 tabular-nums whitespace-nowrap">-{Number(row.total_outward).toLocaleString()}</td>
                      <td className="py-3.5 px-4 text-right font-mono text-amber-700 tabular-nums whitespace-nowrap">{Number(row.total_machine_rejection || 0) > 0 ? `-${Number(row.total_machine_rejection).toLocaleString()}` : '0'}</td>
                      <td className="py-3.5 px-4 text-right font-mono text-rose-700 tabular-nums whitespace-nowrap">{Number(row.total_forging_rejection || 0) > 0 ? `-${Number(row.total_forging_rejection).toLocaleString()}` : '0'}</td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 text-sm tabular-nums whitespace-nowrap">
                        {Number(row.current_stock).toLocaleString()} <span className="text-xs font-sans text-slate-500 font-normal">{row.unit || 'NOS'}</span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="8" className="py-8 text-center text-slate-400 text-sm">
                      {loading ? 'Loading cross matrix...' : 'No stock records match the selected filter.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== VIEW 4: TRANSACTION LEDGER ==================== */}
      {subTab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
              <div>
                <span className="font-semibold text-slate-800 text-sm">
                  Chronological Transaction Ledger
                </span>
                <span className="text-xs text-slate-500 block sm:inline sm:ml-2">
                  (Inwards +, Outwards -, with Running Floor Balance)
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-xs text-slate-500 font-medium">Net Balance:</span>
                <span className="text-base font-bold font-mono text-slate-900 tabular-nums whitespace-nowrap">
                  {Number(ledgerData.current_balance || 0).toLocaleString()} <span className="text-xs font-sans text-slate-500 font-normal">NOS</span>
                </span>
              </div>
            </div>

            <div className={`overflow-x-auto ${loading ? 'opacity-60 transition-opacity' : ''}`}>
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase font-semibold border-b border-slate-200 whitespace-nowrap">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Challan No</th>
                    <th className="py-3 px-4">Party</th>
                    <th className="py-3 px-4">Part No</th>
                    <th className="py-3 px-4">Process / Vehicle</th>
                    <th className="py-3 px-4 text-right">Inward (+)</th>
                    <th className="py-3 px-4 text-right">Outward (-)</th>
                    <th className="py-3 px-4 text-right">Machine Rej</th>
                    <th className="py-3 px-4 text-right">Forging Rej</th>
                    <th className="py-3 px-4 text-right font-bold text-slate-900">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerData.data && ledgerData.data.length > 0 ? (
                    ledgerData.data.map((tx, idx) => {
                      const isIn = tx.doc_type === 'INWARD';
                      return (
                        <tr key={idx} className="hover:bg-slate-50/80 font-mono text-xs">
                          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{formatDate(tx.challan_date)}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                              isIn ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            }`}>
                              {isIn ? '+ INWARD' : '- OUTWARD'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">#{tx.challan_no}</td>
                          <td className="py-3 px-4 font-sans font-medium text-slate-800">{tx.party_name}</td>
                          <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">{tx.part_no}</td>
                          <td className="py-3 px-4 font-sans text-slate-500">
                            <div>{tx.process_name || 'Jobwork'}</div>
                            {tx.vehicle_no && <div className="text-[10px] text-slate-400">Veh: {tx.vehicle_no}</div>}
                          </td>
                          <td className="py-3 px-4 text-right text-emerald-700 font-semibold tabular-nums whitespace-nowrap">
                            {tx.qty_in > 0 ? `+${Number(tx.qty_in).toLocaleString()}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right text-indigo-700 font-semibold tabular-nums whitespace-nowrap">
                            {tx.qty_out > 0 ? `-${Number(tx.qty_out).toLocaleString()}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right text-amber-700 tabular-nums whitespace-nowrap">
                            {Number(tx.qty_machine_rej || 0) > 0 ? `-${Number(tx.qty_machine_rej).toLocaleString()}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right text-rose-700 tabular-nums whitespace-nowrap">
                            {Number(tx.qty_forging_rej || 0) > 0 ? `-${Number(tx.qty_forging_rej).toLocaleString()}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-slate-900 text-sm tabular-nums whitespace-nowrap">
                            {Number(tx.running_balance).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="11" className="py-8 text-center text-slate-400 text-sm">
                        {loading ? 'Loading transaction ledger...' : 'No transactions found for the selected party or part.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

