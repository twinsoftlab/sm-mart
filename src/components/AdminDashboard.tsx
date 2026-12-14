import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  ClipboardCheck,
  Clock,
  CreditCard,
  FolderTree,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Package,
  PackageCheck,
  PackagePlus,
  Percent,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Tag,
  Ticket,
  Truck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { calculateAnalyticsSummary, formatPkr } from '../lib/commerce';
import { ADMIN_TAB_TO_RBAC_MODULE, hasPermission } from '../lib/rbac';
import { useSmMartStore } from '../lib/storeSync';
import { StaffRole } from '../lib/types';
import {
  AdminCategoriesModule,
  AdminInventoryAndExpiryModule,
  AdminPickingAndPackingModule,
  AdminProductsModule,
} from './AdminOperationsModules';
import {
  AdminDeliveryAndRidersModule,
  AdminSettingsAndReportsModule,
} from './AdminManagementModules';
import { BrandLogo } from './BrandLogo';

type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'brands'
  | 'inventory'
  | 'expiry'
  | 'receiving'
  | 'orders'
  | 'picking'
  | 'packing'
  | 'delivery'
  | 'riders'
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

const SIDEBAR_ITEMS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'orders', label: 'All Orders', icon: ClipboardCheck },
  { id: 'picking', label: 'Order Picking', icon: PackageCheck },
  { id: 'packing', label: 'Packing', icon: PackageCheck },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'categories', label: 'Categories', icon: FolderTree },
  { id: 'brands', label: 'Brands', icon: Tag },
  { id: 'inventory', label: 'Inventory', icon: Warehouse },
  { id: 'expiry', label: 'Expiry Management', icon: Clock },
  { id: 'receiving', label: 'Stock Receiving', icon: PackagePlus },
  { id: 'delivery', label: 'Delivery Areas', icon: MapPin },
  { id: 'riders', label: 'Riders', icon: Truck },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'coupons', label: 'Coupons', icon: Ticket },
  { id: 'discounts', label: 'Discounts', icon: Percent },
  { id: 'reviews', label: 'Reviews', icon: MessageSquare },
  { id: 'banners', label: 'Banners & Event Popup', icon: Sparkles },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'staff', label: 'Staff Management', icon: Users },
  { id: 'roles', label: 'Roles & Permissions', icon: Shield },
  { id: 'settings', label: 'Store Settings', icon: Settings },
];

