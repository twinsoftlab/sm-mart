import {
  RbacAction,
  RbacModuleId,
  RolePermissionSet,
  RolePermissionsMap,
  StaffRole,
} from './types.js';

export const RBAC_MODULES: { id: RbacModuleId; label: string; description: string }[] = [
  { id: 'dashboard', label: 'Dashboard', description: 'Store KPIs, sales metrics, and ops strategist' },
  { id: 'orders', label: 'Orders', description: 'All orders, picking, scale weighing, packing, and dispatch' },
  { id: 'products', label: 'Products / Inventory', description: 'Catalog, stock batches, FEFO expiry, receiving' },
  { id: 'categories', label: 'Categories', description: 'Categories, subcategories, and brands' },
  { id: 'customers', label: 'Customers', description: 'Customer directory, order counts, and reviews' },
  { id: 'riders', label: 'Riders & Delivery', description: 'Haroonabad delivery areas, slots, and riders' },
  { id: 'banners', label: 'Deals / Banners', description: 'Coupons, price-drop deals, banners, and promo modal' },
  { id: 'settings', label: 'Store Settings', description: 'Store hours, closure controls, and payments' },
  { id: 'reports', label: 'Reports', description: 'Sales, inventory valuation, and CSV/PDF exports' },
  { id: 'roles', label: 'Roles & Permissions', description: 'Platform role and permission controls' },
  { id: 'staff', label: 'Staff Management', description: 'Store staff accounts and daily access' },
];

export const RBAC_ACTIONS: { id: RbacAction; label: string }[] = [
  { id: 'view', label: 'View' },
  { id: 'create', label: 'Create' },
  { id: 'edit', label: 'Edit' },
  { id: 'delete', label: 'Delete' },
  { id: 'update_order_status', label: 'Update Order Status' },
];

export const STAFF_ROLE_METADATA: Record<
  StaffRole,
  { label: string; shortLabel: string; description: string; isLocked?: boolean }
> = {
  super_admin: {
    label: 'Platform Super Admin (Twinsoftlab)',
    shortLabel: 'Platform Super Admin',
    description: 'Twinsoftlab platform owner. Full platform control; protected from client-side changes.',
    isLocked: true,
  },
  store_manager: {
    label: 'Store Admin (SM MART Client)',
    shortLabel: 'Store Admin',
    description: 'Client-facing daily store management: products, stock, orders, customers, banners, staff, and store reports.',
  },
  inventory_clerk: {
    label: 'Inventory Clerk',
    shortLabel: 'Inventory Clerk',
    description: 'Handles stock receiving, FEFO expiry checks, stock counts, and damaged write-offs.',
  },
  picker_packer: {
    label: 'Order Operator (Picker / Packer)',
    shortLabel: 'Order Operator',
    description: 'Processes orders, records scale weights, handles substitutions, and packs dispatches.',
  },
  rider: {
    label: 'Haroonabad Rider',
    shortLabel: 'Rider',
    description: 'Views assigned delivery runs, marks orders delivered, and logs COD collections.',
  },
};

export const ALL_STAFF_ROLES: StaffRole[] = [
  'super_admin',
  'store_manager',
  'inventory_clerk',
  'picker_packer',
  'rider',
];

export function createPermissionSet(fill = false): RolePermissionSet {
  const out = {} as RolePermissionSet;
  for (const mod of RBAC_MODULES) {
    out[mod.id] = {
      view: fill,
      create: fill,
      edit: fill,
      delete: fill,
      update_order_status: fill,
    };
  }
  return out;
}

export function createFullPermissionSet(): RolePermissionSet {
  return createPermissionSet(true);
}

