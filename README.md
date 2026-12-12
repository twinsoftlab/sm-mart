# SM MART — Online Grocery Ecommerce Platform (Haroonabad, Pakistan)

**Tagline:** Your Daily Needs, Delivered Fresh.  
**Address:** Quaid-e-Azam Road, Haroonabad, Pakistan.  
**WhatsApp Support (WhatsApp Only):** 0334-8472472 (`https://wa.me/923348472472`)  
**Official Facebook:** `https://www.facebook.com/share/p/1A2sgXo7Nj/`

---

## Key Features

- **Complete Customer Website (27 Views):** Homepage, Shop All, 11 Editable Grocery Categories & Subcategories, Product Details with Weight/Unit Pricing, Live Search, Special Offers, Daily Deals, Best Sellers, New Arrivals, Shopping Cart, Wishlist, Checkout (Guest & Registered), Customer Login/Register/Password Reset, Customer Dashboard, Order Tracking (`SMM-YYYY-NNNNNN`), Saved Haroonabad Addresses, Profile, About, Contact, FAQs, Privacy Policy, Terms & Conditions, and Return & Refund Policy.
- **Haroonabad Home Delivery & Admin-Confirmed Rules:** Store hours and Haroonabad delivery charges, minimum order totals, and free delivery thresholds remain unconfirmed until configured in the Admin Dashboard.
- **Inventory & FEFO Expiry Control:** Tracks wholesale purchase cost separately from public retail pricing, logs every stock movement, enforces First-Expired-First-Out (FEFO) batch deduction, and blocks expired batches at checkout.
- **Picking, Scale Weighing & Rider Portal:** Supports real packing weight adjustment for produce/meat/loose rashan, unavailable-item substitution review, and a dedicated Haroonabad Rider Portal (`/rider`) for out-for-delivery updates and COD collection.
- **Security & Payment Privacy:** Cash on Delivery (COD) and Bank Transfer (`"Please contact SM MART on WhatsApp to confirm bank transfer details."`) are active alongside WhatsApp ordering (`0334-8472472`). Private bank account credentials are never stored or displayed publicly, and JazzCash/online gateways remain disabled for initial launch with optional future-activation support.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### First-Time Admin Setup
Set `ADMIN_PASSCODE` securely in environment variables, or navigate to `/admin` on first launch to claim an initial Store Admin Passcode. From `/admin` you can:
1. Publish weekly store operating hours under **Store Settings**.
2. Confirm Haroonabad delivery area fees and free-delivery thresholds under **Delivery Management**.
3. Manage all 11+ categories, products, stock receiving, FEFO batches, picking/weighing, and reports (CSV & print-to-PDF).

### Environment Variables
See `.env.example` for server configuration (`ADMIN_PASSCODE`, optional `GEMINI_API_KEY`). All `JAZZCASH_*` and other payment gateway variables are strictly optional and disabled for launch unless explicitly enabled.

### Testing & Build

```bash
npm run test:unit
npm run lint
npm run build
npm start
```

Database-backed tests run only when `DATABASE_URL` is set. Point it at a separate Neon branch, never at the production database, because those tests write test rows.

## Deploying to Vercel via GitHub

1. Push this repository to GitHub (`git init`, `git add .`, `git commit`, `git push`).
2. Import the GitHub repository in **Vercel** (`vercel.com/new`). Vercel automatically reads `vercel.json` (`npm run build` -> `dist/`, with `/api/*`, `/robots.txt`, and `/sitemap.xml` routed to `api/index.ts`).
3. Set Environment Variables in **Vercel Project Settings -> Environment Variables**:
   - `DATABASE_URL`: Neon PostgreSQL connection string (`postgresql://...?sslmode=require`). The tables and the starter catalogue are created automatically on the first API request.
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: from the Cloudinary dashboard. Used for product, category and banner image uploads.
   - `SESSION_SECRET`: random 32+ character string (keeps auth & tracking tokens valid across serverless invocations).
   - `ADMIN_PASSCODE`: your store administrator passcode for `/admin`. Set it before the site is public: if it is missing, the first visitor to `/admin` can claim the passcode.
   - `APP_URL`: your live Vercel URL (e.g., `https://your-site.vercel.app`) for `sitemap.xml` and `robots.txt`.
   - `GEMINI_API_KEY` (optional): enables Smart Rashan Planner & Admin Ops Advisor.
4. In **Firebase Console -> Authentication -> Settings -> Authorized domains**, add your `*.vercel.app` (and custom) domain so Google Sign-In works on the live site.

