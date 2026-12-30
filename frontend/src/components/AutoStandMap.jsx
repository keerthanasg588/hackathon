import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin, Users } from 'lucide-react';

export default function AutoStandMap({ stands = [], onSelectStand }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const groupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [13.93, 75.568],
      zoom: 12,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    groupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      groupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = groupRef.current;
    if (!map || !group || !stands.length) return;
    group.clearLayers();
    const pts = [];
    for (const s of stands) {
      if (!Number.isFinite(Number(s.lat)) || !Number.isFinite(Number(s.lng))) continue;
      const pos = [Number(s.lat), Number(s.lng)];
      const icon = L.divIcon({
        className: 'auto-stand-pin',
        html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#facc15;color:#0f172a;font-weight:900;font-size:11px;border:2px solid #0f172a;box-shadow:0 2px 6px rgba(0,0,0,0.3);">A</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      L.marker(pos, { icon })
        .bindPopup(`<strong>${s.name}</strong><br/>${s.area} • Capacity: ${s.capacity || 20}`)
        .addTo(group);
      pts.push(pos);
    }
    if (pts.length) {
      map.fitBounds(pts, { padding: [32, 32] });
      setTimeout(() => map.invalidateSize(), 150);
    }
  }, [stands]);

  return (
    <div className="space-y-4">
      <div
        ref={containerRef}
        className="w-full h-64 sm:h-72 rounded-2xl overflow-hidden border border-slate-300 z-0"
      />
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {stands.map((s) => (
          <div key={s._id || s.name} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-sm text-slate-900">{s.name}</div>
                  <div className="text-xs text-slate-500">{s.area}{s.landmark ? ` • ${s.landmark}` : ''}</div>
                </div>
              </div>
              <div className="text-xs text-slate-600 inline-flex items-center gap-1 pt-1">
                <Users className="w-3.5 h-3.5" /> Capacity: <strong>{s.capacity || 20}</strong> autos
              </div>
            </div>
            {onSelectStand && (
              <button
                type="button"
                onClick={() => onSelectStand(s)}
                className="w-full bg-slate-950 hover:bg-slate-800 text-yellow-400 font-semibold text-xs py-2 rounded-xl transition"
              >
                Book from this Stand
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
