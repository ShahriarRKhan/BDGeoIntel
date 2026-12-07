import {
  X, Users, Maximize2, GraduationCap, Compass,
  Sparkles, FileText, Landmark, Waves, Wheat, Scale, ArrowRight 
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';

export default function DistrictProfile({ district, onClose, onCompare, onAskAboutDistrict }) {
  if (!district) return null;
  const publishedAttributes = district._publishedAttributes || {};
  const publishedCount = Object.keys(publishedAttributes).length;
  const prototypeCount = (district._prototypeAttributes || []).length;

  return (
    <div className="h-full flex flex-col bg-slate-900 border-l border-slate-800 text-slate-100 overflow-y-auto">
      <div className="border-b border-slate-800 bg-slate-950/50 px-4 py-2 text-[10px] leading-4 text-slate-400" role="status">
        {publishedCount > 0
          ? `Mixed data view: ${publishedCount} published backend attribute${publishedCount === 1 ? '' : 's'} and ${prototypeCount} bundled prototype attribute${prototypeCount === 1 ? '' : 's'}`
          : 'Prototype data view: published backend attributes are unavailable'}
      </div>
      {/* Header */}
      <div className="p-4 border-b border-slate-800 bg-slate-900/60 sticky top-0 backdrop-blur z-20 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30 font-bold text-sm">
            {district.name.charAt(0)}
          </div>
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              {district.name}
              <span className="text-xs text-slate-400 font-normal font-['Hind_Siliguri']">
                ({district.bnName})
              </span>
            </h2>
            <p className="text-[11px] text-emerald-400 font-medium">
              {district.division} Division • {district.upazilasCount} Upazilas
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          aria-label="Close district profile"
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Core KPI Metrics Grid */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-slate-400 text-xs mb-1">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>Population</span>
            </div>
            <div className="text-lg font-bold text-white">
              {(district.population / 1000000).toFixed(2)}M
            </div>
            <div className="text-[10px] text-slate-400">
              Density: {district.densityKm2.toLocaleString()}/km²
            </div>
            {publishedAttributes.population && (
              <div className="mt-1 text-[9px] text-emerald-400">Published observation</div>
            )}
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-slate-400 text-xs mb-1">
              <Maximize2 className="w-3.5 h-3.5 text-teal-400" />
              <span>Total Area</span>
            </div>
            <div className="text-lg font-bold text-white">
              {district.areaKm2.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-400">sq kilometers</div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-slate-400 text-xs mb-1">
              <GraduationCap className="w-3.5 h-3.5 text-indigo-400" />
              <span>Literacy Rate</span>
            </div>
            <div className="text-lg font-bold text-indigo-300">
              {district.literacyRate}%
            </div>
            <div className="text-[10px] text-slate-400">Nat. Avg: 74.6%</div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-slate-400 text-xs mb-1">
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span>Upazilas</span>
            </div>
            <div className="text-lg font-bold text-white">
              {district.upazilasCount}
            </div>
            <div className="text-[10px] text-slate-400">Sub-districts</div>
          </div>
        </div>

        {/* Bundled district summary (FR-11, AIR-04, AIR-05) */}
        <div className="bg-gradient-to-br from-indigo-950/40 via-slate-800/40 to-slate-800/60 border border-indigo-500/30 rounded-xl p-3.5 relative overflow-hidden">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1 rounded bg-indigo-500/20 text-indigo-400">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-xs font-bold text-indigo-200 uppercase tracking-wider">
              District Overview
            </h3>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed mb-3">
            {district.aiSummary}
          </p>

          <div className="flex items-start gap-1.5 pt-2 border-t border-slate-700/50 text-[10px] text-slate-400">
            <FileText className="w-3 h-3 text-indigo-400 flex-shrink-0 mt-0.5" />
            <span>
              <strong>Dataset source label (not independently verified):</strong> {district.source}
            </span>
          </div>
        </div>

        {/* Comparative Indicators Chart (Recharts) */}
        <div className="bg-slate-800/40 border border-slate-700/50 rounded-xl p-3">
          <h4 className="text-xs font-semibold text-slate-300 mb-2 flex items-center justify-between">
            <span>Indicator vs National Average (%)</span>
            <span className="text-[10px] text-emerald-400">BBS 2022</span>
          </h4>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={district.stats}
                margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
              >
                <XAxis dataKey="name" stroke="#64748b" fontSize={10} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1e293b',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '11px',
                    color: '#f8fafc'
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '10px', paddingTop: '4px' }} />
                <Bar dataKey="value" name={district.name} fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="nationalAvg" name="Nat. Avg" fill="#475569" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Tourist Spots & Rivers */}
        <div className="space-y-3">
          <div className="bg-slate-800/40 border border-slate-700/50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2">
              <Landmark className="w-3.5 h-3.5 text-amber-400" />
              <span>Prominent Attractions & Heritage</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {district.touristSpots.map((spot, i) => (
                <span
                  key={i}
                  className="px-2 py-1 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px]"
                >
                  {spot}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-slate-800/40 border border-slate-700/50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2">
              <Waves className="w-3.5 h-3.5 text-cyan-400" />
              <span>Major Rivers & Waterways</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {district.majorRivers.map((river, i) => (
                <span
                  key={i}
                  className="px-2 py-1 rounded-md bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-[11px]"
                >
                  {river} River
                </span>
              ))}
            </div>
          </div>

          <div className="bg-slate-800/40 border border-slate-700/50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2">
              <Wheat className="w-3.5 h-3.5 text-emerald-400" />
              <span>Key Agriculture & Produce</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {district.agriculture.map((item, i) => (
                <span
                  key={i}
                  className="px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[11px]"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Quick Actions Footer */}
        <div className="pt-2 flex flex-col gap-2">
          <button
            onClick={() => onCompare(district)}
            className="w-full flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-medium py-2.5 rounded-xl transition"
          >
            <Scale className="w-3.5 h-3.5 text-indigo-400" />
            Compare with Another District
          </button>

          <button
            onClick={() => onAskAboutDistrict(district.name)}
            className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold py-2.5 rounded-xl transition shadow-lg shadow-emerald-900/30"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Ask Geo-Copilot about {district.name}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
