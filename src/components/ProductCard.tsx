import React from 'react';
import { Check, Heart } from 'lucide-react';
import { formatPkr } from '../lib/commerce';
import { useSmMartStore } from '../lib/storeSync';
import { Product } from '../lib/types';
import { ProductVisual } from './CategoryArt';

interface ProductCardProps {
  product: Product;
  categoryName?: string;
  categoryIconKey?: string;
  onOpenProduct: (slug: string) => void;
}

export function ProductCard({
  product,
  categoryName,
  categoryIconKey,
  onOpenProduct,
}: ProductCardProps) {
  const { addToCart, wishlistIds, toggleWishlist } = useSmMartStore();
  const [selectedVariantId, setSelectedVariantId] = React.useState<string>(
    product.variants[0]?.id || ''
  );
  const [justAdded, setJustAdded] = React.useState(false);

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];

  const activePricePaisa = selectedVariant
    ? selectedVariant.discountPricePaisa ?? selectedVariant.pricePaisa
    : product.discountPricePaisa ?? product.sellingPricePaisa;

  const originalPricePaisa = selectedVariant
    ? selectedVariant.discountPricePaisa
      ? selectedVariant.pricePaisa
      : undefined
    : product.discountPricePaisa
      ? product.sellingPricePaisa
      : undefined;

  const isWishlisted = wishlistIds.includes(product.id);
  const isOutOfStock = product.availableStock <= 0;
  const isExpired =
    product.expiryDate &&
    product.expiryDate < new Date().toISOString().slice(0, 10);

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOutOfStock || isExpired) return;
    addToCart({
      id: `${product.id}_${selectedVariant?.id || 'base'}`,
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      sku: product.sku,
      imageUrl: product.images[0],
      categoryId: product.categoryId,
      unit: selectedVariant?.unit || product.unit,
      productType: product.productType,
      variantId: selectedVariant?.id,
      variantLabel: selectedVariant?.label || `1 ${product.unit}`,
      unitPricePaisa: activePricePaisa,
      quantity: 1,
      estimatedWeightGrams: selectedVariant?.weightGramsOrMl,
    });
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1200);
  };

  return (
    <article className="group flex flex-col justify-between bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-xl p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0B7FA3]/60">
      <div>
        <div className="relative aspect-[4/3] rounded-lg bg-[#F3FAFC] dark:bg-zinc-950 overflow-hidden">
          <a
            href={`/product/${product.slug}`}
            onClick={(e) => {
              e.preventDefault();
              onNavigateProduct();
            }}
            className="block w-full h-full"
          >
            <ProductVisual
              imageUrl={product.images[0]}
              title={product.name}
              iconKey={categoryIconKey}
              subtitle={categoryName}
              className="w-full h-full group-hover:scale-105 transition-transform duration-300"
            />
          </a>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void toggleWishlist(product.id);
            }}
            aria-label={
              isWishlisted
                ? `Remove ${product.name} from wishlist`
                : `Add ${product.name} to wishlist`
            }
            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-white/95 dark:bg-zinc-900/95 border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-rose-600 transition-colors"
          >
            <Heart
              className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-rose-600 text-rose-600' : ''}`}
            />
          </button>
        </div>

        <div className="mt-3">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-1">
            <a
              href={`/product/${product.slug}`}
              onClick={(e) => {
                e.preventDefault();
                onNavigateProduct();
              }}
              className="hover:text-[#0B7FA3] dark:hover:text-[#44C4E8] transition-colors"
            >
              {product.name}
            </a>
          </h3>

          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">
            {categoryName || 'Grocery'} ·{' '}
            {selectedVariant?.label ||
              (product.productType === 'weight_based' ? 'Weighed Fresh' : product.unit)}
          </p>

          {product.variants.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {product.variants.slice(0, 3).map((variant) => {
                const active = variant.id === selectedVariant?.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedVariantId(variant.id)}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-cyan-50 dark:bg-cyan-950/60 border-[#0B7FA3] text-[#086380] dark:text-cyan-300'
                        : 'bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                    }`}
                  >
                    {variant.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-nums font-mono leading-none">
            {formatPkr(activePricePaisa)}
          </div>
          {originalPricePaisa && (
            <div className="mt-0.5 text-[11px] text-zinc-400 line-through tabular-nums font-mono leading-none">
              {formatPkr(originalPricePaisa)}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={Boolean(isOutOfStock || isExpired)}
          onClick={handleQuickAdd}
          aria-label={`Add ${product.name} to cart`}
          className={`inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wide transition-colors whitespace-nowrap shrink-0 ${
            isOutOfStock || isExpired
              ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400 cursor-not-allowed'
              : justAdded
                ? 'bg-[#468619] border border-[#468619] text-white'
                : 'bg-white dark:bg-zinc-900 border border-[#0B7FA3] dark:border-[#44C4E8] text-[#0B7FA3] dark:text-[#44C4E8] hover:bg-[#0B7FA3] hover:text-white dark:hover:bg-[#0B7FA3] dark:hover:text-white'
          }`}
        >
          {isOutOfStock ? (
            'Out'
          ) : isExpired ? (
            'N/A'
          ) : justAdded ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Added</span>
            </>
          ) : (
            <span>ADD</span>
          )}
        </button>
      </div>
    </article>
  );

  function onNavigateProduct() {
    onOpenProduct(product.slug);
  }
}
