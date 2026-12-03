import type { Category, SystemSettings } from '../types/marketplace.ts';

export const CATEGORY_IMAGES: Record<string, string> = {
  'electronics-gadgets': '/src/assets/images/cat_electronics_gadgets_1796218467301.jpg',
  'home-repairs': '/src/assets/images/cat_home_repairs_1796218466842.jpg',
  'errands-delivery': '/src/assets/images/cat_errands_delivery_1796218468680.jpg',
  'groceries-market': '/src/assets/images/cat_errands_delivery_1796218468680.jpg',
  'custom-requests': '/src/assets/images/canyou_hero_marketplace_1796218465983.jpg',
};

export const HERO_BANNER_IMAGE = '/src/assets/images/canyou_hero_marketplace_1796218465983.jpg';

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'electronics-gadgets',
    name: 'Electronics & Gadgets',
    kind: 'product',
    commissionRatePct: 8,
    keywords: [
      'laptop',
      'phone',
      'iphone',
      'macbook',
      'charger',
      'adapter',
      'screen',
      'battery',
      'headphones',
      'printer',
      'router',
      'cable',
      'electronics',
    ],
    isActive: true,
  },
  {
    id: 'home-repairs',
    name: 'Home Repairs & Technicians',
    kind: 'service',
    commissionRatePct: 12,
    keywords: [
      'plumber',
      'plumbing',
      'electrician',
      'wiring',
      'ac',
      'air conditioner',
      'generator',
      'carpenter',
      'paint',
      'leak',
      'pipe',
      'repair',
      'fix',
      'install',
    ],
    isActive: true,
  },
  {
    id: 'errands-delivery',
    name: 'Errands & Express Delivery',
    kind: 'errand',
    commissionRatePct: 10,
    keywords: [
      'deliver',
      'delivery',
      'pickup',
      'pick up',
      'courier',
      'dispatch',
      'errand',
      'package',
      'parcel',
      'document',
      'drop off',
    ],
    isActive: true,
  },
  {
    id: 'groceries-market',
    name: 'Market Runs & Groceries',
    kind: 'errand',
    commissionRatePct: 10,
    keywords: [
      'grocery',
      'groceries',
      'market',
      'food',
      'produce',
      'supermarket',
      'shopping',
      'ingredients',
      'water',
      'gas cylinder',
    ],
    isActive: true,
  },
  {
    id: 'custom-requests',
    name: 'Custom & Special Requests',
    kind: 'custom',
    commissionRatePct: 10,
    keywords: ['custom', 'bespoke', 'tailor', 'source', 'find', 'event', 'cleaning', 'tutor'],
    isActive: true,
  },
];

export const DEFAULT_SYSTEM_SETTINGS: Omit<SystemSettings, 'updatedAt'> = {
  defaultCommissionPct: 10,
  maintenanceMode: false,
  announcementBanner: '',
  matchingRadiusDefaultKm: 15,
};

export interface PresetHub {
  name: string;
  lat: number;
  lng: number;
}

export const ABUJA_PRESET_HUBS: PresetHub[] = [
  { name: 'Wuse II, Abuja', lat: 9.0765, lng: 7.4756 },
  { name: 'Maitama, Abuja', lat: 9.0882, lng: 7.4934 },
  { name: 'Garki Area 11, Abuja', lat: 9.0355, lng: 7.4951 },
  { name: 'Utako District, Abuja', lat: 9.0695, lng: 7.4417 },
  { name: 'Jabi Lake, Abuja', lat: 9.0642, lng: 7.4227 },
  { name: 'Gwarinpa Estate, Abuja', lat: 9.1088, lng: 7.4046 },
];

export const SAMPLE_ADMIN_LISTINGS = [
  {
    title: '65W USB-C Original Laptop Fast Charger (Same-Day Abuja Dispatch)',
    description:
      'Brand-new 65W USB-C PD charger compatible with MacBook, Dell XPS, HP Spectre, and ThinkPad. Includes 6-month warranty and rapid dispatch within Abuja.',
    categoryId: 'electronics-gadgets',
    listingType: 'product' as const,
    priceNgn: 28500,
    unitLabel: 'per unit',
    imageUrl: CATEGORY_IMAGES['electronics-gadgets'],
  },
  {
    title: 'Split AC Deep Servicing, Gas Top-Up & Leak Check',
    description:
      'Complete indoor coil wash, outdoor condenser flush, pressure check, and cooling efficiency test performed by a vetted HVAC technician.',
    categoryId: 'home-repairs',
    listingType: 'service' as const,
    priceNgn: 18000,
    unitLabel: 'per AC unit',
    imageUrl: CATEGORY_IMAGES['home-repairs'],
  },
  {
    title: 'Same-Day Document & Parcel Express Runner (Wuse / Maitama / Garki)',
    description:
      'Dedicated rider for urgent parcel pickups, signed office documents, and pharmacy or supermarket collections with live status updates.',
    categoryId: 'errands-delivery',
    listingType: 'service' as const,
    priceNgn: 4500,
    unitLabel: 'per trip',
    imageUrl: CATEGORY_IMAGES['errands-delivery'],
  },
];
