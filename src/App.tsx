import React from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { CartAndCheckout } from './components/CartAndCheckout';
import { CatalogPages } from './components/CatalogPages';
import { CustomerAccountPages } from './components/CustomerAccountPages';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { Homepage } from './components/Homepage';
import { InfoPages } from './components/InfoPages';
import { ProductDetailPage } from './components/ProductDetailPage';
import { RiderPortal } from './components/RiderPortal';
import { parseLocationState, resolveNavigationTarget } from './lib/routing';
import { useSmMartStore } from './lib/storeSync';

function getCurrentLocationState() {
  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname || '/';
  const portalPath = path === '/' && host === 'platform-sm-mart.vercel.app'
    ? '/platform-admin'
    : path === '/' && host === 'owner-sm-mart.vercel.app'
      ? '/admin'
      : path;

  return parseLocationState(
    portalPath,
    window.location.search || '',
    window.location.hash || ''
  );
}

export default function App() {
  const [loc, setLoc] = React.useState(getCurrentLocationState);
  const { initialize } = useSmMartStore();

  React.useEffect(() => {
    void initialize();
  }, [initialize]);

  React.useEffect(() => {
    const syncLocation = () => {
      setLoc(getCurrentLocationState());
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
    };
  }, []);

  const navigate = React.useCallback((path: string) => {
    const targetUrl = resolveNavigationTarget(
      path,
      window.location.search || '',
      window.location.hash || ''
    );
    const currentFull =
      (window.location.pathname || '/') +
      (window.location.search || '') +
      (window.location.hash || '');

    if (currentFull !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
    setLoc(getCurrentLocationState());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSearchSubmit = React.useCallback(
    (q: string) => {
      const target = q ? `/search?q=${encodeURIComponent(q)}` : '/shop';
      navigate(target);
    },
    [navigate]
  );

  const renderRoute = () => {
    const p = loc.pathname;

    if (p === '/') return <Homepage onNavigate={navigate} />;
    if (p === '/shop') return <CatalogPages mode="shop" onNavigate={navigate} />;
    if (p === '/categories') return <CatalogPages mode="categories" onNavigate={navigate} />;
    if (p === '/search') {
      return <CatalogPages mode="search" searchQuery={loc.searchQuery} onNavigate={navigate} />;
    }
    if (p === '/offers') return <CatalogPages mode="offers" onNavigate={navigate} />;
    if (p === '/daily-deals') return <CatalogPages mode="daily_deals" onNavigate={navigate} />;
    if (p === '/best-sellers') return <CatalogPages mode="best_sellers" onNavigate={navigate} />;
    if (p === '/new-arrivals') return <CatalogPages mode="new_arrivals" onNavigate={navigate} />;
    if (p === '/wishlist') return <CatalogPages mode="wishlist" onNavigate={navigate} />;

    if (p.startsWith('/category/')) {
      const parts = p.replace('/category/', '').split('/').filter(Boolean);
      return (
        <CatalogPages
          mode="category"
          categorySlug={parts[0]}
          subcategorySlug={parts[1]}
          onNavigate={navigate}
        />
      );
    }

    if (p.startsWith('/product/')) {
      const slug = p.replace('/product/', '').split('/')[0];
      return <ProductDetailPage slug={slug} onNavigate={navigate} />;
    }

    if (p === '/cart') return <CartAndCheckout mode="cart" onNavigate={navigate} />;
    if (p === '/checkout') return <CartAndCheckout mode="checkout" onNavigate={navigate} />;

    if (p === '/login') return <CustomerAccountPages mode="login" onNavigate={navigate} />;
    if (p === '/register') return <CustomerAccountPages mode="register" onNavigate={navigate} />;
    if (p === '/forgot-password') {
      return <CustomerAccountPages mode="forgot" onNavigate={navigate} />;
    }
    if (p === '/account') return <CustomerAccountPages mode="account" onNavigate={navigate} />;
    if (p === '/account/orders') {
      return <CustomerAccountPages mode="orders" onNavigate={navigate} />;
    }
    if (p === '/account/addresses') {
      return <CustomerAccountPages mode="addresses" onNavigate={navigate} />;
    }
    if (p === '/account/profile') {
      return <CustomerAccountPages mode="profile" onNavigate={navigate} />;
    }
    if (p === '/track' || p === '/track-order' || p.startsWith('/track/')) {
      const num = p.startsWith('/track/') ? p.replace('/track/', '').split('/')[0] : undefined;
      return <CustomerAccountPages mode="track" trackOrderNumber={num} onNavigate={navigate} />;
    }

    if (p === '/about') return <InfoPages page="about" />;
    if (p === '/contact') return <InfoPages page="contact" />;
    if (p === '/faq') return <InfoPages page="faq" />;
    if (p === '/privacy-policy') return <InfoPages page="privacy" />;
    if (p === '/terms') return <InfoPages page="terms" />;
    if (p === '/refund-policy') return <InfoPages page="refund" />;

    if (p === '/platform-admin' || p.startsWith('/platform-admin/')) {
      return <AdminDashboard onNavigate={navigate} initialLoginMode="platform" />;
    }
    if (p === '/admin' || p.startsWith('/admin/')) {
      return <AdminDashboard onNavigate={navigate} initialLoginMode="store" />;
    }
    if (p === '/rider' || p.startsWith('/rider/')) {
      return <RiderPortal onNavigate={navigate} />;
    }

    return <Homepage onNavigate={navigate} />;
  };

  if (loc.isPortal) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen flex flex-col overflow-x-clip bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
          <div className="flex-1 flex flex-col">{renderRoute()}</div>
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col overflow-x-clip bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
        <Header
          currentPath={loc.pathname}
          onNavigate={navigate}
          searchQuery={loc.searchQuery}
          onSearchSubmit={handleSearchSubmit}
        />
        <div className="flex-1">{renderRoute()}</div>
        <Footer onNavigate={navigate} />
      </div>
    </ErrorBoundary>
  );
}
