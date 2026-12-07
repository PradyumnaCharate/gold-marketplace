export interface Theme {
  primary?: string;
  primaryForeground?: string;
  secondary?: string;
  accent?: string;
  background?: string;
  foreground?: string;
  muted?: string;
  border?: string;
  destructive?: string;
  sidebar?: string;
  sidebarForeground?: string;
  radius?: string;
  [k: string]: string | null | undefined;
}

export interface Entitlements {
  wishlist?: boolean;
  reviews?: boolean;
  customerAccounts?: boolean;
  googleLogin?: boolean;
  guestCheckout?: boolean;
  inventoryMode?: string;
  variants?: boolean;
  subcategories?: boolean;
  multiImage?: boolean;
  productQuestions?: boolean;
  tryOn?: boolean;
  cast?: boolean;
  homeTry?: boolean;
  contentPages?: boolean;
  [k: string]: unknown;
}

export interface Shop {
  name: string;
  slug: string;
  logoUrl: string | null;
  theme: Theme;
  currency: string;
  currencySymbol?: string;
  locale?: string;
  timezone?: string;
  taxInclusive?: boolean;
  enabledCurrencies?: string[];
  entitlements: Entitlements;
  googleClientId?: string | null;
  deliveryAreas: { country: string | null; cities: string[] }[];
}

export interface Rate {
  key: string;
  label: string;
  unit: string;
  value: number;
  updatedAt: string;
  stale: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  imageUrl: string | null;
  position?: number;
  path?: string;
  productCount?: number;
  updatedAt?: string;
  /** subcategories (the backend nests them only when the shop has the subcategories entitlement and a category has children) */
  children?: Category[];
}

export interface ProductCard {
  id: string;
  title: string;
  slug: string;
  imageUrl: string | null;
  currency: string;
  fromPriceMinor: number | null;
  compareAtFromMinor: number | null;
  inStock: boolean;
  hasVariants: boolean;
  isDynamic: boolean;
  customFields?: Record<string, unknown>;
  ratingAvg: number | null;
  ratingCount: number | null;
  /** grams of the first sellable variant, null when none */
  weightGrams?: number | null;
  /** second media image (hover image on desktop) or null */
  secondImageUrl?: string | null;
  tags?: string[];
  updatedAt?: string;
  primaryCategory?: { name: string; slug: string } | null;
  /** only when the shop has the tryOn entitlement and the product is enabled */
  tryOn?: TryOnFlag;
}

export type BodyPart = "ear" | "neck" | "hand";
export interface TryOnFlag {
  enabled: boolean;
  bodyPart: BodyPart;
}

export interface BreakdownLine {
  key: string;
  label: string;
  kind: string;
  amountMinor: number;
}

export interface ProductImage {
  url: string;
  alt?: string;
}

export interface Variant {
  id?: string;
  variantId?: string;
  title?: string;
  optionValues?: Record<string, string> | string[];
  price?: number | null;
  compareAtPrice?: number | null;
  inStock?: boolean;
  sku?: string | null;
  weightGrams?: number | null;
  imageUrl?: string | null;
  priceBreakdown?: BreakdownLine[] | null;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  description: string;
  descriptionHtml: string;
  vendor?: string;
  productType?: string;
  tags: string[];
  seo: { title?: string; description?: string };
  category: { id: string; name: string; slug: string; path?: string } | null;
  currency: string;
  requiresShipping?: boolean;
  hasVariants: boolean;
  customFields: Record<string, unknown>;
  imageUrl: string | null;
  images: ProductImage[];
  ratingAvg: number | null;
  ratingCount: number | null;
  pairsWith: ProductCard[];
  inStock: boolean;
  variantId?: string | null;
  price: number | null;
  compareAtPrice: number | null;
  sku: string | null;
  weightGrams: number | null;
  fromPriceMinor: number | null;
  isDynamic: boolean;
  priceBreakdown: BreakdownLine[] | null;
  variants?: Variant[];
  updatedAt?: string;
  tryOn?: TryOnFlag;
}

export interface CartLine {
  variantId: string;
  productId: string;
  quantity: number;
  title: string;
  variantTitle: string | null;
  sku: string | null;
  imageUrl: string | null;
  available: boolean;
  unitAmountMinor: number;
  compareAtAmountMinor: number | null;
  priceBreakdown: BreakdownLine[] | null;
  lineSubtotalMinor: number;
  lineTotalMinor: number;
  options?: unknown[];
  availableQuantity?: number;
}

export interface Cart {
  id: string | null;
  itemCount: number;
  currency: string;
  lines: CartLine[];
  subtotalMinor: number;
  discountMinor: number;
  shippingMinor: number;
  taxMinor: number;
  grandTotalMinor: number;
  warnings: string[];
  discount?: { id?: string; title?: string; code?: string | null; kind?: string; value?: number } | null;
  couponError?: { code?: string; message?: string } | null;
  shipping?: {
    required: boolean;
    quotes: { methodId: string; name: string; amountMinor: number; minDeliveryDays?: number; maxDeliveryDays?: number }[] | null;
    selectedMethodId?: string | null;
    error: { code?: string; message?: string } | string | null;
  };
}

