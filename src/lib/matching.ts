import type { Category, MarketplaceKind, MatchResult, ProviderProfile } from '../types/marketplace.ts';

export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface InferredRequestIntent {
  categoryId: string;
  categoryName: string;
  requestType: MarketplaceKind;
  matchedKeywords: string[];
  confidence: 'high' | 'medium' | 'general';
}

export function inferRequestIntent(
  text: string,
  categories: Category[]
): InferredRequestIntent {
  const normalized = text.toLowerCase();
  let bestCategory: Category | null = null;
  let bestKeywords: string[] = [];

  for (const cat of categories) {
    if (!cat.isActive) continue;
    const hits = cat.keywords.filter((kw) => normalized.includes(kw.toLowerCase()));
    if (hits.length > bestKeywords.length) {
      bestKeywords = hits;
      bestCategory = cat;
    }
  }

  // Fallback heuristics for errands vs services vs products
  const errandSignals = ['deliver', 'pickup', 'pick up', 'errand', 'courier', 'dispatch', 'grocery', 'groceries', 'market'];
  const serviceSignals = ['fix', 'repair', 'install', 'clean', 'plumb', 'electric', 'paint', 'mechanic', 'ac ', 'generator'];

  const hasErrand = errandSignals.some((s) => normalized.includes(s));
  const hasService = serviceSignals.some((s) => normalized.includes(s));

  if (bestCategory) {
    return {
      categoryId: bestCategory.id,
      categoryName: bestCategory.name,
      requestType: bestCategory.kind,
      matchedKeywords: bestKeywords,
      confidence: bestKeywords.length >= 2 ? 'high' : 'medium',
    };
  }

  const fallback =
    categories.find((c) => c.id === 'custom-requests') ||
    categories[0] || {
      id: 'custom-requests',
      name: 'Custom Requests',
      kind: 'custom' as MarketplaceKind,
      commissionRatePct: 10,
      keywords: [],
      isActive: true,
    };

  return {
    categoryId: fallback.id,
    categoryName: fallback.name,
    requestType: hasErrand ? 'errand' : hasService ? 'service' : fallback.kind,
    matchedKeywords: [],
    confidence: 'general',
  };
}

export interface MatchInput {
  categoryId: string;
  requestType: MarketplaceKind;
  lat: number;
  lng: number;
  includeUnavailable?: boolean;
}

export function rankProvidersForRequest(
  input: MatchInput,
  providers: ProviderProfile[]
): MatchResult[] {
  const results: MatchResult[] = [];

  for (const provider of providers) {
    if (provider.verificationStatus === 'SUSPENDED' || provider.verificationStatus === 'REJECTED') {
      continue;
    }
    if (!input.includeUnavailable && !provider.isAvailable) {
      continue;
    }

    const distanceKm = calculateDistanceKm(input.lat, input.lng, provider.lat, provider.lng);
    const isWithinRadius = distanceKm <= provider.radiusKm;
    if (!isWithinRadius) {
      continue;
    }

    const reasons: string[] = [];
    let score = 0;

    // 1. Category capability match (up to 35 pts)
    if (provider.categoryIds.includes(input.categoryId)) {
      score += 35;
      reasons.push('Matches requested category');
    } else if (provider.serviceTypes.includes(input.requestType)) {
      score += 18;
      reasons.push(`Handles ${input.requestType} requests`);
    }

    // 2. Geographic proximity within coverage radius (up to 30 pts)
    const proximityRatio = Math.max(0, 1 - distanceKm / Math.max(provider.radiusKm, 1));
    const proximityPts = Math.round(proximityRatio * 30);
    score += proximityPts;
    reasons.push(`${distanceKm} km away (within ${provider.radiusKm} km radius)`);

    // 3. Verification trust tier (up to 15 pts)
    if (provider.verificationStatus === 'VERIFIED') {
      score += 15;
      reasons.push('Verified provider');
    } else if (provider.verificationStatus === 'PENDING') {
      score += 5;
    }

    // 4. Quality & track record (up to 15 pts)
    const ratingPts = Math.round((Math.min(provider.ratingAvg, 5) / 5) * 10);
    const volumePts = Math.min(5, Math.floor(provider.completedOrders / 5));
    score += ratingPts + volumePts;
    if (provider.ratingAvg >= 4.5) {
      reasons.push(`${provider.ratingAvg.toFixed(1)}★ top rating`);
    }

    // 5. Availability & type alignment (up to 5 pts)
    if (provider.isAvailable && provider.serviceTypes.includes(input.requestType)) {
      score += 5;
      reasons.push('Available now');
    }

    // Exclude completely unrelated unverified providers with weak fit
    if (score < 20) continue;

    results.push({
      provider,
      distanceKm,
      matchScore: Math.min(100, score),
      isWithinRadius,
      reasons,
    });
  }

  return results.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return b.provider.ratingAvg - a.provider.ratingAvg;
  });
}
