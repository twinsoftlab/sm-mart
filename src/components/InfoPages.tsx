import React from 'react';
import { ExternalLink, MapPin, MessageCircle, ShieldCheck } from 'lucide-react';
import { buildWhatsAppUrl } from '../lib/commerce';
import { STORE_GALLERY_IMAGES } from '../lib/seedData';
import { useSmMartStore } from '../lib/storeSync';
import { SM_MART_INFO } from '../lib/types';
import { BrandLogo } from './BrandLogo';

export function InfoPages({
  page,
}: {
  page: 'about' | 'contact' | 'faq' | 'privacy' | 'terms' | 'refund';
}) {
  const { settings } = useSmMartStore();
  const [contactName, setContactName] = React.useState('');
  const [contactWhatsapp, setContactWhatsapp] = React.useState('');
  const [contactEmail, setContactEmail] = React.useState('');
  const [contactSubject, setContactSubject] = React.useState('');
  const [contactMessage, setContactMessage] = React.useState('');
  const [contactSending, setContactSending] = React.useState(false);
  const [contactStatus, setContactStatus] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactSending(true);
    setContactStatus(null);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName,
          whatsapp: contactWhatsapp,
          email: contactEmail,
          subject: contactSubject,
          message: contactMessage,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setContactStatus({ type: 'err', text: data.error || 'Unable to submit support request.' });
      } else {
        setContactStatus({
          type: 'ok',
          text: data.message || 'Support request saved. Our team will contact you on WhatsApp.',
        });
        setContactName('');
        setContactWhatsapp('');
        setContactEmail('');
        setContactSubject('');
        setContactMessage('');
      }
    } catch {
      setContactStatus({ type: 'err', text: 'Network error while sending request.' });
    } finally {
      setContactSending(false);
    }
  };


  const faqs = [
    {
      q: 'Where is SM MART located and where do you deliver?',
      a: `SM MART is located at ${SM_MART_INFO.address} We operate local home delivery across Haroonabad, Pakistan.`,
    },
    {
      q: 'How do I contact SM MART support or confirm a bank transfer?',
      a: `Contact SM MART exclusively on WhatsApp at ${SM_MART_INFO.whatsappDisplay} (${SM_MART_INFO.whatsappNotice}). Bank transfer details are shared privately via WhatsApp confirmation only.`,
    },
    {
      q: 'How does pricing work for loose items like apples, sugar, or chicken?',
      a: 'Weight-based items show an estimated price at checkout. Our packing team weighs the actual pack on a calibrated scale and updates the final Cash on Delivery amount transparently.',
    },
    {
      q: 'Why is JazzCash / Easypaisa / Safepay disabled?',
      a: 'Online gateways remain disabled until live merchant credentials are configured on the server so no unverified or simulated transactions can occur.',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      {page === 'about' && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center gap-6">
            <BrandLogo variant="full" size="lg" />
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0B7FA3] dark:text-[#44C4E8]">
                {SM_MART_INFO.address}
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold text-zinc-900 dark:text-zinc-50">
                About SM MART
              </h1>
              <p className="text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {SM_MART_INFO.tagline} SM MART serves families and households across Haroonabad with complete monthly rashan, bakery items, cold drinks, frozen foods, baby care, cosmetics, household cleaning supplies, snacks, and garments.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="p-6 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <h2 className="text-lg font-bold">Freshness &amp; FEFO Quality</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Every perishable and dated batch is tracked with expiry dates under First-Expired-First-Out (FEFO) inventory control, automatically blocking expired batches from sale.
              </p>
            </div>
            <div className="p-6 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <h2 className="text-lg font-bold">Transparent Weighing</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Order loose rashan, rice, sugar, or pulses by standard pack or custom gram weights. Actual scale weights are recorded during packing before dispatch.
              </p>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            <div>
              <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
                SM MART at Horizon Mall, Haroonabad
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                Visit our multi-aisle supermarket on Quaid-e-Azam Road or order online for local delivery.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[STORE_GALLERY_IMAGES.exterior, ...STORE_GALLERY_IMAGES.aisles].map((photo, idx) => (
                <div
                  key={photo.src}
                  className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-950">
                    <img
                      src={photo.src}
                      alt={photo.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover ${idx === 0 ? 'object-[50%_78%]' : 'object-center'}`}
                    />
                  </div>
                  <div className="p-3">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {photo.title}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {photo.caption}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {page === 'contact' && (
        <div className="space-y-6">
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            Contact SM MART
          </h1>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[#0B7FA3]" />
                <span>Store Address</span>
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {SM_MART_INFO.name}
                <br />
                {SM_MART_INFO.address}
              </p>
              <a
                href={SM_MART_INFO.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B7FA3] dark:text-[#44C4E8] hover:underline"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Visit Official Facebook Page</span>
              </a>
            </div>

            <div className="p-6 rounded-xl bg-gradient-to-br from-[#074B61] via-[#0B677C] to-[#236A37] text-white space-y-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <MessageCircle className="w-5 h-5" />
                <span>WhatsApp Support (WhatsApp Only)</span>
              </h2>
              <p className="text-sm text-cyan-50">
                Number: <strong>{SM_MART_INFO.whatsappDisplay}</strong> — WhatsApp messages only (not advertised for voice calls).
              </p>
              <p className="text-xs text-cyan-100">
                {SM_MART_INFO.bankTransferNotice}
              </p>
              <a
                href={buildWhatsAppUrl('general')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-[#074B61] text-sm font-semibold hover:bg-cyan-50 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Message on WhatsApp</span>
              </a>
            </div>
          </div>

          <form
            onSubmit={handleContactSubmit}
            className="p-6 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                Send a Support or Bulk Rashan Inquiry
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                We store your inquiry securely and reply via WhatsApp ({SM_MART_INFO.whatsappDisplay}).
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Your Full Name"
                className="h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent text-sm"
              />
              <input
                required
                value={contactWhatsapp}
                onChange={(e) => setContactWhatsapp(e.target.value)}
                placeholder="WhatsApp Number (e.g. 0300-1234567)"
                className="h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent text-sm"
              />
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="Email (Optional)"
                className="h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent text-sm"
              />
              <input
                required
                value={contactSubject}
                onChange={(e) => setContactSubject(e.target.value)}
                placeholder="Subject (e.g. Order Inquiry / Bulk Rashan)"
                className="h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent text-sm"
              />
            </div>
            <textarea
              required
              rows={3}
              value={contactMessage}
              onChange={(e) => setContactMessage(e.target.value)}
              placeholder="Write your message or order number..."
              className="w-full p-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent text-sm"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={contactSending}
                className="px-5 py-2.5 rounded-lg sm-brand-gradient text-white text-sm font-semibold disabled:opacity-60"
              >
                {contactSending ? 'Sending...' : 'Submit Inquiry'}
              </button>
              {contactStatus && (
                <p
                  className={`text-xs font-medium ${
                    contactStatus.type === 'ok'
                      ? 'text-[#468619] dark:text-[#9FD35B]'
                      : 'text-rose-600'
                  }`}
                >
                  {contactStatus.text}
                </p>
              )}
            </div>
          </form>

          <div className="p-6 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2 text-sm">
            <h2 className="font-bold">Store Operating Hours</h2>
            {settings.hoursConfigured ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                {settings.weeklySchedule.map((d) => (
                  <div key={d.day} className="flex justify-between text-xs">
                    <span>{d.label}</span>
                    <span className="font-mono">
                      {d.isOpen && d.openTime && d.closeTime
                        ? `${d.openTime} – ${d.closeTime}`
                        : 'Closed'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-zinc-600 dark:text-zinc-400 text-xs">
                Operating hours are pending confirmation by the store administrator. Please confirm on WhatsApp.
              </p>
            )}
          </div>
        </div>
      )}

      {page === 'faq' && (
        <div className="space-y-6">
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            Frequently Asked Questions
          </h1>
          <div className="space-y-4">
            {faqs.map((item, i) => (
              <div
                key={i}
                className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
              >
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  {item.q}
                </h2>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {page === 'privacy' && (
        <div className="space-y-4 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            Privacy Policy
          </h1>
          <p>
            SM MART collects only the contact name, WhatsApp number, optional email, and Haroonabad street address required to pick, weigh, and deliver your grocery orders.
          </p>
          <p className="flex items-start gap-2 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <ShieldCheck className="w-5 h-5 text-[#0B7FA3] shrink-0 mt-0.5" />
            <span>
              {SM_MART_INFO.bankTransferNotice} Private bank account details are never published on public pages or API responses.
            </span>
          </p>
        </div>
      )}

      {page === 'terms' && (
        <div className="space-y-4 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            Terms and Conditions
          </h1>
          <p>
            Orders are fulfilled from SM MART, {SM_MART_INFO.address} Delivery is scoped exclusively to Haroonabad service zones configured by store administration.
          </p>
          <p>
            For weight-based loose rashan and pantry staples, final Cash on Delivery charges reflect actual scale-verified packing weights. Prepaid orders are never charged extra without explicit customer authorization.
          </p>
        </div>
      )}

      {page === 'refund' && (
        <div className="space-y-4 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            Return and Refund Policy
          </h1>
          <p>
            Perishable items (bakery and frozen foods), household essentials, and garments may be inspected upon Haroonabad doorstep delivery. Report damaged, incorrect-size, or missing items immediately via your Customer Account or WhatsApp ({SM_MART_INFO.whatsappDisplay} — WhatsApp Only) within 24 hours for replacement or refund review.
          </p>
        </div>
      )}
    </div>
  );
}
