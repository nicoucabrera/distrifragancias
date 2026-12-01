/**
 * Pure business logic for price calculations, formatting, and validation.
 * No side effects — fully testable.
 */

// ── USDT Parsing & Formatting ────────────────────────────────

/**
 * Parse a USDT string (e.g. "65,50" or "65.50") to a float.
 * Returns NaN if invalid.
 */
export function parseUsdt(value: string): number {
  return parseFloat(value.replace(',', '.'));
}

/**
 * Format a float as a USDT string with comma decimal separator (e.g. 65.5 -> "65,50").
 */
export function formatUsdt(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

// ── Exchange Rate Parsing ────────────────────────────────────

/** Plausible bounds for ARS per USDT. Guards against catastrophic typos. */
export const EXCHANGE_RATE_MIN = 10;
export const EXCHANGE_RATE_MAX = 100_000;

/**
 * Parse an exchange-rate input following es-AR conventions
 * (`.` = thousands grouping, `,` = decimal) while still accepting
 * plain dot-decimal input.
 *
 * The critical case: "1.550" means one thousand five hundred fifty,
 * NOT 1.55 — a plain parseFloat would silently destroy every price
 * derived from the rate.
 */
export function parseExchangeRate(value: string): number {
  const raw = value.trim().replace(/\s/g, '');
  if (!raw) return NaN;

  const lastComma = raw.lastIndexOf(',');
  const lastDot = raw.lastIndexOf('.');
  let normalized: string;

  if (lastComma >= 0 && lastDot >= 0) {
    // Both separators present: the one appearing last is the decimal
    // separator, the other groups thousands ("1.550,50" / "1,550.50").
    normalized =
      lastComma > lastDot
        ? raw.replace(/\./g, '').replace(',', '.')
        : raw.replace(/,/g, '');
  } else if (lastComma >= 0 || lastDot >= 0) {
    const separator = lastComma >= 0 ? ',' : '.';
    const parts = raw.split(separator);
    const hasGrouping =
      parts.length === 2 &&
      parts[0].length >= 1 &&
      parts[0].length <= 3 &&
      parts[1].length === 3;

    if (hasGrouping) {
      // "1.550" / "1,550" -> 1550
      normalized = parts[0] + parts[1];
    } else if (parts.length === 2) {
      normalized = parts[0] + '.' + parts[1];
    } else {
      // Multiple separators: last one is decimal, the rest group thousands.
      const intPart = raw.slice(0, separator === ',' ? lastComma : lastDot);
      const decPart = raw.slice((separator === ',' ? lastComma : lastDot) + 1);
      normalized = intPart.replace(/,/g, '').replace(/\./g, '') + '.' + decPart;
    }
  } else {
    normalized = raw;
  }

  return parseFloat(normalized);
}

/**
 * Validate an exchange-rate input. Returns an error message or null if valid.
 */
export function validateExchangeRate(value: string): string | null {
  const parsed = parseExchangeRate(value);
  if (Number.isNaN(parsed)) {
    return 'Ingresá un monto válido mayor a 0.';
  }
  if (parsed < EXCHANGE_RATE_MIN || parsed > EXCHANGE_RATE_MAX) {
    return `El monto debe estar entre ${EXCHANGE_RATE_MIN} y ${EXCHANGE_RATE_MAX.toLocaleString('es-AR')} ARS por USDT.`;
  }
  return null;
}

/**
 * Parse a USDT string and return formatted, or empty string if invalid.
 */
export function normalizeUsdt(value: string): string {
  const parsed = parseUsdt(value);
  if (Number.isNaN(parsed)) return '';
  return formatUsdt(parsed);
}

/**
 * Build the MySQL expression used to convert a comma-formatted USDT value into a decimal.
 * Important: use single quotes so MySQL treats the replacement values as strings, not identifiers.
 */
export function getUsdtNumericSqlExpression(columnName: string = 'USDT'): string {
  return `CAST(REPLACE(${columnName}, ',', '.') AS DECIMAL(10,2))`;
}

// ── Price Calculations ───────────────────────────────────────

export interface PriceBreakdown {
  subtotalPesos: number;
  commissionPesos: number;
  totalPesos: number;
  subtotalUsdt: number;
  commissionUsdt: number;
  totalUsdt: number;
}

/**
 * Calculate the full price breakdown for a set of cart items.
 */
export function calculatePrices(
  items: Array<{ pesos: number; usdt: string; quantity: number }>,
  commissionRate: number,
  retailPlusPesos: number = 0,
): PriceBreakdown {
  const subtotalPesos = items.reduce(
    (total, item) => total + item.pesos * item.quantity,
    0,
  );
  const commissionPesos = Math.round(subtotalPesos * commissionRate);
  const totalPesos = subtotalPesos + commissionPesos + retailPlusPesos;

  const subtotalUsdt = items.reduce(
    (acc, item) => acc + parseUsdt(item.usdt) * item.quantity,
    0,
  );
  const commissionUsdt = subtotalUsdt * commissionRate;
  const totalUsdt = subtotalUsdt * (1 + commissionRate);

  return {
    subtotalPesos,
    commissionPesos,
    totalPesos,
    subtotalUsdt,
    commissionUsdt,
    totalUsdt,
  };
}

/**
 * USDT value of the retail plus. Single source of truth shared by the cart
 * total and the copied quote so both always show the same number.
 */
export function retailPlusToUsdt(
  retailPlusPesos: number,
  exchangeRate: number,
): number {
  if (retailPlusPesos <= 0 || exchangeRate <= 0) return 0;
  return retailPlusPesos / exchangeRate;
}

/**
 * Render a commission rate as a label, e.g. 0.15 -> "15%".
 * Derived from the rate — never hardcoded.
 */
export function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

// ── Discount Calculations ────────────────────────────────────

export interface DiscountResult {
  discountPesos: number;
  finalUsdt: string;
  finalPesos: number;
}

/**
 * Calculate discount amounts for a product.
 */
export function calculateDiscount(
  originalUsdt: string,
  originalPesos: number,
  discountUsdt: number,
  exchangeRate: number,
): DiscountResult {
  const discountPesos = discountUsdt * exchangeRate;
  const finalUsdt = Math.max(parseUsdt(originalUsdt) - discountUsdt, 0);
  const finalPesos = Math.max(originalPesos - discountPesos, 0);

  return {
    discountPesos,
    finalUsdt: formatUsdt(finalUsdt),
    finalPesos,
  };
}

// ── Validation ───────────────────────────────────────────────

export interface ProductFormData {
  marca: string;
  nombre: string;
  usdt: string;
  pesos: string;
}

/**
 * Validate product form fields. Returns error message or null if valid.
 */
export function validateProductForm(form: ProductFormData): string | null {
  if (!form.marca.trim()) return 'Marca es obligatoria.';
  if (!form.nombre.trim()) return 'Nombre es obligatorio.';

  const parsedUsdt = parseUsdt(form.usdt);
  if (Number.isNaN(parsedUsdt) || parsedUsdt < 0) return 'USDT inválido.';

  const pesosValue = parseInt(form.pesos, 10);
  if (Number.isNaN(pesosValue) || pesosValue < 0) return 'Pesos inválidos.';

  return null;
}

/**
 * Validate discount form. Returns error message or null if valid.
 */
export function validateDiscount(
  discountAmount: string,
  originalUsdt: string,
): string | null {
  const amount = parseUsdt(discountAmount);
  if (Number.isNaN(amount) || amount <= 0) {
    return 'Ingresa un monto de descuento válido mayor a 0.';
  }

  const original = parseUsdt(originalUsdt);
  if (amount >= original) {
    return 'El descuento no puede ser mayor o igual al precio.';
  }

  return null;
}

// ── Quote Text ───────────────────────────────────────────────

export interface QuoteItem {
  marca: string;
  nombre: string;
  usdt: string;
  pesos: number;
  quantity: number;
}

/**
 * Generate the plain-text quote for copy/paste.
 */
export function generateQuoteText(
  items: QuoteItem[],
  clientInfo: { nombre: string; tel: string },
  commissionRate: number,
  retailPlusPesos: number,
  exchangeRate: number = 0,
): string {
  const prices = calculatePrices(items, commissionRate, retailPlusPesos);
  const date = new Date().toLocaleDateString('es-AR');
  const ratePercent = formatPercent(commissionRate);
  const totalUsdt =
    prices.totalUsdt + retailPlusToUsdt(retailPlusPesos, exchangeRate);

  let text = `━━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `DISTRIFRAGANCIAS\n`;
  text += `━━━━━━━━━━━━━━━━━━━━━━\n\n`;
  text += `Fecha: ${date}\n`;

  if (clientInfo.nombre || clientInfo.tel) {
    text += `\nDATOS DEL CLIENTE:\n`;
    if (clientInfo.nombre) text += `   Nombre: ${clientInfo.nombre}\n`;
    if (clientInfo.tel) text += `   Tel: ${clientInfo.tel}\n`;
  }

  text += `\nDETALLE DEL PEDIDO:\n`;
  text += `────────────────────────\n`;

  items.forEach((item, index) => {
    const subtotalPesos = item.pesos * item.quantity;
    const subtotalUsdt = formatUsdt(parseUsdt(item.usdt) * item.quantity);
    text += `${index + 1}. ${item.marca}\n`;
    text += `   ${item.nombre}\n`;
    text += `   Cant: ${item.quantity} x $${item.pesos.toLocaleString('es-AR')}\n`;
    text += `   Subtotal: $${subtotalPesos.toLocaleString('es-AR')} (${subtotalUsdt} USDT)\n\n`;
  });

  text += `────────────────────────\n`;
  text += `Subtotal: $${prices.subtotalPesos.toLocaleString('es-AR')} (${formatUsdt(prices.subtotalUsdt)} USDT)\n`;
  text += `Comisión (${ratePercent}): $${prices.commissionPesos.toLocaleString('es-AR')} (${formatUsdt(prices.commissionUsdt)} USDT)\n`;
  if (retailPlusPesos > 0) {
    text += `Plus: $${retailPlusPesos.toLocaleString('es-AR')}\n`;
  }
  text += `────────────────────────\n`;
  text += `TOTAL: $${prices.totalPesos.toLocaleString('es-AR')}\n`;
  text += `TOTAL USDT: ${formatUsdt(totalUsdt)}\n`;
  text += `━━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `Gracias por su compra!\n`;

  return text;
}