export function AdminDashboard({ onNavigate, initialLoginMode = 'store' }: { onNavigate: (path: string) => void; initialLoginMode?: 'platform' | 'store' }) {
  const {
    sessionUser,
    authToken,
    authReady,
    setSessionAuth,
    refreshAdminData,
    logout,
    orders,
    products,
    batches,
    settings,
    zones,
    rolePermissions,
  } = useSmMartStore();

  const [activeTab, setActiveTab] = React.useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [requiresClaim, setRequiresClaim] = React.useState<boolean | null>(null);
  const [passcode, setPasscode] = React.useState('');
  const [confirmPasscode, setConfirmPasscode] = React.useState('');
  const [staffLoginEmail, setStaffLoginEmail] = React.useState(initialLoginMode === 'platform' ? 'twinsoftlab@gmail.com' : 'storeowner');
  const [bootstrapPasscode, setBootstrapPasscode] = React.useState('');
  const [selectedRole, setSelectedRole] = React.useState<StaffRole>(initialLoginMode === 'platform' ? 'super_admin' : 'store_manager');
  const loginMode = initialLoginMode;
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [authLoading, setAuthLoading] = React.useState(false);
  const [storeOwnerExists, setStoreOwnerExists] = React.useState<boolean | null>(null);
  const [storeOwnerActive, setStoreOwnerActive] = React.useState(true);
  const [storeOwnerUsername, setStoreOwnerUsername] = React.useState('storeowner');
  const [storeOwnerPassword, setStoreOwnerPassword] = React.useState('');
  const [storeOwnerPasswordConfirm, setStoreOwnerPasswordConfirm] = React.useState('');
  const [storeOwnerMessage, setStoreOwnerMessage] = React.useState<string | null>(null);

  // Gemini 4 Carbon Operations Advisor state
  const [aiQuery, setAiQuery] = React.useState('');
  const [aiLoading, setAiLoading] = React.useState(false);
  const [aiAnswer, setAiAnswer] = React.useState<string | null>(null);
  const [aiError, setAiError] = React.useState<string | null>(null);

  const isStaffAuthed = Boolean(
    authToken && sessionUser &&
    (loginMode === 'platform' ? sessionUser.role === 'super_admin' : sessionUser.role !== 'customer' && sessionUser.role !== 'super_admin')
  );

  const visibleSidebarItems = React.useMemo(
    () =>
      SIDEBAR_ITEMS.filter((item) => {
        const mod = ADMIN_TAB_TO_RBAC_MODULE[item.id] || 'dashboard';
        return hasPermission(sessionUser?.role, rolePermissions, mod, 'view');
      }),
    [sessionUser?.role, rolePermissions]
  );

  React.useEffect(() => {
    if (
      isStaffAuthed &&
      visibleSidebarItems.length > 0 &&
      !visibleSidebarItems.some((i) => i.id === activeTab)
    ) {
      setActiveTab(visibleSidebarItems[0].id);
    }
  }, [isStaffAuthed, visibleSidebarItems, activeTab]);

  React.useEffect(() => {
    fetch(loginMode === 'platform' ? '/api/auth/platform/status' : '/api/auth/store/status')
      .then((r) => r.json())
      .then((d) => setRequiresClaim(Boolean(loginMode === 'platform' && d.requiresInitialClaim)))
      .catch(() => setRequiresClaim(false));
    fetch('/api/auth/store/status')
      .then((r) => r.json())
      .then((d) => {
        setStoreOwnerExists(!Boolean(d.requiresInitialSetup));
        setStoreOwnerActive(d.active !== false);
        setStoreOwnerUsername(d.username || 'storeowner');
      })
      .catch(() => setStoreOwnerExists(null));
  }, [loginMode]);

  React.useEffect(() => {
    if (!isStaffAuthed) return;
    void refreshAdminData();
    const timer = window.setInterval(() => {
      void refreshAdminData();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [isStaffAuthed]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAdminData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleClaimOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (loginMode === 'store' && !storeOwnerExists) {
      setAuthError('Store Owner account has not been created yet. Ask Twinsoftlab Platform Admin to provision it.');
      return;
    }
    if (requiresClaim && passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthLoading(true);
    try {
      const endpoint = loginMode === 'platform'
        ? requiresClaim ? '/api/auth/platform/setup' : '/api/auth/platform/login'
        : '/api/auth/store/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginMode === 'platform'
          ? requiresClaim
            ? { bootstrapPasscode, passcode, email: 'twinsoftlab@gmail.com' }
            : { passcode, email: staffLoginEmail.trim() }
          : { username: staffLoginEmail.trim(), passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
      } else {
        setSessionAuth(data.token, { ...data.user, isFirebaseUser: false });
        setRequiresClaim(false);
        setPasscode('');
        setConfirmPasscode('');
        setBootstrapPasscode('');
        setStaffLoginEmail('');
      }
    } catch {
      setAuthError('Network error while connecting to server.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAiAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim() || !authToken) return;
    setAiLoading(true);
    setAiError(null);
    setAiAnswer(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ mode: 'ops_advisor', query: aiQuery }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Could not analyze store operations.');
      } else {
        setAiAnswer(data.answer);
      }
    } catch {
      setAiError('Network error connecting to Gemini Operations Advisor.');
    } finally {
      setAiLoading(false);
    }
  };

  // Do not flash the login form while the HTTP-only session cookie is
  // being restored after a full page refresh.
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="flex items-center gap-3 text-sm text-zinc-500">
          <span className="h-5 w-5 rounded-full border-2 border-zinc-300 border-t-[#0B7FA3] animate-spin" />
          Restoring secure session...
        </div>
      </div>
    );
  }

  if (!isStaffAuthed) {
    return (
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md p-6 sm:p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <BrandLogo variant="badge" size="md" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0B7FA3] dark:text-[#44C4E8]">
                Private Operations Access
              </p>
              <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
                {requiresClaim ? (loginMode === 'platform' ? 'Set Up Twinsoftlab Platform Admin' : 'SM MART Store Owner Login') : (loginMode === 'platform' ? 'Twinsoftlab Platform Admin Portal' : 'SM MART Store Owner Portal')}
              </h1>
              <p className="text-xs text-zinc-500 mt-0.5">
                {requiresClaim
                  ? (loginMode === 'platform' ? 'Verify the existing administrator once, then create a separate platform passcode (minimum 10 characters).' : 'Store Owner account is provisioned securely by Twinsoftlab.')
                  : 'Authorized account sign-in only.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleClaimOrLogin} className="space-y-4 text-sm">
            {requiresClaim && loginMode === 'platform' && (
              <div>
                <label htmlFor="platform-bootstrap-passcode" className="block text-xs font-semibold mb-1">Existing SM MART Admin Passcode (one-time verification) *</label>
                <input id="platform-bootstrap-passcode" type="password" required minLength={6} value={bootstrapPasscode} onChange={(e) => setBootstrapPasscode(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700" />
                <p className="text-[11px] text-zinc-500 mt-1">Used only to verify ownership before creating the separate Twinsoftlab account.</p>
              </div>
            )}
            {(!requiresClaim || loginMode === 'platform') && (
              <>


                <div>
                  <label htmlFor="admin-staff-email" className="block text-xs font-semibold mb-1">
                    {loginMode === 'platform' ? 'Platform Admin Email' : 'Store Owner Username'}
                  </label>
                  <input
                    id="admin-staff-email"
                    type={loginMode === 'platform' ? 'email' : 'text'}
                    value={loginMode === 'platform' ? 'twinsoftlab@gmail.com' : staffLoginEmail}
                    onChange={(e) => setStaffLoginEmail(e.target.value)}
                    readOnly={loginMode === 'platform'}
                    placeholder={loginMode === 'platform' ? 'twinsoftlab@gmail.com' : 'storeowner'}
                    required
                    className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="admin-passcode" className="block text-xs font-semibold mb-1">
                {requiresClaim ? 'New Platform Admin Passcode *' : loginMode === 'platform' ? 'Platform Admin Passcode *' : 'Store Owner Password *'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={loginMode === 'store' ? 10 : requiresClaim && loginMode === 'platform' ? 10 : 6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={loginMode === 'store' || requiresClaim && loginMode === 'platform' ? 'Minimum 10 characters' : 'Enter your passcode'}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
              />
            </div>

            {requiresClaim && (
              <div>
                <label htmlFor="admin-passcode-confirm" className="block text-xs font-semibold mb-1">
                  Confirm Passcode *
                </label>
                <input
                  id="admin-passcode-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700"
                />
              </div>
            )}

            {loginMode === 'store' && storeOwnerExists === false && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-3">Store Owner account is not configured yet. Twinsoftlab Platform Admin must create it first.</p>}
            {authError && (
              <p className="text-xs text-rose-600 font-medium">{authError}</p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full h-11 rounded-lg sm-brand-gradient text-white font-semibold text-sm disabled:opacity-60 transition-all"
            >
              {authLoading
                ? 'Authenticating...'
                : requiresClaim
                  ? 'Set Admin Passcode & Enter Dashboard'
                  : 'Sign In'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="w-full text-center text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
          >
            Return to SM MART Storefront
          </button>
        </div>
      </div>
    );
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const analytics = calculateAnalyticsSummary(orders, products, batches, todayIso);
  const unconfirmedZonesCount = zones.filter((z) => !z.rulesConfirmed).length;
  const uniqueCustomersCount = new Set(orders.map((o) => o.whatsapp || o.userId)).size;
  const deliveryCompletionRate =
    analytics.totalOrders > 0
      ? Math.round((analytics.deliveredOrders / analytics.totalOrders) * 100)
      : 0;

  const currentTabItem = SIDEBAR_ITEMS.find((i) => i.id === activeTab);

  return (
    <div className="min-h-screen bg-zinc-50/70 dark:bg-zinc-950 flex flex-col lg:flex-row">
      {/* Mobile Header Bar */}
      <div className="lg:hidden sticky top-0 z-30 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo variant="badge" size="sm" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#0B7FA3] dark:text-[#44C4E8] uppercase">
              SM MART Admin
            </p>
            <p className="text-sm font-semibold truncate">{currentTabItem?.label || 'Dashboard'}</p>
          </div>
        </div>
        <button
          type="button"
          aria-label={mobileNavOpen ? 'Close admin menu' : 'Open admin menu'}
          onClick={() => setMobileNavOpen((prev) => !prev)}
          className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200"
        >
          {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Fixed-Width Left Operations Sidebar (256px on Desktop) */}
      <aside
        className={`${
          mobileNavOpen ? 'block' : 'hidden'
        } lg:block w-full lg:w-64 shrink-0 bg-white dark:bg-zinc-900 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto`}
      >
        <div className="p-4 space-y-4">
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandLogo variant="badge" size="sm" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#0B7FA3] dark:text-[#44C4E8] uppercase tracking-wider">
                    SM MART Admin
                  </p>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {sessionUser?.name}
                  </p>
                  <p className="text-[11px] font-mono text-zinc-500 uppercase truncate">
                    {sessionUser?.role.replace(/_/g, ' ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                title="Sign out"
                aria-label="Sign out of Admin"
                className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {loginMode === 'platform' && sessionUser?.role === 'super_admin' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setStoreOwnerMessage(null);
                if (storeOwnerPassword.length < 10) { setStoreOwnerMessage('Use at least 10 characters for the Store Owner password.'); return; }
                if (storeOwnerPassword !== storeOwnerPasswordConfirm) { setStoreOwnerMessage('Passwords do not match.'); return; }
                setAuthLoading(true);
                try {
                  const response = await fetch('/api/auth/store/setup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username: storeOwnerUsername, passcode: storeOwnerPassword }),
                  });
                  const result = await response.json();
                  if (!response.ok) setStoreOwnerMessage(result.error || 'Could not create Store Owner account.');
                  else {
                    setStoreOwnerExists(true);
                    setStoreOwnerPassword('');
                    setStoreOwnerPasswordConfirm('');
                    setStoreOwnerMessage('Store Owner account created successfully. Share the username and password securely with the store owner.');
                  }
                } catch { setStoreOwnerMessage('Network error while creating Store Owner account.'); }
                finally { setAuthLoading(false); }
              }}
              className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 space-y-2"
            >
              <p className="text-xs font-bold">SM MART Store Owner Account</p>
              <p className="text-[11px] text-zinc-500">{storeOwnerExists ? 'Account already provisioned.' : 'Create the client login without an email address.'}</p>
              {!storeOwnerExists && <>
                <label className="block text-[11px] font-medium">Username</label>
                <input value={storeOwnerUsername} onChange={(e) => setStoreOwnerUsername(e.target.value)} required minLength={4} maxLength={32} className="w-full h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs" />
                <label className="block text-[11px] font-medium">Set password (10+ characters)</label>
                <input type="password" value={storeOwnerPassword} onChange={(e) => setStoreOwnerPassword(e.target.value)} required minLength={10} className="w-full h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs" />
                <label className="block text-[11px] font-medium">Confirm password</label>
                <input type="password" value={storeOwnerPasswordConfirm} onChange={(e) => setStoreOwnerPasswordConfirm(e.target.value)} required minLength={10} className="w-full h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs" />
                <button type="submit" disabled={authLoading} className="w-full rounded-lg sm-brand-gradient text-white py-2 text-xs font-semibold disabled:opacity-60">{authLoading ? 'Creating...' : 'Create Store Owner Login'}</button>
              </>}
              {storeOwnerExists && (
                <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-700">
                  <p className={`text-[11px] font-semibold ${storeOwnerActive ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {storeOwnerActive ? 'Store Owner access is active.' : 'Store Owner access is suspended. Store data is preserved.'}
                  </p>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={async () => {
                      const nextActive = !storeOwnerActive;
                      const confirmed = window.confirm(nextActive
                        ? 'Restore Store Owner login access?'
                        : 'Reclaim this store now? Store Owner will lose dashboard access. Products, orders and customer data will remain safe.');
                      if (!confirmed) return;
                      setAuthLoading(true);
                      setStoreOwnerMessage(null);
                      try {
                        const response = await fetch('/api/auth/store/access', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                          body: JSON.stringify({ active: nextActive }),
                        });
                        const result = await response.json();
                        if (!response.ok) setStoreOwnerMessage(result.error || 'Could not update Store Owner access.');
                        else {
                          setStoreOwnerActive(nextActive);
                          setStoreOwnerMessage(result.message || 'Store Owner access updated.');
                        }
                      } catch { setStoreOwnerMessage('Network error while updating Store Owner access.'); }
                      finally { setAuthLoading(false); }
                    }}
                    className={`w-full rounded-lg py-2 text-xs font-semibold text-white disabled:opacity-60 ${storeOwnerActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                  >
                    {authLoading ? 'Please wait...' : storeOwnerActive ? 'Reclaim Store' : 'Restore Store Owner Access'}
                  </button>
                </div>
              )}
              {storeOwnerMessage && <p className="text-[11px] text-zinc-600 dark:text-zinc-300">{storeOwnerMessage}</p>}
            </form>
          )}

          <nav aria-label="Admin dashboard modules" className="space-y-1">
            {visibleSidebarItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium text-left transition-colors whitespace-nowrap ${
                    active
                      ? 'sm-brand-gradient text-white font-semibold shadow-xs'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'orders' && analytics.pendingOrders > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {analytics.pendingOrders}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Main Content Workspace (Consistent 24px padding on sm+, zero horizontal overflow) */}
      <main className="flex-1 min-w-0 overflow-x-hidden p-4 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
              {currentTabItem?.label || 'Dashboard'}
            </h1>
            <p className="text-xs text-zinc-500">
              Quaid-e-Azam Road, Haroonabad · Live Store Operations
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Sync Data</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Reload this page and restore the active admin session"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Page</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/rider')}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              Rider Portal
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              View Storefront
            </button>
          </div>
        </div>

        {/* Overview Dashboard */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {(!settings.hoursConfigured || unconfirmedZonesCount > 0) && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Store Setup Required Before Publishing Charges or Hours</p>
                    <p className="text-amber-800 dark:text-amber-300 mt-0.5">
                      {!settings.hoursConfigured && 'Store operating hours are not yet published. '}
                      {unconfirmedZonesCount > 0 &&
                        `${unconfirmedZonesCount} Haroonabad delivery area(s) need fee/threshold confirmation.`}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  {!settings.hoursConfigured && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold"
                    >
                      Configure Hours
                    </button>
                  )}
                  {unconfirmedZonesCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('delivery')}
                      className="px-3 py-1.5 rounded-lg bg-[#0B7FA3] hover:bg-[#096A88] text-white font-semibold transition-colors"
                    >
                      Confirm Delivery Fees
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 12 Core Grocery KPIs */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Sales', value: formatPkr(analytics.totalSalesPaisa) },
                { label: 'Total Orders', value: String(analytics.totalOrders) },
                { label: 'Gross Profit', value: formatPkr(analytics.grossProfitPaisa) },
                { label: 'Inventory Valuation', value: formatPkr(analytics.inventoryCostValuationPaisa) },
                { label: 'Pending Orders', value: String(analytics.pendingOrders) },
                { label: 'Low Stock Products', value: String(analytics.lowStockProducts.length) },
                { label: 'Expiring Soon (14d)', value: String(analytics.expiringSoonBatches.length) },
                { label: 'Expired Batches', value: String(analytics.expiredBatches.length) },
                { label: 'Unique Customers', value: String(uniqueCustomersCount) },
                { label: 'COD Collected', value: formatPkr(analytics.codCollectedPaisa) },
                { label: 'COD Pending', value: formatPkr(analytics.codPendingPaisa) },
                { label: 'Delivery Completion', value: `${deliveryCompletionRate}%` },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                >
                  <p className="text-xs text-zinc-500">{kpi.label}</p>
                  <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50">
                    {kpi.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Gemini 4 Carbon High-Thinking Operations Advisor */}
            <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="flex items-center gap-2">
                <BrainCircuit className="w-5 h-5 text-[#0B7FA3] dark:text-[#44C4E8]" />
                <div>
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    SM MART Operations Strategist (High Thinking)
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Ask for FEFO clearance markdown suggestions, Haroonabad stock replenishment priorities, or category margin planning.
                  </p>
                </div>
              </div>

              <form onSubmit={handleAiAnalyze} className="flex flex-col sm:flex-row gap-2">
                <input
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                  placeholder="e.g. Which items are near expiry or low stock and need restock in Haroonabad?"
                  className="flex-1 h-10 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs"
                />
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="h-10 px-4 rounded-lg sm-brand-gradient text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60 transition-all"
                >
                  {aiLoading ? 'Analyzing...' : 'Analyze Store Ops'}
                </button>
              </form>

              {aiError && <p className="text-xs text-amber-700 dark:text-amber-400">{aiError}</p>}
              {aiAnswer && (
                <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed">
                  {aiAnswer}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'products' && (
          <AdminProductsModule authToken={authToken!} onRefresh={refreshAdminData} />
        )}
        {activeTab === 'categories' && (
          <AdminCategoriesModule authToken={authToken!} onRefresh={refreshAdminData} />
        )}
        {(activeTab === 'inventory' || activeTab === 'expiry' || activeTab === 'receiving') && (
          <AdminInventoryAndExpiryModule
            view={activeTab}
            authToken={authToken!}
            onRefresh={refreshAdminData}
          />
        )}
        {(activeTab === 'orders' || activeTab === 'picking' || activeTab === 'packing') && (
          <AdminPickingAndPackingModule
            view={activeTab}
            authToken={authToken!}
            onRefresh={refreshAdminData}
          />
        )}
        {(activeTab === 'delivery' || activeTab === 'riders') && (
          <AdminDeliveryAndRidersModule
            view={activeTab}
            authToken={authToken!}
            onRefresh={refreshAdminData}
          />
        )}
        {(activeTab === 'brands' ||
          activeTab === 'customers' ||
          activeTab === 'payments' ||
          activeTab === 'coupons' ||
          activeTab === 'discounts' ||
          activeTab === 'reviews' ||
          activeTab === 'banners' ||
          activeTab === 'reports' ||
          activeTab === 'staff' ||
          activeTab === 'roles' ||
          activeTab === 'settings') && (
          <AdminSettingsAndReportsModule
            view={activeTab}
            authToken={authToken!}
            onRefresh={refreshAdminData}
          />
        )}
      </main>
    </div>
  );
}
