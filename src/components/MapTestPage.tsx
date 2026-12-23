import React, { useState, useEffect } from 'react';
import { loadGoogleMapsApi } from '../lib/googleMaps';
import MapBookingWidget from './MapBookingWidget';

export default function MapTestPage() {
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);

  useEffect(() => {
    loadGoogleMapsApi()
      .then(() => {
        setMapsReady(true);
        setMapsError(null);
      })
      .catch((err: Error) => {
        setMapsReady(false);
        setMapsError(err.message);
      });
  }, []);

  return (
    <main className="pt-28 pb-20 px-4 sm:px-6 bg-gray-100 min-h-screen">
      <div className="max-w-5xl mx-auto">
        <MapBookingWidget mapsReady={mapsReady} mapsError={mapsError} />
      </div>
    </main>
  );
}
