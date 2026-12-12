import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_STAFF_ROLES,
  createFullPermissionSet,
  createPermissionSet,
  DEFAULT_ROLE_PERMISSIONS,
  hasPermission,
  RBAC_ACTIONS,
  RBAC_MODULES,
  updateRolePermissionsSafe,
} from './rbac';

test('Super Admin always has full unrestricted permissions across all modules and actions', () => {
  for (const mod of RBAC_MODULES) {
    for (const action of RBAC_ACTIONS) {
      assert.equal(
        hasPermission('super_admin', DEFAULT_ROLE_PERMISSIONS, mod.id, action.id),
        true,
        `Expected super_admin to have ${mod.id}.${action.id}`
      );
    }
  }
});

test('Super Admin permissions cannot be restricted or locked out', () => {
  const emptySet = createPermissionSet(false);
  const res = updateRolePermissionsSafe(DEFAULT_ROLE_PERMISSIONS, 'super_admin', emptySet);
  assert.equal(res.ok, false);
  for (const mod of RBAC_MODULES) {
    for (const action of RBAC_ACTIONS) {
      assert.equal(hasPermission('super_admin', res.rolePermissions, mod.id, action.id), true);
    }
  }
});

test('Sub-role permissions can be toggled and enforced cleanly', () => {
  const base = createFullPermissionSet();
  base.products.delete = false;
  base.roles.edit = false;

  const updated = updateRolePermissionsSafe(DEFAULT_ROLE_PERMISSIONS, 'store_manager', base);
  assert.equal(updated.ok, true);
  assert.equal(hasPermission('store_manager', updated.rolePermissions, 'products', 'edit'), true);
  assert.equal(hasPermission('store_manager', updated.rolePermissions, 'products', 'delete'), false);
  assert.equal(hasPermission('store_manager', updated.rolePermissions, 'roles', 'edit'), false);
});

test('Customers never pass staff permission checks', () => {
  assert.equal(hasPermission('customer', DEFAULT_ROLE_PERMISSIONS, 'dashboard', 'view'), false);
  assert.equal(hasPermission(null, DEFAULT_ROLE_PERMISSIONS, 'orders', 'view'), false);
  assert.equal(ALL_STAFF_ROLES.includes('super_admin'), true);
});
