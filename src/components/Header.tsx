import React from 'react';
import {
  Heart,
  MapPin,
  Menu,
  MessageCircle,
  Moon,
  Search,
  ShoppingCart,
  Sun,
  User,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl, formatPkr } from '../lib/commerce';
import { useSmMartStore } from '../lib/storeSync';
import { SM_MART_INFO } from '../lib/types';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  searchQuery: string;
  onSearchSubmit: (q: string) => void;
}

export function Header({
  currentPath,
  onNavigate,
  searchQuery,
  onSearchSubmit,
}: HeaderProps) {
  const [localQuery, setLocalQuery] = React.useState(searchQuery);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const {
    cart,
    wishlistIds,
    zones,
    selectedAreaId,
    setSelectedAreaId,
    sessionUser,
    darkMode,
    toggleDarkMode,
  } = useSmMartStore();

  React.useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotalPaisa = cart.reduce(
    (sum, item) => sum + Math.round(item.unitPricePaisa * item.quantity),
    0
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit(localQuery.trim());
    setMobileMenuOpen(false);
  };

  const navLinks = [
    { label: 'Shop All', path: '/shop' },
    { label: 'Categories', path: '/categories' },
    { label: 'Deals', path: '/daily-deals' },
    { label: 'Track Order', path: '/track' },
    { label: 'About Us', path: '/about' },
  ];

  return (
    <header className="sticky top-0 z-40 no-print">
      {/* Slim brand cyan-to-leaf utility bar (desktop/tablet) matching SM MART logo theme */}
      <div className="hidden md:block bg-gradient-to-r from-[#074B61] via-[#0B677C] to-[#236A37] dark:from-zinc-950 dark:via-zinc-950 dark:to-zinc-950 text-cyan-50 border-b border-cyan-950/30 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-6 h-9 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-4 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-cyan-50 whitespace-nowrap shrink-0">
              <MapPin className="w-3.5 h-3.5 text-[#68D6F2] shrink-0" />
              <span>Quaid-e-Azam Road, Haroonabad, Pakistan</span>
            </span>
            <span aria-hidden="true" className="text-cyan-400/50 dark:text-zinc-700">
              |
            </span>
            <a
              href={buildWhatsAppUrl('general')}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`WhatsApp Support Only: ${SM_MART_INFO.whatsappDisplay}`}
              className="inline-flex items-center gap-1.5 text-cyan-50 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#A8DE64] shrink-0" />
              <span>WhatsApp Only: {SM_MART_INFO.whatsappDisplay}</span>
            </a>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5">
              <label htmlFor="header-area" className="sr-only">
                Haroonabad delivery area
              </label>
              <select
                id="header-area"
                value={selectedAreaId}
                onChange={(e) => setSelectedAreaId(e.target.value)}
                className="text-xs font-medium bg-[#0A5A70] dark:bg-zinc-900 text-cyan-50 border border-cyan-300/30 dark:border-zinc-700 rounded px-2 py-0.5 max-w-[190px] truncate focus:outline-none focus:ring-1 focus:ring-[#3AB9DC]"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id} className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100">
                    {z.areaName}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-1 rounded text-cyan-100 hover:bg-white/15 dark:hover:bg-zinc-800 transition-colors"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Main White Navigation Bar */}
      <div className="bg-white/95 dark:bg-zinc-950/95 backdrop-blur border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
          {/* Zone 1: Brand Wordmark + Nav Links */}
          <div className="flex items-center gap-1.5 sm:gap-5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-1.5 sm:p-2 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <a
              href="/"
              aria-label="SM MART Home"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/');
              }}
              className="whitespace-nowrap shrink-0"
            >
              <BrandLogo variant="navbar" size="md" />
            </a>

            <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-5 shrink-0">
              {navLinks.map((link) => {
                const active = currentPath === link.path;
                return (
                  <a
                    key={link.path}
                    href={link.path}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(link.path);
                    }}
                    className={`text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'text-[#0B7FA3] dark:text-[#44C4E8] underline underline-offset-4 font-semibold'
                        : 'text-zinc-700 dark:text-zinc-300 hover:text-[#0B7FA3] dark:hover:text-white'
                    }`}
                  >
                    {link.label}
                  </a>
                );
              })}
            </nav>
          </div>

          {/* Zone 2: Pill Search Bar */}
          <form onSubmit={handleSubmit} className="hidden lg:block relative flex-1 max-w-md">
            <label htmlFor="header-search" className="sr-only">
              Search groceries
            </label>
            <input
              id="header-search"
              type="search"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Search for groceries, household items..."
              className="w-full h-9 pl-9 pr-4 text-sm rounded-full bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#0B7FA3] focus:bg-white dark:focus:bg-zinc-950 transition-colors"
            />
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5 pointer-events-none" />
          </form>

          {/* Zone 3: Account, Wishlist & Green Cart Action */}
          <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="md:hidden p-1.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onNavigate(sessionUser ? '/account' : '/login')}
              aria-label={sessionUser ? `Account: ${sessionUser.name}` : 'My Account / Login'}
              className="inline-flex items-center gap-1.5 p-1.5 sm:px-2 sm:py-1.5 rounded-lg text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <User className="w-4 h-4" />
              <span className="hidden sm:inline max-w-[90px] truncate">
                {sessionUser ? sessionUser.name.split(' ')[0] : 'Account'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/wishlist')}
              aria-label={`Wishlist (${wishlistIds.length})`}
              className="relative inline-flex items-center gap-1.5 p-1.5 sm:px-2 sm:py-1.5 rounded-lg text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Heart className="w-4 h-4" />
              <span className="hidden sm:inline">Wishlist</span>
              <span className="tabular-nums font-mono text-[11px] font-semibold text-[#0B7FA3] dark:text-[#44C4E8]">
                {wishlistIds.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/cart')}
              aria-label={`Shopping Cart (${cartCount} items)`}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm-brand-gradient text-white text-xs font-semibold transition-all whitespace-nowrap shrink-0 shadow-xs"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline leading-tight">Cart</span>
              <span className="tabular-nums font-mono bg-black/20 px-1.5 py-0.5 rounded text-[11px]">
                {cartCount > 0 ? formatPkr(cartSubtotalPaisa) : 'Rs. 0'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-4 space-y-4">
          <form onSubmit={handleSubmit} className="relative">
            <label htmlFor="mobile-search" className="sr-only">
              Search groceries
            </label>
            <input
              id="mobile-search"
              type="search"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Search SM MART groceries..."
              className="w-full h-10 pl-9 pr-3 text-sm rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-3 pointer-events-none" />
          </form>

          <div>
            <label
              htmlFor="mobile-area"
              className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1"
            >
              Haroonabad Delivery Area
            </label>
            <select
              id="mobile-area"
              value={selectedAreaId}
              onChange={(e) => setSelectedAreaId(e.target.value)}
              className="w-full h-10 px-3 text-sm rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.areaName}
                </option>
              ))}
            </select>
          </div>

          <nav className="grid grid-cols-2 gap-2">
            {[
              ...navLinks,
              { label: 'Special Offers', path: '/offers' },
              { label: 'Best Sellers', path: '/best-sellers' },
              { label: 'New Arrivals', path: '/new-arrivals' },
            ].map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  onNavigate(item.path);
                  setMobileMenuOpen(false);
                }}
                className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
