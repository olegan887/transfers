import { LatLng, haversineKm } from './geoPricing';
import { Language } from './routing';

let mapsLoadPromise: Promise<any> | null = null;
let loadedApiKey: string | null = null;
let leafletLoadPromise: Promise<any> | null = null;

export function getGoogleMapsApiKey(): string {
  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem('VITE_GOOGLE_MAPS_API_KEY');
    if (stored && stored.trim()) {
      return stored.trim();
    }
  }
  return ((import.meta.env as any).VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

export function setCustomGoogleMapsApiKey(key: string) {
  if (typeof window !== 'undefined') {
    if (key.trim()) {
      localStorage.setItem('VITE_GOOGLE_MAPS_API_KEY', key.trim());
    } else {
      localStorage.removeItem('VITE_GOOGLE_MAPS_API_KEY');
    }
  }
}

export function loadGoogleMapsApi(apiKeyOverride?: string): Promise<any> {
  const apiKey = (apiKeyOverride || getGoogleMapsApiKey()).trim();

  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is not defined'));
  }

  const win = window as any;
  if (win.google && win.google.maps && win.google.maps.Map && win.google.maps.places) {
    return Promise.resolve(win.google);
  }

  if (!apiKey) {
    return Promise.reject(new Error('MISSING_API_KEY'));
  }

  if (mapsLoadPromise && loadedApiKey === apiKey) {
    return mapsLoadPromise;
  }

  loadedApiKey = apiKey;
  mapsLoadPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[data-google-maps-loader="true"]');
    if (existingScript) {
      existingScript.remove();
    }

    const script = document.createElement('script');
    script.setAttribute('data-google-maps-loader', 'true');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&v=weekly`;
    script.async = true;
    script.defer = true;

    script.onload = () => {
      if (win.google && win.google.maps) {
        resolve(win.google);
      } else {
        mapsLoadPromise = null;
        reject(new Error('Google Maps loaded without google.maps namespace'));
      }
    };

    script.onerror = () => {
      mapsLoadPromise = null;
      reject(new Error('Failed to load Google Maps script'));
    };

    document.head.appendChild(script);
  });

  return mapsLoadPromise;
}

/**
 * Loads Leaflet (OpenStreetMap) CSS & JS once from CDN so the interactive map works
 * out-of-the-box with zero API key when VITE_GOOGLE_MAPS_API_KEY is not configured.
 */
export function loadLeaflet(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is not defined'));
  }

  const win = window as any;
  if (win.L && win.L.map) {
    return Promise.resolve(win.L);
  }

  if (leafletLoadPromise) {
    return leafletLoadPromise;
  }

  leafletLoadPromise = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-leaflet-css="true"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
      link.setAttribute('data-leaflet-css', 'true');
      document.head.appendChild(link);
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => {
      if (win.L && win.L.map) {
        resolve(win.L);
      } else {
        leafletLoadPromise = null;
        reject(new Error('Leaflet loaded without L namespace'));
      }
    };
    script.onerror = () => {
      leafletLoadPromise = null;
      reject(new Error('Failed to load Leaflet'));
    };
    document.head.appendChild(script);
  });

  return leafletLoadPromise;
}

export interface OsmPlaceResult {
  id: string;
  main_text: string;
  secondary_text: string;
  description: string;
  coords: LatLng;
}

/**
 * Free Cyprus place/address search via OpenStreetMap Nominatim (used when Google Maps key is absent).
 */
export async function searchCyprusPlacesOsm(
  query: string,
  language: Language
): Promise<OsmPlaceResult[]> {
  if (!query.trim() || query.trim().length < 2) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=cy&addressdetails=1&limit=5&accept-language=${encodeURIComponent(
      language
    )}&q=${encodeURIComponent(query.trim())}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const items: any[] = await res.json();
    return items.map((item) => {
      const displayName: string = (item.display_name || '').replace(
        /,\s*(Cyprus|Κύπρος|Кипр|Zypern|Chypre|Cipro|Cypr)$/i,
        ''
      );
      const parts = displayName.split(',').map((s: string) => s.trim());
      return {
        id: String(item.place_id),
        main_text: parts[0] || displayName,
        secondary_text: parts.slice(1, 3).join(', '),
        description: parts.slice(0, 3).join(', '),
        coords: { lat: parseFloat(item.lat), lng: parseFloat(item.lon) },
      };
    });
  } catch {
    return [];
  }
}

export interface RoadRouteResult {
  distanceKm: number;
  durationMin: number;
  usedFallbackEstimate: boolean;
  provider: 'google' | 'osrm' | 'haversine';
  directionsResult?: any;
  /** Polyline coordinates [lat, lng][] for Leaflet preview */
  polylineLatLngs?: [number, number][];
}

/**
 * Calculates real driving distance & time:
 * 1. Google Maps DirectionsService (if Google Maps API is loaded)
 * 2. Free OSRM public router on Cyprus roads (zero API key required)
 * 3. Haversine * 1.25 fallback if offline
 */
export async function calculateRoadRoute(from: LatLng, to: LatLng): Promise<RoadRouteResult> {
  const win = typeof window !== 'undefined' ? (window as any) : null;

  if (win?.google?.maps?.DirectionsService) {
    try {
      const service = new win.google.maps.DirectionsService();
      const result = await new Promise<any>((resolve, reject) => {
        service.route(
          {
            origin: from,
            destination: to,
            travelMode: win.google.maps.TravelMode.DRIVING,
          },
          (response: any, status: string) => {
            if (status === 'OK' && response?.routes?.[0]?.legs?.[0]) {
              resolve(response);
            } else {
              reject(new Error(`DirectionsService status: ${status}`));
            }
          }
        );
      });

      const leg = result.routes[0].legs[0];
      return {
        distanceKm: (leg.distance?.value || 0) / 1000,
        durationMin: (leg.duration?.value || 0) / 60,
        usedFallbackEstimate: false,
        provider: 'google',
        directionsResult: result,
      };
    } catch (err) {
      console.warn('Google DirectionsService failed, trying OSRM:', err);
    }
  }

  // Free OSRM driving route on real Cyprus road network
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(osrmUrl);
    if (res.ok) {
      const data = await res.json();
      const route = data?.routes?.[0];
      if (route && typeof route.distance === 'number' && typeof route.duration === 'number') {
        const coords: [number, number][] = (route.geometry?.coordinates || []).map(
          ([lng, lat]: [number, number]) => [lat, lng]
        );
        return {
          distanceKm: route.distance / 1000,
          durationMin: route.duration / 60,
          usedFallbackEstimate: false,
          provider: 'osrm',
          polylineLatLngs: coords,
        };
      }
    }
  } catch (err) {
    console.warn('OSRM routing failed, falling back to road-factor estimate:', err);
  }

  const straightKm = haversineKm(from, to);
  const estimatedRoadKm = Math.max(1, straightKm * 1.25);
  const estimatedMin = Math.max(5, (estimatedRoadKm / 65) * 60);

  return {
    distanceKm: estimatedRoadKm,
    durationMin: estimatedMin,
    usedFallbackEstimate: true,
    provider: 'haversine',
  };
}

/**
 * Reverse-geocodes coordinates using Google Geocoder if loaded, or free Nominatim otherwise.
 */
export async function reverseGeocode(coords: LatLng, language: Language): Promise<string> {
  const win = typeof window !== 'undefined' ? (window as any) : null;
  const fallback = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;

  if (win?.google?.maps?.Geocoder) {
    try {
      const geocoder = new win.google.maps.Geocoder();
      const res = await new Promise<any>((resolve, reject) => {
        geocoder.geocode({ location: coords, language }, (results: any, status: string) => {
          if (status === 'OK' && results?.[0]) {
            resolve(results[0]);
          } else {
            reject(new Error(`Geocoder status: ${status}`));
          }
        });
      });

      const formatted: string = res.formatted_address || fallback;
      return formatted.replace(/,\s*(Cyprus|Кипр)$/i, '');
    } catch {
      // Fall through to Nominatim
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lng}&zoom=16&accept-language=${encodeURIComponent(
      language
    )}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      if (data?.display_name) {
        const clean = String(data.display_name).replace(
          /,\s*(Cyprus|Κύπρος|Кипр|Zypern|Chypre|Cipro|Cypr)$/i,
          ''
        );
        return clean
          .split(',')
          .slice(0, 3)
          .map((s) => s.trim())
          .join(', ');
      }
    }
  } catch {
    // Ignore and return coords
  }

  return fallback;
}
