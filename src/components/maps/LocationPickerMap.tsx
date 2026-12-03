import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  type MapMouseEvent,
  Pin,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, MapPin, Search } from 'lucide-react';
import { ABUJA_PRESET_HUBS } from '../../data/seedCatalog.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

export interface PickedLocation {
  areaName: string;
  lat: number;
  lng: number;
}

interface Props {
  value: PickedLocation;
  onChange: (loc: PickedLocation) => void;
  heightClass?: string;
}

function PlacesSearchInput({
  onPlacePicked,
}: {
  onPlacePicked: (loc: PickedLocation) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current!,
        includedRegionCodes: ['ng'],
      })
        .then((res) => {
          if (!cancelled) {
            setSuggestions(res.suggestions || []);
            setSearching(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSuggestions([]);
            setSearching(false);
          }
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query]);

  const handleSelect = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const lat = place.location?.lat();
        const lng = place.location?.lng();
        if (typeof lat === 'number' && typeof lng === 'number') {
          onPlacePicked({
            areaName:
              (place.formattedAddress || place.displayName || suggestion.placePrediction.text.text).slice(
                0,
                120
              ),
            lat,
            lng,
          });
        }
        setQuery('');
        setSuggestions([]);
        sessionTokenRef.current = null;
      } catch {
        setSuggestions([]);
      }
    },
    [onPlacePicked]
  );

  return (
    <div className="relative">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search street, estate, or landmark (Places API)"
          className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
        />
      </div>
      {searching && (
        <div className="text-xs text-slate-500 mt-1">Searching places…</div>
      )}
      {suggestions.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100 max-h-52 overflow-y-auto">
          {suggestions.map((s, idx) => (
            <li key={s.placePrediction?.placeId || idx}>
              <button
                type="button"
                onClick={() => void handleSelect(s)}
                className="w-full text-left px-3 py-2.5 text-sm text-slate-800 hover:bg-emerald-50 flex items-start gap-2 cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{s.placePrediction?.text.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LocationPickerMap({
  value,
  onChange,
  heightClass = 'h-60',
}: Props) {
  const [quotaHit, setQuotaHit] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const onQuota = () => setQuotaHit(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({
          areaName: value.areaName || 'Current GPS Location',
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleMapClick = (e: MapMouseEvent) => {
    const latLng = e.detail.latLng;
    if (!latLng) return;
    onChange({
      areaName: value.areaName || `Pinned (${latLng.lat.toFixed(4)}, ${latLng.lng.toFixed(4)})`,
      lat: Number(latLng.lat.toFixed(5)),
      lng: Number(latLng.lng.toFixed(5)),
    });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {ABUJA_PRESET_HUBS.map((hub) => {
          const active = value.areaName === hub.name;
          return (
            <button
              key={hub.name}
              type="button"
              onClick={() => onChange({ areaName: hub.name, lat: hub.lat, lng: hub.lng })}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                active
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              {hub.name.replace(', Abuja', '')}
            </button>
          );
        })}
        <button
          type="button"
          onClick={handleUseGps}
          disabled={locating}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5 text-emerald-600" />
          {locating ? 'Locating…' : 'Use GPS'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Service Area / Landmark Name
          </label>
          <input
            type="text"
            value={value.areaName}
            onChange={(e) => onChange({ ...value, areaName: e.target.value })}
            placeholder="e.g. Wuse II, Aminu Kano Crescent"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-600 mb-1">Lat</label>
            <input
              type="number"
              step="0.0001"
              value={value.lat}
              onChange={(e) => onChange({ ...value, lat: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-600 mb-1">Lng</label>
            <input
              type="number"
              step="0.0001"
              value={value.lng}
              onChange={(e) => onChange({ ...value, lng: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
        </div>
      </div>

      {MAPS_API_KEY && !quotaHit ? (
        <APIProvider apiKey={MAPS_API_KEY} libraries={['places', 'marker']}>
          <div className="space-y-2">
            <PlacesSearchInput onPlacePicked={onChange} />
            <div className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}>
              <GoogleMap
                mapId="DEMO_MAP_ID"
                center={{ lat: value.lat, lng: value.lng }}
                defaultZoom={13}
                gestureHandling="greedy"
                onClick={handleMapClick}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              >
                <AdvancedMarker position={{ lat: value.lat, lng: value.lng }} title={value.areaName}>
                  <Pin background="#059669" borderColor="#064E3B" glyphColor="#FFFFFF" />
                </AdvancedMarker>
              </GoogleMap>
            </div>
            <p className="text-[11px] text-slate-500">
              Tap anywhere on the map or search an address to pin your exact request or service hub location.
            </p>
          </div>
        </APIProvider>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
          Interactive map tiles are currently in fallback mode. Use the district quick-picks, GPS button, or coordinates above.
        </div>
      )}
    </div>
  );
}
