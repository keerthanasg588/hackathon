const SHIVAMOGGA_PLACES = [
  { label: 'Shivamogga City Bus Stand', lat: 13.9301, lng: 75.5681 },
  { label: 'Kuvempu University', lat: 13.7336, lng: 75.6352 },
  { label: 'Shivamogga Railway Station', lat: 13.9339, lng: 75.5762 },
  { label: 'Gopi Circle', lat: 13.9299, lng: 75.5685 },
  { label: 'Sahyadri Science College', lat: 13.9331, lng: 75.5425 },
  { label: 'McGann District Hospital', lat: 13.9277, lng: 75.5579 },
  { label: 'Durgigudi', lat: 13.9242, lng: 75.5649 },
  { label: 'Vinoba Nagar', lat: 13.9462, lng: 75.5571 },
  { label: 'BH Road / JNNCE College', lat: 13.9675, lng: 75.5791 },
  { label: 'Shivamogga Airport (Rashtrakavi Kuvempu)', lat: 13.8615, lng: 75.5332 },
  { label: 'Gandhi Bazaar', lat: 13.9271, lng: 75.5718 },
  { label: 'KSRTC Depot', lat: 13.9316, lng: 75.5701 },
];

const SHIVAMOGGA_CENTER = { label: 'Shivamogga City Bus Stand', lat: 13.9301, lng: 75.5681 };
const MAX_AUTO_TRIP_KM = 60;
const SHIVAMOGGA_SERVICE_RADIUS_KM = 50;

const STOP_WORDS = new Set(['shivamogga', 'city', 'road', 'stand', 'circle', 'main', 'the', 'to', 'from']);

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findNearestShivamoggaPlace(lat, lng) {
  let nearest = SHIVAMOGGA_PLACES[0];
  let minKm = Infinity;
  for (const p of SHIVAMOGGA_PLACES) {
    const d = haversineKm(lat, lng, p.lat, p.lng);
    if (d < minKm) {
      minKm = d;
      nearest = p;
    }
  }
  return { place: nearest, distanceKm: Number(minKm.toFixed(2)) };
}

function findKnownPlace(label) {
  if (!label) return null;
  const clean = String(label).trim().toLowerCase();
  if (!clean) return null;

  const exact = SHIVAMOGGA_PLACES.find((p) => p.label.toLowerCase() === clean);
  if (exact) return exact;

  const sub = SHIVAMOGGA_PLACES.find((p) => p.label.toLowerCase().includes(clean) || clean.includes(p.label.toLowerCase()));
  if (sub) return sub;

  const words = clean.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  if (words.length > 0) {
    let best = null;
    let bestScore = 0;
    for (const p of SHIVAMOGGA_PLACES) {
      const pLower = p.label.toLowerCase();
      const score = words.reduce((acc, w) => acc + (pLower.includes(w) ? 1 : 0), 0);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) return best;
  }

  return null;
}

function resolvePlace(input) {
  if (typeof input === 'string') {
    const matched = findKnownPlace(input);
    if (matched) return { ...matched, isGps: false, matched: true };
    return { label: input.trim(), lat: null, lng: null, isGps: false, matched: false };
  }
  const hasExplicitCoords = Number.isFinite(Number(input?.lat)) && Number.isFinite(Number(input?.lng));
  const label = (input?.label || (hasExplicitCoords ? 'GPS Location' : '')).trim();
  const known = hasExplicitCoords ? null : findKnownPlace(label);
  const lat = hasExplicitCoords ? Number(input.lat) : known?.lat ?? null;
  const lng = hasExplicitCoords ? Number(input.lng) : known?.lng ?? null;
  return { label, lat, lng, isGps: Boolean(input?.isGps || hasExplicitCoords), matched: Boolean(hasExplicitCoords || known) };
}

async function geocodeAddress(query) {
  const q = String(query || '').trim();
  if (!q || typeof fetch !== 'function') return null;
  try {
    const viewbox = `${SHIVAMOGGA_CENTER.lng - 0.5},${SHIVAMOGGA_CENTER.lat + 0.5},${SHIVAMOGGA_CENTER.lng + 0.5},${SHIVAMOGGA_CENTER.lat - 0.5}`;
    let url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&viewbox=${encodeURIComponent(viewbox)}&bounded=1&limit=1`;
    let res = await fetch(url, {
      headers: { 'User-Agent': 'Auto_Booking_Shivamogga/1.0' },
      signal: AbortSignal.timeout(4000),
    });
    let list = res.ok ? await res.json() : [];
    if (!Array.isArray(list) || list.length === 0) {
      url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&q=${encodeURIComponent(q)}&limit=1`;
      res = await fetch(url, {
        headers: { 'User-Agent': 'Auto_Booking_Shivamogga/1.0' },
        signal: AbortSignal.timeout(4000),
      });
      list = res.ok ? await res.json() : [];
    }
    const first = Array.isArray(list) ? list[0] : null;
    if (!first) return null;
    return {
      label: first.display_name.split(',').slice(0, 3).join(',').trim() || q,
      lat: Number(first.lat),
      lng: Number(first.lon),
      isGps: false,
      matched: true,
    };
  } catch {
    return null;
  }
}

