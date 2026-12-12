import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isHiddenPortalPath,
  parseLocationState,
  resolveNavigationTarget,
} from './routing.ts';

test('parseLocationState resolves hidden admin and rider portals via hash and query parameters', () => {
  assert.deepEqual(parseLocationState('/', '', '#/admin'), {
    pathname: '/admin',
    searchQuery: '',
    isPortal: true,
    portalMode: 'hash',
  });

  assert.deepEqual(parseLocationState('/', '?portal=admin', ''), {
    pathname: '/admin',
    searchQuery: '',
    isPortal: true,
    portalMode: 'query',
  });

  assert.deepEqual(parseLocationState('/', '', '#/rider'), {
    pathname: '/rider',
    searchQuery: '',
    isPortal: true,
    portalMode: 'hash',
  });

  assert.deepEqual(parseLocationState('/', '?portal=rider', ''), {
    pathname: '/rider',
    searchQuery: '',
    isPortal: true,
    portalMode: 'query',
  });

  assert.deepEqual(parseLocationState('/admin', '', ''), {
    pathname: '/admin',
    searchQuery: '',
    isPortal: true,
    portalMode: 'path',
  });
});

test('parseLocationState resolves public storefront routes without exposing portal mode', () => {
  assert.deepEqual(parseLocationState('/', '', ''), {
    pathname: '/',
    searchQuery: '',
    isPortal: false,
    portalMode: 'path',
  });

  assert.deepEqual(parseLocationState('/search', '?q=basmati', ''), {
    pathname: '/search',
    searchQuery: 'basmati',
    isPortal: false,
    portalMode: 'path',
  });

  assert.equal(isHiddenPortalPath('/'), false);
  assert.equal(isHiddenPortalPath('/shop'), false);
  assert.equal(isHiddenPortalPath('/admin'), true);
  assert.equal(isHiddenPortalPath('/rider'), true);
});

test('resolveNavigationTarget preserves query/hash portal routing and clears portal params on storefront return', () => {
  assert.equal(resolveNavigationTarget('/rider', '?portal=admin', ''), '/?portal=rider');
  assert.equal(resolveNavigationTarget('/admin', '?portal=rider', ''), '/?portal=admin');
  assert.equal(resolveNavigationTarget('/rider', '', '#/admin'), '/#/rider');
  assert.equal(resolveNavigationTarget('/admin', '', '#/rider'), '/#/admin');
  assert.equal(resolveNavigationTarget('/', '?portal=admin', ''), '/');
  assert.equal(resolveNavigationTarget('/', '', '#/admin'), '/');
  assert.equal(resolveNavigationTarget('/shop', '?portal=admin', ''), '/shop');
});