export interface ListMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface Customer {
  id: string;
  email: string;
  name: string;
  phone?: string;
  emailVerified: boolean;
  acceptsMarketing: boolean;
  hasPassword: boolean;
  isGuest: boolean;
}

export interface Address {
  id: string;
  name?: string;
  phone?: string;
  line1: string;
  line2?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country: string;
  isDefaultShipping?: boolean;
}

export interface OrderItem {
  productId: string;
  variantId: string;
  title: string;
  variantTitle: string | null;
  sku: string | null;
  imageUrl: string | null;
  quantity: number;
  unitAmountMinor: number;
  discountAmountMinor: number;
  taxAmountMinor: number;
  lineTotalMinor: number;
  priceBreakdown: BreakdownLine[] | null;
}

export interface OrderTotals {
  subtotalMinor: number;
  discountMinor: number;
  shippingMinor: number;
  taxMinor: number;
  tipMinor?: number;
  grandTotalMinor: number;
}

export interface OrderView {
  id: string;
  number: number | string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus?: string;
  paymentMethod: string;
  currency: string;
  email: string;
  items: OrderItem[];
  shippingAddress?: Address & { name?: string };
  shippingMethodName: string | null;
  totals: OrderTotals;
  discount: { code?: string; title?: string } | null;
  note?: string;
  placedAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  fulfillments: { trackingNumber?: string | null; carrier?: string | null; createdAt?: string }[];
}

export interface OrderSummaryRow {
  id: string;
  number: number | string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus?: string;
  currency: string;
  totals: OrderTotals;
  itemCount: number;
  placedAt: string;
}

export interface WishlistItem {
  variantId: string;
  productId: string;
  available: boolean;
  title?: string;
  slug?: string;
  variantTitle?: string | null;
  imageUrl?: string | null;
  priceMinor?: number;
  inStock?: boolean;
}

/** Row of GET /pages (no content). */
export interface PageSummary {
  id: string;
  title: string;
  path: string;
  excerpt: string;
  showInHeader: boolean;
  showInFooter: boolean;
  menuLabel: string;
  menuOrder: number;
  updatedAt: string;
  noindex: boolean;
  sitemap: { include: boolean; priority: number; changefreq: string };
}

export interface PageImage {
  url: string;
  alt?: string;
  width?: number;
  height?: number;
}

export interface PageSeo {
  title: string;
  description: string;
  keywords: string[];
  canonical: string | null;
  robots: string;
  noindex: boolean;
  language: string;
  breadcrumbLabel: string;
  og: { title: string; description: string; type: string; url: string | null; siteName: string | null; image: PageImage | null };
  twitter: { card: string; title: string; description: string; image: PageImage | null };
  jsonLd: Record<string, unknown>[];
}

export interface PageDoc {
  id: string;
  title: string;
  path: string;
  excerpt: string;
  template: string;
  author: string;
  language: string;
  contentHtml: string;
  featuredImage: PageImage | null;
  publishedAt: string | null;
  updatedAt: string;
  breadcrumbs: { name: string; path: string }[];
  seo: PageSeo;
}

export type PageResolution = { page: PageDoc } | { redirect: { to: string; status: number } };

export type TryOnStatus = "queued" | "running" | "done" | "failed" | "cancelled";
export interface TryOnQuota {
  remaining: number;
  limit: number;
  resetsAt: string;
}
export interface TryOnJobView {
  jobId: string;
  status: TryOnStatus;
  reason: string | null;
  bodyPart: BodyPart;
  /** a same-origin URL (our proxy), never a backend URL */
  resultUrl: string | null;
  remaining?: number;
}
export interface SavedPreview {
  id: string;
  productId: string;
  product: { id: string; title: string; slug: string; imageUrl: string | null } | null;
  bodyPart: BodyPart;
  createdAt: string;
  imageUrl: string;
  thumbnailUrl: string;
}

export interface HomeTryConfig {
  maxItems: number;
  serviceCities: string[];
  instructions: string;
  cancellationCutoffHours?: number;
  requireLogin: boolean;
}
export interface HomeTrySlotDay {
  date: string;
  windows: { start: string; end: string; capacity: number; remaining: number }[];
}
export interface HomeTryBooking {
  id: string;
  number?: number | string;
  status: string;
  slot?: { date: string; start: string; end?: string };
  items?: { variantId: string; productId?: string; title: string; variantTitle?: string | null; imageUrl?: string | null; weightGrams?: number; karat?: string | null; outcome?: string }[];
  address?: { name?: string; phone?: string; line1?: string; line2?: string; city?: string; postalCode?: string; landmark?: string };
  contact?: { name?: string; phone?: string; email?: string };
  notes?: string;
  cancelReason?: string;
  timeline?: { at: string; action: string; to?: string }[];
  cancellableUntil?: string;
  canCancel?: boolean;
  createdAt?: string;
  itemCount?: number;
  thumbnails?: (string | null)[];
  city?: string;
}
