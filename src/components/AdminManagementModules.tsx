import React from 'react';
import {
  BellRing,
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { calculateAnalyticsSummary, formatPkr } from '../lib/commerce';
import { countActivePriceAlertsByProduct } from '../lib/priceAlerts';
import { normalizePromoHighlights, PROMO_TARGET_OPTIONS } from '../lib/promoModal';
import {
  ALL_STAFF_ROLES,
  cloneRolePermissions,
  createFullPermissionSet,
  hasPermission,
  RBAC_ACTIONS,
  RBAC_MODULES,
  STAFF_ROLE_METADATA,
  updateRolePermissionsSafe,
} from '../lib/rbac';
import { useSmMartStore } from '../lib/storeSync';
import {
  RbacAction,
  RbacModuleId,
  RolePermissionSet,
  RolePermissionsMap,
  ServiceZone,
  SM_MART_INFO,
  StaffMember,
  StaffRole,
} from '../lib/types';

export function AdminDeliveryAndRidersModule({
  view,
  authToken,
  onRefresh,
}: {
  view: 'delivery' | 'riders';
  authToken: string;
  onRefresh: () => Promise<void>;
}) {
  const { zones, slots, riders } = useSmMartStore();
  const [newArea, setNewArea] = React.useState('');
  const [newChargeRs, setNewChargeRs] = React.useState('100');
  const [newMinRs, setNewMinRs] = React.useState('500');
  const [newFreeRs, setNewFreeRs] = React.useState('3000');
  const [slotLabel, setSlotLabel] = React.useState('');
  const [slotCap, setSlotCap] = React.useState('30');
  const [riderName, setRiderName] = React.useState('');
  const [riderVehicle, setRiderVehicle] = React.useState('');

  const [deliveryMsg, setDeliveryMsg] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveZone = async (zone: Partial<ServiceZone>) => {
    setDeliveryMsg(null);
    try {
      const res = await fetch('/api/admin/zones', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(zone),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setDeliveryMsg({ type: 'err', text: d.error || 'Failed to save Haroonabad delivery area.' });
        return false;
      }
      await onRefresh();
      return true;
    } catch {
      setDeliveryMsg({ type: 'err', text: 'Network error while saving Haroonabad delivery area.' });
      return false;
    }
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await handleSaveZone({
      city: 'Haroonabad',
      areaName: newArea,
      deliveryAvailable: true,
      rulesConfirmed: true,
      chargePaisa: Math.round(Number(newChargeRs) * 100),
      minOrderPaisa: Math.round(Number(newMinRs) * 100),
      freeDeliveryThresholdPaisa: newFreeRs ? Math.round(Number(newFreeRs) * 100) : null,
    });
    if (ok) {
      setNewArea('');
      setDeliveryMsg({ type: 'ok', text: 'Delivery area added.' });
    }
  };

  const confirmAllDefaultRules = async () => {
    for (const z of zones) {
      const ok = await handleSaveZone({
        ...z,
        rulesConfirmed: true,
        chargePaisa: z.chargePaisa ?? 10000,
        minOrderPaisa: z.minOrderPaisa ?? 50000,
        freeDeliveryThresholdPaisa: z.freeDeliveryThresholdPaisa ?? 300000,
      });
      if (!ok) return;
    }
    setDeliveryMsg({ type: 'ok', text: 'Standard Haroonabad delivery rules confirmed.' });
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeliveryMsg(null);
    try {
      const res = await fetch('/api/admin/slots', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ label: slotLabel, capacity: Number(slotCap), isActive: true }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setDeliveryMsg({ type: 'err', text: d.error || 'Failed to add delivery slot.' });
        return;
      }
      setSlotLabel('');
      setDeliveryMsg({ type: 'ok', text: 'Delivery slot added.' });
      await onRefresh();
    } catch {
      setDeliveryMsg({ type: 'err', text: 'Network error while adding delivery slot.' });
    }
  };

  const handleAddRider = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeliveryMsg(null);
    try {
      const res = await fetch('/api/admin/riders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: riderName,
          vehicle: riderVehicle,
          whatsapp: SM_MART_INFO.whatsappDisplay,
          isAvailable: true,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setDeliveryMsg({ type: 'err', text: d.error || 'Failed to add rider.' });
        return;
      }
      setRiderName('');
      setRiderVehicle('');
      setDeliveryMsg({ type: 'ok', text: 'Haroonabad rider added.' });
      await onRefresh();
    } catch {
      setDeliveryMsg({ type: 'err', text: 'Network error while adding rider.' });
    }
  };

  if (view === 'riders') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={handleAddRider}
          className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
        >
          <input
            required
            value={riderName}
            onChange={(e) => setRiderName(e.target.value)}
            placeholder="Rider Name"
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
          />
          <input
            required
            value={riderVehicle}
            onChange={(e) => setRiderVehicle(e.target.value)}
            placeholder="Vehicle (e.g. Honda CD-70)"
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
          />
          <button
            type="submit"
            className="h-9 px-4 rounded-lg sm-brand-gradient text-white font-semibold"
          >
            Add Haroonabad Rider
          </button>
        </form>

        {deliveryMsg && (
          <p className={`text-xs font-semibold ${deliveryMsg.type === 'ok' ? 'text-[#468619] dark:text-[#9FD35B]' : 'text-rose-600'}`}>
            {deliveryMsg.text}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {riders.map((r) => (
            <div
              key={r.id}
              className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-bold text-sm">{r.name}</p>
                <p className="text-zinc-500">{r.vehicle}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await fetch('/api/admin/riders', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${authToken}`,
                      },
                      body: JSON.stringify({ ...r, isAvailable: !r.isAvailable }),
                    });
                    if (!res.ok) {
                      const d = await res.json().catch(() => ({}));
                      setDeliveryMsg({ type: 'err', text: d.error || 'Failed to update rider status.' });
                      return;
                    }
                    await onRefresh();
                  } catch {
                    setDeliveryMsg({ type: 'err', text: 'Network error while updating rider status.' });
                  }
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold shrink-0 ${
                  r.isAvailable
                    ? 'bg-[#EEF8E4] text-[#468619] dark:bg-lime-950/60 dark:text-[#9FD35B]'
                    : 'bg-zinc-100 text-zinc-500'
                }`}
              >
                {r.isAvailable ? 'Available' : 'Off Duty'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold">Haroonabad Delivery Areas &amp; Charges</h2>
          <p className="text-xs text-zinc-500">
            Customers only see confirmed charges and free-delivery thresholds once approved below.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void confirmAllDefaultRules()}
          className="px-4 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold"
        >
          Confirm Standard Rules (Rs. 100 Fee / Rs. 3,000 Free)
        </button>
      </div>

      <form
        onSubmit={handleAddZone}
        className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs"
      >
        <input
          required
          value={newArea}
          onChange={(e) => setNewArea(e.target.value)}
          placeholder="New Haroonabad Area Name"
          className="lg:col-span-2 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
        />
        <input
          type="number"
          required
          value={newChargeRs}
          onChange={(e) => setNewChargeRs(e.target.value)}
          placeholder="Fee (Rs.)"
          className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
        />
        <input
          type="number"
          required
          value={newMinRs}
          onChange={(e) => setNewMinRs(e.target.value)}
          placeholder="Min Order (Rs.)"
          className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
        />
        <input
          type="number"
          value={newFreeRs}
          onChange={(e) => setNewFreeRs(e.target.value)}
          placeholder="Free Threshold (Rs.)"
          className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
        />
        <button
          type="submit"
          className="h-9 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold"
        >
          Add Area
        </button>
      </form>

      {deliveryMsg && (
        <p className={`text-xs font-semibold ${deliveryMsg.type === 'ok' ? 'text-[#468619] dark:text-[#9FD35B]' : 'text-rose-600'}`}>
          {deliveryMsg.text}
        </p>
      )}

      <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="p-3.5 font-semibold whitespace-nowrap">Haroonabad Area</th>
                <th className="p-3.5 font-semibold whitespace-nowrap">Status</th>
                <th className="p-3.5 font-semibold text-right whitespace-nowrap">Fee</th>
                <th className="p-3.5 font-semibold text-right whitespace-nowrap">Min Order</th>
                <th className="p-3.5 font-semibold text-right whitespace-nowrap">Free Threshold</th>
                <th className="p-3.5 font-semibold text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {zones.map((z) => (
                <tr key={z.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-950/60">
                  <td className="p-3.5 font-medium whitespace-nowrap">{z.areaName}</td>
                  <td className="p-3.5 whitespace-nowrap">
                    {z.rulesConfirmed ? (
                      <span className="text-[#468619] dark:text-[#9FD35B] font-semibold">
                        Confirmed
                      </span>
                    ) : (
                      <span className="text-amber-600 font-semibold">Unconfirmed</span>
                    )}
                  </td>
                  <td className="p-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {z.chargePaisa !== null ? formatPkr(z.chargePaisa) : 'Pending'}
                  </td>
                  <td className="p-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {z.minOrderPaisa !== null ? formatPkr(z.minOrderPaisa) : 'Pending'}
                  </td>
                  <td className="p-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {z.freeDeliveryThresholdPaisa !== null
                      ? formatPkr(z.freeDeliveryThresholdPaisa)
                      : 'None'}
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap space-x-3">
                    <button
                      type="button"
                      onClick={() =>
                        void handleSaveZone({
                          ...z,
                          deliveryAvailable: !z.deliveryAvailable,
                        })
                      }
                      className="text-[#0B7FA3] dark:text-[#44C4E8] font-semibold hover:underline"
                    >
                      {z.deliveryAvailable ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch(`/api/admin/zones/${z.id}`, {
                            method: 'DELETE',
                            headers: { Authorization: `Bearer ${authToken}` },
                          });
                          if (!res.ok) {
                            const d = await res.json().catch(() => ({}));
                            setDeliveryMsg({ type: 'err', text: d.error || 'Failed to delete area.' });
                            return;
                          }
                          await onRefresh();
                        } catch {
                          setDeliveryMsg({ type: 'err', text: 'Network error while deleting area.' });
                        }
                      }}
                      className="text-rose-600 font-semibold hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form
        onSubmit={handleAddSlot}
        className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs"
      >
        <h3 className="text-sm font-bold">Delivery Time Slots</h3>
        <div className="flex flex-wrap gap-2">
          <input
            required
            value={slotLabel}
            onChange={(e) => setSlotLabel(e.target.value)}
            placeholder="e.g. 9:00 AM – 12:00 PM"
            className="flex-1 min-w-[200px] h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
          />
          <input
            type="number"
            value={slotCap}
            onChange={(e) => setSlotCap(e.target.value)}
            className="w-24 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
          />
          <button
            type="submit"
            className="h-9 px-4 rounded-lg sm-brand-gradient text-white font-semibold"
          >
            Add Slot
          </button>
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          {slots.map((s) => (
            <span
              key={s.id}
              className="px-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
            >
              {s.label} · Cap {s.capacity}
            </span>
          ))}
        </div>
      </form>
    </div>
  );
}

export function AdminSettingsAndReportsModule({
  view,
  authToken,
  onRefresh,
}: {
  view:
    | 'brands'
    | 'customers'
    | 'payments'
    | 'coupons'
    | 'discounts'
    | 'reviews'
    | 'banners'
    | 'reports'
    | 'staff'
    | 'roles'
    | 'settings';
  authToken: string;
  onRefresh: () => Promise<void>;
}) {
  const {
    brands,
    orders,
    products,
    batches,
    coupons,
    reviews,
    banners,
    promoAnnouncement,
    setPromoAnnouncement,
    priceDropAlerts,
    staff,
    rolePermissions,
    setRolePermissions,
    sessionUser,
    settings,
    gatewayAvailability,
  } = useSmMartStore();

  const canCreateStaff = hasPermission(sessionUser?.role, rolePermissions, 'staff', 'create');
  const canEditStaff = hasPermission(sessionUser?.role, rolePermissions, 'staff', 'edit');
  const canDeleteStaff = hasPermission(sessionUser?.role, rolePermissions, 'staff', 'delete');
  const canEditRoles = hasPermission(sessionUser?.role, rolePermissions, 'roles', 'edit');

  const [brandName, setBrandName] = React.useState('');
  const [couponCode, setCouponCode] = React.useState('');
  const [couponValue, setCouponValue] = React.useState('10');
  const [bannerTitle, setBannerTitle] = React.useState(banners[0]?.title || '');
  const [bannerSub, setBannerSub] = React.useState(banners[0]?.subtitle || '');
  const [promoBadge, setPromoBadge] = React.useState(promoAnnouncement.badgeText);
  const [promoTitle, setPromoTitle] = React.useState(promoAnnouncement.title);
  const [promoDescription, setPromoDescription] = React.useState(promoAnnouncement.description);
  const [promoHighlightsText, setPromoHighlightsText] = React.useState(
    promoAnnouncement.highlights.join('\n')
  );
  const [promoCtaLabel, setPromoCtaLabel] = React.useState(promoAnnouncement.ctaLabel);
  const [promoCtaTarget, setPromoCtaTarget] = React.useState(promoAnnouncement.ctaTarget);
  const [promoSaving, setPromoSaving] = React.useState(false);
  const [promoMsg, setPromoMsg] = React.useState<string | null>(null);
  const [promoErr, setPromoErr] = React.useState<string | null>(null);

  const [customerSearch, setCustomerSearch] = React.useState('');
  const [staffSearch, setStaffSearch] = React.useState('');
  const [staffModalOpen, setStaffModalOpen] = React.useState(false);
  const [editingStaff, setEditingStaff] = React.useState<StaffMember | null>(null);
  const [staffName, setStaffName] = React.useState('');
  const [staffEmail, setStaffEmail] = React.useState('');
  const [staffPhone, setStaffPhone] = React.useState('');
  const [staffRole, setStaffRole] = React.useState<StaffRole>('picker_packer');
  const [staffPasscode, setStaffPasscode] = React.useState('');
  const [staffActive, setStaffActive] = React.useState(true);
  const [staffNotice, setStaffNotice] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [staffSaving, setStaffSaving] = React.useState(false);

  // Roles & Permissions state
  const [selectedRoleTab, setSelectedRoleTab] = React.useState<StaffRole>('super_admin');
  const [draftRoleMap, setDraftRoleMap] = React.useState<RolePermissionsMap>(() =>
    cloneRolePermissions(rolePermissions)
  );
  const [editRoleModalRole, setEditRoleModalRole] = React.useState<StaffRole | null>(null);
  const [modalRoleSet, setModalRoleSet] = React.useState<RolePermissionSet>(() =>
    createFullPermissionSet()
  );
  const [rolesSaving, setRolesSaving] = React.useState(false);
  const [rolesNotice, setRolesNotice] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [schedule, setSchedule] = React.useState(settings.weeklySchedule);
  const [tempClosed, setTempClosed] = React.useState(settings.temporarilyClosed);
  const [closureReason, setClosureReason] = React.useState(settings.closureReason);
  const [saveMsg, setSaveMsg] = React.useState<string | null>(null);
  const [discountPriceInputs, setDiscountPriceInputs] = React.useState<Record<string, string>>({});
  const [discountAlertNotice, setDiscountAlertNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    setPromoBadge(promoAnnouncement.badgeText);
    setPromoTitle(promoAnnouncement.title);
    setPromoDescription(promoAnnouncement.description);
    setPromoHighlightsText(promoAnnouncement.highlights.join('\n'));
    setPromoCtaLabel(promoAnnouncement.ctaLabel);
    setPromoCtaTarget(promoAnnouncement.ctaTarget);
  }, [promoAnnouncement]);

  React.useEffect(() => {
    setDraftRoleMap(cloneRolePermissions(rolePermissions));
  }, [rolePermissions]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const analytics = calculateAnalyticsSummary(orders, products, batches, todayIso);

  const exportCsv = () => {
    const rows = [
      ['Order Number', 'Customer', 'Area', 'Status', 'Payment', 'Total PKR', 'Date'],
      ...orders.map((o) => [
        o.orderNumber,
        o.customerName,
        o.areaName,
        o.status,
        o.paymentMethod,
        (o.finalTotalPaisa / 100).toFixed(2),
        o.createdAt,
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sm-mart-report-${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (view === 'reports') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Sales, Inventory &amp; Financial Reports</h2>
          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={exportCsv}
              className="px-3.5 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV / Excel</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">Total Sales</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">
              {formatPkr(analytics.totalSalesPaisa)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">Gross Profit</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#468619] dark:text-[#9FD35B]">
              {formatPkr(analytics.grossProfitPaisa)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">Inventory Cost Valuation</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">
              {formatPkr(analytics.inventoryCostValuationPaisa)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">COD Collected / Pending</p>
            <p className="mt-1 text-sm font-bold font-mono tabular-nums">
              {formatPkr(analytics.codCollectedPaisa)} / {formatPkr(analytics.codPendingPaisa)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Low Stock Alerts ({analytics.lowStockProducts.length})</h3>
            {analytics.lowStockProducts.map((p) => (
              <div key={p.id} className="flex justify-between gap-2">
                <span>{p.name}</span>
                <span className="font-mono font-bold text-amber-600 whitespace-nowrap">
                  {p.availableStock} {p.unit}
                </span>
              </div>
            ))}
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
            <h3 className="text-sm font-bold">
              Expiring Within 14 Days ({analytics.expiringSoonBatches.length})
            </h3>
            {analytics.expiringSoonBatches.map((b) => {
              const p = products.find((pr) => pr.id === b.productId);
              return (
                <div key={b.id} className="flex justify-between gap-2">
                  <span>
                    {p?.name || b.productId} ({b.batchNumber})
                  </span>
                  <span className="font-mono font-bold text-rose-600 whitespace-nowrap">
                    Exp: {b.expiryDate}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (view === 'settings') {
    return (
      <div className="space-y-6">
        <div className="p-6 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">Store Operating Hours &amp; Closure Controls</h2>
              <p className="text-xs text-zinc-500">
                Configure Monday–Sunday timings. Once saved, store hours appear accurately in the customer Footer and Contact page.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setSchedule((prev) =>
                  prev.map((d) => ({ ...d, isOpen: true, openTime: '08:00', closeTime: '22:00' }))
                )
              }
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
            >
              Fill 08:00 – 22:00 Daily
            </button>
          </div>

          <div className="space-y-2 text-xs">
            {schedule.map((d, idx) => (
              <div
                key={d.day}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950"
              >
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={d.isOpen}
                    onChange={(e) =>
                      setSchedule((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, isOpen: e.target.checked } : row
                        )
                      )
                    }
                    className="accent-[#0B7FA3]"
                  />
                  <span>{d.label}</span>
                </label>
                <input
                  type="time"
                  value={d.openTime}
                  disabled={!d.isOpen}
                  onChange={(e) =>
                    setSchedule((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, openTime: e.target.value } : row
                      )
                    )
                  }
                  className="h-8 px-2 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700"
                />
                <input
                  type="time"
                  value={d.closeTime}
                  disabled={!d.isOpen}
                  onChange={(e) =>
                    setSchedule((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, closeTime: e.target.value } : row
                      )
                    )
                  }
                  className="h-8 px-2 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700"
                />
                <span className="text-zinc-500">
                  {d.isOpen ? 'Open' : 'Closed'}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2 text-xs">
            <label className="inline-flex items-center gap-2 font-semibold text-rose-600">
              <input
                type="checkbox"
                checked={tempClosed}
                onChange={(e) => setTempClosed(e.target.checked)}
                className="accent-rose-600"
              />
              <span>Temporary Store Closure (Pause New Checkout Orders)</span>
            </label>
            <input
              value={closureReason}
              onChange={(e) => setClosureReason(e.target.value)}
              placeholder="Holiday / temporary closure message..."
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                setSaveMsg(null);
                try {
                  const res = await fetch('/api/admin/settings', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${authToken}`,
                    },
                    body: JSON.stringify({
                      hoursConfigured: schedule.some((s) => s.isOpen && s.openTime && s.closeTime),
                      temporarilyClosed: tempClosed,
                      closureReason,
                      weeklySchedule: schedule,
                    }),
                  });
                  if (!res.ok) {
                    const d = await res.json().catch(() => ({}));
                    setSaveMsg(d.error || 'Failed to save store settings.');
                    return;
                  }
                  await onRefresh();
                  setSaveMsg('Store settings saved and published.');
                } catch {
                  setSaveMsg('Network error while saving store settings.');
                }
              }}
              className="px-4 py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold"
            >
              Save &amp; Publish Store Settings
            </button>


          </div>
          {saveMsg && <p className="text-xs text-[#468619] dark:text-[#9FD35B]">{saveMsg}</p>}
        </div>
      </div>
    );
  }

  if (view === 'payments') {
    return (
      <div className="space-y-6">
        <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3 text-xs">
          <h2 className="text-base font-bold">Payment Gateways &amp; Privacy Status</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {Object.entries(gatewayAvailability).map(([k, gw]) => (
              <div
                key={k}
                className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
              >
                <p className="font-bold">{gw.label}</p>
                <p className={gw.enabled ? 'text-[#468619] dark:text-[#9FD35B]' : 'text-zinc-500'}>
                  {gw.enabled
                    ? 'Active'
                    : gw.reason || 'Disabled for initial launch (optional future gateway)'}
                </p>
              </div>
            ))}
          </div>
          <p className="text-zinc-500">
            Bank account credentials are kept strictly off the website. Customers are instructed: &ldquo;{SM_MART_INFO.bankTransferNotice}&rdquo;
          </p>
        </div>
        {saveMsg && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {saveMsg}
          </div>
        )}

        <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Order</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Method</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Payment Status</th>
                  <th className="p-3.5 font-semibold text-right whitespace-nowrap">Amount</th>
                  <th className="p-3.5 font-semibold text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-zinc-500">
                      Order payment records appear here once checkout orders are submitted.
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
                    <tr key={o.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-950/60">
                      <td className="p-3.5 font-mono font-bold whitespace-nowrap">{o.orderNumber}</td>
                      <td className="p-3.5 uppercase whitespace-nowrap">{o.paymentMethod}</td>
                      <td className="p-3.5 font-mono whitespace-nowrap">{o.paymentStatus}</td>
                      <td className="p-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatPkr(o.finalTotalPaisa)}
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        {o.paymentStatus !== 'paid' && o.paymentStatus !== 'cod_collected' && (
                          <button
                            type="button"
                            onClick={async () => {
                              setSaveMsg(null);
                              try {
                                const res = await fetch(`/api/admin/orders/${o.id}/status`, {
                                  method: 'POST',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    Authorization: `Bearer ${authToken}`,
                                  },
                                  body: JSON.stringify({
                                    paymentStatus: o.paymentMethod === 'cod' ? 'cod_collected' : 'paid',
                                  }),
                                });
                                if (!res.ok) {
                                  const d = await res.json().catch(() => ({}));
                                  setSaveMsg(d.error || 'Failed to update payment status.');
                                  return;
                                }
                                await onRefresh();
                              } catch {
                                setSaveMsg('Network error while updating payment status.');
                              }
                            }}
                            className="text-[#0B7FA3] dark:text-[#44C4E8] font-semibold hover:underline"
                          >
                            Mark Paid / Confirmed
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'banners') {
    const savePromoUpdate = async (
      payload: Record<string, unknown>,
      successText: string
    ) => {
      setPromoSaving(true);
      setPromoMsg(null);
      setPromoErr(null);
      try {
        const res = await fetch('/api/admin/promo-announcement', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          setPromoErr(data.error || 'Unable to update homepage announcement popup.');
          return;
        }
        if (data.promoAnnouncement) {
          setPromoAnnouncement(data.promoAnnouncement);
        }
        await onRefresh();
        setPromoMsg(successText);
      } catch {
        setPromoErr('Network error while saving homepage announcement popup.');
      } finally {
        setPromoSaving(false);
      }
    };

    return (
      <div className="space-y-6">
        <div className="p-6 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0B7FA3] dark:text-[#44C4E8]" />
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  Homepage Event &amp; Promotion Popup Modal
                </h2>
              </div>
              <p className="text-zinc-500 dark:text-zinc-400">
                Announce seasonal store events or promotions on the homepage, or toggle it off anytime.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span
                data-testid="promo-admin-status"
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                  promoAnnouncement.enabled
                    ? 'bg-[#468619]/15 text-[#468619] dark:text-[#9FD35B]'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {promoAnnouncement.enabled ? 'Active on Homepage' : 'Toggled Off (Hidden)'}
              </span>

              <button
                type="button"
                role="switch"
                aria-checked={promoAnnouncement.enabled}
                aria-label="Toggle homepage promotional popup modal"
                data-testid="promo-admin-toggle"
                disabled={promoSaving}
                onClick={() =>
                  void savePromoUpdate(
                    { enabled: !promoAnnouncement.enabled },
                    !promoAnnouncement.enabled
                      ? 'Homepage event popup turned ON.'
                      : 'Homepage event popup turned OFF.'
                  )
                }
                className={`h-9 px-4 rounded-lg font-semibold transition-colors disabled:opacity-60 ${
                  promoAnnouncement.enabled
                    ? 'border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                    : 'sm-brand-gradient text-white hover:brightness-95'
                }`}
              >
                {promoAnnouncement.enabled ? 'Turn Popup Off' : 'Turn Popup On'}
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void savePromoUpdate(
                {
                  enabled: promoAnnouncement.enabled,
                  badgeText: promoBadge,
                  title: promoTitle,
                  description: promoDescription,
                  highlights: normalizePromoHighlights(promoHighlightsText),
                  ctaLabel: promoCtaLabel,
                  ctaTarget: promoCtaTarget,
                },
                'Homepage event popup content saved.'
              );
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="promo-badge" className="block font-semibold mb-1">
                  Event / Season Badge
                </label>
                <input
                  id="promo-badge"
                  required
                  maxLength={60}
                  value={promoBadge}
                  onChange={(e) => setPromoBadge(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                />
              </div>
              <div>
                <label htmlFor="promo-title" className="block font-semibold mb-1">
                  Popup Headline
                </label>
                <input
                  id="promo-title"
                  required
                  maxLength={90}
                  value={promoTitle}
                  onChange={(e) => setPromoTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                />
              </div>
            </div>

            <div>
              <label htmlFor="promo-desc" className="block font-semibold mb-1">
                Announcement Description
              </label>
              <textarea
                id="promo-desc"
                rows={2}
                maxLength={280}
                value={promoDescription}
                onChange={(e) => setPromoDescription(e.target.value)}
                className="w-full p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
              />
            </div>

            <div>
              <label htmlFor="promo-highlights" className="block font-semibold mb-1">
                Key Highlights (one per line, max 4)
              </label>
              <textarea
                id="promo-highlights"
                rows={3}
                value={promoHighlightsText}
                onChange={(e) => setPromoHighlightsText(e.target.value)}
                className="w-full p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="promo-cta-label" className="block font-semibold mb-1">
                  Primary Button Label
                </label>
                <input
                  id="promo-cta-label"
                  required
                  maxLength={40}
                  value={promoCtaLabel}
                  onChange={(e) => setPromoCtaLabel(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                />
              </div>
              <div>
                <label htmlFor="promo-cta-target" className="block font-semibold mb-1">
                  Destination Page
                </label>
                <select
                  id="promo-cta-target"
                  value={promoCtaTarget}
                  onChange={(e) => setPromoCtaTarget(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                >
                  {PROMO_TARGET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={promoSaving}
                className="px-4 py-2 rounded-lg sm-brand-gradient text-white font-semibold disabled:opacity-60"
              >
                {promoSaving ? 'Saving...' : 'Save Event Popup'}
              </button>
              {promoMsg && (
                <p data-testid="promo-admin-msg" className="text-xs text-[#468619] dark:text-[#9FD35B]">
                  {promoMsg}
                </p>
              )}
              {promoErr && <p className="text-xs text-rose-600">{promoErr}</p>}
            </div>
          </form>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaveMsg(null);
            try {
              const res = await fetch('/api/admin/banners', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({
                  ...banners[0],
                  title: bannerTitle,
                  subtitle: bannerSub,
                  isActive: true,
                }),
              });
              if (!res.ok) {
                const d = await res.json().catch(() => ({}));
                setSaveMsg(d.error || 'Failed to update homepage banner.');
                return;
              }
              await onRefresh();
              setSaveMsg('Homepage banner updated.');
            } catch {
              setSaveMsg('Network error while updating homepage banner.');
            }
          }}
          className="p-6 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 text-xs"
        >
          <h2 className="text-base font-bold">Website Hero Banner Editor</h2>
          <div>
            <label className="block font-semibold mb-1">Hero Headline</label>
            <input
              required
              value={bannerTitle}
              onChange={(e) => setBannerTitle(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Hero Subtitle</label>
            <textarea
              rows={3}
              value={bannerSub}
              onChange={(e) => setBannerSub(e.target.value)}
              className="w-full p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg sm-brand-gradient text-white font-semibold"
          >
            Update Homepage Banner
          </button>
          {saveMsg && <p className="text-xs text-[#468619] dark:text-[#9FD35B]">{saveMsg}</p>}
        </form>
      </div>
    );
  }

  if (view === 'coupons') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaveMsg(null);
            try {
              const res = await fetch('/api/admin/coupons', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({
                  code: couponCode,
                  discountType: 'percentage',
                  value: Number(couponValue),
                  minOrderPaisa: 100000,
                  isActive: true,
                }),
              });
              if (!res.ok) {
                const d = await res.json().catch(() => ({}));
                setSaveMsg(d.error || 'Failed to create coupon.');
                return;
              }
              setCouponCode('');
              setSaveMsg('Coupon created.');
              await onRefresh();
            } catch {
              setSaveMsg('Network error while creating coupon.');
            }
          }}
          className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-3 text-xs"
        >
          <input
            required
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value)}
            placeholder="Code (e.g. HAROON10)"
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 uppercase font-mono"
          />
          <input
            type="number"
            required
            value={couponValue}
            onChange={(e) => setCouponValue(e.target.value)}
            placeholder="% Off"
            className="w-24 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
          />
          <button
            type="submit"
            className="h-9 px-4 rounded-lg sm-brand-gradient text-white font-semibold"
          >
            Create Coupon
          </button>
        </form>
        {saveMsg && <p className="text-xs text-[#0B7FA3] dark:text-[#44C4E8]">{saveMsg}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          {coupons.map((c) => (
            <div
              key={c.id}
              className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex justify-between items-center"
            >
              <div>
                <p className="font-mono font-bold text-sm">{c.code}</p>
                <p className="text-zinc-500">
                  {c.discountType === 'percentage' ? `${c.value}% Off` : formatPkr(c.value)} · Min{' '}
                  {formatPkr(c.minOrderPaisa)}
                </p>
              </div>
              <span className="font-semibold text-[#468619] dark:text-[#9FD35B]">
                {c.isActive ? 'Active' : 'Disabled'}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === 'brands') {
    return (
      <div className="space-y-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaveMsg(null);
            try {
              const res = await fetch('/api/admin/brands', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({ name: brandName }),
              });
              if (!res.ok) {
                const d = await res.json().catch(() => ({}));
                setSaveMsg(d.error || 'Failed to add brand.');
                return;
              }
              setBrandName('');
              setSaveMsg('Brand added.');
              await onRefresh();
            } catch {
              setSaveMsg('Network error while adding brand.');
            }
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            required
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder="New Brand Name"
            className="h-9 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
          />
          <button
            type="submit"
            className="h-9 px-4 rounded-lg sm-brand-gradient text-white text-xs font-semibold"
          >
            Add Brand
          </button>
        </form>
        {saveMsg && <p className="text-xs text-[#0B7FA3] dark:text-[#44C4E8] font-medium">{saveMsg}</p>}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {brands.map((b) => (
            <div
              key={b.id}
              className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-semibold"
            >
              {b.name}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === 'discounts') {
    const activeAlertCounts = countActivePriceAlertsByProduct(priceDropAlerts);
    const notifiedAlerts = priceDropAlerts.filter((a) => a.status === 'notified');

    return (
      <div className="space-y-4">
        {discountAlertNotice && (
          <div
            data-testid="admin-price-drop-notice"
            className="p-3.5 rounded-xl bg-[#EEF8E4] dark:bg-lime-950/40 border border-[#468619]/30 text-xs font-semibold text-[#468619] dark:text-[#9FD35B]"
          >
            {discountAlertNotice}
          </div>
        )}

        <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
          {products.map((p) => {
            const activeSubs = activeAlertCounts[p.id] || 0;
            const currentDealRs = p.discountPricePaisa
              ? String(Math.round(p.discountPricePaisa / 100))
              : '';
            const inputVal =
              discountPriceInputs[p.id] !== undefined
                ? discountPriceInputs[p.id]
                : currentDealRs;

            return (
              <div
                key={p.id}
                className="p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{p.name}</p>
                    {activeSubs > 0 && (
                      <span
                        data-testid={`admin-alert-count-${p.id}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-50 dark:bg-cyan-950/60 text-[#086380] dark:text-[#44C4E8] font-semibold"
                      >
                        <BellRing className="w-3 h-3" />
                        <span>
                          {activeSubs} Price {activeSubs === 1 ? 'Alert' : 'Alerts'}
                        </span>
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-zinc-500">
                    Base: {formatPkr(p.sellingPricePaisa)}
                    {p.discountPricePaisa ? ` · Deal: ${formatPkr(p.discountPricePaisa)}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      aria-label={`Deal price Rs for ${p.name}`}
                      placeholder="Deal Rs."
                      value={inputVal}
                      onChange={(e) =>
                        setDiscountPriceInputs((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      className="w-24 h-8 px-2 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const parsedRs = Number(inputVal);
                        try {
                          const res = await fetch('/api/admin/products', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${authToken}`,
                            },
                            body: JSON.stringify({
                              ...p,
                              discountPricePaisa:
                                inputVal && parsedRs > 0 ? Math.round(parsedRs * 100) : undefined,
                            }),
                          });
                          if (res.ok) {
                            const data = await res.json();
                            const count = Number(data.triggeredPriceDropCount || 0);
                            setDiscountAlertNotice(
                              count > 0
                                ? `Updated ${p.name}. Triggered ${count} price-drop email ${
                                    count === 1 ? 'notification' : 'notifications'
                                  }.`
                                : `Updated deal price for ${p.name}.`
                            );
                            await onRefresh();
                          } else {
                            const errData = await res.json().catch(() => ({}));
                            setDiscountAlertNotice(errData.error || `Could not update price for ${p.name}.`);
                          }
                        } catch {
                          setDiscountAlertNotice(`Network error while updating price for ${p.name}.`);
                        }
                      }}
                      className="h-8 px-2.5 rounded bg-[#083B4C] dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold"
                    >
                      Apply Price
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await fetch('/api/admin/products', {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${authToken}`,
                          },
                          body: JSON.stringify({ ...p, isDailyDeal: !p.isDailyDeal }),
                        });
                        if (!res.ok) {
                          const errData = await res.json().catch(() => ({}));
                          setDiscountAlertNotice(errData.error || `Failed to toggle daily deal on ${p.name}.`);
                          return;
                        }
                        await onRefresh();
                      } catch {
                        setDiscountAlertNotice(`Network error while toggling daily deal on ${p.name}.`);
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded font-semibold ${
                      p.isDailyDeal
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                    }`}
                  >
                    Daily Deal: {p.isDailyDeal ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await fetch('/api/admin/products', {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${authToken}`,
                          },
                          body: JSON.stringify({ ...p, isSpecialOffer: !p.isSpecialOffer }),
                        });
                        if (!res.ok) {
                          const errData = await res.json().catch(() => ({}));
                          setDiscountAlertNotice(errData.error || `Failed to toggle special offer on ${p.name}.`);
                          return;
                        }
                        await onRefresh();
                      } catch {
                        setDiscountAlertNotice(`Network error while toggling special offer on ${p.name}.`);
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded font-semibold ${
                      p.isSpecialOffer
                        ? 'bg-[#EEF8E4] text-[#468619] dark:bg-lime-950/60 dark:text-[#9FD35B]'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                    }`}
                  >
                    Special Offer: {p.isSpecialOffer ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {notifiedAlerts.length > 0 && (
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2 text-xs">
            <h3 className="font-bold">Triggered Price-Drop Notifications ({notifiedAlerts.length})</h3>
            {notifiedAlerts.slice(0, 10).map((al) => (
              <div key={al.id} className="flex flex-wrap justify-between gap-2 text-zinc-600 dark:text-zinc-400">
                <span>
                  {al.productName} · <span className="font-mono">{al.email}</span>
                </span>
                <span className="font-mono text-[#468619] dark:text-[#9FD35B]">
                  Dropped {formatPkr(al.subscribedPricePaisa)} →{' '}
                  {formatPkr(al.notifiedPricePaisa || al.subscribedPricePaisa)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === 'reviews') {
    return (
      <div className="space-y-3 text-xs">
        {reviews.map((r) => (
          <div
            key={r.id}
            className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4"
          >
            <div>
              <p className="font-bold">{r.authorName}</p>
              <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">{r.comment}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                setSaveMsg(null);
                try {
                  const res = await fetch(`/api/admin/reviews/${r.id}/moderate`, {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${authToken}`,
                    },
                    body: JSON.stringify({ isApproved: !r.isApproved }),
                  });
                  if (!res.ok) {
                    const d = await res.json().catch(() => ({}));
                    setSaveMsg(d.error || 'Failed to update review.');
                    return;
                  }
                  await onRefresh();
                } catch {
                  setSaveMsg('Network error while updating review.');
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 font-semibold shrink-0"
            >
              {r.isApproved ? 'Approved' : 'Hidden'}
            </button>
          </div>
        ))}
        {saveMsg && <p className="text-xs text-rose-600">{saveMsg}</p>}
      </div>
    );
  }

  if (view === 'customers') {
    const custMap = new Map<
      string,
      { name: string; whatsapp: string; areaName: string; orders: number; spend: number; lastOrderAt: string }
    >();
    for (const o of orders) {
      const key = o.whatsapp || o.customerName;
      const cur = custMap.get(key) || {
        name: o.customerName,
        whatsapp: o.whatsapp,
        areaName: o.areaName,
        orders: 0,
        spend: 0,
        lastOrderAt: o.createdAt,
      };
      cur.orders += 1;
      if (o.status !== 'cancelled' && o.status !== 'refunded') {
        cur.spend += o.finalTotalPaisa;
      }
      if (o.createdAt > cur.lastOrderAt) {
        cur.lastOrderAt = o.createdAt;
        cur.name = o.customerName;
        cur.areaName = o.areaName;
      }
      custMap.set(key, cur);
    }
    const q = customerSearch.trim().toLowerCase();
    const list = Array.from(custMap.values()).filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.whatsapp.toLowerCase().includes(q) ||
        c.areaName.toLowerCase().includes(q)
    );

    return (
      <div className="space-y-4">
        <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">Haroonabad Customers ({list.length})</h2>
              <p className="text-xs text-zinc-500">
                Order totals, WhatsApp contacts, and latest delivery area across storefront &amp; WhatsApp orders.
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customer or phone..."
                className="h-9 pl-8 pr-3 w-60 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Customer</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">WhatsApp</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Area</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Last Order</th>
                  <th className="p-3.5 font-semibold text-right whitespace-nowrap">Orders</th>
                  <th className="p-3.5 font-semibold text-right whitespace-nowrap">Total Spend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {list.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-zinc-500">
                      Customers appear here after orders are placed.
                    </td>
                  </tr>
                ) : (
                  list.map((c, idx) => (
                    <tr key={idx} className="hover:bg-zinc-50 dark:hover:bg-zinc-950/60">
                      <td className="p-3.5 font-semibold whitespace-nowrap">{c.name}</td>
                      <td className="p-3.5 font-mono whitespace-nowrap">{c.whatsapp}</td>
                      <td className="p-3.5 whitespace-nowrap">{c.areaName}</td>
                      <td className="p-3.5 font-mono whitespace-nowrap text-zinc-500">
                        {new Date(c.lastOrderAt).toLocaleDateString()}
                      </td>
                      <td className="p-3.5 text-right font-mono">{c.orders}</td>
                      <td className="p-3.5 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                        {formatPkr(c.spend)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'staff') {
    const openCreateStaff = () => {
      setEditingStaff(null);
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      setStaffRole('picker_packer');
      setStaffPasscode('');
      setStaffActive(true);
      setStaffNotice(null);
      setStaffModalOpen(true);
    };

    const openEditStaff = (member: StaffMember) => {
      setEditingStaff(member);
      setStaffName(member.name);
      setStaffEmail(member.email);
      setStaffPhone(member.phone || '');
      setStaffRole(member.role);
      setStaffPasscode('');
      setStaffActive(member.isActive);
      setStaffNotice(null);
      setStaffModalOpen(true);
    };

    const handleSaveStaff = async (e: React.FormEvent) => {
      e.preventDefault();
      setStaffNotice(null);
      setStaffSaving(true);
      try {
        const res = await fetch('/api/admin/staff', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            ...(editingStaff ? { id: editingStaff.id } : {}),
            name: staffName.trim(),
            email: staffEmail.trim(),
            phone: staffPhone.trim() || undefined,
            role: staffRole,
            isActive: staffActive,
            ...(staffPasscode.trim() ? { passcode: staffPasscode.trim() } : {}),
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStaffNotice({ type: 'err', text: d.error || 'Failed to save staff member.' });
          return;
        }
        setStaffModalOpen(false);
        setStaffNotice({
          type: 'ok',
          text: editingStaff ? `Updated ${staffName.trim()}.` : `Added ${staffName.trim()} to staff.`,
        });
        await onRefresh();
      } catch {
        setStaffNotice({ type: 'err', text: 'Network error while saving staff account.' });
      } finally {
        setStaffSaving(false);
      }
    };

    const handleDeleteStaff = async (member: StaffMember) => {
      setStaffNotice(null);
      try {
        const res = await fetch(`/api/admin/staff/${member.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStaffNotice({ type: 'err', text: d.error || 'Failed to delete staff member.' });
          return;
        }
        setStaffNotice({ type: 'ok', text: `Removed ${member.name}.` });
        await onRefresh();
      } catch {
        setStaffNotice({ type: 'err', text: 'Network error while deleting staff member.' });
      }
    };

    const q = staffSearch.trim().toLowerCase();
    const filteredStaff = staff.filter(
      (st) =>
        !q ||
        st.name.toLowerCase().includes(q) ||
        st.email.toLowerCase().includes(q) ||
        (st.phone || '').toLowerCase().includes(q) ||
        STAFF_ROLE_METADATA[st.role].label.toLowerCase().includes(q)
    );

    return (
      <div className="space-y-6">
        {staffNotice && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border ${
              staffNotice.type === 'ok'
                ? 'bg-[#EEF8E4] dark:bg-lime-950/40 border-[#468619]/30 text-[#468619] dark:text-[#9FD35B]'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600'
            }`}
          >
            {staffNotice.text}
          </div>
        )}

        <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">Staff Accounts ({filteredStaff.length})</h2>
              <p className="text-xs text-zinc-500">
                Create or edit store staff, assign RBAC roles, and set optional personal login passcodes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Search staff or role..."
                  className="h-9 pl-8 pr-3 w-56 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs"
                />
              </div>
              {canCreateStaff && (
                <button
                  type="button"
                  onClick={openCreateStaff}
                  data-testid="admin-add-staff-btn"
                  className="h-9 px-3.5 rounded-lg sm-brand-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Staff Member</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Staff Name</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Email</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Phone</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Assigned Role</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Passcode Auth</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">Status</th>
                  <th className="p-3.5 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredStaff.map((st) => {
                  const isPrimaryOwner = st.id === 'staff_admin';
                  return (
                    <tr key={st.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-950/60">
                      <td className="p-3.5 font-semibold whitespace-nowrap">
                        <span>{st.name}</span>
                        {isPrimaryOwner && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/60 text-[#086380] dark:text-[#44C4E8] text-[10px]">
                            Primary Owner
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono whitespace-nowrap text-zinc-600 dark:text-zinc-400">
                        {st.email}
                      </td>
                      <td className="p-3.5 font-mono whitespace-nowrap text-zinc-500">
                        {st.phone || '—'}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-semibold text-[#083B4C] dark:text-[#44C4E8]">
                          {STAFF_ROLE_METADATA[st.role].shortLabel}
                        </span>
                      </td>
                      <td className="p-3.5 whitespace-nowrap text-zinc-500">
                        {st.hasCustomPasscode ? (
                          <span className="inline-flex items-center gap-1 text-[#468619] dark:text-[#9FD35B] font-semibold">
                            <KeyRound className="w-3 h-3" />
                            <span>Custom Passcode</span>
                          </span>
                        ) : (
                          <span>Store Passcode</span>
                        )}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            st.isActive
                              ? 'bg-[#EEF8E4] text-[#468619] dark:bg-lime-950/60 dark:text-[#9FD35B]'
                              : 'bg-zinc-100 text-zinc-500'
                          }`}
                        >
                          {st.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canEditStaff && (
                            <button
                              type="button"
                              onClick={() => openEditStaff(st)}
                              aria-label={`Edit staff ${st.name}`}
                              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#0B7FA3] hover:text-[#0B7FA3] dark:hover:text-[#44C4E8]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteStaff && !isPrimaryOwner && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteStaff(st)}
                              aria-label={`Delete staff ${st.name}`}
                              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:border-rose-300 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {staffModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingStaff ? 'Edit Staff Member' : 'Add Staff Member'}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          >
            <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold">
                    {editingStaff ? `Edit Staff: ${editingStaff.name}` : 'Add Staff Member'}
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Assign a role and optionally set a dedicated staff passcode.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close staff modal"
                  onClick={() => setStaffModalOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveStaff} className="p-6 space-y-3.5 text-xs">
                <div>
                  <label htmlFor="staff-name" className="block font-semibold mb-1">
                    Full Name *
                  </label>
                  <input
                    id="staff-name"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="e.g. Tariq Mahmood"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="staff-email" className="block font-semibold mb-1">
                      Email Address *
                    </label>
                    <input
                      id="staff-email"
                      required
                      type="email"
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      placeholder="staff@smmart.pk"
                      className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="staff-phone" className="block font-semibold mb-1">
                      Phone / WhatsApp
                    </label>
                    <input
                      id="staff-phone"
                      value={staffPhone}
                      onChange={(e) => setStaffPhone(e.target.value)}
                      placeholder="0300-1234567"
                      className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="staff-role" className="block font-semibold mb-1">
                      RBAC Role *
                    </label>
                    <select
                      id="staff-role"
                      disabled={editingStaff?.id === 'staff_admin'}
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                      className="w-full h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 disabled:opacity-60"
                    >
                      {ALL_STAFF_ROLES.filter((r) => r !== 'super_admin').map((r) => (
                        <option key={r} value={r}>
                          {STAFF_ROLE_METADATA[r].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="staff-passcode" className="block font-semibold mb-1">
                      Personal Passcode (Optional)
                    </label>
                    <input
                      id="staff-passcode"
                      type="password"
                      minLength={6}
                      value={staffPasscode}
                      onChange={(e) => setStaffPasscode(e.target.value)}
                      placeholder={
                        editingStaff?.hasCustomPasscode ? 'Leave blank to keep' : 'Min 6 characters'
                      }
                      className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                    />
                  </div>
                </div>

                {editingStaff?.id !== 'staff_admin' && (
                  <label className="inline-flex items-center gap-2 font-medium pt-1">
                    <input
                      type="checkbox"
                      checked={staffActive}
                      onChange={(e) => setStaffActive(e.target.checked)}
                      className="accent-[#0B7FA3]"
                    />
                    <span>Account Active (Allowed to sign into Operations Portal)</span>
                  </label>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setStaffModalOpen(false)}
                    className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-zinc-700 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={staffSaving}
                    className="h-9 px-5 rounded-lg sm-brand-gradient text-white font-semibold disabled:opacity-60"
                  >
                    {staffSaving ? 'Saving...' : editingStaff ? 'Save Staff Changes' : 'Save Staff'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Full Super Admin RBAC Roles & Permissions View
  const activeRoleSet: RolePermissionSet =
    selectedRoleTab === 'super_admin'
      ? createFullPermissionSet()
      : draftRoleMap[selectedRoleTab];

  const handleToggleInlineCell = (modId: RbacModuleId, actionId: RbacAction) => {
    if (selectedRoleTab === 'super_admin' || !canEditRoles) return;
    setDraftRoleMap((prev) => {
      const next = cloneRolePermissions(prev);
      next[selectedRoleTab] = {
        ...next[selectedRoleTab],
        [modId]: {
          ...next[selectedRoleTab][modId],
          [actionId]: !next[selectedRoleTab][modId][actionId],
        },
      };
      return next;
    });
  };

  const persistRolePermissions = async (role: StaffRole, permissions: RolePermissionSet) => {
    setRolesNotice(null);
    if (role === 'super_admin') {
      setRolesNotice({
        type: 'err',
        text: 'Super Admin has locked unrestricted access across all modules and cannot be restricted.',
      });
      return false;
    }
    setRolesSaving(true);
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ role, permissions }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRolesNotice({ type: 'err', text: data.error || 'Failed to save role permissions.' });
        return false;
      }
      if (data.rolePermissions) {
        setRolePermissions(data.rolePermissions);
      } else {
        const localUpdate = updateRolePermissionsSafe(rolePermissions, role, permissions);
        setRolePermissions(localUpdate.rolePermissions);
      }
      await onRefresh();
      setRolesNotice({
        type: 'ok',
        text: `Saved permissions for ${STAFF_ROLE_METADATA[role].label}.`,
      });
      return true;
    } catch {
      setRolesNotice({ type: 'err', text: 'Network error while saving role permissions.' });
      return false;
    } finally {
      setRolesSaving(false);
    }
  };

  const openEditRoleModal = (role: StaffRole) => {
    setRolesNotice(null);
    setEditRoleModalRole(role);
    setModalRoleSet(
      role === 'super_admin'
        ? createFullPermissionSet()
        : cloneRolePermissions(draftRoleMap)[role]
    );
  };

  return (
    <div className="space-y-6">
      {rolesNotice && (
        <div
          data-testid="rbac-save-notice"
          className={`p-3 rounded-xl text-xs font-semibold border ${
            rolesNotice.type === 'ok'
              ? 'bg-[#EEF8E4] dark:bg-lime-950/40 border-[#468619]/30 text-[#468619] dark:text-[#9FD35B]'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600'
          }`}
        >
          {rolesNotice.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {ALL_STAFF_ROLES.map((roleKey) => {
          const meta = STAFF_ROLE_METADATA[roleKey];
          const permSet =
            roleKey === 'super_admin' ? createFullPermissionSet() : draftRoleMap[roleKey];
          const enabledModules = RBAC_MODULES.filter((m) => permSet[m.id]?.view).length;
          const staffCount = staff.filter((s) => s.role === roleKey).length;
          return (
            <div
              key={roleKey}
              className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-1.5">
                    {meta.isLocked ? (
                      <Lock className="w-3.5 h-3.5 text-[#0B7FA3] dark:text-[#44C4E8]" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#468619] dark:text-[#9FD35B]" />
                    )}
                    <span>{meta.label}</span>
                  </span>
                  {meta.isLocked && (
                    <span className="px-2 py-0.5 rounded bg-cyan-50 dark:bg-cyan-950/60 text-[#086380] dark:text-[#44C4E8] text-[10px] font-bold whitespace-nowrap">
                      100% Full Access
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500">{meta.description}</p>
              </div>

              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-xs">
                <span className="text-zinc-500 font-mono">
                  {enabledModules}/10 modules · {staffCount} staff
                </span>
                <button
                  type="button"
                  onClick={() => openEditRoleModal(roleKey)}
                  className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 font-semibold text-[#0B7FA3] dark:text-[#44C4E8] hover:border-[#0B7FA3]"
                >
                  {meta.isLocked ? 'View Locked Matrix' : 'Edit Role'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">Role-Based Access Control (RBAC) Matrix</h2>
              <p className="text-xs text-zinc-500">
                Select a role below to inspect or customize module-level View, Create, Edit, Delete, and Order Status permissions.
              </p>
            </div>
            {selectedRoleTab !== 'super_admin' && canEditRoles && (
              <button
                type="button"
                disabled={rolesSaving}
                onClick={() => void persistRolePermissions(selectedRoleTab, activeRoleSet)}
                data-testid="rbac-save-inline-btn"
                className="h-9 px-4 rounded-lg sm-brand-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{rolesSaving ? 'Saving...' : 'Save Permissions'}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="RBAC role tabs">
            {ALL_STAFF_ROLES.map((r) => {
              const isSelected = selectedRoleTab === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedRoleTab(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'bg-[#083B4C] text-white dark:bg-[#0B7FA3]'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  {STAFF_ROLE_METADATA[r].label}
                </button>
              );
            })}
          </div>

          {selectedRoleTab === 'super_admin' && (
            <div className="p-3 rounded-lg bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800 text-xs text-[#086380] dark:text-[#44C4E8] flex items-center gap-2 font-medium">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                Super Admin has 100% unrestricted access enabled by default across all modules and cannot be locked out.
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="p-3.5 font-semibold">Module</th>
                {RBAC_ACTIONS.map((act) => (
                  <th key={act.id} className="p-3.5 font-semibold text-center whitespace-nowrap">
                    {act.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {RBAC_MODULES.map((mod) => (
                <tr key={mod.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-950/50">
                  <td className="p-3.5 min-w-[200px]">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">{mod.label}</p>
                    <p className="text-[11px] text-zinc-500">{mod.description}</p>
                  </td>
                  {RBAC_ACTIONS.map((act) => {
                    const checked = Boolean(activeRoleSet[mod.id]?.[act.id]);
                    const locked = selectedRoleTab === 'super_admin' || !canEditRoles;
                    return (
                      <td key={act.id} className="p-3.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${STAFF_ROLE_METADATA[selectedRoleTab].shortLabel} ${mod.label} ${act.label}`}
                          checked={checked}
                          disabled={locked}
                          onChange={() => handleToggleInlineCell(mod.id, act.id)}
                          className="w-4 h-4 accent-[#0B7FA3] cursor-pointer disabled:cursor-not-allowed"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editRoleModalRole && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit Role Permissions: ${STAFF_ROLE_METADATA[editRoleModalRole].label}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">
                  {STAFF_ROLE_METADATA[editRoleModalRole].label} Permissions
                </h3>
                <p className="text-xs text-zinc-500">
                  {STAFF_ROLE_METADATA[editRoleModalRole].description}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close role permissions modal"
                onClick={() => setEditRoleModalRole(null)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {editRoleModalRole === 'super_admin' && (
                <div className="p-3 rounded-lg bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800 text-[#086380] dark:text-[#44C4E8] flex items-center gap-2 font-medium">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    Super Admin permissions are permanently enabled across all modules to prevent accidental lockout.
                  </span>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-xs">
                  <thead className="bg-zinc-50 dark:bg-zinc-950 text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                    <tr>
                      <th className="p-3 font-semibold">Module</th>
                      {RBAC_ACTIONS.map((act) => (
                        <th key={act.id} className="p-3 font-semibold text-center whitespace-nowrap">
                          {act.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {RBAC_MODULES.map((mod) => (
                      <tr key={mod.id}>
                        <td className="p-3 font-semibold">{mod.label}</td>
                        {RBAC_ACTIONS.map((act) => {
                          const checked = Boolean(modalRoleSet[mod.id]?.[act.id]);
                          const locked = editRoleModalRole === 'super_admin' || !canEditRoles;
                          return (
                            <td key={act.id} className="p-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`Modal ${STAFF_ROLE_METADATA[editRoleModalRole].shortLabel} ${mod.label} ${act.label}`}
                                checked={checked}
                                disabled={locked}
                                onChange={() => {
                                  if (locked) return;
                                  setModalRoleSet((prev) => ({
                                    ...prev,
                                    [mod.id]: {
                                      ...prev[mod.id],
                                      [act.id]: !prev[mod.id][act.id],
                                    },
                                  }));
                                }}
                                className="w-4 h-4 accent-[#0B7FA3] cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setEditRoleModalRole(null)}
                  className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-zinc-700 font-semibold"
                >
                  Cancel
                </button>
                {editRoleModalRole !== 'super_admin' && canEditRoles && (
                  <button
                    type="button"
                    disabled={rolesSaving}
                    onClick={async () => {
                      const ok = await persistRolePermissions(editRoleModalRole, modalRoleSet);
                      if (ok) {
                        setSelectedRoleTab(editRoleModalRole);
                        setEditRoleModalRole(null);
                      }
                    }}
                    className="h-9 px-5 rounded-lg sm-brand-gradient text-white font-semibold disabled:opacity-60"
                  >
                    {rolesSaving ? 'Saving...' : 'Save Role Permissions'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
