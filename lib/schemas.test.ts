import { describe, it, expect } from 'vitest';
import {
  productCreateSchema,
  productUpdateSchema,
  bulkPriceSchema,
  manualDiscountSchema,
  lotteryWinnersSchema,
  discountQuantitySchema,
  savedQuoteSchema,
  loginSchema,
} from './schemas';

describe('productCreateSchema', () => {
  const valid = { marca: 'Dior', nombre: 'Sauvage', usdt: '45,50', pesos: '70000' };

  it('accepts a valid product with numeric-string pesos', () => {
    expect(productCreateSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects empty marca or nombre', () => {
    expect(productCreateSchema.safeParse({ ...valid, marca: '  ' }).success).toBe(false);
    expect(productCreateSchema.safeParse({ ...valid, nombre: '' }).success).toBe(false);
  });

  it('rejects empty-string pesos instead of coercing to 0', () => {
    expect(productCreateSchema.safeParse({ ...valid, pesos: '' }).success).toBe(false);
    expect(productCreateSchema.safeParse({ ...valid, pesos: 'abc' }).success).toBe(false);
    expect(productCreateSchema.safeParse({ ...valid, pesos: -5 }).success).toBe(false);
  });
});

describe('productUpdateSchema', () => {
  it('requires an id', () => {
    const { id: _omit, ...withoutId } = {
      id: 7,
      marca: 'Dior',
      nombre: 'Sauvage',
      usdt: '45,50',
      pesos: 70000,
    };
    expect(productUpdateSchema.safeParse(withoutId).success).toBe(false);
    expect(
      productUpdateSchema.safeParse({ id: 'Dior::Sauvage', ...withoutId }).success,
    ).toBe(true);
  });
});

describe('bulkPriceSchema', () => {
  it('accepts factor as string or number with optional dryRun', () => {
    expect(bulkPriceSchema.safeParse({ factor: '1.550' }).success).toBe(true);
    expect(bulkPriceSchema.safeParse({ factor: 1.55, dryRun: true }).success).toBe(true);
  });

  it('rejects a missing factor', () => {
    expect(bulkPriceSchema.safeParse({ dryRun: true }).success).toBe(false);
    expect(bulkPriceSchema.safeParse({ factor: '' }).success).toBe(false);
  });
});

describe('manualDiscountSchema', () => {
  const valid = {
    manual: true,
    product: {
      id: 12,
      marca: 'Dior',
      nombre: 'Sauvage',
      usdt: '45,50',
      pesos: 70000,
      discountUsdt: 5,
    },
  };

  it('accepts a manual discount payload', () => {
    expect(manualDiscountSchema.safeParse(valid).success).toBe(true);
  });

  it('requires manual: true and a product with discountUsdt', () => {
    expect(manualDiscountSchema.safeParse({ manual: false, product: valid.product }).success).toBe(false);
    expect(manualDiscountSchema.safeParse({ manual: true }).success).toBe(false);
    const { discountUsdt: _omit, ...noDiscount } = valid.product;
    expect(manualDiscountSchema.safeParse({ manual: true, product: noDiscount }).success).toBe(false);
  });
});

describe('lotteryWinnersSchema', () => {
  const winner = {
    id: '1',
    marca: 'Dior',
    nombre: 'Sauvage',
    usdt: '45,50',
    pesos: 70000,
    discountUsdt: 5,
    discountPesos: 7800,
    finalUsdt: '40,50',
    finalPesos: 62200,
    quantity: 1,
  };

  it('accepts an array of winners', () => {
    expect(lotteryWinnersSchema.safeParse([winner]).success).toBe(true);
    expect(lotteryWinnersSchema.safeParse([]).success).toBe(true);
  });

  it('rejects non-array bodies and malformed winners', () => {
    expect(lotteryWinnersSchema.safeParse({ manual: true }).success).toBe(false);
    expect(lotteryWinnersSchema.safeParse('winners').success).toBe(false);
    const { nombre: _omit, ...withoutName } = winner;
    expect(lotteryWinnersSchema.safeParse([withoutName]).success).toBe(false);
  });
});

describe('discountQuantitySchema', () => {
  it('accepts a non-negative quantity', () => {
    expect(discountQuantitySchema.safeParse({ productId: '9', quantity: 3 }).success).toBe(true);
    expect(discountQuantitySchema.safeParse({ productId: 9, quantity: 0 }).success).toBe(true);
  });

  it('rejects negative or missing quantity', () => {
    expect(discountQuantitySchema.safeParse({ productId: '9', quantity: -1 }).success).toBe(false);
    expect(discountQuantitySchema.safeParse({ productId: '9' }).success).toBe(false);
    expect(discountQuantitySchema.safeParse({ quantity: 2 }).success).toBe(false);
  });
});

describe('savedQuoteSchema', () => {
  const valid = {
    clientName: 'Ana',
    clientTel: '11 5555-5555',
    items: [{ marca: 'Dior', nombre: 'Sauvage', usdt: '45,50', pesos: 70000, quantity: 1 }],
  };

  it('accepts a quote with items', () => {
    expect(savedQuoteSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects missing name or empty items', () => {
    expect(savedQuoteSchema.safeParse({ ...valid, clientName: '' }).success).toBe(false);
    expect(savedQuoteSchema.safeParse({ ...valid, items: [] }).success).toBe(false);
    expect(savedQuoteSchema.safeParse({ ...valid, items: 'nope' }).success).toBe(false);
  });

  it('defaults clientTel to an empty string', () => {
    const parsed = savedQuoteSchema.safeParse({ clientName: 'Ana', items: valid.items });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.clientTel).toBe('');
  });
});

describe('loginSchema', () => {
  it('requires a string password field', () => {
    expect(loginSchema.safeParse({ password: 'secret' }).success).toBe(true);
    expect(loginSchema.safeParse({ password: 123 }).success).toBe(false);
    expect(loginSchema.safeParse({}).success).toBe(false);
  });
});
