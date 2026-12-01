import { describe, it, expect } from 'vitest';
import {
  parseUsdt,
  formatUsdt,
  normalizeUsdt,
  parseExchangeRate,
  validateExchangeRate,
  formatPercent,
  retailPlusToUsdt,
  getUsdtNumericSqlExpression,
  calculatePrices,
  calculateDiscount,
  validateProductForm,
  validateDiscount,
  generateQuoteText,
} from './price-utils';

describe('parseUsdt', () => {
  it('parses comma decimal', () => {
    expect(parseUsdt('65,50')).toBe(65.5);
  });

  it('parses dot decimal', () => {
    expect(parseUsdt('65.50')).toBe(65.5);
  });

  it('returns NaN for empty string', () => {
    expect(Number.isNaN(parseUsdt(''))).toBe(true);
  });

  it('returns NaN for non-numeric', () => {
    expect(Number.isNaN(parseUsdt('abc'))).toBe(true);
  });
});

describe('formatUsdt', () => {
  it('formats with comma', () => {
    expect(formatUsdt(65.5)).toBe('65,50');
  });

  it('formats zero', () => {
    expect(formatUsdt(0)).toBe('0,00');
  });

  it('rounds to 2 decimals', () => {
    expect(formatUsdt(65.567)).toBe('65,57');
  });
});

describe('normalizeUsdt', () => {
  it('normalizes comma input', () => {
    expect(normalizeUsdt('65,5')).toBe('65,50');
  });

  it('returns empty for invalid', () => {
    expect(normalizeUsdt('abc')).toBe('');
  });
});

describe('getUsdtNumericSqlExpression', () => {
  it('uses single-quoted SQL literals for MySQL decimal conversion', () => {
    expect(getUsdtNumericSqlExpression('USDT')).toBe("CAST(REPLACE(USDT, ',', '.') AS DECIMAL(10,2))");
  });
});

describe('calculatePrices', () => {
  const items = [
    { pesos: 100000, usdt: '65,50', quantity: 2 },
    { pesos: 50000, usdt: '32,00', quantity: 1 },
  ];

  it('calculates with 15% commission', () => {
    const result = calculatePrices(items, 0.15);
    expect(result.subtotalPesos).toBe(250000);
    expect(result.commissionPesos).toBe(37500);
    expect(result.totalPesos).toBe(287500);
    expect(result.subtotalUsdt).toBeCloseTo(163, 0);
  });

  it('calculates with 30% commission + retail plus', () => {
    const result = calculatePrices(items, 0.30, 5000);
    expect(result.subtotalPesos).toBe(250000);
    expect(result.commissionPesos).toBe(75000);
    expect(result.totalPesos).toBe(330000);
  });

  it('handles empty cart', () => {
    const result = calculatePrices([], 0.15);
    expect(result.totalPesos).toBe(0);
    expect(result.totalUsdt).toBe(0);
  });
});

describe('calculateDiscount', () => {
  it('calculates discount correctly', () => {
    const result = calculateDiscount('65,50', 130000, 5, 1560);
    expect(result.discountPesos).toBe(7800);
    expect(result.finalUsdt).toBe('60,50');
    expect(result.finalPesos).toBe(122200);
  });

  it('does not go below zero', () => {
    const result = calculateDiscount('2,00', 4000, 5, 1560);
    expect(result.finalUsdt).toBe('0,00');
    expect(result.finalPesos).toBe(0);
  });
});

describe('validateProductForm', () => {
  it('returns error for empty marca', () => {
    expect(validateProductForm({ marca: '', nombre: 'Test', usdt: '10', pesos: '100' })).toBe('Marca es obligatoria.');
  });

  it('returns error for empty nombre', () => {
    expect(validateProductForm({ marca: 'Test', nombre: '', usdt: '10', pesos: '100' })).toBe('Nombre es obligatorio.');
  });

  it('returns error for invalid usdt', () => {
    expect(validateProductForm({ marca: 'Test', nombre: 'Test', usdt: 'abc', pesos: '100' })).toBe('USDT inválido.');
  });

  it('returns error for invalid pesos', () => {
    expect(validateProductForm({ marca: 'Test', nombre: 'Test', usdt: '10', pesos: 'abc' })).toBe('Pesos inválidos.');
  });

  it('returns null for valid data', () => {
    expect(validateProductForm({ marca: 'Test', nombre: 'Test', usdt: '10,50', pesos: '100' })).toBeNull();
  });
});

