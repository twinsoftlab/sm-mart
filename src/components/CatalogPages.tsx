import React from 'react';
import { Filter, Heart, Search } from 'lucide-react';
import { useSmMartStore } from '../lib/storeSync';
import { CategoryIcon, ProductVisual } from './CategoryArt';
import { ProductCard } from './ProductCard';

interface CatalogPagesProps {
  mode:
    | 'shop'
    | 'categories'
    | 'category'
    | 'search'
    | 'offers'
    | 'daily_deals'
    | 'best_sellers'
    | 'new_arrivals'
    | 'wishlist';
  categorySlug?: string;
  subcategorySlug?: string;
  searchQuery?: string;
  onNavigate: (path: string) => void;
}

export function CatalogPages({
  mode,
  categorySlug,
  subcategorySlug,
  searchQuery = '',
  onNavigate,
}: CatalogPagesProps) {
  const { categories, brands, products, wishlistIds } = useSmMartStore();
  const [selectedBrandId, setSelectedBrandId] = React.useState<string>('all');
  const [sortBy, setSortBy] = React.useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [localSearch, setLocalSearch] = React.useState(searchQuery);

  React.useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  const activeCategories = categories
    .filter((c) => c.isActive)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const categoryMap = new Map(activeCategories.map((c) => [c.id, c]));

  const currentCategory = categorySlug
    ? activeCategories.find((c) => c.slug === categorySlug)
    : undefined;
  const currentSubcategory =
    currentCategory && subcategorySlug
      ? currentCategory.subcategories.find((s) => s.slug === subcategorySlug)
      : undefined;

  const filteredProducts = React.useMemo(() => {
    let list = products.filter((p) => p.isActive);

    if (mode === 'category' && currentCategory) {
      list = list.filter((p) => p.categoryId === currentCategory.id);
      if (currentSubcategory) {
        list = list.filter((p) => p.subcategoryId === currentSubcategory.id);
      }
    } else if (mode === 'offers') {
      list = list.filter((p) => p.isSpecialOffer || Boolean(p.discountPricePaisa));
    } else if (mode === 'daily_deals') {
      list = list.filter((p) => p.isDailyDeal);
    } else if (mode === 'best_sellers') {
      list = list.filter((p) => p.isBestSeller);
    } else if (mode === 'new_arrivals') {
      list = list.filter((p) => p.isNewArrival);
    } else if (mode === 'wishlist') {
      list = list.filter((p) => wishlistIds.includes(p.id));
    }

    if (localSearch.trim()) {
      const q = localSearch.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    if (selectedBrandId !== 'all') {
      list = list.filter((p) => p.brandId === selectedBrandId);
    }

    if (sortBy === 'price_asc') {
      list = [...list].sort(
        (a, b) =>
          (a.discountPricePaisa ?? a.sellingPricePaisa) -
          (b.discountPricePaisa ?? b.sellingPricePaisa)
      );
    } else if (sortBy === 'price_desc') {
      list = [...list].sort(
        (a, b) =>
          (b.discountPricePaisa ?? b.sellingPricePaisa) -
          (a.discountPricePaisa ?? a.sellingPricePaisa)
      );
    }
    return list;
  }, [
    products,
    mode,
    currentCategory,
    currentSubcategory,
    wishlistIds,
    localSearch,
    selectedBrandId,
    sortBy,
  ]);

  if (mode === 'categories') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
          All Grocery Categories
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Browse all {activeCategories.length} aisles at SM MART Haroonabad.
        </p>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {activeCategories.map((cat) => {
            const count = products.filter((p) => p.isActive && p.categoryId === cat.id).length;
            return (
              <div
                key={cat.id}
                className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col"
              >
                <a
                  href={`/category/${cat.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/category/${cat.slug}`);
                  }}
                  className="aspect-[4/3] bg-zinc-50 dark:bg-zinc-950 block"
                >
                  <ProductVisual
                    imageUrl={cat.imageUrl}
                    title={cat.name}
                    iconKey={cat.iconKey}
                    subtitle={`${count} products`}
                    className="w-full h-full"
                  />
                </a>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                        <a
                          href={`/category/${cat.slug}`}
                          onClick={(e) => {
                            e.preventDefault();
                            onNavigate(`/category/${cat.slug}`);
                          }}
                          className="hover:text-[#0B7FA3] dark:hover:text-[#44C4E8]"
                        >
                          {cat.name}
                        </a>
                      </h2>
                      <span className="text-xs font-mono tabular-nums text-zinc-500">
                        {count} items
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                      {cat.description}
                    </p>
                  </div>

                  {cat.subcategories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                      {cat.subcategories
                        .filter((s) => s.isActive)
                        .map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => onNavigate(`/category/${cat.slug}/${sub.slug}`)}
                            className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 hover:bg-cyan-50 dark:hover:bg-cyan-950/50 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition-colors"
                          >
                            {sub.name}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const titleMap: Record<string, string> = {
    shop: 'Shop All Groceries',
    category: currentSubcategory
      ? `${currentCategory?.name} — ${currentSubcategory.name}`
      : currentCategory?.name || 'Category',
    search: searchQuery ? `Search Results for "${searchQuery}"` : 'Search Catalog',
    offers: 'Special Offers',
    daily_deals: 'Daily Deals',
    best_sellers: 'Best Sellers',
    new_arrivals: 'New Arrivals',
    wishlist: 'My Wishlist',
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            {titleMap[mode]}
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {filteredProducts.length} product{filteredProducts.length === 1 ? '' : 's'} available
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <label htmlFor="catalog-filter-search" className="sr-only">
              Filter by keyword
            </label>
            <input
              id="catalog-filter-search"
              type="search"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Filter items..."
              className="h-9 pl-8 pr-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100"
            />
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2.5 pointer-events-none" />
          </div>

          <select
            aria-label="Filter by brand"
            value={selectedBrandId}
            onChange={(e) => setSelectedBrandId(e.target.value)}
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-800 dark:text-zinc-200"
          >
            <option value="all">All Brands</option>
            {brands
              .filter((b) => b.isActive)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>

          <select
            aria-label="Sort products"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-800 dark:text-zinc-200"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {/* Subcategories Bar when inside a Category */}
      {mode === 'category' && currentCategory && currentCategory.subcategories.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate(`/category/${currentCategory.slug}`)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              !currentSubcategory
                ? 'sm-brand-gradient border-transparent text-white'
                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            All {currentCategory.name}
          </button>
          {currentCategory.subcategories
            .filter((s) => s.isActive)
            .map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => onNavigate(`/category/${currentCategory.slug}/${sub.slug}`)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  currentSubcategory?.id === sub.id
                    ? 'sm-brand-gradient border-transparent text-white'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {sub.name}
              </button>
            ))}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Category Navigation Sidebar */}
        <aside className="lg:col-span-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3">
            <Filter className="w-3.5 h-3.5" />
            <span>Store Aisles</span>
          </div>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                mode === 'shop'
                  ? 'bg-cyan-50 dark:bg-cyan-950/60 text-[#086380] dark:text-cyan-300'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900'
              }`}
            >
              All Products
            </button>
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigate(`/category/${cat.slug}`)}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
                  currentCategory?.id === cat.id
                    ? 'bg-cyan-50 dark:bg-cyan-950/60 text-[#086380] dark:text-cyan-300'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                }`}
              >
                <CategoryIcon iconKey={cat.iconKey} className="w-4 h-4 shrink-0" />
                <span className="truncate">{cat.name}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Product Grid */}
        <div className="lg:col-span-9">
          {filteredProducts.length === 0 ? (
            <div className="p-12 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center space-y-3">
              {mode === 'wishlist' ? (
                <Heart className="w-8 h-8 text-zinc-400 mx-auto" />
              ) : (
                <Search className="w-8 h-8 text-zinc-400 mx-auto" />
              )}
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {mode === 'wishlist'
                  ? 'Your wishlist is empty'
                  : 'No matching groceries found'}
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {mode === 'wishlist'
                  ? 'Save your regular household rashan items to reorder faster.'
                  : 'Try another keyword or clear your brand filter.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedBrandId('all');
                  setLocalSearch('');
                  onNavigate('/shop');
                }}
                className="px-4 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold"
              >
                Explore Shop All
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
              {filteredProducts.map((prod) => {
                const cat = categoryMap.get(prod.categoryId);
                return (
                  <ProductCard
                    key={prod.id}
                    product={prod}
                    categoryName={cat?.name}
                    categoryIconKey={cat?.iconKey}
                    onOpenProduct={(slug) => onNavigate(`/product/${slug}`)}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
