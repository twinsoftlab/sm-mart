# SM MART Firestore Security Specification

## 1. Data Invariants
1. **Identity & Role Integrity**: Customers cannot elevate their own role or write to `/admins` or `/staff`. Only the bootstrapped admin (`ranamuhammadhamid8@gmail.com` with verified email) or existing `/admins` records can manage admin/staff documents.
2. **PII Isolation**: User profiles (`/users/{userId}`), saved addresses (`/users/{userId}/addresses/{addressId}`), wishlist items, notifications, and orders (`/orders/{orderId}`) contain PII (phone/WhatsApp, email, address) and are readable/listable strictly by the owner (`userId == request.auth.uid`) or verified store admins/staff.
3. **Public Catalog vs Private Financials**: Storefront catalog collections (`categories`, `brands`, `products`, `serviceZones`, `deliverySlots`, `banners`, `storeSettings`) are publicly readable for shopping, never contain private bank account numbers or merchant secrets, and are writable strictly by admins.
4. **Order Integrity**: Customers may only create orders under their own `request.auth.uid`, starting in `new_order` status, and may only update safe customer-action keys (`cancellationRequested`, `substitutionApproved`, `updatedAt`) when not in a terminal state (`delivered`, `cancelled`, `refunded`).
5. **Temporal & ID Hardening**: Document IDs must match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), all strings enforce explicit `.size()` bounds, and timestamps use `request.time`.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/products/prod_1`
2. Customer attempting to insert themselves into `/admins/{uid}`
3. Customer reading another customer's profile `/users/other_uid`
4. Customer listing `/orders` without `where('userId', '==', uid)` filter
5. Creating an order with `userId` spoofed to another user's UID
6. Creating an order skipping directly to `status: 'delivered'`
7. Shadow-field injection on `/users/{uid}` adding `isAdmin: true`
8. Unverified email spoofing admin email (`email_verified: false`)
9. Oversized 10KB string injected into `product.name`
10. Invalid document ID `../../etc/passwd` on `/categories/{categoryId}`
11. Customer updating `finalTotalPaisa` on an existing `/orders/{orderId}`
12. Modifying a terminal `delivered` order as a non-admin customer
