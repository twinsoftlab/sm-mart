import React from 'react';
import {
  ArrowRight,
  BrainCircuit,
  Clock,
  MapPin,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldCheck,
  Star,
  Truck,
} from 'lucide-react';
import { buildWhatsAppUrl, formatPkr } from '../lib/commerce';
import { GENERATED_IMAGES, STORE_GALLERY_IMAGES } from '../lib/seedData';
import { useSmMartStore } from '../lib/storeSync';
import { SM_MART_INFO } from '../lib/types';
import { CategoryIcon, ProductVisual } from './CategoryArt';
import { OrderTrackerSection } from './OrderTrackerSection';
import { ProductCard } from './ProductCard';
import { PromoEventModal } from './PromoEventModal';

interface HomepageProps {
  onNavigate: (path: string) => void;
}

const TAB_LABELS: Record<
  'best_sellers' | 'featured' | 'daily_deals' | 'special_offers' | 'new_arrivals',
  string
> = {
  best_sellers: 'Best Sellers',
  featured: 'Featured Essentials',
  daily_deals: 'Daily Deals',
  special_offers: 'Special Offers',
  new_arrivals: 'New Arrivals',
};

export function Homepage({ onNavigate }: HomepageProps) {
  const {
    banners,
    categories,
    products,
    reviews,
    settings,
    zones,
    selectedAreaId,
  } = useSmMartStore();

  const [collectionTab, setCollectionTab] = React.useState<
    'best_sellers' | 'featured' | 'daily_deals' | 'special_offers' | 'new_arrivals'
  >('best_sellers');
  const [selectedAisleId, setSelectedAisleId] = React.useState<string>('all');
  const [showAllCategories, setShowAllCategories] = React.useState(false);

  // Smart Rashan Planner (High-Thinking Gemini 4 Carbon)
  const [plannerQuery, setPlannerQuery] = React.useState('');
  const [plannerLoading, setPlannerLoading] = React.useState(false);
  const [plannerAnswer, setPlannerAnswer] = React.useState<string | null>(null);
  const [plannerError, setPlannerError] = React.useState<string | null>(null);

  // Newsletter state
  const [newsletterEmail, setNewsletterEmail] = React.useState('');
  const [newsletterDone, setNewsletterDone] = React.useState(false);
  const [newsletterError, setNewsletterError] = React.useState<string | null>(null);

  const activeBanner = banners.find((b) => b.isActive) || banners[0];
  const activeCategories = categories
    .filter((c) => c.isActive)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const visibleCategories = showAllCategories
    ? activeCategories
    : activeCategories.slice(0, 6);
  const activeProducts = products.filter((p) => p.isActive);
  const selectedZone = zones.find((z) => z.id === selectedAreaId) || zones[0];

  const categoryMap = new Map(activeCategories.map((c) => [c.id, c]));

  const displayedProducts = React.useMemo(() => {
    let list = activeProducts;
    if (selectedAisleId !== 'all') {
      list = list.filter((p) => p.categoryId === selectedAisleId);
    } else {
      switch (collectionTab) {
        case 'best_sellers':
          list = list.filter((p) => p.isBestSeller);
          break;
        case 'daily_deals':
          list = list.filter((p) => p.isDailyDeal);
          break;
        case 'special_offers':
          list = list.filter((p) => p.isSpecialOffer);
          break;
        case 'new_arrivals':
          list = list.filter((p) => p.isNewArrival);
          break;
        default:
          list = list.filter((p) => p.isFeatured || p.isBestSeller);
      }
    }
    return list.slice(0, 6);
  }, [activeProducts, collectionTab, selectedAisleId]);

  const handlePlannerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plannerQuery.trim()) return;
    setPlannerLoading(true);
    setPlannerError(null);
    setPlannerAnswer(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'rashan_planner', query: plannerQuery }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPlannerError(data.error || 'Could not analyze grocery plan.');
      } else {
        setPlannerAnswer(data.answer);
      }
    } catch {
      setPlannerError('Network error while analyzing grocery plan.');
    } finally {
      setPlannerLoading(false);
    }
  };

  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewsletterError(null);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNewsletterError(data.error || 'Subscription failed.');
      } else {
        setNewsletterDone(true);
        setNewsletterEmail('');
      }
    } catch {
      setNewsletterError('Unable to subscribe right now.');
    }
  };

  return (
    <div className="space-y-10 sm:space-y-12 pb-14">
      {/* Temporary Closure Notice if Admin toggled closed */}
      {settings.temporarilyClosed && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 px-4 py-3 text-center text-sm text-amber-900 dark:text-amber-200">
          <strong>Store Temporarily Closed:</strong>{' '}
          {settings.closureReason ||
            'Orders are paused temporarily. Message us on WhatsApp (0334-8472472) for updates.'}
        </div>
      )}

      {/* 1. Hero Promotional Banner + 4-Column Trust & Operations Bar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch rounded-2xl bg-gradient-to-br from-[#EAF7FB] via-[#F5FBFD] to-[#EEF8E4] dark:from-zinc-900 dark:via-zinc-900 dark:to-[#0C262E] border border-cyan-200/70 dark:border-zinc-800 overflow-hidden">
          <div className="lg:col-span-6 p-7 sm:p-10 lg:px-12 lg:py-11 flex flex-col justify-center">
            <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-bold text-[#083344] dark:text-zinc-50 leading-[1.08] tracking-tight">
              {activeBanner?.title || 'Your Daily Essentials, Delivered in Your City'}
            </h1>
            <p className="mt-4 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-lg">
              {activeBanner?.subtitle ||
                'Shop complete household rashan, packaged essentials, fresh groceries, and household items from Quaid-e-Azam Road.'}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate(activeBanner?.ctaTarget || '/shop')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg sm-brand-gradient text-white text-sm font-semibold transition-all whitespace-nowrap shrink-0 shadow-xs"
              >
                <span>{activeBanner?.ctaLabel || 'Shop All Groceries'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <a
                href={buildWhatsAppUrl('order')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white/95 dark:bg-zinc-800 border border-[#0B7FA3]/30 dark:border-zinc-700 hover:border-[#0B7FA3] transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-5 h-5 text-[#0B7FA3] dark:text-[#44C4E8] shrink-0" />
                <span className="text-left leading-tight">
                  <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    WhatsApp Order Only
                  </span>
                  <span className="block text-xs font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {SM_MART_INFO.whatsappDisplay}
                  </span>
                </span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-6 flex items-center justify-center lg:justify-end p-5 sm:p-7">
            <div className="rounded-2xl bg-[#F7F3EA] dark:bg-zinc-950/60 p-2 sm:p-2.5 border border-cyan-200/60 dark:border-zinc-700/60 shadow-sm">
              <div className="w-[300px] sm:w-[374px] aspect-[11/10] overflow-hidden rounded-xl bg-[#F7F3EA]">
                <img
                  src={activeBanner?.imageUrl || GENERATED_IMAGES.hero}
                  alt="SM MART green shopping basket filled with groceries, snacks, cosmetics, and garments"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-right"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Clean Centered 4-Column Trust & Store Info Bar matching brand theme */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-b border-zinc-200/80 dark:border-zinc-800">
          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-lg bg-[#EDF8FC] dark:bg-zinc-900 border border-cyan-200/70 dark:border-zinc-800 flex items-center justify-center text-[#0B7FA3] dark:text-[#44C4E8] shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                Delivery: {selectedZone?.areaName || 'Haroonabad'}
              </p>
              <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                {settings.deliveryConfigured &&
                selectedZone?.rulesConfirmed &&
                selectedZone.chargePaisa !== null
                  ? `Fee ${formatPkr(selectedZone.chargePaisa)}${
                      selectedZone.freeDeliveryThresholdPaisa !== null
                        ? ` · Free above ${formatPkr(selectedZone.freeDeliveryThresholdPaisa)}`
                        : ''
                    }`
                  : 'Charges confirmed by Admin / WhatsApp'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-lg bg-[#F1F9E8] dark:bg-zinc-900 border border-lime-300/70 dark:border-zinc-800 flex items-center justify-center text-[#4D8B1E] dark:text-[#9FD35B] shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                100% Quality Assurance
              </p>
              <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                Fresh batch FEFO &amp; verified weights
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-lg bg-[#EDF8FC] dark:bg-zinc-900 border border-cyan-200/70 dark:border-zinc-800 flex items-center justify-center text-[#0B7FA3] dark:text-[#44C4E8] shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                Store Timings &amp; Slots
              </p>
              <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                {settings.hoursConfigured
                  ? 'Daily hours active at checkout'
                  : 'Admin-configurable schedule'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-lg bg-[#F1F9E8] dark:bg-zinc-900 border border-lime-300/70 dark:border-zinc-800 flex items-center justify-center text-[#4D8B1E] dark:text-[#9FD35B] shrink-0">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                COD &amp; WhatsApp Support
              </p>
              <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                Cash on Delivery · Bank transfer via WhatsApp
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Instant Guest Order Tracking (No Login Required) */}
      <OrderTrackerSection onNavigate={onNavigate} />

      {/* 3. Shop by Category (Clean 6-column row with toggle for all 11 store aisles) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-base sm:text-lg font-bold tracking-wide uppercase text-zinc-900 dark:text-zinc-100">
            SHOP BY CATEGORY
          </h2>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowAllCategories((v) => !v)}
              className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#0B7FA3] dark:hover:text-[#44C4E8] whitespace-nowrap shrink-0"
            >
              {showAllCategories
                ? 'Show Top 6'
                : `Show All ${activeCategories.length} Aisles`}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/categories')}
              className="text-xs font-bold uppercase tracking-wide text-[#0B7FA3] dark:text-[#44C4E8] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>VIEW ALL</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {visibleCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigate(`/category/${cat.slug}`)}
              className="group text-center rounded-xl bg-[#F3FAFC] dark:bg-zinc-900 border border-cyan-100 dark:border-zinc-800 p-2.5 hover:border-[#0B7FA3] transition-colors flex flex-col"
            >
              <div className="aspect-[4/3] w-full rounded-lg bg-white dark:bg-zinc-950 overflow-hidden">
                <ProductVisual
                  imageUrl={cat.imageUrl}
                  title={cat.name}
                  iconKey={cat.iconKey}
                  subtitle={`${cat.subcategories.length} aisles`}
                  className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <h3 className="mt-2.5 px-1 text-xs sm:text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                {cat.name}
              </h3>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Best Sellers & Store Highlights (6-column product row matching mockup) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base sm:text-lg font-bold tracking-wide uppercase text-zinc-900 dark:text-zinc-100">
              {selectedAisleId !== 'all'
                ? categoryMap.get(selectedAisleId)?.name || 'Aisle Selection'
                : TAB_LABELS[collectionTab].toUpperCase()}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className="lg:hidden text-xs font-bold uppercase tracking-wide text-[#0B7FA3] dark:text-[#44C4E8] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>VIEW ALL</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-x-auto max-w-full">
              {(
                [
                  'best_sellers',
                  'featured',
                  'daily_deals',
                  'special_offers',
                  'new_arrivals',
                ] as const
              ).map((tabId) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => {
                    setSelectedAisleId('all');
                    setCollectionTab(tabId);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selectedAisleId === 'all' && collectionTab === tabId
                      ? 'bg-white dark:bg-zinc-800 text-[#0B7FA3] dark:text-[#44C4E8] shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {TAB_LABELS[tabId]}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className="hidden lg:inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-[#0B7FA3] dark:text-[#44C4E8] hover:underline whitespace-nowrap shrink-0"
            >
              <span>VIEW ALL</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Aisle Quick Filter Strip */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-4">
          <button
            type="button"
            onClick={() => setSelectedAisleId('all')}
            className={`px-3 py-1 rounded-md text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
              selectedAisleId === 'all'
                ? 'sm-brand-gradient border-transparent text-white'
                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-[#0B7FA3]'
            }`}
          >
            All Highlights
          </button>
          {activeCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedAisleId(cat.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
                selectedAisleId === cat.id
                  ? 'sm-brand-gradient border-transparent text-white'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-[#0B7FA3]'
              }`}
            >
              <CategoryIcon iconKey={cat.iconKey} className="w-3.5 h-3.5" />
              <span>{cat.name}</span>
            </button>
          ))}
        </div>

        {displayedProducts.length === 0 ? (
          <div className="p-10 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              No active products found in this view yet.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className="mt-3 px-4 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold"
            >
              Browse Full Catalog
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {displayedProducts.map((product) => {
              const cat = categoryMap.get(product.categoryId);
              return (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryName={cat?.name}
                  categoryIconKey={cat?.iconKey}
                  onOpenProduct={(slug) => onNavigate(`/product/${slug}`)}
                />
              );
            })}
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="px-5 py-2.5 rounded-lg bg-[#083B4C] dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold hover:opacity-95 transition-opacity"
          >
            Browse Full Catalog ({activeProducts.length} Products)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/offers')}
            className="px-5 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
          >
            Explore Special Offers
          </button>
        </div>
      </section>

      {/* 4. Smart Rashan & Meal Grocery Planner (High-Thinking Gemini 4 Carbon) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-2xl bg-gradient-to-br from-[#EDF8FC] to-[#F3FAE9] dark:from-zinc-900 dark:to-zinc-900 border border-cyan-200/70 dark:border-zinc-800 p-6 sm:p-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0B7FA3] dark:text-[#44C4E8]">
                <BrainCircuit className="w-4 h-4" />
                <span>Smart Rashan &amp; Meal Planner</span>
              </div>
              <h2 className="mt-1.5 text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                Plan a Monthly Rashan Budget or Family Menu
              </h2>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Ask complex multi-item questions — e.g. &ldquo;Build a Rs. 6,000 weekly grocery basket for 4 people with basmati rice, daal, cooking oil, tea, and snacks&rdquo;.
              </p>
            </div>

            <form
              onSubmit={handlePlannerSubmit}
              className="flex-1 flex flex-col sm:flex-row gap-2.5 max-w-2xl"
            >
              <label htmlFor="rashan-planner-input" className="sr-only">
                Grocery planning query
              </label>
              <input
                id="rashan-planner-input"
                type="text"
                value={plannerQuery}
                onChange={(e) => setPlannerQuery(e.target.value)}
                placeholder="e.g., Plan a Rs. 5,000 family rashan basket with cooking oil and rice..."
                className="flex-1 h-11 px-4 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0B7FA3]"
              />
              <button
                type="submit"
                disabled={plannerLoading}
                className="h-11 px-5 rounded-lg sm-brand-gradient disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-all"
              >
                {plannerLoading ? 'Analyzing...' : 'Plan Basket'}
              </button>
            </form>
          </div>

          {plannerError && (
            <div className="mt-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              {plannerError}
            </div>
          )}

          {plannerAnswer && (
            <div className="mt-5 p-5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-line leading-relaxed">
              {plannerAnswer}
            </div>
          )}
        </div>
      </section>

      {/* 5. Visit SM MART at Horizon Mall, Haroonabad — Real Storefront & Aisles */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0B7FA3] dark:text-[#44C4E8] inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              <span>Horizon Mall · Quaid-e-Azam Road, Haroonabad</span>
            </p>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-50">
              Inside SM MART Supermarket
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/about')}
            className="text-xs font-bold uppercase tracking-wide text-[#0B7FA3] dark:text-[#44C4E8] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span>Explore Store &amp; About Us</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-4 relative rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-900 min-h-[340px]">
            <img
              src={STORE_GALLERY_IMAGES.exterior.src}
              alt={STORE_GALLERY_IMAGES.exterior.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5 text-white">
              <p className="text-sm font-bold">{STORE_GALLERY_IMAGES.exterior.title}</p>
              <p className="text-xs text-zinc-200 mt-0.5">
                {STORE_GALLERY_IMAGES.exterior.caption}
              </p>
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-6 gap-4">
            {STORE_GALLERY_IMAGES.aisles.map((photo, idx) => (
              <div
                key={photo.src}
                className={`relative rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 ${
                  idx < 2 ? 'sm:col-span-3 aspect-[4/3]' : 'sm:col-span-2 aspect-[4/3]'
                } ${idx === 4 ? 'col-span-2 sm:col-span-2' : ''}`}
              >
                <img
                  src={photo.src}
                  alt={photo.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-3.5 py-2.5 text-white">
                  <p className="text-xs font-semibold leading-tight line-clamp-1">
                    {photo.title}
                  </p>
                  <p className="text-[11px] text-zinc-200 line-clamp-1 mt-0.5">
                    {photo.caption}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Haroonabad Customer Reviews + WhatsApp & Newsletter */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {reviews.length > 0 && (
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            Haroonabad Customer Reviews
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {reviews.slice(0, 4).map((rev) => (
              <div
                key={rev.id}
                className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-1 text-amber-500">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} className="w-3.5 h-3.5 fill-amber-500" />
                    ))}
                  </div>
                  <p className="mt-2.5 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    &ldquo;{rev.comment}&rdquo;
                  </p>
                </div>
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {rev.authorName}
                </p>
              </div>
            ))}
          </div>
        </div>
        )}

        <div className={reviews.length > 0 ? "lg:col-span-5 space-y-4" : "lg:col-span-12 space-y-4"}>
          <div className="p-6 rounded-xl bg-gradient-to-br from-[#074B61] via-[#0B677C] to-[#236A37] text-white space-y-3">
            <h3 className="text-lg font-bold">
              Order &amp; Payment Assistance on WhatsApp
            </h3>
            <p className="text-sm text-cyan-50 leading-relaxed">
              Need help picking fresh produce, confirming bank transfer details, or checking a Haroonabad delivery slot? Message us directly on WhatsApp ({SM_MART_INFO.whatsappDisplay} — WhatsApp only).
            </p>
            <a
              href={buildWhatsAppUrl('general')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-[#074B61] text-sm font-semibold hover:bg-cyan-50 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Chat on WhatsApp</span>
            </a>
          </div>

          <div className="p-6 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Weekly Rashan Offers Newsletter
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Receive seasonal fruit arrivals and Haroonabad household deals.
            </p>
            <form onSubmit={handleNewsletter} className="flex gap-2">
              <label htmlFor="newsletter-email" className="sr-only">
                Email address
              </label>
              <input
                id="newsletter-email"
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="you@example.com"
                className="flex-1 h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
              />
              <button
                type="submit"
                aria-label="Subscribe to newsletter"
                className="h-10 px-4 rounded-lg bg-[#083B4C] dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Subscribe</span>
              </button>
            </form>
            {newsletterDone && (
              <p className="text-xs text-[#0B7FA3] dark:text-[#44C4E8]">
                Subscribed to SM MART updates.
              </p>
            )}
            {newsletterError && (
              <p className="text-xs text-rose-600">{newsletterError}</p>
            )}
          </div>
        </div>
      </section>

      <PromoEventModal onNavigate={onNavigate} />
    </div>
  );
}
