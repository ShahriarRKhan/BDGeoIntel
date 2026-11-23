import { useEffect, useRef, useState } from 'react';
import { X, Scale, Sparkles, BarChart2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';

export default function ComparisonModal({
  isOpen,
  onClose,
  allDistricts,
  initialDistrict
}) {
  const dialogRef = useRef(null);
  const initialDistrictId = initialDistrict?.id || 'dhaka';
  const [distAId, setDistAId] = useState(initialDistrictId);
  const [distBId, setDistBId] = useState(
    initialDistrict?.id === 'chittagong' ? 'sylhet' : 'chittagong'
  );

  useEffect(() => {
    if (!isOpen) return;

    const nextAId = allDistricts.some((district) => district.id === initialDistrictId)
      ? initialDistrictId
      : allDistricts[0]?.id;
    const preferredBId = nextAId === 'chittagong' ? 'sylhet' : 'chittagong';
    const nextBId = allDistricts.some((district) => district.id === preferredBId && district.id !== nextAId)
      ? preferredBId
      : allDistricts.find((district) => district.id !== nextAId)?.id;

    if (nextAId) setDistAId(nextAId);
    if (nextBId) setDistBId(nextBId);
  }, [isOpen, initialDistrictId, allDistricts]);

  useEffect(() => {
    if (!isOpen) return;

    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus = document.activeElement;
    const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const getFocusableElements = () => Array.from(dialog.querySelectorAll(selector));
    getFocusableElements()[0]?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const elements = getFocusableElements();
      const firstElement = elements[0];
      const lastElement = elements[elements.length - 1];
      if (!firstElement || !lastElement) {
        event.preventDefault();
      } else if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const distA = allDistricts.find((d) => d.id === distAId) || allDistricts[0];
  const distB = allDistricts.find((d) => d.id === distBId) || allDistricts[1];

  // Prepare comparison chart data
  const chartData = [
    {
      metric: 'Density (100s/km²)',
      [distA.name]: Math.round(distA.densityKm2 / 100),
      [distB.name]: Math.round(distB.densityKm2 / 100),
    },
    {
      metric: 'Literacy (%)',
      [distA.name]: distA.literacyRate,
      [distB.name]: distB.literacyRate,
    },
    {
      metric: 'Area (100 km²)',
      [distA.name]: Math.round(distA.areaKm2 / 100),
      [distB.name]: Math.round(distB.areaKm2 / 100),
    },
    {
      metric: 'Upazilas',
      [distA.name]: distA.upazilasCount,
      [distB.name]: distB.upazilasCount,
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="comparison-modal-title" tabIndex={-1} className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center border border-indigo-500/30">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h3 id="comparison-modal-title" className="font-bold text-white text-base flex items-center gap-2">
                District Comparative Analysis
                <span className="text-[10px] bg-slate-800 border border-slate-700 px-2 py-0.5 rounded text-emerald-400">
                  FR-05 & AIR-09
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Multi-metric comparison calculated from bundled records
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close comparison dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* District Selectors */}
          <div className="grid grid-cols-2 gap-4 bg-slate-800/40 p-3.5 rounded-xl border border-slate-700/60">
            <div>
              <label htmlFor="compare-district-a" className="block text-xs font-semibold text-emerald-400 mb-1.5">
                District 1 (Primary)
              </label>
              <select
                id="compare-district-a"
                value={distAId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setDistAId(nextId);
                  if (nextId === distBId) {
                    setDistBId(allDistricts.find((district) => district.id !== nextId)?.id || nextId);
                  }
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                {allDistricts.map((d) => (
                  <option key={d.id} value={d.id} disabled={d.id === distBId && d.id !== distAId}>
                    {d.name} ({d.division})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="compare-district-b" className="block text-xs font-semibold text-indigo-400 mb-1.5">
                District 2 (Comparison Target)
              </label>
              <select
                id="compare-district-b"
                value={distBId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setDistBId(nextId);
                  if (nextId === distAId) {
                    setDistAId(allDistricts.find((district) => district.id !== nextId)?.id || nextId);
                  }
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                {allDistricts.map((d) => (
                  <option key={d.id} value={d.id} disabled={d.id === distAId && d.id !== distBId}>
                    {d.name} ({d.division})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Locally calculated comparison summary */}
          <div className="bg-gradient-to-r from-indigo-950/40 to-slate-800/60 border border-indigo-500/30 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2 text-indigo-300 font-bold text-xs uppercase tracking-wider">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span>Comparison Summary (local data)</span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              Comparing <strong>{distA.name}</strong> ({distA.division} Division) and{' '}
              <strong>{distB.name}</strong> ({distB.division} Division):{' '}
              {distA.densityKm2 > distB.densityKm2
                ? `${distA.name} demonstrates a substantially higher population density (${distA.densityKm2}/km²) than ${distB.name} (${distB.densityKm2}/km²). `
                : `${distB.name} has a higher population density (${distB.densityKm2}/km²) compared to ${distA.name}. `}
              {distA.literacyRate > distB.literacyRate
                ? `Literacy is higher in ${distA.name} (${distA.literacyRate}%) by ${(distA.literacyRate - distB.literacyRate).toFixed(1)}%. `
                : `Literacy is higher in ${distB.name} (${distB.literacyRate}%) by ${(distB.literacyRate - distA.literacyRate).toFixed(1)}%. `}
              Geographically, {distA.name} encompasses {distA.areaKm2} km² with {distA.upazilasCount} upazilas, contrasted with {distB.name}'s {distB.areaKm2} km² across {distB.upazilasCount} upazilas.
            </p>
          </div>

          {/* Side by Side Metric Comparison Table */}
          <div className="overflow-hidden border border-slate-700/80 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-800/80 text-slate-400 border-b border-slate-700 text-[11px] uppercase">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Indicator</th>
                  <th className="py-2.5 px-4 font-bold text-emerald-400">{distA.name}</th>
                  <th className="py-2.5 px-4 font-bold text-indigo-400">{distB.name}</th>
                  <th className="py-2.5 px-4 font-semibold text-slate-300">Variance / Difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-400">Division</td>
                  <td className="py-2.5 px-4 font-semibold">{distA.division}</td>
                  <td className="py-2.5 px-4 font-semibold">{distB.division}</td>
                  <td className="py-2.5 px-4 text-slate-400">-</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-400">Population</td>
                  <td className="py-2.5 px-4">{(distA.population / 1000000).toFixed(2)} Million</td>
                  <td className="py-2.5 px-4">{(distB.population / 1000000).toFixed(2)} Million</td>
                  <td className="py-2.5 px-4 font-medium text-emerald-400">
                    {Math.abs((distA.population - distB.population) / 1000000).toFixed(2)}M diff
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-400">Area (km²)</td>
                  <td className="py-2.5 px-4">{distA.areaKm2.toLocaleString()}</td>
                  <td className="py-2.5 px-4">{distB.areaKm2.toLocaleString()}</td>
                  <td className="py-2.5 px-4">
                    {Math.abs(distA.areaKm2 - distB.areaKm2).toFixed(1)} km²
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-400">Density (/km²)</td>
                  <td className="py-2.5 px-4 font-semibold text-emerald-300">{distA.densityKm2}</td>
                  <td className="py-2.5 px-4 font-semibold text-indigo-300">{distB.densityKm2}</td>
                  <td className="py-2.5 px-4 text-slate-300">
                    {Math.abs(distA.densityKm2 - distB.densityKm2)}/km²
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-400">Literacy Rate</td>
                  <td className="py-2.5 px-4 font-semibold">{distA.literacyRate}%</td>
                  <td className="py-2.5 px-4 font-semibold">{distB.literacyRate}%</td>
                  <td className="py-2.5 px-4">
                    {Math.abs(distA.literacyRate - distB.literacyRate).toFixed(1)}%
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-400">Upazilas Count</td>
                  <td className="py-2.5 px-4">{distA.upazilasCount}</td>
                  <td className="py-2.5 px-4">{distB.upazilasCount}</td>
                  <td className="py-2.5 px-4">{Math.abs(distA.upazilasCount - distB.upazilasCount)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Recharts Comparison Chart */}
          <div className="bg-slate-800/40 p-4 rounded-xl border border-slate-700/60">
            <h4 className="text-xs font-bold text-slate-300 mb-3 flex items-center gap-1.5">
              <BarChart2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Comparative Metrics Chart</span>
            </h4>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                  <XAxis dataKey="metric" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1e293b',
                      borderColor: '#334155',
                      borderRadius: '0.5rem',
                      fontSize: '11px',
                      color: '#f8fafc'
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                  <Bar dataKey={distA.name} fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey={distB.name} fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-900/90 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 rounded-lg transition"
          >
            Close Comparison
          </button>
        </div>
      </div>
    </div>
  );
}
