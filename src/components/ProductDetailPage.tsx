import React from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Check,
  Heart,
  MessageCircle,
  Scale,
  ShoppingCart,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  calculateWeightPricePaisa,
  formatPkr,
} from '../lib/commerce';
import { getEffectiveProductPricePaisa } from '../lib/priceAlerts';
import { useSmMartStore } from '../lib/storeSync';
import { ProductVisual } from './CategoryArt';
import { ProductCard } from './ProductCard';

interface ProductDetailPageProps {
  slug: string;
  onNavigate: (path: string) => void;
}

export function ProductDetailPage({ slug, onNavigate }: ProductDetailPageProps) {
  const {
    products,
    categories,
    brands,
    addToCart,
    wishlistIds,
    toggleWishlist,
    sessionUser,
    authToken,
    subscribedPriceAlerts,
    subscribePriceAlert,
    unsubscribePriceAlert,
  } = useSmMartStore();

  const product = products.find((p) => p.slug === slug);
  const [selectedVariantId, setSelectedVariantId] = React.useState<string>('');
  const [useCustomWeight, setUseCustomWeight] = React.useState(false);
  const [customGrams, setCustomGrams] = React.useState(500);
  const [quantity, setQuantity] = React.useState(1);
  const [added, setAdded] = React.useState(false);
  const [activeImageIdx, setActiveImageIdx] = React.useState(0);
  const [showNotifyForm, setShowNotifyForm] = React.useState(false);
  const [alertEmail, setAlertEmail] = React.useState(sessionUser?.email || '');
  const [alertSubmitting, setAlertSubmitting] = React.useState(false);
  const [alertFeedback, setAlertFeedback] = React.useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  React.useEffect(() => {
    if (product) {
      setSelectedVariantId(product.variants[0]?.id || '');
      setUseCustomWeight(false);
      setCustomGrams(product.minWeightGrams || 500);
      setQuantity(1);
      setAdded(false);
      setActiveImageIdx(0);
      setShowNotifyForm(false);
      setAlertFeedback(null);
    }
  }, [product?.id]);

  React.useEffect(() => {
    if (sessionUser?.email && !alertEmail) {
      setAlertEmail(sessionUser.email);
    }
  }, [sessionUser?.email, alertEmail]);

  React.useEffect(() => {
    if (!authToken || !product || sessionUser?.role !== 'customer' || !sessionUser?.email) return;
    if (subscribedPriceAlerts[product.id]) return;
    fetch('/api/price-alerts/mine', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const match = d?.alerts?.find(
          (a: {
            productId: string;
            status: string;
            email: string;
            subscribedPricePaisa: number;
            unsubscribeToken?: string;
          }) => a.productId === product.id && a.status === 'active'
        );
        if (match) {
          useSmMartStore.setState((s) => ({
            subscribedPriceAlerts: {
              ...s.subscribedPriceAlerts,
              [product.id]: {
                email: match.email,
                subscribedPricePaisa: match.subscribedPricePaisa,
                unsubscribeToken: match.unsubscribeToken,
              },
            },
          }));
        }
      })
      .catch(() => {});
  }, [authToken, product?.id]);

  if (!product) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
          Product Not Found
        </h1>
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="px-4 py-2 rounded-lg sm-brand-gradient text-white text-sm font-semibold"
        >
          Return to Shop
        </button>
      </div>
    );
  }

  const category = categories.find((c) => c.id === product.categoryId);
  const brand = brands.find((b) => b.id === product.brandId);
  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];

  const baseUnitPricePaisa = product.discountPricePaisa ?? product.sellingPricePaisa;

  const activeUnitPricePaisa = useCustomWeight
    ? calculateWeightPricePaisa(
        baseUnitPricePaisa,
        product.unit,
        customGrams,
        'grams_or_ml'
      )
    : selectedVariant
      ? selectedVariant.discountPricePaisa ?? selectedVariant.pricePaisa
      : baseUnitPricePaisa;

  const isWishlisted = wishlistIds.includes(product.id);
  const todayIso = new Date().toISOString().slice(0, 10);
  const isExpired = Boolean(product.expiryDate && product.expiryDate < todayIso);
  const isOutOfStock = product.availableStock <= 0;

  const relatedProducts = products
    .filter((p) => p.isActive && p.categoryId === product.categoryId && p.id !== product.id)
    .slice(0, 4);

  const handleAddToCart = () => {
    if (isOutOfStock || isExpired) return;
    addToCart({
      id: useCustomWeight
        ? `${product.id}_custom_${customGrams}g`
        : `${product.id}_${selectedVariant?.id || 'base'}`,
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      sku: product.sku,
      imageUrl: product.images[0],
      categoryId: product.categoryId,
      unit: useCustomWeight ? 'Gram' : selectedVariant?.unit || product.unit,
      productType: product.productType,
      variantId: useCustomWeight ? undefined : selectedVariant?.id,
      variantLabel: useCustomWeight
        ? `${customGrams} Grams (Custom)`
        : selectedVariant?.label || `1 ${product.unit}`,
      unitPricePaisa: activeUnitPricePaisa,
      quantity,
      estimatedWeightGrams: useCustomWeight
        ? customGrams
        : selectedVariant?.weightGramsOrMl,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  };

  // JSON-LD Product Structured Data (§22 SEO)
  const structuredData = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: product.name,
    sku: product.sku,
    description: product.seoDescription || product.description,
    brand: brand ? { '@type': 'Brand', name: brand.name } : undefined,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'PKR',
      price: (activeUnitPricePaisa / 100).toFixed(2),
      availability:
        !isOutOfStock && !isExpired
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
    },
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />

      <button
        type="button"
        onClick={() => onNavigate(category ? `/category/${category.slug}` : '/shop')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to {category?.name || 'Shop'}</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Sticky Product Gallery */}
        <div className="lg:col-span-6 lg:sticky lg:top-24 space-y-3">
          <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden aspect-[4/3]">
            <ProductVisual
              imageUrl={product.images[activeImageIdx] || product.images[0]}
              title={product.name}
              iconKey={category?.iconKey}
              subtitle={category?.name}
              className="w-full h-full"
            />
          </div>
          {product.videos && product.videos.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">Product Videos</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {product.videos.map((videoUrl, idx) => (
                  <video key={videoUrl} src={videoUrl} controls playsInline preload="metadata"
                    className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-black"
                    aria-label={`${product.name} product video ${idx + 1}`} />
                ))}
              </div>
            </div>
          )}
          {product.images.length > 1 && (
            <div className="flex flex-wrap gap-2.5">
              {product.images.map((imgUrl, idx) => {
                const isSelected = idx === activeImageIdx;
                return (
                  <button
                    key={`${idx}_${imgUrl.slice(0, 24)}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`View photo ${idx + 1} of ${product.name}`}
                    className={`w-16 h-14 rounded-xl overflow-hidden border-2 transition-all bg-zinc-50 dark:bg-zinc-900 ${
                      isSelected
                        ? 'border-[#0B7FA3] ring-2 ring-[#0B7FA3]/25'
                        : 'border-zinc-200 dark:border-zinc-800 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt={`${product.name} angle ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Contiguous Purchase Module */}
        <div className="lg:col-span-6 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{category?.name}</span>
              {brand && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{brand.name}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono">SKU: {product.sku}</span>
            </div>

            <h1 className="mt-2 text-3xl font-bold text-zinc-900 dark:text-zinc-50">
              {product.name}
            </h1>

            <p className="mt-3 text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {product.description}
            </p>
          </div>

          <div className="p-5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-5">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {product.productType === 'weight_based'
                    ? 'Estimated Price (Finalized on Scale Weighing)'
                    : 'Unit Price'}
                </p>
                <div className="mt-1 text-3xl font-bold text-zinc-900 dark:text-zinc-50 font-mono tabular-nums">
                  {formatPkr(activeUnitPricePaisa)}
                </div>
              </div>
              <div className="text-right text-xs">
                <span
                  className={`font-semibold ${
                    isExpired || isOutOfStock
                      ? 'text-rose-600'
                      : 'text-[#4D8B1E] dark:text-[#9FD35B]'
                  }`}
                >
                  {isExpired
                    ? 'Batch Expired — Blocked'
                    : isOutOfStock
                      ? 'Out of Stock'
                      : `In Stock (${product.availableStock} ${product.unit})`}
                </span>
                {product.expiryDate && (
                  <p className="mt-0.5 text-zinc-500 font-mono">
                    Freshness Exp: {product.expiryDate}
                  </p>
                )}
              </div>
            </div>

            {/* Variants & Weight Selection */}
            {product.variants.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                  Select Pack / Weight Option
                </p>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((variant) => {
                    const active = !useCustomWeight && variant.id === selectedVariant?.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => {
                          setUseCustomWeight(false);
                          setSelectedVariantId(variant.id);
                        }}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                          active
                            ? 'sm-brand-gradient border-transparent text-white'
                            : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-[#0B7FA3]'
                        }`}
                      >
                        {variant.label} ·{' '}
                        {formatPkr(variant.discountPricePaisa ?? variant.pricePaisa)}
                      </button>
                    );
                  })}

                  {product.allowCustomWeight && (
                    <button
                      type="button"
                      onClick={() => setUseCustomWeight(true)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                        useCustomWeight
                          ? 'sm-brand-gradient border-transparent text-white'
                          : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-[#0B7FA3]'
                      }`}
                    >
                      <Scale className="w-3.5 h-3.5" />
                      <span>Custom Weight</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {useCustomWeight && product.allowCustomWeight && (
              <div className="p-3.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="custom-grams-input" className="font-semibold">
                    Custom Weight (Grams)
                  </label>
                  <span className="font-mono tabular-nums text-[#0B7FA3] dark:text-[#44C4E8]">
                    {customGrams}g ({(customGrams / 1000).toFixed(2)} KG)
                  </span>
                </div>
                <input
                  id="custom-grams-input"
                  type="range"
                  min={product.minWeightGrams || 250}
                  max={product.maxWeightGrams || 5000}
                  step={product.weightStepGrams || 250}
                  value={customGrams}
                  onChange={(e) => setCustomGrams(Number(e.target.value))}
                  className="w-full accent-[#0B7FA3]"
                />
              </div>
            )}

            {/* Quantity & Primary Add to Cart CTA */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <div className="inline-flex items-center border border-zinc-200 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-10 h-11 text-lg font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-l-lg"
                >
                  -
                </button>
                <span className="w-10 text-center text-sm font-mono font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  aria-label="Increase quantity"
                  className="w-10 h-11 text-lg font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-r-lg"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={isOutOfStock || isExpired}
                onClick={handleAddToCart}
                className="flex-1 h-11 px-6 rounded-lg sm-brand-gradient disabled:bg-zinc-300 dark:disabled:bg-zinc-800 disabled:bg-none text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap"
              >
                {added ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Added to Cart · {formatPkr(activeUnitPricePaisa * quantity)}</span>
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-4 h-4" />
                    <span>Add to Cart · {formatPkr(activeUnitPricePaisa * quantity)}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void toggleWishlist(product.id)}
                aria-label="Toggle wishlist"
                className="h-11 px-3.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 hover:border-rose-500"
              >
                <Heart
                  className={`w-4 h-4 ${isWishlisted ? 'fill-rose-600 text-rose-600' : ''}`}
                />
              </button>
            </div>

            {/* Price-Drop Email Notification Signup */}
            {(() => {
              const activeAlert = subscribedPriceAlerts[product.id];
              const currentEffectivePricePaisa = getEffectiveProductPricePaisa(product);

              const handleNotifySubmit = async (e: React.FormEvent) => {
                e.preventDefault();
                setAlertSubmitting(true);
                setAlertFeedback(null);
                const result = await subscribePriceAlert(product.id, alertEmail);
                setAlertSubmitting(false);
                if (!result.ok) {
                  setAlertFeedback({
                    type: 'error',
                    message: result.error || 'Please enter a valid email address.',
                  });
                  return;
                }
                setShowNotifyForm(false);
                setAlertFeedback({
                  type: 'success',
                  message: result.alreadySubscribed
                    ? `You're already subscribed for price drops on ${product.name}.`
                    : `Price-drop alert set! We'll email ${alertEmail.trim().toLowerCase()} if ${product.name} drops below ${formatPkr(
                        result.subscribedPricePaisa ?? currentEffectivePricePaisa
                      )}.`,
                });
              };

              const handleUnsubscribe = async () => {
                if (!activeAlert) return;
                setAlertSubmitting(true);
                const res = await unsubscribePriceAlert(product.id, activeAlert.email);
                setAlertSubmitting(false);
                if (res.ok) {
                  setAlertFeedback({
                    type: 'success',
                    message: 'Price-drop email alert removed.',
                  });
                }
              };

              return (
                <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-zinc-600 dark:text-zinc-400">
                      {activeAlert ? (
                        <p className="font-medium text-zinc-800 dark:text-zinc-200">
                          Price-drop alerts active for{' '}
                          <span className="font-mono text-[#086380] dark:text-[#44C4E8]">
                            {activeAlert.email}
                          </span>{' '}
                          (below{' '}
                          <span className="font-mono tabular-nums">
                            {formatPkr(activeAlert.subscribedPricePaisa || currentEffectivePricePaisa)}
                          </span>
                          )
                        </p>
                      ) : (
                        <p>Want to catch a lower price? Get an email alert if this item drops.</p>
                      )}
                    </div>

                    {activeAlert ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          data-testid="notify-me-active"
                          className="h-9 px-3.5 rounded-lg bg-[#468619]/15 text-[#468619] dark:text-[#9FD35B] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          <span>Alert Set</span>
                        </span>
                        <button
                          type="button"
                          disabled={alertSubmitting}
                          onClick={() => void handleUnsubscribe()}
                          data-testid="notify-me-remove"
                          className="h-9 px-2.5 rounded-lg text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:underline disabled:opacity-60"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-expanded={showNotifyForm}
                        data-testid="notify-me-button"
                        onClick={() => {
                          setShowNotifyForm((v) => !v);
                          setAlertFeedback(null);
                        }}
                        className="h-9 px-3.5 rounded-lg border border-[#0B7FA3]/40 dark:border-[#44C4E8]/40 bg-white dark:bg-zinc-950 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 text-[#086380] dark:text-[#44C4E8] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Bell className="w-3.5 h-3.5" />
                        <span>Notify Me</span>
                      </button>
                    )}
                  </div>

                  {showNotifyForm && !activeAlert && (
                    <form
                      onSubmit={(e) => void handleNotifySubmit(e)}
                      data-testid="notify-me-form"
                      className="p-3.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5"
                    >
                      <label
                        htmlFor="price-alert-email"
                        className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                      >
                        Email me when {product.name} drops below{' '}
                        <span className="font-mono tabular-nums">
                          {formatPkr(currentEffectivePricePaisa)}
                        </span>
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="price-alert-email"
                          type="email"
                          required
                          value={alertEmail}
                          onChange={(e) => setAlertEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full sm:w-auto sm:flex-1 h-9 shrink-0 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="submit"
                            disabled={alertSubmitting}
                            data-testid="notify-me-submit"
                            className="h-9 px-4 rounded-lg sm-brand-gradient hover:brightness-95 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                          >
                            {alertSubmitting ? 'Saving...' : 'Subscribe for Price Drops'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowNotifyForm(false)}
                            className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {alertFeedback && (
                    <p
                      data-testid="notify-me-feedback"
                      className={`text-xs font-medium ${
                        alertFeedback.type === 'success'
                          ? 'text-[#468619] dark:text-[#9FD35B]'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {alertFeedback.message}
                    </p>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400">
            <div>
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                Barcode: <span className="font-mono">{product.barcode}</span>
              </p>
              {product.productType === 'weight_based' && (
                <p className="mt-0.5">
                  Loose rashan &amp; weight-based staples are weighed during packing; final COD bill reflects exact scale weight.
                </p>
              )}
            </div>
            <a
              href={buildWhatsAppUrl('product', `${product.name} (${product.sku})`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-50 dark:bg-cyan-950/50 text-[#086380] dark:text-[#44C4E8] font-semibold whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Ask on WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      {relatedProducts.length > 0 && (
        <section className="mt-16 pt-10 border-t border-zinc-200 dark:border-zinc-800">
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mb-6">
            More from {category?.name}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {relatedProducts.map((rp) => (
              <ProductCard
                key={rp.id}
                product={rp}
                categoryName={category?.name}
                categoryIconKey={category?.iconKey}
                onOpenProduct={(s) => onNavigate(`/product/${s}`)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
