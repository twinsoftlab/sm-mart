import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  CheckCircle2,
  FileText,
  ImagePlus,
  PackagePlus,
  Pencil,
  Plus,
  Scale,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatPkr } from '../lib/commerce';
import { deleteImageFromCloudinary, deleteVideoFromCloudinary, uploadImageToCloudinary, uploadVideoToCloudinary } from '../lib/cloudinaryClient';
import {
  MAX_PRODUCT_IMAGES,
  removeProductImageAt,
  sanitizeProductImageUrl,
  setPrimaryProductImage,
} from '../lib/productMedia';
import { readAndOptimizeProductImage } from '../lib/imageUpload';
import {
  countOrdersByFilterTab,
  filterOrdersForAdmin,
  getNextWorkflowStage,
  getOrderStatusBadgeInfo,
  ORDER_FILTER_TABS,
  OrderFilterTab,
} from '../lib/orderWorkflow';
import { hasPermission } from '../lib/rbac';
import { useSmMartStore } from '../lib/storeSync';
import { Category, Order, OrderStatus, Product, ProductUnit } from '../lib/types';
import { ProductVisual } from './CategoryArt';
import { OrderInvoice } from './OrderInvoice';

const PRODUCT_UNITS: ProductUnit[] = [
  'KG',
  'Gram',
  'PCS',
  'Dozen',
  'Litre',
  'ML',
  'Packet',
  'Box',
  'Bottle',
  'Carton',
];

const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'new_order', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'picking', label: 'Picking' },
  { value: 'weighing', label: 'Weighing' },
  { value: 'substitution_review', label: 'Substitution Review' },
  { value: 'packed', label: 'Packed' },
  { value: 'ready_for_delivery', label: 'Ready for Delivery' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'refunded', label: 'Refunded' },
];

