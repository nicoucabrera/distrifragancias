import { z } from 'zod';

/**
 * Request payload schemas for the mutating API routes.
 * Every handler validates its body with one of these before touching MySQL.
 * Loose unions (string | number) reflect what the UI actually sends:
 * prices may arrive formatted ("1.234,56") or as raw numbers.
 */

const priceValue = z.union([z.string().min(1), z.number()]);
const idValue = z.union([z.string().min(1), z.number()]);

/** Rejects "" while still accepting numeric strings and numbers. */
const pesosValue = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? NaN : value),
  z.coerce.number().int().min(0),
);

export const productCreateSchema = z.object({
  marca: z.string().trim().min(1),
  nombre: z.string().trim().min(1),
  usdt: z.string().trim().min(1),
  pesos: pesosValue,
});

export const productUpdateSchema = productCreateSchema.extend({
  id: idValue,
});

export const bulkPriceSchema = z.object({
  factor: priceValue,
  dryRun: z.boolean().optional(),
});

export const manualDiscountSchema = z.object({
  manual: z.literal(true),
  product: z.object({
    id: idValue,
    marca: z.string().min(1),
    nombre: z.string().min(1),
    usdt: priceValue,
    pesos: priceValue,
    discountUsdt: priceValue,
    discountPesos: priceValue.optional(),
    finalUsdt: priceValue.optional(),
    finalPesos: priceValue.optional(),
    quantity: z.number().optional(),
  }),
});

export const lotteryWinnerSchema = z.object({
  id: idValue.optional(),
  marca: z.string().min(1),
  nombre: z.string().min(1),
  usdt: priceValue,
  pesos: priceValue,
  discountUsdt: priceValue,
  discountPesos: priceValue,
  finalUsdt: priceValue,
  finalPesos: priceValue,
  quantity: z.number().optional(),
});

export const lotteryWinnersSchema = z.array(lotteryWinnerSchema);

export const discountQuantitySchema = z.object({
  productId: idValue,
  quantity: z.coerce.number().min(0),
});

export const savedQuoteSchema = z.object({
  clientName: z.string().trim().min(1),
  clientTel: z.string().trim().optional().default(''),
  items: z.array(z.record(z.string(), z.unknown())).min(1),
});

export const loginSchema = z.object({
  password: z.string(),
});