function buildRoleSet(
  overrides: Partial<Record<RbacModuleId, Partial<Record<RbacAction, boolean>>>>
): RolePermissionSet {
  const base = createPermissionSet(false);
  for (const [mod, actions] of Object.entries(overrides) as [
    RbacModuleId,
    Partial<Record<RbacAction, boolean>>,
  ][]) {
    base[mod] = {
      ...base[mod],
      ...actions,
    };
  }
  return base;
}

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionsMap = {
  super_admin: createFullPermissionSet(),
  store_manager: buildRoleSet({
    dashboard: { view: true },
    orders: { view: true, create: true, edit: true, delete: false, update_order_status: true },
    products: { view: true, create: true, edit: true, delete: true, update_order_status: false },
    categories: { view: true, create: true, edit: true, delete: true, update_order_status: false },
    customers: { view: true, create: false, edit: true, delete: false, update_order_status: false },
    riders: { view: true, create: true, edit: true, delete: true, update_order_status: false },
    banners: { view: true, create: true, edit: true, delete: true, update_order_status: false },
    settings: { view: true, create: true, edit: true, delete: false, update_order_status: false },
    reports: { view: true, create: false, edit: false, delete: false, update_order_status: false },
    roles: { view: false, create: false, edit: false, delete: false, update_order_status: false },
    staff: { view: true, create: true, edit: true, delete: true, update_order_status: false },
  }),
  inventory_clerk: buildRoleSet({
    dashboard: { view: true },
    orders: { view: false },
    products: { view: true, create: true, edit: true, delete: false },
    categories: { view: true },
    reports: { view: true },
  }),
  picker_packer: buildRoleSet({
    dashboard: { view: true },
    orders: { view: true, edit: true, update_order_status: true },
    products: { view: true },
    customers: { view: true },
    riders: { view: true },
  }),
  rider: buildRoleSet({
    dashboard: { view: true },
    orders: { view: true, update_order_status: true },
    riders: { view: true },
  }),
};

export function cloneRolePermissions(map: RolePermissionsMap): RolePermissionsMap {
  const cloned = {} as RolePermissionsMap;
  for (const role of ALL_STAFF_ROLES) {
    if (role === 'super_admin') {
      cloned[role] = createFullPermissionSet();
    } else {
      const source = map[role] || DEFAULT_ROLE_PERMISSIONS[role];
      const modMap = {} as RolePermissionSet;
      for (const mod of RBAC_MODULES) {
        modMap[mod.id] = {
          view: Boolean(source?.[mod.id]?.view),
          create: Boolean(source?.[mod.id]?.create),
          edit: Boolean(source?.[mod.id]?.edit),
          delete: Boolean(source?.[mod.id]?.delete),
          update_order_status: Boolean(source?.[mod.id]?.update_order_status),
        };
      }
      cloned[role] = modMap;
    }
  }
  return cloned;
}

export function hasPermission(
  role: 'customer' | StaffRole | undefined | null,
  permissionsMap: RolePermissionsMap | undefined | null,
  module: RbacModuleId,
  action: RbacAction
): boolean {
  if (!role || role === 'customer') return false;
  if (role === 'super_admin') return true;
  const source = permissionsMap?.[role] || DEFAULT_ROLE_PERMISSIONS[role];
  return Boolean(source?.[module]?.[action]);
}

export function updateRolePermissionsSafe(
  currentMap: RolePermissionsMap,
  targetRole: StaffRole,
  nextSet: RolePermissionSet
): { ok: true; rolePermissions: RolePermissionsMap } | { ok: false; error: string; rolePermissions: RolePermissionsMap } {
  const normalized = cloneRolePermissions(currentMap);
  if (targetRole === 'super_admin') {
    return {
      ok: false,
      error: 'Super Admin has locked unrestricted access across all modules and cannot be restricted.',
      rolePermissions: normalized,
    };
  }
  const merged = createPermissionSet(false);
  for (const mod of RBAC_MODULES) {
    merged[mod.id] = {
      view: Boolean(nextSet?.[mod.id]?.view),
      create: Boolean(nextSet?.[mod.id]?.create),
      edit: Boolean(nextSet?.[mod.id]?.edit),
      delete: Boolean(nextSet?.[mod.id]?.delete),
      update_order_status: Boolean(nextSet?.[mod.id]?.update_order_status),
    };
  }
  normalized[targetRole] = merged;
  return { ok: true, rolePermissions: normalized };
}

export const ADMIN_TAB_TO_RBAC_MODULE: Record<string, RbacModuleId> = {
  overview: 'dashboard',
  products: 'products',
  categories: 'categories',
  brands: 'categories',
  inventory: 'products',
  expiry: 'products',
  receiving: 'products',
  orders: 'orders',
  picking: 'orders',
  packing: 'orders',
  delivery: 'riders',
  riders: 'riders',
  customers: 'customers',
  payments: 'settings',
  coupons: 'banners',
  discounts: 'banners',
  reviews: 'customers',
  banners: 'banners',
  reports: 'reports',
  staff: 'staff',
  roles: 'roles',
  settings: 'settings',
};