export function AdminProductsModule({
  authToken,
  onRefresh,
}: {
  authToken: string;
  onRefresh: () => Promise<void>;
}) {
  const {
    products,
    categories,
    brands,
    sessionUser,
    rolePermissions,
  } = useSmMartStore();
  const canCreate = hasPermission(sessionUser?.role, rolePermissions, 'products', 'create');
  const canEdit = hasPermission(sessionUser?.role, rolePermissions, 'products', 'edit');
  const canDelete = hasPermission(sessionUser?.role, rolePermissions, 'products', 'delete');

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingProduct, setEditingProduct] = React.useState<Product | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [name, setName] = React.useState('');
  const [sku, setSku] = React.useState('');
  const [barcode, setBarcode] = React.useState('');
  const [categoryId, setCategoryId] = React.useState(categories[0]?.id || 'cat_rashan');
  const [brandId, setBrandId] = React.useState(brands[0]?.id || '');
  const [costRs, setCostRs] = React.useState('150');
  const [priceRs, setPriceRs] = React.useState('180');
  const [discountRs, setDiscountRs] = React.useState('');
  const [unit, setUnit] = React.useState<ProductUnit>('KG');
  const [stock, setStock] = React.useState('25');
  const [expiryDate, setExpiryDate] = React.useState('');
  const [batchNumber, setBatchNumber] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [images, setImages] = React.useState<string[]>([]);
  const [videos, setVideos] = React.useState<string[]>([]);
  const [uploadingVideos, setUploadingVideos] = React.useState(false);
  const [imageUrlInput, setImageUrlInput] = React.useState('');
  const [imageUploadError, setImageUploadError] = React.useState<string | null>(null);
  const [uploadingImages, setUploadingImages] = React.useState(false);
  const [allowCustomWeight, setAllowCustomWeight] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [msg, setMsg] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const openCreateModal = () => {
    setEditingProduct(null);
    setName('');
    setSku('');
    setBarcode('');
    setCategoryId(categories[0]?.id || 'cat_rashan');
    setBrandId(brands[0]?.id || '');
    setCostRs('150');
    setPriceRs('180');
    setDiscountRs('');
    setUnit('KG');
    setStock('25');
    setExpiryDate('');
    setBatchNumber('');
    setDescription('');
    setImages([]);
    setVideos([]);
    setImageUrlInput('');
    setImageUploadError(null);
    setAllowCustomWeight(false);
    setMsg(null);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setName(product.name);
    setSku(product.sku);
    setBarcode(product.barcode || '');
    setCategoryId(product.categoryId);
    setBrandId(product.brandId || '');
    setCostRs(String(Math.round(product.purchaseCostPaisa / 100)));
    setPriceRs(String(Math.round(product.sellingPricePaisa / 100)));
    setDiscountRs(
      product.discountPricePaisa ? String(Math.round(product.discountPricePaisa / 100)) : ''
    );
    setUnit(product.unit);
    setStock(String(product.availableStock));
    setExpiryDate(product.expiryDate || '');
    setBatchNumber(product.batchNumber || '');
    setDescription(product.description || '');
    setImages(Array.isArray(product.images) ? [...product.images] : []);
    setVideos(Array.isArray(product.videos) ? [...product.videos] : []);
    setImageUrlInput('');
    setImageUploadError(null);
    setAllowCustomWeight(Boolean(product.allowCustomWeight));
    setMsg(null);
    setModalOpen(true);
  };

  const handleImageFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setImageUploadError(null);
    const remainingSlots = MAX_PRODUCT_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setImageUploadError(`Maximum ${MAX_PRODUCT_IMAGES} pictures allowed per product.`);
      return;
    }
    const filesToProcess = Array.from(fileList).slice(0, remainingSlots);
    setUploadingImages(true);
    try {
      const processed: string[] = [];
      for (const file of filesToProcess) {
        const uploaded = await uploadImageToCloudinary(file, authToken, 'product', editingProduct?.id);
        processed.push(uploaded.secureUrl);
      }
      setImages((prev) => {
        const merged: string[] = [];
        for (const item of processed) {
          if (!merged.includes(item) && merged.length < MAX_PRODUCT_IMAGES) {
            merged.push(item);
          }
        }
        for (const existing of prev) {
          if (!merged.includes(existing) && merged.length < MAX_PRODUCT_IMAGES) {
            merged.push(existing);
          }
        }
        return merged;
      });
    } catch (err) {
      setImageUploadError(
        err instanceof Error ? err.message : 'Unable to process selected product photo.'
      );
    } finally {
      setUploadingImages(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleVideoFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const slots = 3 - videos.length;
    if (slots <= 0) { setImageUploadError('Maximum 3 videos allowed per product.'); return; }
    setUploadingVideos(true);
    setImageUploadError(null);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(fileList).slice(0, slots)) {
        const result = await uploadVideoToCloudinary(file, authToken, editingProduct?.id);
        uploaded.push(result.secureUrl);
      }
      setVideos(prev => [...prev, ...uploaded].slice(0, 3));
    } catch (err) {
      setImageUploadError(err instanceof Error ? err.message : 'Unable to upload product video.');
    } finally {
      setUploadingVideos(false);
    }
  };

  const handleAddImageUrl = () => {
    setImageUploadError(null);
    if (images.length >= MAX_PRODUCT_IMAGES) {
      setImageUploadError(`Maximum ${MAX_PRODUCT_IMAGES} pictures allowed per product.`);
      return;
    }
    const safeUrl = sanitizeProductImageUrl(imageUrlInput);
    if (!safeUrl) {
      setImageUploadError('Enter a valid https:// or local /assets/... image URL.');
      return;
    }
    if (images.includes(safeUrl)) {
      setImageUploadError('This picture is already added.');
      return;
    }
    setImages((prev) => [safeUrl, ...prev].slice(0, MAX_PRODUCT_IMAGES));
    setImageUrlInput('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          ...(editingProduct
            ? {
                id: editingProduct.id,
                slug: editingProduct.slug,
                variants: editingProduct.variants,
                tags: editingProduct.tags,
                subcategoryId: editingProduct.subcategoryId,
                lowStockThreshold: editingProduct.lowStockThreshold,
                minWeightGrams: editingProduct.minWeightGrams,
                maxWeightGrams: editingProduct.maxWeightGrams,
                weightStepGrams: editingProduct.weightStepGrams,
                isActive: editingProduct.isActive,
                isFeatured: editingProduct.isFeatured,
                isBestSeller: editingProduct.isBestSeller,
                isDailyDeal: editingProduct.isDailyDeal,
                isNewArrival: editingProduct.isNewArrival,
                isSpecialOffer: editingProduct.isSpecialOffer,
              }
            : {}),
          images,
          videos,
          name: name.trim(),
          sku: sku.trim(),
          barcode: barcode.trim(),
          categoryId,
          brandId: brandId || undefined,
          description: description.trim(),
          purchaseCostPaisa: Math.round(Number(costRs || 0) * 100),
          sellingPricePaisa: Math.round(Number(priceRs) * 100),
          discountPricePaisa:
            discountRs && Number(discountRs) > 0
              ? Math.round(Number(discountRs) * 100)
              : undefined,
          unit,
          productType: allowCustomWeight
            ? 'weight_based'
            : editingProduct?.productType === 'variable'
              ? 'variable'
              : 'simple',
          allowCustomWeight,
          availableStock: Number(stock || 0),
          expiryDate: expiryDate || undefined,
          batchNumber: batchNumber.trim() || undefined,
        }),
      });
      if (res.ok) {
        const savedData = await res.json().catch(() => ({}));
        setModalOpen(false);
        setMsg({
          type: 'ok',
          text: editingProduct ? `Updated "${name.trim()}" in catalog.` : `Added "${name.trim()}" to catalog.`,
        });
        await onRefresh();
      } else {
        const d = await res.json().catch(() => ({}));
        setMsg({ type: 'err', text: d.error || 'Failed to save product.' });
      }
    } catch {
      setMsg({ type: 'err', text: 'Network error while saving product.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product: Product) => {
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setMsg({ type: 'err', text: d.error || 'Failed to delete product.' });
        return;
      }
      setMsg({ type: 'ok', text: `Deleted "${product.name}".` });
      await onRefresh();
    } catch {
      setMsg({ type: 'err', text: 'Network error while deleting product.' });
    }
  };

  const filtered = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.sku.toLowerCase().includes(search.toLowerCase()) ||
      p.barcode.includes(search)
  );

  const lowStockCount = products.filter((p) => p.availableStock <= (p.lowStockThreshold ?? 10)).length;
  const dealCount = products.filter((p) => Boolean(p.discountPricePaisa) || p.isDailyDeal).length;
  const outOfStockCount = products.filter((p) => p.availableStock <= 0).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Total Products</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{products.length}</p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Active Deals / Discounts</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B7FA3] dark:text-[#44C4E8]">
            {dealCount}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Low Stock Items</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600">
            {lowStockCount}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Out of Stock</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-rose-600">
            {outOfStockCount}
          </p>
        </div>
      </div>

      {msg && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold border ${
            msg.type === 'ok'
              ? 'bg-[#EEF8E4] dark:bg-lime-950/40 border-[#468619]/30 text-[#468619] dark:text-[#9FD35B]'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">Product Catalog ({filtered.length})</h2>
            <p className="text-xs text-zinc-500">
              Manage Haroonabad pricing, stock levels, categories, and shelf expiry.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, barcode, or name..."
                className="h-9 pl-8 pr-3 w-56 sm:w-64 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs"
              />
            </div>
            {canCreate && (
              <button
                type="button"
                onClick={openCreateModal}
                data-testid="admin-add-product-btn"
                className="h-9 px-3.5 rounded-lg sm-brand-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-500 text-left border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="p-3.5 font-semibold whitespace-nowrap">SKU</th>
                <th className="p-3.5 font-semibold">Product</th>
                <th className="p-3.5 font-semibold">Category</th>
                <th className="p-3.5 font-semibold">Unit</th>
                <th className="p-3.5 font-semibold text-right whitespace-nowrap">Cost</th>
                <th className="p-3.5 font-semibold text-right whitespace-nowrap">Price</th>
                <th className="p-3.5 font-semibold text-right whitespace-nowrap">Stock</th>
                <th className="p-3.5 font-semibold whitespace-nowrap">Expiry</th>
                <th className="p-3.5 font-semibold text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-zinc-500">
                    No products matched your search.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const categoryName =
                    categories.find((c) => c.id === p.categoryId)?.name || 'Uncategorized';
                  const isLow = p.availableStock <= (p.lowStockThreshold ?? 10);
                  return (
                    <tr key={p.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-950/60">
                      <td className="p-3.5 font-mono whitespace-nowrap text-zinc-600 dark:text-zinc-400">
                        {p.sku}
                      </td>
                      <td className="p-3.5 font-medium text-zinc-900 dark:text-zinc-100 min-w-[210px]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shrink-0">
                            <ProductVisual
                              imageUrl={p.images[0]}
                              title={p.name}
                              iconKey={categories.find((c) => c.id === p.categoryId)?.iconKey}
                              className="w-full h-full"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold truncate max-w-[200px]">{p.name}</div>
                            {p.discountPricePaisa && (
                              <span className="inline-block mt-0.5 text-[10px] font-mono text-[#468619] dark:text-[#9FD35B]">
                                Regular: {formatPkr(p.sellingPricePaisa)}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 whitespace-nowrap text-zinc-600 dark:text-zinc-400">
                        {categoryName}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">{p.unit}</td>
                      <td className="p-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatPkr(p.purchaseCostPaisa)}
                      </td>
                      <td className="p-3.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        {formatPkr(p.discountPricePaisa ?? p.sellingPricePaisa)}
                      </td>
                      <td className="p-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            p.availableStock <= 0
                              ? 'text-rose-600 font-bold'
                              : isLow
                                ? 'text-amber-600 font-bold'
                                : ''
                          }
                        >
                          {p.availableStock}
                        </span>
                      </td>
                      <td className="p-3.5 font-mono whitespace-nowrap">{p.expiryDate || '—'}</td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              aria-label={`Edit ${p.name}`}
                              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#0B7FA3] hover:text-[#0B7FA3] dark:hover:text-[#44C4E8]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(p)}
                              aria-label={`Delete ${p.name}`}
                              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:border-rose-300 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingProduct ? 'Edit Product' : 'Add New Product'}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  {editingProduct ? `Edit Product: ${editingProduct.name}` : 'Add New Product'}
                </h3>
                <p className="text-xs text-zinc-500">
                  All prices are stored in Rs. and published straight to the storefront.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close product modal"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 text-xs">
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label htmlFor="prod-name" className="block font-semibold mb-1">
                    Product Name *
                  </label>
                  <input
                    id="prod-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Deshi Ghee 1 KG"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  />
                </div>
                <div>
                  <label htmlFor="prod-sku" className="block font-semibold mb-1">
                    SKU *
                  </label>
                  <input
                    id="prod-sku"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="SMM-NEW-001"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="prod-barcode" className="block font-semibold mb-1">
                    Barcode
                  </label>
                  <input
                    id="prod-barcode"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="896400..."
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="prod-category" className="block font-semibold mb-1">
                    Category *
                  </label>
                  <select
                    id="prod-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="prod-brand" className="block font-semibold mb-1">
                    Brand
                  </label>
                  <select
                    id="prod-brand"
                    value={brandId}
                    onChange={(e) => setBrandId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  >
                    <option value="">No Brand</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="prod-cost" className="block font-semibold mb-1">
                    Purchase Cost (Rs.)
                  </label>
                  <input
                    id="prod-cost"
                    type="number"
                    min="0"
                    required
                    value={costRs}
                    onChange={(e) => setCostRs(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="prod-price" className="block font-semibold mb-1">
                    Selling Price (Rs.) *
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min="1"
                    required
                    value={priceRs}
                    onChange={(e) => setPriceRs(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="prod-discount" className="block font-semibold mb-1">
                    Discount Price (Rs.)
                  </label>
                  <input
                    id="prod-discount"
                    type="number"
                    min="1"
                    value={discountRs}
                    onChange={(e) => setDiscountRs(e.target.value)}
                    placeholder="Optional"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="prod-unit" className="block font-semibold mb-1">
                    Measurement Unit *
                  </label>
                  <select
                    id="prod-unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as ProductUnit)}
                    className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="prod-stock" className="block font-semibold mb-1">
                    Available Stock
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min="0"
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="prod-batch" className="block font-semibold mb-1">
                    Batch Number
                  </label>
                  <input
                    id="prod-batch"
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    placeholder="B-2612"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="prod-expiry" className="block font-semibold mb-1">
                    Expiry Date
                  </label>
                  <input
                    id="prod-expiry"
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="prod-desc" className="block font-semibold mb-1">
                    Description
                  </label>
                  <input
                    id="prod-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Short product description..."
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={allowCustomWeight}
                  onChange={(e) => setAllowCustomWeight(e.target.checked)}
                  className="accent-[#0B7FA3]"
                />
                <span>Weight-based product (allow gram weighing at packing)</span>
              </label>

              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-zinc-900 dark:text-zinc-100">Product Videos ({videos.length}/3)</h4>
                    <p className="text-[11px] text-zinc-500">MP4, MOV, WebM · Maximum 100 MB each</p>
                  </div>
                  <label className="h-8 px-3 rounded-lg sm-brand-gradient text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingVideos ? 'Uploading...' : 'Upload Video'}
                    <input type="file" accept="video/mp4,video/quicktime,video/webm" multiple className="sr-only"
                      disabled={uploadingVideos || videos.length >= 3}
                      onChange={e => { void handleVideoFiles(e.target.files); e.currentTarget.value = ''; }} />
                  </label>
                </div>
                {videos.map((url, idx) => (
                  <div key={url} className="flex items-center gap-3 rounded-lg border border-zinc-200 dark:border-zinc-700 p-2">
                    <video src={url} controls preload="metadata" className="w-28 h-16 rounded object-cover" />
                    <span className="flex-1 text-xs">Product video {idx + 1}</span>
                    <button type="button" onClick={() => {
                      void deleteVideoFromCloudinary(url, authToken);
                      setVideos(prev => prev.filter((_, i) => i !== idx));
                    }} className="p-2 text-rose-600" aria-label={`Remove product video ${idx + 1}`}><X className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>

              {/* Product Pictures Upload Section */}
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <ImagePlus className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8]" />
                      <span>Product Pictures ({images.length}/{MAX_PRODUCT_IMAGES})</span>
                    </h4>
                    <p className="text-[11px] text-zinc-500">
                      Upload photos from your phone or PC. The Main Cover picture is shown to all customers on the storefront.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      multiple
                      data-testid="product-image-file-input"
                      onChange={(e) => void handleImageFiles(e.target.files)}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      disabled={uploadingImages || images.length >= MAX_PRODUCT_IMAGES}
                      onClick={() => fileInputRef.current?.click()}
                      data-testid="upload-product-pic-btn"
                      className="h-8 px-3 rounded-lg sm-brand-gradient text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImages ? 'Uploading...' : 'Upload Product Pic'}</span>
                    </button>
                  </div>
                </div>

                {images.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                    {images.map((imgUrl, idx) => (
                      <div
                        key={`${idx}_${imgUrl.slice(0, 32)}`}
                        className={`relative rounded-xl overflow-hidden border bg-white dark:bg-zinc-900 ${
                          idx === 0
                            ? 'border-[#0B7FA3] ring-1 ring-[#0B7FA3]/30'
                            : 'border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        <div className="aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                          <img
                            src={imgUrl}
                            alt={`Product preview ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-1.5 flex items-center justify-between gap-1 bg-white dark:bg-zinc-900">
                          {idx === 0 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0B7FA3] dark:text-[#44C4E8]">
                              <Star className="w-3 h-3 fill-current" />
                              <span>Main Cover</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setImages((prev) => setPrimaryProductImage(prev, idx))}
                              className="text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#0B7FA3]"
                            >
                              Set Main
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove product picture ${idx + 1}`}
                            onClick={() => {
                                  const target = images[idx];
                                  if (target) void deleteImageFromCloudinary(target, authToken);
                                  setImages((prev) => removeProductImageAt(prev, idx));
                                }}
                            className="p-1 rounded text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleImageFiles(e.dataTransfer.files);
                    }}
                    className="w-full py-5 px-4 rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-[#0B7FA3] bg-white/70 dark:bg-zinc-900/60 text-center transition-colors"
                  >
                    <Upload className="w-5 h-5 mx-auto text-zinc-400 mb-1.5" />
                    <p className="font-semibold text-zinc-700 dark:text-zinc-300">
                      Click or drag &amp; drop product photo here
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      JPG, PNG, or WebP · Automatically compressed for fast customer loading
                    </p>
                  </button>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    placeholder="Or paste https:// image URL (optional)"
                    className="flex-1 h-8 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddImageUrl}
                    disabled={!imageUrlInput.trim() || images.length >= MAX_PRODUCT_IMAGES}
                    className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 font-semibold text-zinc-700 dark:text-zinc-300 hover:border-[#0B7FA3] disabled:opacity-50"
                  >
                    Add URL
                  </button>
                </div>

                {imageUploadError && (
                  <p className="text-[11px] font-semibold text-rose-600">{imageUploadError}</p>
                )}
              </div>
              </div>

              <div className="px-6 py-3.5 flex items-center justify-end gap-2.5 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-zinc-700 font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImages}
                  data-testid="save-product-btn"
                  className="h-9 px-5 rounded-lg sm-brand-gradient text-white font-semibold disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminCategoriesModule({
  authToken,
  onRefresh,
}: {
  authToken: string;
  onRefresh: () => Promise<void>;
}) {
  const { categories } = useSmMartStore();
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [subName, setSubName] = React.useState('');
  const [targetCatId, setTargetCatId] = React.useState(categories[0]?.id || '');

  const [catNotice, setCatNotice] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatNotice(null);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name,
          description,
          displayOrder: categories.length + 1,
          isActive: true,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setCatNotice({ type: 'err', text: d.error || 'Failed to create category.' });
        return;
      }
      setName('');
      setDescription('');
      setCatNotice({ type: 'ok', text: 'Category created.' });
      await onRefresh();
    } catch {
      setCatNotice({ type: 'err', text: 'Network error while creating category.' });
    }
  };

  const toggleActive = async (cat: Category) => {
    setCatNotice(null);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ ...cat, isActive: !cat.isActive }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setCatNotice({ type: 'err', text: d.error || 'Failed to update category.' });
        return;
      }
      await onRefresh();
    } catch {
      setCatNotice({ type: 'err', text: 'Network error while updating category.' });
    }
  };

  const moveOrder = async (cat: Category, delta: number) => {
    setCatNotice(null);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          ...cat,
          displayOrder: Math.max(1, cat.displayOrder + delta),
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setCatNotice({ type: 'err', text: d.error || 'Failed to reorder category.' });
        return;
      }
      await onRefresh();
    } catch {
      setCatNotice({ type: 'err', text: 'Network error while reordering category.' });
    }
  };

  const handleAddSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatNotice(null);
    const cat = categories.find((c) => c.id === targetCatId);
    if (!cat || !subName.trim()) return;
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          ...cat,
          subcategories: [
            ...cat.subcategories,
            {
              id: `sub_${Date.now()}`,
              name: subName.trim(),
              slug: subName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
              isActive: true,
            },
          ],
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setCatNotice({ type: 'err', text: d.error || 'Failed to add subcategory.' });
        return;
      }
      setSubName('');
      setCatNotice({ type: 'ok', text: 'Subcategory added.' });
      await onRefresh();
    } catch {
      setCatNotice({ type: 'err', text: 'Network error while adding subcategory.' });
    }
  };

  const handleDeleteCat = async (id: string) => {
    setCatNotice(null);
    try {
      const res = await fetch(`/api/admin/categories/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setCatNotice({ type: 'err', text: d.error || 'Failed to delete category.' });
        return;
      }
      await onRefresh();
    } catch {
      setCatNotice({ type: 'err', text: 'Network error while deleting category.' });
    }
  };

  return (
    <div className="space-y-6">
      {catNotice && (
        <p
          className={`text-xs font-semibold ${
            catNotice.type === 'ok' ? 'text-[#468619] dark:text-[#9FD35B]' : 'text-rose-600'
          }`}
        >
          {catNotice.text}
        </p>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleAddCategory}
          className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs"
        >
          <h2 className="text-base font-bold">Add Dynamic Category</h2>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Category Name (e.g. Organic Honey & Dry Fruits)"
            className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description..."
            className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg sm-brand-gradient text-white font-semibold"
          >
            Create Category
          </button>
        </form>

        <form
          onSubmit={handleAddSubcategory}
          className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs"
        >
          <h2 className="text-base font-bold">Add Subcategory</h2>
          <select
            value={targetCatId}
            onChange={(e) => setTargetCatId(e.target.value)}
            className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            required
            value={subName}
            onChange={(e) => setSubName(e.target.value)}
            placeholder="Subcategory Name"
            className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold"
          >
            Add Subcategory
          </button>
        </form>
      </div>

      <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800">
        {categories.map((cat) => (
          <div
            key={cat.id}
            className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
          >
            <div>
              <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                #{cat.displayOrder} · {cat.name}
              </p>
              <p className="text-zinc-500 mt-0.5">
                Subcategories: {cat.subcategories.map((s) => s.name).join(', ') || 'None'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void moveOrder(cat, -1)}
                className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700"
              >
                Order -
              </button>
              <button
                type="button"
                onClick={() => void moveOrder(cat, 1)}
                className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700"
              >
                Order +
              </button>
              <button
                type="button"
                onClick={() => void toggleActive(cat)}
                className={`px-2.5 py-1 rounded font-semibold ${
                  cat.isActive
                    ? 'bg-[#EEF8E4] text-[#468619] dark:bg-lime-950/60 dark:text-[#9FD35B]'
                    : 'bg-zinc-100 text-zinc-500'
                }`}
              >
                {cat.isActive ? 'Active' : 'Inactive'}
              </button>
              <button
                type="button"
                aria-label={`Delete ${cat.name}`}
                onClick={() => void handleDeleteCat(cat.id)}
                className="p-1.5 text-zinc-400 hover:text-rose-600"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminInventoryAndExpiryModule({
  view,
  authToken,
  onRefresh,
}: {
  view: 'inventory' | 'expiry' | 'receiving';
  authToken: string;
  onRefresh: () => Promise<void>;
}) {
  const { products, batches, movements } = useSmMartStore();
  const [productId, setProductId] = React.useState(products[0]?.id || '');
  const [batchNumber, setBatchNumber] = React.useState('');
  const [expiryDate, setExpiryDate] = React.useState('');
  const [qty, setQty] = React.useState('20');
  const [adjType, setAdjType] = React.useState<'adjust' | 'damaged'>('adjust');
  const [adjNote, setAdjNote] = React.useState('');
  const [barcodeScan, setBarcodeScan] = React.useState('');
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const scannedProduct = barcodeScan.trim()
    ? products.find(
        (p) =>
          p.barcode === barcodeScan.trim() ||
          p.sku.toLowerCase() === barcodeScan.trim().toLowerCase()
      )
    : undefined;

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/stock/receive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          productId,
          batchNumber,
          expiryDate: expiryDate || undefined,
          quantity: Number(qty),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setBatchNumber('');
        setFeedback('Stock batch received into FEFO ledger.');
        await onRefresh();
      } else {
        setFeedback(d.error || 'Failed to receive stock batch.');
      }
    } catch {
      setFeedback('Network error while receiving stock batch.');
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/stock/adjust', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          productId,
          type: adjType,
          quantity: Number(qty),
          note: adjNote,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setAdjNote('');
        setFeedback('Inventory adjustment recorded.');
        await onRefresh();
      } else {
        setFeedback(d.error || 'Failed to record inventory adjustment.');
      }
    } catch {
      setFeedback('Network error while recording inventory adjustment.');
    }
  };

  return (
    <div className="space-y-6">
      {view === 'receiving' && (
        <form
          onSubmit={handleReceive}
          className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs"
        >
          <div className="sm:col-span-2">
            <label className="block font-semibold mb-1">Product</label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Batch Number *</label>
            <input
              required
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="B-2612-RCV"
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Expiry Date</label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Received Qty *</label>
            <div className="flex gap-2">
              <input
                type="number"
                required
                min="1"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
              />
              <button
                type="submit"
                className="h-9 px-3 rounded-lg sm-brand-gradient text-white font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>Receive</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {view === 'inventory' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Barcode className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8]" />
              <span>Barcode / SKU Quick Scan</span>
            </h2>
            <input
              value={barcodeScan}
              onChange={(e) => setBarcodeScan(e.target.value)}
              placeholder="Scan barcode (e.g. 8964001000011) or SKU (SMM-RSH-001)"
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
            />
            {scannedProduct && (
              <div className="p-3 rounded-lg bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800">
                <p className="font-bold">{scannedProduct.name}</p>
                <p className="font-mono mt-0.5">
                  Stock: {scannedProduct.availableStock} {scannedProduct.unit} · Price:{' '}
                  {formatPkr(scannedProduct.sellingPricePaisa)}
                </p>
              </div>
            )}
          </div>

          <form
            onSubmit={handleAdjust}
            className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs"
          >
            <h2 className="text-sm font-bold">Stock Adjustment / Damaged Stock</h2>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="col-span-2 h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as 'adjust' | 'damaged')}
                className="h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
              >
                <option value="adjust">Count Adjust (+/-)</option>
                <option value="damaged">Damaged Write-off</option>
              </select>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="number"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="Qty"
                className="w-24 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
              />
              <input
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder="Reason / reference note..."
                className="flex-1 min-w-[160px] h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
              />
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {feedback && (
        <p className="text-xs text-[#468619] dark:text-[#9FD35B] font-semibold">
          {feedback}
        </p>
      )}

      {view === 'expiry' ? (
        <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">FEFO Batch &amp; Expiry Ledger</h3>
            <span className="text-xs text-zinc-500">
              Expired batches are automatically blocked from checkout
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500">
                <tr>
                  <th className="p-3.5">Batch</th>
                  <th className="p-3.5">Product</th>
                  <th className="p-3.5">Expiry Date</th>
                  <th className="p-3.5 text-right">Qty</th>
                  <th className="p-3.5 text-right">Damaged</th>
                  <th className="p-3.5">FEFO Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {batches.map((b) => {
                  const prod = products.find((p) => p.id === b.productId);
                  const expired = b.expiryDate && b.expiryDate < todayIso;
                  return (
                    <tr key={b.id}>
                      <td className="p-3.5 font-mono whitespace-nowrap">{b.batchNumber}</td>
                      <td className="p-3.5 font-medium">{prod?.name || b.productId}</td>
                      <td className="p-3.5 font-mono whitespace-nowrap">
                        {b.expiryDate || 'Non-perishable'}
                      </td>
                      <td className="p-3.5 text-right font-mono tabular-nums">{b.quantity}</td>
                      <td className="p-3.5 text-right font-mono tabular-nums">
                        {b.damagedQuantity}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        {expired ? (
                          <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Expired (Sale Blocked)</span>
                          </span>
                        ) : (
                          <span className="text-[#468619] dark:text-[#9FD35B] font-semibold">
                            Active FEFO
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800">
            <h3 className="text-sm font-bold">Stock Movement Ledger</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500">
                <tr>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Product</th>
                  <th className="p-3.5">Type</th>
                  <th className="p-3.5 text-right">Delta</th>
                  <th className="p-3.5">Reference</th>
                  <th className="p-3.5">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-zinc-500">
                      Stock movements appear here as orders are placed or batches received.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id}>
                      <td className="p-3.5 font-mono whitespace-nowrap">
                        {new Date(m.createdAt).toLocaleString()}
                      </td>
                      <td className="p-3.5 font-medium">{m.productName}</td>
                      <td className="p-3.5 uppercase font-mono">{m.type}</td>
                      <td className="p-3.5 text-right font-mono tabular-nums font-bold">
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="p-3.5 font-mono">{m.reference}</td>
                      <td className="p-3.5">{m.actorName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminPickingAndPackingModule({
  view,
  authToken,
  onRefresh,
}: {
  view: 'orders' | 'picking' | 'packing';
  authToken: string;
  onRefresh: () => Promise<void>;
}) {
  const { orders, riders, sessionUser, rolePermissions } = useSmMartStore();
  const canUpdateOrderStatus = hasPermission(
    sessionUser?.role,
    rolePermissions,
    'orders',
    'update_order_status'
  );

  const [selectedOrderId, setSelectedOrderId] = React.useState<string>(orders[0]?.id || '');
  const [invoiceOrderId, setInvoiceOrderId] = React.useState<string | null>(null);
  const [activeFilter, setActiveFilter] = React.useState<OrderFilterTab>('all');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [weightInputs, setWeightInputs] = React.useState<Record<string, string>>({});
  const [subInputs, setSubInputs] = React.useState<Record<string, { name: string; priceRs: string }>>({});
  const [pickerNotice, setPickerNotice] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [invoiceRiderId, setInvoiceRiderId] = React.useState('');

  React.useEffect(() => {
    if (orders.length > 0 && !orders.some((o) => o.id === selectedOrderId)) {
      setSelectedOrderId(orders[0].id);
    }
  }, [orders, selectedOrderId]);

  const filterCounts = React.useMemo(() => countOrdersByFilterTab(orders), [orders]);
  const filteredOrders = React.useMemo(
    () => filterOrdersForAdmin(orders, activeFilter, searchQuery),
    [orders, activeFilter, searchQuery]
  );

  const selectedOrder: Order | undefined =
    orders.find((o) => o.id === selectedOrderId) || filteredOrders[0] || orders[0];
  const invoiceOrder: Order | undefined = invoiceOrderId
    ? orders.find((o) => o.id === invoiceOrderId)
    : undefined;

  React.useEffect(() => {
    if (invoiceOrder) {
      setInvoiceRiderId(invoiceOrder.riderId || riders.find((r) => r.isAvailable)?.id || riders[0]?.id || '');
    }
  }, [invoiceOrder, riders]);

  const handleSavePicking = async (nextStatus: string) => {
    if (!selectedOrder) return;
    setPickerNotice(null);
    const updates = selectedOrder.items.map((item) => {
      const actualGrams = weightInputs[item.id]
        ? Number(weightInputs[item.id])
        : item.actualWeightGrams;
      const sub = subInputs[item.id];
      const hasSub = Boolean(sub?.name && sub?.priceRs);
      return {
        itemId: item.id,
        picked: true,
        actualWeightGrams: actualGrams,
        unavailable: hasSub,
        substituteProductName: sub?.name,
        substituteUnitPricePaisa: sub?.priceRs ? Math.round(Number(sub.priceRs) * 100) : undefined,
      };
    });

    try {
      const res = await fetch(`/api/admin/orders/${selectedOrder.id}/picking`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ updates, nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPickerNotice({
          type: 'ok',
          text: data.requiresPrepaidAuthorization
            ? 'Updated! Prepaid total increased — separate authorization requested from customer.'
            : `Order ${selectedOrder.orderNumber} updated to ${nextStatus.replace(/_/g, ' ')}.`,
        });
        await onRefresh();
      } else {
        setPickerNotice({
          type: 'err',
          text: data.error || 'Failed to update picking/weighing details.',
        });
      }
    } catch {
      setPickerNotice({
        type: 'err',
        text: 'Network error while updating picking/weighing details.',
      });
    }
  };

  const handleStatusChange = async (
    orderId: string,
    payload: Record<string, unknown>,
    successMsg?: string
  ) => {
    setPickerNotice(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setPickerNotice({ type: 'err', text: data.error || 'Failed to update order status.' });
        return;
      }
      if (successMsg) {
        setPickerNotice({ type: 'ok', text: successMsg });
      }
      await onRefresh();
    } catch {
      setPickerNotice({ type: 'err', text: 'Network error while updating order status.' });
    }
  };

  if (orders.length === 0) {
    return (
      <div className="p-10 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
        <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">No Customer Orders Yet</p>
        <p className="text-xs text-zinc-500 max-w-md mx-auto">
          Orders placed from the storefront checkout or WhatsApp express cart appear here immediately for confirmation, packing, and Haroonabad rider dispatch.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {view === 'orders' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">All Orders</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{filterCounts.all}</p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">Pending &amp; Confirmed</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600">
              {filterCounts.pending + filterCounts.confirmed}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">Out for Delivery</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B7FA3] dark:text-[#44C4E8]">
              {filterCounts.out_for_delivery}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">Delivered Orders</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#468619] dark:text-[#9FD35B]">
              {filterCounts.delivered}
            </p>
          </div>
        </div>
      )}

      {pickerNotice && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold border ${
            pickerNotice.type === 'ok'
              ? 'bg-[#EEF8E4] dark:bg-lime-950/40 border-[#468619]/30 text-[#468619] dark:text-[#9FD35B]'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600'
          }`}
        >
          {pickerNotice.text}
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">
                {view === 'picking'
                  ? 'Order Picking & Scale Weighing Queue'
                  : view === 'packing'
                    ? 'Packing & Dispatch Preparation'
                    : 'All Customer Orders'}
              </h2>
              <p className="text-xs text-zinc-500">
                Confirm orders, track packing weights, assign Haroonabad riders, and print invoices.
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Order ID, phone, or customer..."
                data-testid="admin-orders-search"
                className="h-9 pl-8 pr-3 w-64 sm:w-72 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Order status filters">
            {ORDER_FILTER_TABS.map((tab) => {
              const isActive = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[#083B4C] text-white dark:bg-[#0B7FA3]'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[11px] opacity-80">
                    ({filterCounts[tab.id]})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="px-2.5 py-3 font-semibold whitespace-nowrap">Order ID &amp; Time</th>
                <th className="px-2.5 py-3 font-semibold whitespace-nowrap">Customer</th>
                <th className="px-2.5 py-3 font-semibold">Haroonabad Address</th>
                <th className="px-2.5 py-3 font-semibold">Items</th>
                <th className="px-2.5 py-3 font-semibold text-right whitespace-nowrap">Total &amp; Payment</th>
                <th className="px-2.5 py-3 font-semibold whitespace-nowrap">Status Workflow</th>
                <th className="px-2.5 py-3 font-semibold whitespace-nowrap">Rider &amp; Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-zinc-500">
                    No orders match the selected filter or search query.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => {
                  const badge = getOrderStatusBadgeInfo(ord.status);
                  const nextStage = getNextWorkflowStage(ord.status);
                  const defaultRider = ord.riderId || riders.find((r) => r.isAvailable)?.id || riders[0]?.id;

                  return (
                    <tr
                      key={ord.id}
                      className={
                        selectedOrder?.id === ord.id
                          ? 'bg-cyan-50/50 dark:bg-cyan-950/20'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-950/50'
                      }
                    >
                      <td className="px-2.5 py-3 whitespace-nowrap align-top">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOrderId(ord.id)}
                            className="font-mono font-bold text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
                          >
                            {ord.orderNumber}
                          </button>
                          {ord.orderSource === 'whatsapp' && (
                            <span className="px-1.5 py-0.5 rounded bg-lime-100 dark:bg-lime-950/60 text-[#3B7314] dark:text-[#9FD35B] text-[10px] font-semibold">
                              WhatsApp
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          {new Date(ord.createdAt).toLocaleString()}
                        </p>
                      </td>

                      <td className="px-2.5 py-3 align-top">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {ord.customerName}
                        </p>
                        <p className="text-zinc-500 font-mono whitespace-nowrap">{ord.whatsapp}</p>
                      </td>

                      <td className="px-2.5 py-3 align-top min-w-[140px] max-w-[185px]">
                        <p className="font-semibold text-zinc-800 dark:text-zinc-200 line-clamp-1">
                          {ord.areaName}
                        </p>
                        <p className="text-zinc-500 line-clamp-2">{ord.fullAddress}</p>
                      </td>

                      <td className="px-2.5 py-3 align-top min-w-[125px] max-w-[170px]">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {ord.items.length} {ord.items.length === 1 ? 'item' : 'items'}
                        </p>
                        <p className="text-[11px] text-zinc-500 line-clamp-2">
                          {ord.items.map((it) => `${it.productName} ×${it.orderedQuantity}`).join(', ')}
                        </p>
                      </td>

                      <td className="px-2.5 py-3 text-right align-top whitespace-nowrap">
                        <p className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                          {formatPkr(ord.finalTotalPaisa)}
                        </p>
                        <p className="text-[10px] uppercase font-mono text-zinc-500">
                          {ord.paymentMethod.replace(/_/g, ' ')} · {ord.paymentStatus.replace(/_/g, ' ')}
                        </p>
                      </td>

                      <td className="px-2.5 py-3 align-top whitespace-nowrap">
                        <div className="space-y-1.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${badge.toneClass}`}
                          >
                            {badge.label}
                          </span>
                          <div className="flex items-center gap-1">
                            <select
                              aria-label={`Status for ${ord.orderNumber}`}
                              disabled={!canUpdateOrderStatus}
                              value={ord.status}
                              onChange={(e) =>
                                void handleStatusChange(ord.id, { status: e.target.value })
                              }
                              className="h-7 w-[112px] px-1.5 rounded bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-[11px] disabled:opacity-60"
                            >
                              {ORDER_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            {canUpdateOrderStatus && nextStage && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (nextStage.requiresRider && !ord.riderId && !defaultRider) {
                                    setPickerNotice({
                                      type: 'err',
                                      text: 'Please assign a rider before dispatching.',
                                    });
                                    return;
                                  }
                                  const chosenRiderId = nextStage.requiresRider
                                    ? ord.riderId || defaultRider
                                    : undefined;
                                  void handleStatusChange(
                                    ord.id,
                                    {
                                      status: nextStage.nextStatus,
                                      ...(chosenRiderId ? { riderId: chosenRiderId } : {}),
                                    },
                                    `Order ${ord.orderNumber} moved to ${nextStage.nextStatus.replace(/_/g, ' ')}.`
                                  );
                                }}
                                className="h-7 px-2 rounded bg-[#083B4C] dark:bg-[#0B7FA3] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <span>{nextStage.buttonLabel}</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-2.5 py-3 align-top whitespace-nowrap">
                        <div className="flex flex-col gap-1.5 w-[132px]">
                          <select
                            aria-label={`Assign rider for ${ord.orderNumber}`}
                            disabled={!canUpdateOrderStatus}
                            value={ord.riderId || ''}
                            onChange={(e) => {
                              const nextRiderId = e.target.value;
                              if (!nextRiderId) return;
                              const riderName = riders.find((r) => r.id === nextRiderId)?.name || 'Rider';
                              void handleStatusChange(
                                ord.id,
                                {
                                  riderId: nextRiderId,
                                  status: 'out_for_delivery',
                                  note: `Assigned to ${riderName} and dispatched for Haroonabad delivery.`,
                                },
                                `Assigned ${ord.orderNumber} to ${riderName} (Out for Delivery).`
                              );
                            }}
                            className="h-7 w-full px-1.5 rounded bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-[11px] disabled:opacity-60"
                          >
                            <option value="">Assign Rider...</option>
                            {riders.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setInvoiceOrderId(ord.id)}
                              aria-label={`View Invoice for ${ord.orderNumber}`}
                              className="h-7 flex-1 px-2 rounded border border-zinc-200 dark:border-zinc-700 hover:border-[#0B7FA3] text-zinc-700 dark:text-zinc-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                            >
                              <FileText className="w-3 h-3 text-[#0B7FA3] dark:text-[#44C4E8]" />
                              <span>Invoice</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedOrderId(ord.id);
                                document
                                  .getElementById('fulfillment-workbench')
                                  ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                              }}
                              aria-label={`Pick or weigh ${ord.orderNumber}`}
                              className="h-7 px-2 rounded border border-zinc-200 dark:border-zinc-700 hover:border-[#168A4A] text-zinc-700 dark:text-zinc-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                            >
                              <Scale className="w-3 h-3 text-[#168A4A]" />
                              <span>Pick</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedOrder && (
        <div
          id="fulfillment-workbench"
          className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8]" />
                <span>Fulfillment Workbench: {selectedOrder.orderNumber}</span>
              </h3>
              <p className="text-xs text-zinc-500">
                Record actual packing weights or substitute unavailable items, then advance workflow.
              </p>
            </div>
            <div className="text-right font-mono text-xs">
              <p>Estimated: {formatPkr(selectedOrder.estimatedTotalPaisa)}</p>
              <p className="font-bold text-sm text-[#0B7FA3] dark:text-[#44C4E8]">
                Final: {formatPkr(selectedOrder.finalTotalPaisa)}
              </p>
            </div>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {selectedOrder.items.map((item) => (
              <div
                key={item.id}
                className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs"
              >
                <div className="md:col-span-4">
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {item.productName}
                  </p>
                  <p className="text-zinc-500">
                    {item.variantLabel} × {item.orderedQuantity} · Est.{' '}
                    {formatPkr(item.estimatedLineTotalPaisa)}
                  </p>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[11px] text-zinc-500 mb-0.5">
                    Actual Weight (Grams/ML)
                  </label>
                  <input
                    type="number"
                    placeholder={String(item.estimatedWeightGrams || 'N/A')}
                    value={weightInputs[item.id] ?? (item.actualWeightGrams || '')}
                    onChange={(e) =>
                      setWeightInputs((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    className="w-full h-8 px-2.5 rounded bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>

                <div className="md:col-span-4 flex gap-2">
                  <input
                    placeholder="Substitute item (if out)"
                    value={subInputs[item.id]?.name || ''}
                    onChange={(e) =>
                      setSubInputs((prev) => ({
                        ...prev,
                        [item.id]: {
                          name: e.target.value,
                          priceRs: prev[item.id]?.priceRs || '',
                        },
                      }))
                    }
                    className="flex-1 h-8 px-2.5 rounded bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  />
                  <input
                    type="number"
                    placeholder="Rs."
                    value={subInputs[item.id]?.priceRs || ''}
                    onChange={(e) =>
                      setSubInputs((prev) => ({
                        ...prev,
                        [item.id]: {
                          name: prev[item.id]?.name || '',
                          priceRs: e.target.value,
                        },
                      }))
                    }
                    className="w-20 h-8 px-2 rounded bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                  />
                </div>

                <div className="md:col-span-1 text-right font-mono font-bold">
                  {formatPkr(item.finalLineTotalPaisa)}
                </div>
              </div>
            ))}
          </div>

          {canUpdateOrderStatus && (
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => void handleSavePicking('weighing')}
                className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
              >
                Recalculate Actual Weights
              </button>
              <button
                type="button"
                onClick={() => void handleSavePicking('packed')}
                className="px-3.5 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Mark Packed</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSavePicking('ready_for_delivery')}
                className="px-3.5 py-2 rounded-lg border border-[#0B7FA3] text-[#0B7FA3] dark:text-[#44C4E8] dark:border-[#44C4E8] text-xs font-semibold"
              >
                Ready for Haroonabad Dispatch
              </button>
            </div>
          )}
        </div>
      )}

      {invoiceOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Invoice for ${invoiceOrder.orderNumber}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl print:max-h-none print:overflow-visible">
            <OrderInvoice
              order={invoiceOrder}
              onClose={() => setInvoiceOrderId(null)}
              adminControls={
                canUpdateOrderStatus ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Select rider in invoice modal"
                        value={invoiceRiderId}
                        onChange={(e) => setInvoiceRiderId(e.target.value)}
                        className="h-8 px-2.5 rounded-lg bg-zinc-50 border border-zinc-300 text-zinc-800"
                      >
                        <option value="">Choose Rider...</option>
                        {riders.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!invoiceRiderId}
                        onClick={() => {
                          const rName = riders.find((r) => r.id === invoiceRiderId)?.name || 'Rider';
                          void handleStatusChange(
                            invoiceOrder.id,
                            {
                              riderId: invoiceRiderId,
                              status: 'out_for_delivery',
                              note: `Dispatched with ${rName}.`,
                            },
                            `Assigned ${invoiceOrder.orderNumber} to ${rName}.`
                          );
                        }}
                        className="h-8 px-3 rounded-lg bg-[#083B4C] text-white font-semibold disabled:opacity-50"
                      >
                        Dispatch to Rider
                      </button>
                      {invoiceOrder.status !== 'delivered' && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleStatusChange(
                              invoiceOrder.id,
                              { status: 'delivered', note: 'Marked delivered from invoice view.' },
                              `Order ${invoiceOrder.orderNumber} marked Delivered.`
                            )
                          }
                          className="h-8 px-3 rounded-lg bg-[#168A4A] hover:bg-[#11703B] text-white font-semibold"
                        >
                          Mark Delivered
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setInvoiceOrderId(null)}
                      className="h-8 px-4 rounded-lg border border-zinc-300 text-zinc-700 font-semibold"
                    >
                      Close
                    </button>
                  </div>
                ) : undefined
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