async function ensureResolvedPlace(input, fieldName) {
  const place = resolvePlace(input);
  if (!place.label) {
    const err = new Error(`${fieldName} is required.`);
    err.statusCode = 400;
    throw err;
  }
  if (place.lat === null || place.lng === null) {
    const geocoded = await geocodeAddress(place.label);
    if (!geocoded) {
      const err = new Error(
        `Could not locate ${fieldName} "${place.label}" on OpenStreetMap. Please choose a landmark or enter a more specific address.`
      );
      err.statusCode = 400;
      throw err;
    }
    return geocoded;
  }
  return place;
}

async function reverseGeocodeGps(lat, lng) {
  if (typeof fetch !== 'function') return null;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Auto_Booking_Shivamogga/1.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const a = data.address || {};
    const parts = [
      a.suburb || a.neighbourhood || a.road || a.village || a.town,
      a.city || a.county || a.state_district,
    ].filter(Boolean);
    return {
      shortLabel: parts.slice(0, 2).join(', ') || data.display_name?.split(',').slice(0, 2).join(',').trim() || null,
      displayName: data.display_name || null,
    };
  } catch {
    return null;
  }
}

async function searchPlacesNear(query, lat = null, lng = null) {
  const q = String(query || '').trim();
  const matches = q
    ? SHIVAMOGGA_PLACES.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())).map((p) => ({
        ...p,
        source: 'SHIVAMOGGA_STAND',
      }))
    : SHIVAMOGGA_PLACES.map((p) => ({ ...p, source: 'SHIVAMOGGA_STAND' }));

  if (!q || q.length < 2 || typeof fetch !== 'function') {
    return matches;
  }

  try {
    const centerLat = Number.isFinite(Number(lat)) ? Number(lat) : SHIVAMOGGA_CENTER.lat;
    const centerLng = Number.isFinite(Number(lng)) ? Number(lng) : SHIVAMOGGA_CENTER.lng;
    const viewbox = `${centerLng - 0.45},${centerLat + 0.45},${centerLng + 0.45},${centerLat - 0.45}`;
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&viewbox=${encodeURIComponent(viewbox)}&bounded=1&limit=6`;
    let res = await fetch(url, {
      headers: { 'User-Agent': 'Auto_Booking_Shivamogga/1.0' },
      signal: AbortSignal.timeout(4000),
    });
    let list = res.ok ? await res.json() : [];

    if (!Array.isArray(list) || list.length === 0) {
      const wideUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&q=${encodeURIComponent(q)}&limit=5`;
      res = await fetch(wideUrl, {
        headers: { 'User-Agent': 'Auto_Booking_Shivamogga/1.0' },
        signal: AbortSignal.timeout(4000),
      });
      list = res.ok ? await res.json() : [];
    }

    const remote = (Array.isArray(list) ? list : []).map((item) => {
      const pLat = Number(item.lat);
      const pLng = Number(item.lon);
      return {
        label: item.display_name.split(',').slice(0, 3).join(',').trim(),
        lat: pLat,
        lng: pLng,
        source: 'OPENSTREETMAP',
      };
    });

    return [...matches, ...remote].slice(0, 10);
  } catch {
    return matches;
  }
}

async function fetchOsrmRoadRoute(pickup, destination) {
  if (typeof fetch !== 'function') return null;
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    const route = data?.routes?.[0];
    if (data.code === 'Ok' && route && Number.isFinite(route.distance)) {
      const distanceKm = Math.max(0.1, Number((route.distance / 1000).toFixed(2)));
      const etaMinutes = Math.max(2, Math.round((route.duration || distanceKm * 130) / 60));
      // Convert GeoJSON [lng, lat] pairs to Leaflet [lat, lng] pairs
      const coordinates = Array.isArray(route.geometry?.coordinates)
        ? route.geometry.coordinates.map(([lng, lat]) => [lat, lng])
        : [];
      return { distanceKm, etaMinutes, coordinates };
    }
    return null;
  } catch {
    return null;
  }
}

