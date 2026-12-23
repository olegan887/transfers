import { LatLng, haversineKm } from './geoPricing';
import { Language } from './routing';

let mapsLoadPromise: Promise<any> | null = null;
let loadedApiKey: string | null = null;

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

export interface RoadRouteResult {
  distanceKm: number;
  durationMin: number;
  usedFallbackEstimate: boolean;
  directionsResult?: any;
}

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
      const distanceKm = (leg.distance?.value || 0) / 1000;
      const durationMin = (leg.duration?.value || 0) / 60;

      return {
        distanceKm,
        durationMin,
        usedFallbackEstimate: false,
        directionsResult: result,
      };
    } catch (err) {
      console.warn('DirectionsService failed, falling back to road-factor estimate:', err);
    }
  }

  const straightKm = haversineKm(from, to);
  const estimatedRoadKm = Math.max(1, straightKm * 1.25);
  const estimatedMin = Math.max(5, (estimatedRoadKm / 65) * 60);

  return {
    distanceKm: estimatedRoadKm,
    durationMin: estimatedMin,
    usedFallbackEstimate: true,
  };
}

export async function reverseGeocode(coords: LatLng, language: Language): Promise<string> {
  const win = typeof window !== 'undefined' ? (window as any) : null;
  const fallback = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;

  if (!win?.google?.maps?.Geocoder) {
    return fallback;
  }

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
    return fallback;
  }
}
