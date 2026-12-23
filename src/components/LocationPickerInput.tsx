import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Map as MapIcon, X, Check, AlertTriangle, Loader2, Navigation, Plane, Building2, Search } from 'lucide-react';
import { locations } from '../data/pricing';
import { Language } from '../lib/routing';
import {
  LatLng,
  SelectedLocation,
  LIMASSOL_BASE,
  SOUTH_CYPRUS_POLYGON,
  buildPresetSelectedLocation,
  isInServiceArea,
  matchPresetHub,
} from '../lib/geoPricing';
import {
  loadGoogleMapsApi,
  loadLeaflet,
  reverseGeocode,
  searchCyprusPlacesOsm,
} from '../lib/googleMaps';

interface LocationPickerInputProps {
  label: string;
  placeholder: string;
  value: SelectedLocation | null;
  onChange: (loc: SelectedLocation | null) => void;
  language: Language;
  mapsReady: boolean;
  mapsError: string | null;
  required?: boolean;
}

interface PlacePrediction {
  id: string;
  description: string;
  main_text: string;
  secondary_text: string;
  source: 'google' | 'osm';
  coords?: LatLng;
}

export default function LocationPickerInput({
  label,
  placeholder,
  value,
  onChange,
  language,
  mapsReady,
  required = true,
}: LocationPickerInputProps) {
  const isRu = language === 'ru';
  const [inputText, setInputText] = useState(value?.label || '');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const autocompleteServiceRef = useRef<any>(null);
  const sessionTokenRef = useRef<any>(null);
  const searchTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    setInputText(value?.label || '');
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
        if (value) {
          setInputText(value.label);
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [value]);

  const getAutocompleteService = () => {
    const win = window as any;
    if (!win?.google?.maps?.places) return null;
    if (!autocompleteServiceRef.current) {
      autocompleteServiceRef.current = new win.google.maps.places.AutocompleteService();
    }
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new win.google.maps.places.AutocompleteSessionToken();
    }
    return autocompleteServiceRef.current;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    setInputText(text);
    setIsDropdownOpen(true);

    if (!text.trim()) {
      onChange(null);
      setPredictions([]);
      return;
    }

    if (searchTimeoutRef.current) {
      window.clearTimeout(searchTimeoutRef.current);
    }

    if (text.trim().length < 2) {
      setPredictions([]);
      return;
    }

    searchTimeoutRef.current = window.setTimeout(async () => {
      if (mapsReady) {
        const service = getAutocompleteService();
        if (service) {
          setIsSearchingPlaces(true);
          service.getPlacePredictions(
            {
              input: text,
              componentRestrictions: { country: 'cy' },
              language,
              sessionToken: sessionTokenRef.current,
            },
            (results: any[] | null, status: string) => {
              setIsSearchingPlaces(false);
              if (status === 'OK' && results) {
                setPredictions(
                  results.slice(0, 5).map((r) => ({
                    id: r.place_id,
                    description: r.description,
                    main_text: r.structured_formatting?.main_text || r.description,
                    secondary_text: r.structured_formatting?.secondary_text || '',
                    source: 'google',
                  }))
                );
              } else {
                setPredictions([]);
              }
            }
          );
          return;
        }
      }

      // Free OpenStreetMap Nominatim search fallback (no API key needed)
      setIsSearchingPlaces(true);
      const osmResults = await searchCyprusPlacesOsm(text, language);
      setIsSearchingPlaces(false);
      setPredictions(
        osmResults.map((r) => ({
          id: r.id,
          description: r.description,
          main_text: r.main_text,
          secondary_text: r.secondary_text,
          source: 'osm',
          coords: r.coords,
        }))
      );
    }, 300);
  };

  const handleSelectPreset = (presetId: string) => {
    const loc = buildPresetSelectedLocation(presetId, language);
    if (loc) {
      onChange(loc);
      setInputText(loc.label);
      setPredictions([]);
      setIsDropdownOpen(false);
    }
  };

  const handleSelectPrediction = (pred: PlacePrediction) => {
    if (pred.source === 'osm' && pred.coords) {
      const matchedHub = matchPresetHub(pred.coords);
      onChange({
        presetId: matchedHub,
        label: pred.description,
        coords: pred.coords,
      });
      setInputText(pred.description);
      setPredictions([]);
      setIsDropdownOpen(false);
      return;
    }

    const win = window as any;
    if (!win?.google?.maps?.Geocoder) return;

    const geocoder = new win.google.maps.Geocoder();
    geocoder.geocode({ placeId: pred.id }, (results: any[], status: string) => {
      if (status === 'OK' && results?.[0]?.geometry?.location) {
        const loc = results[0].geometry.location;
        const coords: LatLng = { lat: loc.lat(), lng: loc.lng() };
        const matchedHub = matchPresetHub(coords);
        const cleanLabel = pred.description.replace(/,\s*(Cyprus|Кипр)$/i, '');

        onChange({
          presetId: matchedHub,
          label: cleanLabel,
          coords,
          placeId: pred.id,
        });
        setInputText(cleanLabel);
        setPredictions([]);
        setIsDropdownOpen(false);
        sessionTokenRef.current = null;
      }
    });
  };

  const filteredPresets = locations.filter((loc) => {
    if (!inputText.trim() || (value && inputText === value.label)) return true;
    const q = inputText.toLowerCase();
    return (
      Object.values(loc.name).some((n) => n.toLowerCase().includes(q)) ||
      loc.id.toLowerCase().includes(q)
    );
  });

  const airports = filteredPresets.filter((l) => l.type === 'airport');
  const cities = filteredPresets.filter((l) => l.type === 'city');

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs font-black text-black uppercase tracking-wider mb-2">
        {label}
      </label>

      <div className="flex gap-1.5">
        <div className="relative flex-1">
          <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black w-5 h-5 pointer-events-none" />
          <input
            type="text"
            value={inputText}
            onChange={handleInputChange}
            onFocus={() => setIsDropdownOpen(true)}
            placeholder={placeholder}
            required={required}
            autoComplete="off"
            className="brutal-input w-full pl-11 pr-8 h-14 text-base bg-white truncate"
          />
          {inputText && (
            <button
              type="button"
              onClick={() => {
                setInputText('');
                onChange(null);
                setPredictions([]);
                setIsDropdownOpen(true);
              }}
              aria-label="Clear location"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-black"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsMapModalOpen(true)}
          title={isRu ? 'Выбрать точку на карте' : 'Pick point on map'}
          className="h-14 px-3.5 bg-yellow-400 hover:bg-yellow-300 border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 active:translate-x-0.5 transition-all flex items-center justify-center gap-1.5 font-black text-xs uppercase shrink-0"
        >
          <MapIcon className="w-5 h-5" />
          <span className="hidden sm:inline">{isRu ? 'Карта' : 'Map'}</span>
        </button>
      </div>

      {isDropdownOpen && (
        <div className="absolute z-40 left-0 right-0 mt-1.5 bg-white border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] max-h-80 overflow-y-auto">
          <button
            type="button"
            onClick={() => {
              setIsDropdownOpen(false);
              setIsMapModalOpen(true);
            }}
            className="w-full px-3.5 py-2.5 text-left bg-yellow-50 hover:bg-yellow-200 border-b-2 border-black flex items-center gap-2 font-black text-xs uppercase transition-colors"
          >
            <Navigation className="w-4 h-4 shrink-0" />
            <span>{isRu ? 'Указать точное место на карте' : 'Drop a pin on the map'}</span>
          </button>

          {isSearchingPlaces && (
            <div className="px-3.5 py-2.5 text-xs font-bold text-gray-500 flex items-center gap-2 border-b border-gray-200">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {isRu ? 'Поиск адресов на Кипре...' : 'Searching Cyprus places...'}
            </div>
          )}

          {predictions.length > 0 && (
            <div className="border-b-2 border-black">
              <div className="px-3 py-1 bg-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-600">
                {mapsReady
                  ? isRu
                    ? 'Адреса и места (Google Maps)'
                    : 'Places & Addresses (Google Maps)'
                  : isRu
                  ? 'Адреса и сёла (OpenStreetMap)'
                  : 'Places & Villages (OpenStreetMap)'}
              </div>
              {predictions.map((pred) => (
                <button
                  key={pred.id}
                  type="button"
                  onClick={() => handleSelectPrediction(pred)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-yellow-100 flex items-start gap-2.5 border-t border-gray-100 transition-colors"
                >
                  <MapPin className="w-4 h-4 mt-0.5 shrink-0 text-black" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-black truncate">{pred.main_text}</div>
                    {pred.secondary_text && (
                      <div className="text-xs text-gray-500 truncate">{pred.secondary_text}</div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          {airports.length > 0 && (
            <div>
              <div className="px-3 py-1 bg-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-600">
                {isRu ? 'Аэропорты' : 'Airports'}
              </div>
              {airports.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => handleSelectPreset(loc.id)}
                  className="w-full px-3.5 py-2 text-left hover:bg-yellow-100 flex items-center gap-2.5 text-sm font-bold text-black border-t border-gray-100"
                >
                  <Plane className="w-4 h-4 shrink-0" />
                  <span>{loc.name[language] || loc.name.en}</span>
                </button>
              ))}
            </div>
          )}

          {cities.length > 0 && (
            <div>
              <div className="px-3 py-1 bg-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-600 border-t border-gray-200">
                {isRu ? 'Популярные города и курорты' : 'Popular Cities & Resorts'}
              </div>
              {cities.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => handleSelectPreset(loc.id)}
                  className="w-full px-3.5 py-2 text-left hover:bg-yellow-100 flex items-center gap-2.5 text-sm font-bold text-black border-t border-gray-100"
                >
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>{loc.name[language] || loc.name.en}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {isMapModalOpen && (
        <MapPickerModal
          initialLocation={value}
          language={language}
          mapsReady={mapsReady}
          onClose={() => setIsMapModalOpen(false)}
          onConfirm={(loc) => {
            onChange(loc);
            setInputText(loc.label);
            setIsMapModalOpen(false);
          }}
        />
      )}
    </div>
  );
}

interface MapPickerModalProps {
  initialLocation: SelectedLocation | null;
  language: Language;
  mapsReady: boolean;
  onClose: () => void;
  onConfirm: (loc: SelectedLocation) => void;
}

function MapPickerModal({
  initialLocation,
  language,
  mapsReady,
  onClose,
  onConfirm,
}: MapPickerModalProps) {
  const isRu = language === 'ru';
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<any>(null);
  const leafletMarkerRef = useRef<any>(null);
  const googleMapRef = useRef<any>(null);
  const googleMarkerRef = useRef<any>(null);
  const modalAutocompleteRef = useRef<any>(null);
  const modalSearchTimerRef = useRef<number | null>(null);

  const [pickedCoords, setPickedCoords] = useState<LatLng>(
    initialLocation?.coords || LIMASSOL_BASE
  );
  const [pickedLabel, setPickedLabel] = useState<string>(
    initialLocation?.label ||
      (isRu ? 'Нажмите на карту для выбора точки' : 'Click on the map to pick a spot')
  );
  const [isResolvingAddress, setIsResolvingAddress] = useState(false);
  const [isMapLoading, setIsMapLoading] = useState(true);
  const [inArea, setInArea] = useState<boolean>(
    isInServiceArea(initialLocation?.coords || LIMASSOL_BASE)
  );

  // Search state inside map modal
  const [mapQuery, setMapQuery] = useState('');
  const [mapResults, setMapResults] = useState<PlacePrediction[]>([]);
  const [isMapSearching, setIsMapSearching] = useState(false);
  const [showMapResults, setShowMapResults] = useState(false);

  const movePinToCoords = (coords: LatLng, labelOverride?: string) => {
    setPickedCoords(coords);
    setInArea(isInServiceArea(coords));

    if (googleMapRef.current && googleMarkerRef.current) {
      googleMarkerRef.current.setPosition(coords);
      googleMapRef.current.panTo(coords);
      googleMapRef.current.setZoom(15);
    }
    if (leafletMapRef.current && leafletMarkerRef.current) {
      leafletMarkerRef.current.setLatLng([coords.lat, coords.lng]);
      leafletMapRef.current.flyTo([coords.lat, coords.lng], 15, { duration: 0.6 });
    }

    if (labelOverride) {
      setPickedLabel(labelOverride);
      setIsResolvingAddress(false);
    } else {
      setIsResolvingAddress(true);
      reverseGeocode(coords, language).then((addr) => {
        setPickedLabel(addr);
        setIsResolvingAddress(false);
      });
    }
  };

  const handleMapSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    setMapQuery(text);
    setShowMapResults(true);

    if (modalSearchTimerRef.current) {
      window.clearTimeout(modalSearchTimerRef.current);
    }

    if (text.trim().length < 2) {
      setMapResults([]);
      return;
    }

    modalSearchTimerRef.current = window.setTimeout(async () => {
      const win = window as any;
      if (mapsReady && win?.google?.maps?.places) {
        if (!modalAutocompleteRef.current) {
          modalAutocompleteRef.current = new win.google.maps.places.AutocompleteService();
        }
        setIsMapSearching(true);
        modalAutocompleteRef.current.getPlacePredictions(
          {
            input: text,
            componentRestrictions: { country: 'cy' },
            language,
          },
          (results: any[] | null, status: string) => {
            setIsMapSearching(false);
            if (status === 'OK' && results) {
              setMapResults(
                results.slice(0, 5).map((r) => ({
                  id: r.place_id,
                  description: r.description,
                  main_text: r.structured_formatting?.main_text || r.description,
                  secondary_text: r.structured_formatting?.secondary_text || '',
                  source: 'google',
                }))
              );
            } else {
              setMapResults([]);
            }
          }
        );
        return;
      }

      setIsMapSearching(true);
      const osm = await searchCyprusPlacesOsm(text, language);
      setIsMapSearching(false);
      setMapResults(
        osm.map((r) => ({
          id: r.id,
          description: r.description,
          main_text: r.main_text,
          secondary_text: r.secondary_text,
          source: 'osm',
          coords: r.coords,
        }))
      );
    }, 300);
  };

  const handleSelectMapResult = (pred: PlacePrediction) => {
    setShowMapResults(false);
    setMapQuery(pred.main_text);

    if (pred.source === 'osm' && pred.coords) {
      movePinToCoords(pred.coords, pred.description);
      return;
    }

    const win = window as any;
    if (win?.google?.maps?.Geocoder) {
      const geocoder = new win.google.maps.Geocoder();
      geocoder.geocode({ placeId: pred.id }, (results: any[], status: string) => {
        if (status === 'OK' && results?.[0]?.geometry?.location) {
          const loc = results[0].geometry.location;
          const cleanLabel = pred.description.replace(/,\s*(Cyprus|Кипр)$/i, '');
          movePinToCoords({ lat: loc.lat(), lng: loc.lng() }, cleanLabel);
        }
      });
    }
  };

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, []);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    let cancelled = false;
    let leafletMap: any = null;
    const initialCenter = initialLocation?.coords || LIMASSOL_BASE;

    const handleCoordsUpdate = async (coords: LatLng) => {
      setPickedCoords(coords);
      setInArea(isInServiceArea(coords));
      setIsResolvingAddress(true);
      const addr = await reverseGeocode(coords, language);
      if (!cancelled) {
        setPickedLabel(addr);
        setIsResolvingAddress(false);
      }
    };

    if (mapsReady) {
      loadGoogleMapsApi()
        .then((google) => {
          if (cancelled || !mapContainerRef.current) return;
          setIsMapLoading(false);

          const map = new google.maps.Map(mapContainerRef.current, {
            center: initialCenter,
            zoom: initialLocation ? 12 : 9,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
          });
          googleMapRef.current = map;

          new google.maps.Polygon({
            paths: SOUTH_CYPRUS_POLYGON,
            strokeColor: '#16a34a',
            strokeOpacity: 0.75,
            strokeWeight: 2,
            fillColor: '#22c55e',
            fillOpacity: 0.08,
            clickable: false,
            map,
          });

          const marker = new google.maps.Marker({
            position: initialCenter,
            map,
            draggable: true,
          });
          googleMarkerRef.current = marker;

          map.addListener('click', (e: any) => {
            if (!e.latLng) return;
            setShowMapResults(false);
            const coords = { lat: e.latLng.lat(), lng: e.latLng.lng() };
            marker.setPosition(coords);
            handleCoordsUpdate(coords);
          });

          marker.addListener('dragend', (e: any) => {
            if (!e.latLng) return;
            handleCoordsUpdate({ lat: e.latLng.lat(), lng: e.latLng.lng() });
          });
        })
        .catch(() => {
          if (!cancelled) setIsMapLoading(false);
        });
    } else {
      loadLeaflet()
        .then((L) => {
          if (cancelled || !mapContainerRef.current) return;
          setIsMapLoading(false);

          leafletMap = L.map(mapContainerRef.current).setView(
            [initialCenter.lat, initialCenter.lng],
            initialLocation ? 12 : 9
          );
          leafletMapRef.current = leafletMap;

          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19,
          }).addTo(leafletMap);

          L.polygon(
            SOUTH_CYPRUS_POLYGON.map((p) => [p.lat, p.lng]),
            {
              color: '#16a34a',
              weight: 2,
              opacity: 0.8,
              fillColor: '#22c55e',
              fillOpacity: 0.09,
              interactive: false,
            }
          ).addTo(leafletMap);

          const marker = L.marker([initialCenter.lat, initialCenter.lng], {
            draggable: true,
          }).addTo(leafletMap);
          leafletMarkerRef.current = marker;

          leafletMap.on('click', (e: any) => {
            setShowMapResults(false);
            const coords = { lat: e.latlng.lat, lng: e.latlng.lng };
            marker.setLatLng([coords.lat, coords.lng]);
            handleCoordsUpdate(coords);
          });

          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            handleCoordsUpdate({ lat: pos.lat, lng: pos.lng });
          });

          window.setTimeout(() => {
            if (!cancelled && leafletMap) {
              leafletMap.invalidateSize();
            }
          }, 120);
        })
        .catch(() => {
          if (!cancelled) setIsMapLoading(false);
        });
    }

    return () => {
      cancelled = true;
      leafletMapRef.current = null;
      leafletMarkerRef.current = null;
      googleMapRef.current = null;
      googleMarkerRef.current = null;
      if (leafletMap) {
        leafletMap.remove();
      }
    };
  }, [mapsReady]);

  const handleConfirm = () => {
    if (!inArea) return;
    const matchedHub = matchPresetHub(pickedCoords);
    onConfirm({
      presetId: matchedHub,
      label: pickedLabel,
      coords: pickedCoords,
    });
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] w-full max-w-3xl h-[min(90dvh,700px)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 bg-yellow-400 border-b-4 border-black shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MapIcon className="w-5 h-5 shrink-0" />
            <h3 className="font-black uppercase text-sm sm:text-base truncate">
              {isRu ? 'Выберите точку на карте Кипра' : 'Pick a location on Cyprus map'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 bg-white border-2 border-black hover:bg-black hover:text-white transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Address Search inside Map Modal */}
        <div className="relative px-3 py-2 bg-gray-50 border-b-2 border-black shrink-0 z-[500]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-black pointer-events-none" />
            <input
              type="text"
              value={mapQuery}
              onChange={handleMapSearchChange}
              onFocus={() => setShowMapResults(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && mapResults.length > 0) {
                  e.preventDefault();
                  handleSelectMapResult(mapResults[0]);
                }
              }}
              placeholder={
                isRu
                  ? 'Поиск по адресу, селу, отелю на Кипре...'
                  : 'Search address, village, or hotel in Cyprus...'
              }
              autoComplete="off"
              className="brutal-input w-full pl-9 pr-8 h-10 text-base md:text-sm bg-white"
            />
            {isMapSearching ? (
              <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-gray-500" />
            ) : (
              mapQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setMapQuery('');
                    setMapResults([]);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-black"
                >
                  <X className="w-4 h-4" />
                </button>
              )
            )}
          </div>

          {showMapResults && mapResults.length > 0 && (
            <div className="absolute left-3 right-3 top-full mt-1 bg-white border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] max-h-56 overflow-y-auto z-[600]">
              {mapResults.map((pred) => (
                <button
                  key={pred.id}
                  type="button"
                  onClick={() => handleSelectMapResult(pred)}
                  className="w-full px-3 py-2 text-left hover:bg-yellow-100 flex items-start gap-2 border-t first:border-t-0 border-gray-100"
                >
                  <MapPin className="w-4 h-4 mt-0.5 shrink-0 text-black" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-black truncate">{pred.main_text}</div>
                    {pred.secondary_text && (
                      <div className="text-xs text-gray-500 truncate">{pred.secondary_text}</div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative flex-1 min-h-0 bg-gray-100">
          {isMapLoading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-gray-100/80">
              <Loader2 className="w-8 h-8 animate-spin text-black" />
            </div>
          )}

          <div ref={mapContainerRef} className="w-full h-full z-0" />

          <div className="absolute top-3 right-3 z-[400] bg-white/95 border-2 border-black px-2.5 py-1 text-[11px] font-bold shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] pointer-events-none">
            <span className="inline-block w-2.5 h-2.5 bg-green-500/40 border border-green-700 mr-1.5 align-middle" />
            {isRu
              ? 'Зелёная зона — Республика Кипр'
              : 'Green zone — Republic of Cyprus'}
          </div>
        </div>

        <div className="p-3 sm:p-4 border-t-4 border-black bg-white space-y-2.5 shrink-0">
          {!inArea && (
            <div className="p-2.5 bg-red-100 border-2 border-red-600 text-red-800 text-xs font-bold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
              <span>
                {isRu
                  ? 'Точка за пределами зоны обслуживания (Северный Кипр или море). Выберите точку в Республике Кипр.'
                  : 'Selected point is outside our service area (Northern Cyprus or sea). Please pick a point inside the Republic of Cyprus.'}
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase text-gray-500">
                {isRu ? 'Выбранное место' : 'Selected location'}
              </div>
              <div className="text-sm font-bold text-black flex items-center gap-2 truncate">
                {isResolvingAddress ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{isRu ? 'Определяем адрес...' : 'Resolving address...'}</span>
                  </>
                ) : (
                  <span className="truncate">{pickedLabel}</span>
                )}
              </div>
              <div className="text-[11px] font-mono text-gray-500">
                {pickedCoords.lat.toFixed(5)}, {pickedCoords.lng.toFixed(5)}
              </div>
            </div>

            <div className="flex gap-2 shrink-0 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border-2 border-black bg-white hover:bg-gray-100 font-black text-xs uppercase"
              >
                {isRu ? 'Отмена' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={!inArea || isResolvingAddress}
                onClick={handleConfirm}
                className="brutal-btn px-5 py-2 text-xs uppercase flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Check className="w-4 h-4" />
                <span>{isRu ? 'Выбрать точку' : 'Confirm location'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
