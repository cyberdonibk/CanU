import { useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { ShieldCheck, Star } from 'lucide-react';
import type { MatchResult } from '../../types/marketplace.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

function ProviderMarker({ match }: { match: MatchResult }) {
  const [open, setOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRef();
  const p = match.provider;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: p.lat, lng: p.lng }}
        onClick={() => setOpen(true)}
        title={p.businessName || p.displayName}
      >
        <Pin background="#059669" borderColor="#064E3B" glyphColor="#FFFFFF" />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} maxWidth={240} onCloseClick={() => setOpen(false)}>
          <div className="p-1 text-slate-900">
            <div className="font-semibold text-sm flex items-center gap-1">
              <span>{p.businessName || p.displayName}</span>
              {p.verificationStatus === 'VERIFIED' && (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              )}
            </div>
            <div className="text-xs text-slate-600 mt-0.5">{p.areaName}</div>
            <div className="text-xs text-slate-700 mt-1 flex items-center gap-2 font-mono tabular-nums">
              <span>{match.distanceKm} km away</span>
              <span>·</span>
              <span className="inline-flex items-center gap-0.5">
                <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                {p.ratingAvg.toFixed(1)}
              </span>
              <span>·</span>
              <span>{match.matchScore}% fit</span>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function ProviderMatchesMap({
  center,
  centerLabel,
  matches,
}: {
  center: { lat: number; lng: number };
  centerLabel: string;
  matches: MatchResult[];
}) {
  const [quotaHit, setQuotaHit] = useState(false);

  useEffect(() => {
    const onQuota = () => setQuotaHit(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  if (!MAPS_API_KEY || quotaHit) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        {matches.length} matched provider{matches.length === 1 ? '' : 's'} near {centerLabel} (map preview unavailable while quota fallback is active).
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']}>
      <div className="w-full h-64 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          center={center}
          defaultZoom={12}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        >
          <AdvancedMarker position={center} title={`Request: ${centerLabel}`}>
            <Pin background="#0F172A" borderColor="#020617" glyphColor="#FFFFFF" />
          </AdvancedMarker>
          {matches.map((m) => (
            <ProviderMarker key={m.provider.uid} match={m} />
          ))}
        </GoogleMap>
      </div>
    </APIProvider>
  );
}