describe('validateDiscount', () => {
  it('returns error for zero amount', () => {
    expect(validateDiscount('0', '10,00')).toBe('Ingresa un monto de descuento válido mayor a 0.');
  });

  it('returns error when discount >= price', () => {
    expect(validateDiscount('10', '10,00')).toBe('El descuento no puede ser mayor o igual al precio.');
  });

  it('returns null for valid discount', () => {
    expect(validateDiscount('3', '10,00')).toBeNull();
  });
});

describe('generateQuoteText', () => {
  const items = [
    { marca: 'Chanel', nombre: 'Bleu', usdt: '65,50', pesos: 130000, quantity: 2 },
  ];

  it('generates quote with 15% commission', () => {
    const text = generateQuoteText(items, { nombre: 'Juan', tel: '123' }, 0.15, 0);
    expect(text).toContain('DISTRIFRAGANCIAS');
    expect(text).toContain('Juan');
    expect(text).toContain('15%');
    expect(text).toContain('Bleu');
  });

  it('generates quote with 30% retail', () => {
    const text = generateQuoteText(items, { nombre: '', tel: '' }, 0.30, 5000);
    expect(text).toContain('30%');
    expect(text).toContain('Plus: $5.000');
  });

  it('derives the commission label from the actual rate', () => {
    const text = generateQuoteText(items, { nombre: '', tel: '' }, 0.20, 0, 1560);
    expect(text).toContain('Comisión (20%)');
  });

  it('includes the retail plus in TOTAL USDT, matching the cart total', () => {
    const text = generateQuoteText(items, { nombre: '', tel: '' }, 0.30, 5000, 1560);
    // subtotalUsdt 131 x 1.30 = 170.30 + 5000/1560 ≈ 3.2051
    expect(text).toContain('TOTAL USDT: 173,51');
  });
});

describe('formatPercent', () => {
  it('renders rates as whole percentages', () => {
    expect(formatPercent(0.15)).toBe('15%');
    expect(formatPercent(0.30)).toBe('30%');
    expect(formatPercent(0.2)).toBe('20%');
  });
});

describe('retailPlusToUsdt', () => {
  it('converts the plus at the exchange rate', () => {
    expect(retailPlusToUsdt(5000, 1560)).toBeCloseTo(3.2051, 4);
  });

  it('returns 0 when the rate is not usable', () => {
    expect(retailPlusToUsdt(5000, 0)).toBe(0);
    expect(retailPlusToUsdt(0, 1560)).toBe(0);
  });
});

describe('parseExchangeRate', () => {
  it('parses a plain integer rate', () => {
    expect(parseExchangeRate('1550')).toBe(1550);
  });

  it('treats a single separator with 3 decimals as thousands grouping', () => {
    expect(parseExchangeRate('1.550')).toBe(1550);
    expect(parseExchangeRate('1,550')).toBe(1550);
  });

  it('parses decimal comma and decimal dot', () => {
    expect(parseExchangeRate('1550,50')).toBe(1550.5);
    expect(parseExchangeRate('1550.50')).toBe(1550.5);
  });

  it('parses full es-AR format (grouping dot + decimal comma)', () => {
    expect(parseExchangeRate('1.550,50')).toBe(1550.5);
  });

  it('parses en-US format (grouping comma + decimal dot)', () => {
    expect(parseExchangeRate('1,550.50')).toBe(1550.5);
  });

  it('keeps short decimals intact', () => {
    expect(parseExchangeRate('26,5')).toBe(26.5);
    expect(parseExchangeRate('1.55')).toBe(1.55);
  });

  it('returns NaN for garbage or empty input', () => {
    expect(Number.isNaN(parseExchangeRate('abc'))).toBe(true);
    expect(Number.isNaN(parseExchangeRate(''))).toBe(true);
    expect(Number.isNaN(parseExchangeRate('   '))).toBe(true);
  });
});

describe('validateExchangeRate', () => {
  it('accepts a realistic ARS per USDT rate', () => {
    expect(validateExchangeRate('1550')).toBeNull();
    expect(validateExchangeRate('1.550,50')).toBeNull();
  });

  it('rejects empty input', () => {
    expect(validateExchangeRate('')).not.toBeNull();
  });

  it('rejects rates below the plausible minimum', () => {
    expect(validateExchangeRate('0,50')).not.toBeNull();
    expect(validateExchangeRate('1.55')).not.toBeNull();
  });

  it('rejects absurdly high rates', () => {
    expect(validateExchangeRate('999999')).not.toBeNull();
  });
});
