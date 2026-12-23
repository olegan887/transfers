import React from 'react';
import BookingWidget from './BookingWidget';

export default function MapTestPage() {
  return (
    <main className="pt-28 pb-20 px-4 sm:px-6 bg-gray-100 min-h-screen">
      <div className="max-w-5xl mx-auto">
        <BookingWidget />
      </div>
    </main>
  );
}