async function estimateRoute(pickupInput, destinationInput) {
  const pickup = await ensureResolvedPlace(pickupInput, 'Pickup location');
  const destination = await ensureResolvedPlace(destinationInput, 'Destination');

  const sameLabel = pickup.label.toLowerCase() === destination.label.toLowerCase();
  const straightKm = haversineKm(pickup.lat, pickup.lng, destination.lat, destination.lng);
  if (sameLabel || straightKm < 0.1) {
    const err = new Error('Pickup and destination must be different locations (at least 100 m apart).');
    err.statusCode = 400;
    throw err;
  }

  let resultRoute = null;

  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  const hasKey = Boolean(apiKey && apiKey.trim() !== '' && apiKey !== 'your_google_maps_api_key');

  if (hasKey && typeof fetch === 'function') {
    try {
      const origin = `${pickup.lat},${pickup.lng}`;
      const dest = `${destination.lat},${destination.lng}`;
      const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${encodeURIComponent(origin)}&destinations=${encodeURIComponent(dest)}&mode=driving&key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      const data = await res.json();
      const el = data?.rows?.[0]?.elements?.[0];
      if (data.status === 'OK' && el?.status === 'OK') {
        const distanceKm = Math.max(0.1, Number((el.distance.value / 1000).toFixed(2)));
        const etaMinutes = Math.max(2, Math.round(el.duration.value / 60));
        resultRoute = {
          pickup: { label: pickup.label, lat: pickup.lat, lng: pickup.lng },
          destination: { label: destination.label, lat: destination.lat, lng: destination.lng },
          distanceKm,
          etaMinutes,
          coordinates: [],
          mapMode: 'GOOGLE_MAPS',
          routeSource: 'GOOGLE_MAPS',
          isRealGps: pickup.isGps,
          routeNote: 'Actual road distance & ETA from Google Maps Distance Matrix API.',
        };
      }
    } catch (err) {
      console.warn('[Maps] Google Maps unavailable, trying OpenStreetMap/OSRM:', err.message);
    }
  }

  // Primary actual road routing: OpenStreetMap + OSRM
  if (!resultRoute) {
    const osrm = await fetchOsrmRoadRoute(pickup, destination);
    if (!osrm) {
      // Never invent a fake distance or fare when actual road routing is unavailable
      const err = new Error(
        'Actual road distance is currently unavailable from the OpenStreetMap routing service. Please check your internet connection and click Retry.'
      );
      err.statusCode = 503;
      throw err;
    }

    resultRoute = {
      pickup: { label: pickup.label, lat: pickup.lat, lng: pickup.lng },
      destination: { label: destination.label, lat: destination.lat, lng: destination.lng },
      distanceKm: osrm.distanceKm,
      etaMinutes: osrm.etaMinutes,
      coordinates: osrm.coordinates,
      mapMode: 'DEMO_MAP_MODE', // DB enum compatibility (clearly labelled as OpenStreetMap road route in routeNote)
      routeSource: 'OSRM_OPENSTREETMAP',
      isRealGps: pickup.isGps,
      routeNote: pickup.isGps
        ? `Actual road distance (${osrm.distanceKm} km) via OpenStreetMap/OSRM from your live GPS pickup.`
        : `Actual road distance (${osrm.distanceKm} km) via OpenStreetMap/OSRM (DEMO MAP MODE — landmark pickup).`,
    };
  }

  if (resultRoute.distanceKm > MAX_AUTO_TRIP_KM) {
    const err = new Error(
      `Actual road distance is ${resultRoute.distanceKm} km, which exceeds the ${MAX_AUTO_TRIP_KM} km local auto-rickshaw service limit. ` +
        `Please select a nearby destination within ${MAX_AUTO_TRIP_KM} km or switch Pickup to a Shivamogga landmark.`
    );
    err.statusCode = 400;
    throw err;
  }

  return resultRoute;
}

module.exports = {
  SHIVAMOGGA_PLACES,
  SHIVAMOGGA_CENTER,
  SHIVAMOGGA_SERVICE_RADIUS_KM,
  MAX_AUTO_TRIP_KM,
  haversineKm,
  findNearestShivamoggaPlace,
  reverseGeocodeGps,
  searchPlacesNear,
  geocodeAddress,
  estimateRoute,
  resolvePlace,
  findKnownPlace,
};
