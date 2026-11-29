// frontend/src/components/Navbar.jsx
import React, { useState } from 'react';
import { 
  LayoutDashboard, 
  Boxes, 
  ArrowDownLeft, 
  ArrowUpRight, 
  Users, 
  Cog, 
  Download,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Lock,
  Building2
} from 'lucide-react';
import { matchWorkshop } from '../services/api';

const WORKSHOPS = [
  { id: 'siddhivinayak', label: '1. Siddhivinayak Industries', name: 'Shree Siddhivinayak Industries', shortName: 'Siddhivinayak', code: 'SV' },
  { id: 'gayatri', label: '2. Gayatri Industries', name: 'Gayatri Auto Industries', shortName: 'Gayatri', code: 'GI' }
];

export default function Navbar({ 
  activeTab, 
  setActiveTab, 
  backendStatus, 
  onRefreshBackend, 
  onRunSetup, 
  onLock,
  currentWorkshop = 'siddhivinayak',
  onWorkshopChange
}) {
  const [setupLoading, setSetupLoading] = useState(false);
  const [setupMessage, setSetupMessage] = useState(null);

  const selectedWorkshopValue = matchWorkshop(currentWorkshop, 'gayatri') ? 'gayatri' : 'siddhivinayak';
  const activeWorkshopObj = WORKSHOPS.find(w => w.id === selectedWorkshopValue) || WORKSHOPS[0];

  const handleSetup = async () => {
    setSetupLoading(true);
    setSetupMessage(null);
    try {
      const res = await onRunSetup();
      setSetupMessage(res.message || "Setup completed!");
      setTimeout(() => setSetupMessage(null), 4000);
    } catch (e) {
      setSetupMessage("Setup error: " + e.message);
      setTimeout(() => setSetupMessage(null), 4000);
    } finally {
      setSetupLoading(false);
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'stock', label: 'Stock Management', icon: Boxes, badge: 'Part/Party' },
    { id: 'inward', label: 'Inward Challans', icon: ArrowDownLeft },
    { id: 'outward', label: 'Outward Challans', icon: ArrowUpRight },
    { id: 'parties', label: 'Parties', icon: Users },
    { id: 'parts', label: 'Parts Master', icon: Cog },
  ];

  return (
    <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-40 shadow-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 h-16">
          
          {/* Logo & Company Title */}
          <div className="flex items-center space-x-2.5 cursor-pointer min-w-0 shrink" onClick={() => setActiveTab('dashboard')}>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-500 flex items-center justify-center font-bold text-base sm:text-lg text-white shadow-md shadow-sky-900/30 shrink-0">
              {activeWorkshopObj.code}
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base lg:text-lg tracking-tight text-white flex items-center gap-1.5 truncate">
                <span className="truncate">{activeWorkshopObj.name}</span>
                <span className="hidden xl:inline-block text-[10px] uppercase font-semibold tracking-wider px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 border border-sky-500/30 shrink-0">
                  Workshop
                </span>
              </div>
              <div className="hidden sm:block text-[11px] text-slate-400 -mt-0.5 truncate">
                Challan & Stock Management System
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="hidden lg:flex items-center space-x-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center space-x-1.5 px-2.5 py-2 rounded-lg text-xs xl:text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className={`hidden xl:inline-block text-[10px] px-1.5 py-0.5 rounded-full ${
                      isActive ? 'bg-sky-800 text-sky-200' : 'bg-slate-800 text-slate-400'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Top-Right Controls: Workshop Selector & Status */}
          <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
            
            {/* Workshop Selector */}
            <div className="flex items-center space-x-1 bg-slate-800/95 hover:bg-slate-800 border border-sky-500/50 rounded-lg px-2 py-1.5 shadow-sm transition">
              <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 shrink-0" />
              <select
                value={selectedWorkshopValue}
                onChange={(e) => onWorkshopChange && onWorkshopChange(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-semibold text-white focus:outline-none cursor-pointer pr-0.5 max-w-[115px] sm:max-w-[185px] truncate"
                title="Switch Active Workshop"
              >
                <option value="siddhivinayak" className="bg-slate-900 text-white font-medium">1. Siddhivinayak Industries</option>
                <option value="gayatri" className="bg-slate-900 text-white font-medium">2. Gayatri Industries</option>
              </select>
            </div>

            {backendStatus.online ? (
              <div
                title="Live Cloud Database Connected"
                className="flex items-center space-x-1.5 bg-emerald-950/60 border border-emerald-800/80 px-2 sm:px-2.5 py-1 rounded-full text-xs text-emerald-400 shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 animate-pulse shrink-0" />
                <span className="hidden xl:inline font-medium whitespace-nowrap">Live Cloud DB</span>
                <span className="hidden sm:inline xl:hidden font-medium whitespace-nowrap">Cloud DB</span>
              </div>
            ) : (
              <div
                title="Database Offline — tap to retry"
                className="flex items-center space-x-1 bg-rose-950/60 border border-rose-800/80 px-2 sm:px-2.5 py-1 rounded-full text-xs text-rose-400 shrink-0"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="hidden sm:inline font-medium whitespace-nowrap">Offline</span>
                <button 
                  onClick={onRefreshBackend}
                  title="Retry live database connection"
                  className="hover:text-white p-0.5 rounded transition cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" />
                </button>
              </div>
            )}

            <button
              onClick={handleSetup}
              disabled={setupLoading}
              title="Download full live database backup (.json)"
              className="flex items-center space-x-1.5 text-xs font-medium px-2 sm:px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="hidden sm:inline whitespace-nowrap">{setupLoading ? "Exporting..." : "Backup"}</span>
            </button>

            {onLock && (
              <button
                onClick={onLock}
                title="Lock Terminal"
                className="flex items-center space-x-1.5 text-xs font-medium px-2 sm:px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="hidden xl:inline">Lock</span>
              </button>
            )}
          </div>

        </div>

        {/* Tablet & Mobile Nav Bar */}
        <div className="lg:hidden flex overflow-x-auto space-x-1.5 py-2 border-t border-slate-800/80 snap-x">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs whitespace-nowrap font-medium snap-start shrink-0 transition cursor-pointer ${
                  isActive
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-300 bg-slate-800/40 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {setupMessage && (
          <div className="bg-sky-900/90 border border-sky-500 text-sky-200 text-xs px-3 py-1.5 rounded-lg mb-2 text-center">
            {setupMessage}
          </div>
        )}

      </div>
    </header>
  );
}
