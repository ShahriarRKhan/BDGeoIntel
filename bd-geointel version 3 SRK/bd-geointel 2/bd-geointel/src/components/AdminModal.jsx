import { useEffect, useRef, useState } from 'react';
import { X, Shield, Upload, RefreshCw, CheckCircle2 } from 'lucide-react';

export default function AdminModal({ isOpen, onClose, districts, onSaveDistrict }) {
  const dialogRef = useRef(null);
  const initialDistrict = districts[0];
  const [selectedDistrictId, setSelectedDistrictId] = useState(initialDistrict?.id || 'dhaka');
  const [isIndexing, setIsIndexing] = useState(false);
  const [indexSuccess, setIndexSuccess] = useState(false);

  const [formData, setFormData] = useState(() => ({
    population: initialDistrict?.population || 0,
    literacyRate: initialDistrict?.literacyRate || 0,
    newDocText: ''
  }));

  useEffect(() => {
    if (!isOpen) return;

    const district = districts.find((item) => item.id === selectedDistrictId) || districts[0];
    if (district) {
      setFormData({
        population: district.population,
        literacyRate: district.literacyRate,
        newDocText: ''
      });
    }
  }, [isOpen, selectedDistrictId, districts]);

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

  const currentDistrict = districts.find(d => d.id === selectedDistrictId) || districts[0];

  const handleDistrictChange = (id) => {
    setSelectedDistrictId(id);
  };

  const handleTriggerIndexing = () => {
    setIsIndexing(true);
    setIndexSuccess(false);
    setTimeout(() => {
      setIsIndexing(false);
      setIndexSuccess(true);
      setTimeout(() => setIndexSuccess(false), 3000);
    }, 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="admin-modal-title" tabIndex={-1} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-600/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h3 id="admin-modal-title" className="font-bold text-white text-sm flex items-center gap-2">
                Local District Data Editor (Prototype)
              </h3>
              <p className="text-[11px] text-slate-400">
                Changes remain in this browser session; no authentication or indexing service is connected.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close admin dialog"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label htmlFor="admin-district" className="block text-xs font-semibold text-slate-300 mb-1">
              Select District to Edit
            </label>
            <select
              id="admin-district"
              value={selectedDistrictId}
              onChange={(e) => handleDistrictChange(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              {districts.map(d => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.division} Division)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="admin-population" className="block text-xs font-medium text-slate-400 mb-1">
                Updated Population (Total)
              </label>
              <input
                id="admin-population"
                type="number"
                value={formData.population}
                onChange={(e) => setFormData({ ...formData, population: Number(e.target.value) })}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label htmlFor="admin-literacy" className="block text-xs font-medium text-slate-400 mb-1">
                Literacy Rate (%)
              </label>
              <input
                id="admin-literacy"
                type="number"
                step="0.1"
                value={formData.literacyRate}
                onChange={(e) => setFormData({ ...formData, literacyRate: Number(e.target.value) })}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* RAG Knowledge Document Upload Box */}
          <div className="border border-slate-700/80 bg-slate-800/40 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
              <Upload className="w-3.5 h-3.5 text-indigo-400" />
              <span>Knowledge text (demo only)</span>
            </div>
            <textarea
              aria-label="Knowledge text (demo only)"
              rows={3}
              value={formData.newDocText}
              onChange={(e) => setFormData({ ...formData, newDocText: e.target.value })}
              placeholder="Paste updated census remarks, new development initiatives, or gazetteer passages..."
              className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <p className="text-[10px] text-slate-500">
              Text entered here is not stored, embedded, or indexed.
            </p>
          </div>

          {/* Indexing trigger */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/30">
            <div>
              <h4 className="text-xs font-bold text-indigo-300">
                Demo Index Status
              </h4>
              <p className="text-[10px] text-slate-400">
                Re-indexing is simulated; no vector database is connected.
              </p>
            </div>
            <button
              onClick={handleTriggerIndexing}
              disabled={isIndexing}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-medium transition"
            >
              <RefreshCw className={`w-3 h-3 ${isIndexing ? 'animate-spin' : ''}`} />
              <span>{isIndexing ? 'Simulating...' : 'Simulate Re-index'}</span>
            </button>
          </div>

          {indexSuccess && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>Demo complete. No embeddings were created.</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-900/90 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 rounded-lg transition"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onSaveDistrict({
                ...currentDistrict,
                population: formData.population,
                literacyRate: formData.literacyRate
              });
              onClose();
            }}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white rounded-lg transition"
          >
            Save District Changes
          </button>
        </div>
      </div>
    </div>
  );
}
