import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

function createCircleIcon(color, label) {
  return L.divIcon({
    className: 'custom-route-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;background:${color};color:#fff;font-weight:800;font-size:12px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${label}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

export default function RouteMap({ pickup, destination, coordinates = [], isRealGps = false, distanceKm, etaMinutes }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.9301, 75.5681],
      zoom: 12,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;
    layerGroupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints = [];

    if (pickup?.lat != null && pickup?.lng != null) {
      const pPos = [Number(pickup.lat), Number(pickup.lng)];
      L.marker(pPos, { icon: createCircleIcon('#15803d', 'P') })
        .bindPopup(`<strong>Pickup</strong><br/>${pickup.label || ''}`)
        .addTo(group);
      boundsPoints.push(pPos);
    }

    if (destination?.lat != null && destination?.lng != null) {
      const dPos = [Number(destination.lat), Number(destination.lng)];
      L.marker(dPos, { icon: createCircleIcon('#dc2626', 'D') })
        .bindPopup(`<strong>Destination</strong><br/>${destination.label || ''}`)
        .addTo(group);
      boundsPoints.push(dPos);
    }

    if (Array.isArray(coordinates) && coordinates.length > 1) {
      const line = L.polyline(coordinates, {
        color: '#2563eb',
        weight: 5,
        opacity: 0.85,
      }).addTo(group);
      map.fitBounds(line.getBounds(), { padding: [32, 32] });
    } else if (boundsPoints.length === 2) {
      map.fitBounds(boundsPoints, { padding: [36, 36] });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 14);
    }

    setTimeout(() => map.invalidateSize(), 150);
  }, [pickup, destination, coordinates]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span
          className={`font-bold px-2.5 py-0.5 rounded-full border ${
            isRealGps
              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
              : 'bg-amber-100 text-amber-900 border-amber-300'
          }`}
        >
          {isRealGps ? 'LIVE GPS PICKUP • OpenStreetMap' : 'DEMO MAP MODE • OpenStreetMap Landmark'}
        </span>
        {distanceKm != null && (
          <span className="font-mono text-slate-700">
            Actual road: <strong>{Number(distanceKm).toFixed(2)} km</strong> • ~{etaMinutes} min
          </span>
        )}
      </div>
      <div
        ref={containerRef}
        className="w-full h-56 sm:h-64 rounded-xl overflow-hidden border border-slate-300 z-0"
      />
    </div>
  );
}
