import { useEffect, useState } from 'react';
import { Loader2, Paperclip, Sparkles, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { createCustomerRequest } from '../../lib/firestoreService.ts';
import { inferRequestIntent } from '../../lib/matching.ts';
import type { Category, MarketplaceKind } from '../../types/marketplace.ts';
import { LocationPickerMap, type PickedLocation } from '../maps/LocationPickerMap.tsx';

interface Props {
  categories: Category[];
  initialPrompt?: string;
  initialCategoryId?: string;
  onClose: () => void;
  onCreated: (requestId: string) => void;
}

export function RequestWizardModal({
  categories,
  initialPrompt = '',
  initialCategoryId,
  onClose,
  onCreated,
}: Props) {
  const { user, userPublic, userPrivate } = useAuth();
  const [title, setTitle] = useState(initialPrompt);
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState(initialCategoryId || categories[0]?.id || 'custom-requests');
  const [requestType, setRequestType] = useState<MarketplaceKind>('service');
  const [budgetMin, setBudgetMin] = useState(5000);
  const [budgetMax, setBudgetMax] = useState(25000);
  const [deadline, setDeadline] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [location, setLocation] = useState<PickedLocation>({
    areaName: userPrivate?.savedAreaName || 'Wuse II, Abuja',
    lat: userPrivate?.lat ?? 9.0765,
    lng: userPrivate?.lng ?? 7.4756,
  });
  const [attachments, setAttachments] = useState<string[]>([]);
  const [inferredLabel, setInferredLabel] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialCategoryId) return;
    const text = `${title} ${description}`.trim();
    if (text.length < 4) {
      setInferredLabel(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/v1/matching/infer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, categories }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            categoryId: string;
            categoryName: string;
            requestType: MarketplaceKind;
          };
          setCategoryId(data.categoryId);
          setRequestType(data.requestType);
          setInferredLabel(`Matched to ${data.categoryName} (${data.requestType})`);
          return;
        }
      } catch {
        // Fallback to local matching engine
      }
      const local = inferRequestIntent(text, categories);
      setCategoryId(local.categoryId);
      setRequestType(local.requestType);
      setInferredLabel(`Matched to ${local.categoryName} (${local.requestType})`);
    }, 300);

    return () => window.clearTimeout(timer);
  }, [title, description, categories, initialCategoryId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !userPublic) return;
    if (title.trim().length < 3 || description.trim().length < 5) {
      setError('Please provide a clear title and brief description of what you need.');
      return;
    }
    if (budgetMax < budgetMin) {
      setError('Maximum budget must be at least your minimum budget.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const id = await createCustomerRequest(user.uid, userPublic.displayName, {
        title,
        description,
        categoryId,
        requestType,
        budgetMinNgn: budgetMin,
        budgetMaxNgn: budgetMax,
        deadlineIso: new Date(deadline).toISOString(),
        areaName: location.areaName,
        lat: location.lat,
        lng: location.lng,
        attachmentNames: attachments,
      });
      if (id) onCreated(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to post request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full sm:max-w-2xl bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-bold text-slate-900 text-base">Ask CanYou</h3>
            <p className="text-xs text-slate-500">
              Describe what you need — nearby verified providers will send tailored offers.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              What do you need done or delivered?
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Fix leaking kitchen sink or source 65W USB-C charger today"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
            {inferredLabel && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{inferredLabel}</span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Details, specifications & access notes
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share brand/size, urgency, or exact instructions so providers can quote accurately."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Fulfillment Type</label>
              <select
                value={requestType}
                onChange={(e) => setRequestType(e.target.value as MarketplaceKind)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600"
              >
                <option value="service">On-site / Technical Service</option>
                <option value="product">Product Sourcing / Purchase</option>
                <option value="errand">Errand / Express Pickup</option>
                <option value="custom">Custom Request</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Min Budget (₦ NGN)
              </label>
              <input
                type="number"
                min={0}
                step={500}
                value={budgetMin}
                onChange={(e) => setBudgetMin(Number(e.target.value) || 0)}
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Max Budget (₦ NGN)
              </label>
              <input
                type="number"
                min={500}
                step={500}
                value={budgetMax}
                onChange={(e) => setBudgetMax(Number(e.target.value) || 0)}
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Needed By</label>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reference Specs / Photo Filenames (Optional)
            </label>
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer">
              <Paperclip className="w-3.5 h-3.5" />
              <span>Attach photo or document names</span>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const names = Array.from(e.target.files || []).map((f) => f.name.slice(0, 80));
                  setAttachments(names.slice(0, 5));
                }}
              />
            </label>
            {attachments.length > 0 && (
              <div className="mt-1.5 text-xs text-slate-500">
                Attached: {attachments.join(' · ')}
              </div>
            )}
          </div>

          <div className="pt-1">
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Service / Delivery Location
            </div>
            <LocationPickerMap value={location} onChange={setLocation} heightClass="h-52" />
          </div>

          {error && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Publishing…' : 'Broadcast Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
