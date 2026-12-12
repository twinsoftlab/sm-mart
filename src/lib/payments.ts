import { CartItem, GatewayAvailability, SM_MART_INFO } from './types.ts';

export interface GatewayEnvConfig {
  ENABLE_JAZZCASH?: string;
  JAZZCASH_MERCHANT_ID?: string;
  JAZZCASH_PASSWORD?: string;
  JAZZCASH_INTEGRITY_SALT?: string;
  JAZZCASH_RETURN_URL?: string;
  ENABLE_EASYPAISA?: string;
  EASYPAISA_STORE_ID?: string;
  EASYPAISA_HASH_KEY?: string;
  ENABLE_SAFEPAY?: string;
  SAFEPAY_API_KEY?: string;
  SAFEPAY_SECRET_KEY?: string;
}

export interface JazzCashPreparedConfig {
  isReady: boolean;
  merchantIdConfigured: boolean;
  endpointUrl: string;
  returnUrl: string;
}

/**
 * Resolves live payment gateway availability without blocking startup when
 * optional gateway credentials (e.g. JAZZCASH_*) are omitted.
 * JazzCash remains disabled for initial launch unless both ENABLE_JAZZCASH='true'
 * and complete merchant credentials are supplied.
 */
export function resolveGatewayAvailability(
  env: GatewayEnvConfig = {}
): GatewayAvailability {
  const jazzCredentialsPresent = Boolean(
    env.JAZZCASH_MERCHANT_ID?.trim() &&
      env.JAZZCASH_PASSWORD?.trim() &&
      env.JAZZCASH_INTEGRITY_SALT?.trim()
  );
  const jazzEnabled =
    env.ENABLE_JAZZCASH?.trim().toLowerCase() === 'true' && jazzCredentialsPresent;

  const easypaisaCredentialsPresent = Boolean(
    env.EASYPAISA_STORE_ID?.trim() && env.EASYPAISA_HASH_KEY?.trim()
  );
  const easypaisaEnabled =
    env.ENABLE_EASYPAISA?.trim().toLowerCase() === 'true' &&
    easypaisaCredentialsPresent;

  const safepayCredentialsPresent = Boolean(
    env.SAFEPAY_API_KEY?.trim() && env.SAFEPAY_SECRET_KEY?.trim()
  );
  const safepayEnabled =
    env.ENABLE_SAFEPAY?.trim().toLowerCase() === 'true' &&
    safepayCredentialsPresent;

  return {
    cod: { enabled: true, label: 'Cash on Delivery (COD)' },
    bank_transfer: {
      enabled: true,
      label: 'Bank Transfer',
      notice: SM_MART_INFO.bankTransferNotice,
    },
    jazzcash: {
      enabled: jazzEnabled,
      label: 'JazzCash',
      reason: jazzEnabled
        ? undefined
        : 'Disabled for initial launch (architecture ready for future activation)',
    },
    easypaisa: {
      enabled: easypaisaEnabled,
      label: 'Easypaisa',
      reason: easypaisaEnabled
        ? undefined
        : 'Disabled for initial launch (optional future gateway)',
    },
    safepay: {
      enabled: safepayEnabled,
      label: 'Safepay',
      reason: safepayEnabled
        ? undefined
        : 'Disabled for initial launch (optional future gateway)',
    },
  };
}

/**
 * Future-ready JazzCash merchant adapter metadata helper.
 * Never returns or defaults to fake merchant credentials.
 */
export function getJazzCashAdapterStatus(
  env: GatewayEnvConfig = {},
  appUrl = ''
): JazzCashPreparedConfig {
  const merchantIdConfigured = Boolean(
    env.JAZZCASH_MERCHANT_ID?.trim() &&
      env.JAZZCASH_PASSWORD?.trim() &&
      env.JAZZCASH_INTEGRITY_SALT?.trim()
  );
  return {
    isReady:
      env.ENABLE_JAZZCASH?.trim().toLowerCase() === 'true' && merchantIdConfigured,
    merchantIdConfigured,
    endpointUrl:
      'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/',
    returnUrl:
      env.JAZZCASH_RETURN_URL?.trim() ||
      (appUrl ? `${appUrl.replace(/\/$/, '')}/api/payments/jazzcash/callback` : ''),
  };
}

/**
 * Generates a clean WhatsApp pre-filled order/assistance URL for 0334-8472472.
 */
export function buildWhatsAppCartOrderUrl(
  items: CartItem[],
  areaName: string,
  totalFormatted: string,
  options?: {
    orderNumber?: string;
    customerName?: string;
    whatsapp?: string;
    fullAddress?: string;
    paymentMethod?: string;
  }
): string {
  if (items.length === 0 && !options?.orderNumber) {
    return `${SM_MART_INFO.whatsappUrl}?text=${encodeURIComponent(
      'Assalam-o-Alaikum SM MART, I would like to place a grocery order for Haroonabad delivery.'
    )}`;
  }
  const lines = items
    .slice(0, 12)
    .map((item) => `- ${item.productName} (${item.variantLabel}) x ${item.quantity}`)
    .join('\n');
  const header = options?.orderNumber
    ? `Assalam-o-Alaikum SM MART, my order *${options.orderNumber}* is placed for Haroonabad (${areaName}):`
    : `Assalam-o-Alaikum SM MART, I would like to order for Haroonabad (${areaName}):`;
  const customerMeta = [
    options?.customerName ? `Name: ${options.customerName}` : '',
    options?.whatsapp ? `Phone: ${options.whatsapp}` : '',
    options?.fullAddress ? `Address: ${options.fullAddress}` : '',
    options?.paymentMethod ? `Payment: ${options.paymentMethod.toUpperCase()}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const message = `${header}\n${lines}${customerMeta ? `\n${customerMeta}` : ''}\nEstimated Total: ${totalFormatted}\nPlease confirm my order.`;
  return `${SM_MART_INFO.whatsappUrl}?text=${encodeURIComponent(message)}`;
}
