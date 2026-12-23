import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Map as MapIcon, X, Check, AlertTriangle, Loader2, Navigation, Plane, Building2 } from 'lucide-react';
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
import { loadGoogleMapsApi, reverseGeocode } from '../lib/googleMaps';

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
  place_id: string;
  description: string;
  main_text: string;
  secondary_text: string;
}

export default function LocationPickerInput({
  label,
  placeholder,
  value,
  onChange,
  language,
  mapsReady,
  mapsError,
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

    if (!mapsReady || text.trim().length < 2) {
      setPredictions([]);
      return;
    }

    searchTimeoutRef.current = window.setTimeout(() => {
      const service = getAutocompleteService();
      if (!service) return;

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
                place_id: r.place_id,
                description: r.description,
                main_text: r.structured_formatting?.main_text || r.description,
                secondary_text: r.structured_formatting?.secondary_text || '',
              }))
            );
          } else {
            setPredictions([]);
          }
        }
      );
    }, 250);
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
    const win = window as any;
    if (!win?.google?.maps?.Geocoder) return;

    const geocoder = new win.google.maps.Geocoder();
    geocoder.geocode({ placeId: pred.place_id }, (results: any[], status: string) => {
      if (status === 'OK' && results?.[0]?.geometry?.location) {
        const loc = results[0].geometry.location;
        const coords: LatLng = { lat: loc.lat(), lng: loc.lng() };
        const matchedHub = matchPresetHub(coords);
        const cleanLabel = pred.description.replace(/,\s*(Cyprus|Кипр)$/i, '');

        onChange({
          presetId: matchedHub,
          label: cleanLabel,
          coords,
          placeId: pred.place_id,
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
          title={isRu ? 'Выбрать точку на карте Google' : 'Pick point on Google Map'}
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
            <span>
              {isRu ? 'Указать точное место на карте Google' : 'Drop a pin on Google Map'}
            </span>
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
                {isRu ? 'Адреса и места (Google Maps)' : 'Places & Addresses (Google Maps)'}
              </div>
              {predictions.map((pred) => (
                <button
                  key={pred.place_id}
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
          mapsError={mapsError}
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
  mapsError: string | null;
  onClose: () => void;
  onConfirm: (loc: SelectedLocation) => void;
}

function MapPickerModal({
  initialLocation,
  language,
  mapsReady,
  mapsError,
  onClose,
  onConfirm,
}: MapPickerModalProps) {
  const isRu = language === 'ru';
  const mapContainerRef = useRef<HTMLDivElement>(null);

  const [pickedCoords, setPickedCoords] = useState<LatLng>(
    initialLocation?.coords || LIMASSOL_BASE
  );
  const [pickedLabel, setPickedLabel] = useState<string>(
    initialLocation?.label ||
      (isRu ? 'Нажмите на карту для выбора точки' : 'Click on the map to pick a spot')
  );
  const [isResolvingAddress, setIsResolvingAddress] = useState(false);
  const [inArea, setInArea] = useState<boolean>(
    isInServiceArea(initialLocation?.coords || LIMASSOL_BASE)
  );

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, []);

  useEffect(() => {
    if (!mapsReady || !mapContainerRef.current) return;

    let cancelled = false;
    loadGoogleMapsApi()
      .then((google) => {
        if (cancelled || !mapContainerRef.current) return;

        const initialCenter = initialLocation?.coords || LIMASSOL_BASE;
        const map = new google.maps.Map(mapContainerRef.current, {
          center: initialCenter,
          zoom: initialLocation ? 12 : 9,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });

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

        const updatePoint = async (latLng: any) => {
          const coords: LatLng = { lat: latLng.lat(), lng: latLng.lng() };
          marker.setPosition(coords);
          setPickedCoords(coords);
          const valid = isInServiceArea(coords);
          setInArea(valid);

          setIsResolvingAddress(true);
          const addr = await reverseGeocode(coords, language);
          if (!cancelled) {
            setPickedLabel(addr);
            setIsResolvingAddress(false);
          }
        };

        map.addListener('click', (e: any) => {
          if (e.latLng) updatePoint(e.latLng);
        });

        marker.addListener('dragend', (e: any) => {
          if (e.latLng) updatePoint(e.latLng);
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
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
    <div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] w-full max-w-3xl flex flex-col max-h-[90vh] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-yellow-400 border-b-4 border-black">
          <div className="flex items-center gap-2">
            <MapIcon className="w-5 h-5" />
            <h3 className="font-black uppercase text-sm sm:text-base">
              {isRu ? 'Выберите точку на карте Кипра' : 'Pick a location on Cyprus map'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 bg-white border-2 border-black hover:bg-black hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative flex-1 min-h-[340px] sm:min-h-[420px] bg-gray-100">
          {!mapsReady ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
              <AlertTriangle className="w-10 h-10 text-red-600 mb-3" />
              <p className="font-black text-base mb-2">
                {isRu ? 'Google Maps API не подключен' : 'Google Maps API is not configured'}
              </p>
              <p className="text-sm text-gray-700 max-w-md">
                {mapsError === 'MISSING_API_KEY'
                  ? isRu
                    ? 'Укажите VITE_GOOGLE_MAPS_API_KEY в .env или вставьте ключ в тестовой панели сверху страницы.'
                    : 'Set VITE_GOOGLE_MAPS_API_KEY in .env or paste a key in the test panel at the top of the page.'
                  : mapsError || 'Loading...'}
              </p>
            </div>
          ) : (
            <div ref={mapContainerRef} className="w-full h-full min-h-[340px] sm:min-h-[420px]" />
          )}

          {mapsReady && (
            <div className="absolute top-3 left-3 bg-white/95 border-2 border-black px-2.5 py-1.5 text-[11px] font-bold shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] pointer-events-none">
              <span className="inline-block w-2.5 h-2.5 bg-green-500/40 border border-green-700 mr-1.5 align-middle" />
              {isRu
                ? 'Зелёная зона — доступная территория (Республика Кипр)'
                : 'Green zone — Service area (Republic of Cyprus)'}
            </div>
          )}
        </div>

        <div className="p-4 border-t-4 border-black bg-white space-y-3">
          {!inArea && (
            <div className="p-3 bg-red-100 border-2 border-red-600 text-red-800 text-xs sm:text-sm font-bold flex items-start gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0 text-red-600" />
              <span>
                {isRu
                  ? 'Выбранная точка находится за пределами зоны обслуживания (Северный Кипр или море). Пожалуйста, выберите точку на территории Республики Кипр.'
                  : 'Selected point is outside our service area (Northern Cyprus or sea). Please pick a point inside the Republic of Cyprus.'}
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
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

            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 border-2 border-black bg-white hover:bg-gray-100 font-black text-xs uppercase"
              >
                {isRu ? 'Отмена' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={!inArea || isResolvingAddress || !mapsReady}
                onClick={handleConfirm}
                className="brutal-btn px-5 py-2.5 text-xs uppercase flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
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
