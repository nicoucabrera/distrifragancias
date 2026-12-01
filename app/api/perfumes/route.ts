import { NextResponse } from 'next/server';
import {
  pool,
  ensurePerfumesTable,
  ensurePriceUpdateLogTable,
} from '@/lib/db';
import {
  EXCHANGE_RATE_MAX,
  EXCHANGE_RATE_MIN,
  getUsdtNumericSqlExpression,
  parseExchangeRate,
} from '@/lib/price-utils';
import { bulkPriceSchema, productCreateSchema, productUpdateSchema } from '@/lib/schemas';

function normalizeUsdt(value: string) {
  const parsed = parseFloat(value.replace(',', '.'));
  if (Number.isNaN(parsed)) return null;
  return parsed.toFixed(2).replace('.', ',');
}

async function tableHasIdColumn() {
  const [rows] = await pool.query("SHOW COLUMNS FROM PERFUMES LIKE 'id'");
  return Array.isArray(rows) && rows.length > 0;
}

function resolvePerfumeId(perfume: { id?: number | string; marca: string; nombre: string }) {
  if (perfume.id !== undefined && perfume.id !== null) {
    return perfume.id;
  }
  return `${perfume.marca}::${perfume.nombre}`;
}
export async function GET(request: Request) {
  try {
    await ensurePerfumesTable();
    const hasId = await tableHasIdColumn();
    const url = new URL(request.url);
    const search = url.searchParams.get('search')?.trim() ?? '';
    const marca = url.searchParams.get('marca')?.trim() ?? '';
    const minUsdt = parseFloat(url.searchParams.get('minUsdt') ?? '0');
    const minPesos = parseInt(url.searchParams.get('minPesos') ?? '0', 10);
    const limitParam = parseInt(url.searchParams.get('limit') ?? '200', 10);
    const limit = isNaN(limitParam) ? 200 : Math.min(Math.max(limitParam, 10), 5000);
    const offsetParam = parseInt(url.searchParams.get('offset') ?? '0', 10);
    const offset = isNaN(offsetParam) ? 0 : Math.max(offsetParam, 0);

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (search) {
      conditions.push('(LOWER(NOMBRE) LIKE ? OR LOWER(MARCA) LIKE ?)');
      params.push(`%${search.toLowerCase()}%`, `%${search.toLowerCase()}%`);
    }

    if (marca) {
      conditions.push('MARCA = ?');
      params.push(marca);
    }

    if (!isNaN(minUsdt) && minUsdt > 0) {
      conditions.push(`${getUsdtNumericSqlExpression()} >= ?`);
      params.push(minUsdt);
    }

    if (!isNaN(minPesos) && minPesos > 0) {
      conditions.push('PESOS >= ?');
      params.push(minPesos);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const selectColumns = hasId ? 'id, ' : '';
    const query = `SELECT ${selectColumns}MARCA as marca, NOMBRE as nombre, USDT as usdt, PESOS as pesos FROM PERFUMES ${whereClause} ORDER BY MARCA, NOMBRE LIMIT ? OFFSET ?`;

    // Server-side total so the UI can report the real catalog size instead
    // of the current page's row count.
    const [countRows] = await pool.query(
      `SELECT COUNT(*) as total FROM PERFUMES ${whereClause}`,
      params,
    );
    const total =
      Array.isArray(countRows) && countRows.length > 0
        ? Number((countRows[0] as any).total || 0)
        : 0;

    params.push(limit, offset);

    const [rows] = await pool.query(query, params);
    const perfumes = (rows as Array<{ id?: number | string; marca: string; nombre: string; usdt: string; pesos: number }>).map((perfume) => ({
      id: resolvePerfumeId(perfume),
      marca: perfume.marca,
      nombre: perfume.nombre,
      usdt: normalizeUsdt(perfume.usdt) ?? perfume.usdt,
      pesos: perfume.pesos,
    }));

    return NextResponse.json({ items: perfumes, total });
  } catch (error) {
    console.error('Failed to load perfumes:', error);
    return NextResponse.json({ error: 'No se pudo cargar el catálogo de perfumes.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await ensurePerfumesTable();
    const hasId = await tableHasIdColumn();
    const body = await request.json();

    const parsed = productCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Datos inválidos. Marca, nombre, USDT y pesos son obligatorios.' }, { status: 400 });
    }
    const marca = parsed.data.marca;
    const nombre = parsed.data.nombre;
    const usdt = normalizeUsdt(parsed.data.usdt);
    const pesos = parsed.data.pesos;

    if (!usdt) {
      return NextResponse.json({ error: 'Datos inválidos. Marca, nombre, USDT y pesos son obligatorios.' }, { status: 400 });
    }

    const [existingRows] = await pool.query('SELECT 1 FROM PERFUMES WHERE MARCA = ? AND NOMBRE = ? LIMIT 1', [marca, nombre]);
    if (Array.isArray(existingRows) && existingRows.length > 0) {
      return NextResponse.json({ error: 'El producto ya existe en la base de datos.' }, { status: 409 });
    }

    let responseId: string | number = `${marca}::${nombre}`;
    if (hasId) {
      // id is AUTO_INCREMENT: let MySQL assign it (no MAX(id)+1 race).
      const [result] = await pool.query('INSERT INTO PERFUMES (marca, nombre, usdt, pesos) VALUES (?, ?, ?, ?)', [marca, nombre, usdt, pesos]);
      responseId = (result as any).insertId;
    } else {
      await pool.query('INSERT INTO PERFUMES (marca, nombre, usdt, pesos) VALUES (?, ?, ?, ?)', [marca, nombre, usdt, pesos]);
    }

    return NextResponse.json({ id: responseId, marca, nombre, usdt, pesos }, { status: 201 });
  } catch (error) {
    console.error('Failed to save perfume:', error);
    return NextResponse.json({ error: 'No se pudo guardar el perfume en la base de datos.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    await ensurePerfumesTable();
    const rawBody = await request.json();

    const parsed = bulkPriceSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'El monto a multiplicar es inválido.' },
        { status: 400 },
      );
    }

    const factor =
      typeof parsed.data.factor === 'number'
        ? parsed.data.factor
        : parseExchangeRate(String(parsed.data.factor));

    if (
      !Number.isFinite(factor) ||
      factor < EXCHANGE_RATE_MIN ||
      factor > EXCHANGE_RATE_MAX
    ) {
      return NextResponse.json(
        { error: 'El monto a multiplicar es inválido.' },
        { status: 400 },
      );
    }

    // Preview mode: report how many rows a real run would touch.
    if (parsed.data.dryRun === true) {
      const [countRows] = await pool.query(
        'SELECT COUNT(*) as total FROM PERFUMES',
      );
      const total =
        Array.isArray(countRows) && countRows.length > 0
          ? Number((countRows[0] as any).total || 0)
          : 0;
      return NextResponse.json({ dryRun: true, total, factor });
    }

    await ensurePriceUpdateLogTable();

    // Rewrite of every price: single transaction with an audit row, so a
    // failure never leaves a half-applied update and every run is traceable.
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query(
        `UPDATE PERFUMES SET PESOS = ROUND(${getUsdtNumericSqlExpression()} * ?)`,
        [factor],
      );
      const affectedRows = (result as any).affectedRows ?? 0;
      await conn.query(
        'INSERT INTO price_update_log (factor, affected_rows) VALUES (?, ?)',
        [factor, affectedRows],
      );
      await conn.commit();
      return NextResponse.json({ updated: affectedRows, factor });
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  } catch (error) {
    console.error('Failed to bulk update prices:', error);
    return NextResponse.json({ error: 'No se pudieron actualizar los precios.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    await ensurePerfumesTable();
    const hasId = await tableHasIdColumn();
    const body = await request.json();

    const parsed = productUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Datos inválidos. Marca, nombre, USDT y pesos son obligatorios.' }, { status: 400 });
    }
    const rawId = parsed.data.id;
    const marca = parsed.data.marca;
    const nombre = parsed.data.nombre;
    const usdt = normalizeUsdt(parsed.data.usdt);
    const pesos = parsed.data.pesos;

    if (!usdt) {
      return NextResponse.json({ error: 'Datos inválidos. Marca, nombre, USDT y pesos son obligatorios.' }, { status: 400 });
    }

    let whereClause = '';
    let params: Array<string | number> = [];

    if (hasId && typeof rawId === 'number') {
      whereClause = 'id = ?';
      params = [rawId];
    } else if (typeof rawId === 'string' && rawId.includes('::')) {
      const [originalMarca, originalNombre] = rawId.split('::');
      whereClause = 'MARCA = ? AND NOMBRE = ?';
      params = [originalMarca, originalNombre];
    } else if (hasId && typeof rawId === 'string') {
      const numericId = Number(rawId);
      if (!Number.isNaN(numericId)) {
        whereClause = 'id = ?';
        params = [numericId];
      } else {
        return NextResponse.json({ error: 'ID inválido para actualización.' }, { status: 400 });
      }
    } else {
      return NextResponse.json({ error: 'ID inválido para actualización.' }, { status: 400 });
    }

    const [result] = await pool.query(
      `UPDATE PERFUMES SET MARCA = ?, NOMBRE = ?, USDT = ?, PESOS = ? WHERE ${whereClause}`,
      [marca, nombre, usdt, pesos, ...params],
    );

    const affectedRows = (result as any).affectedRows ?? 0;
    if (affectedRows === 0) {
      return NextResponse.json({ error: 'Producto no encontrado.' }, { status: 404 });
    }

    return NextResponse.json({ id: resolvePerfumeId({ id: rawId, marca, nombre }), marca, nombre, usdt, pesos });
  } catch (error) {
    console.error('Failed to update perfume:', error);
    return NextResponse.json({ error: 'No se pudo actualizar el perfume en la base de datos.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await ensurePerfumesTable();
    const hasId = await tableHasIdColumn();
    const url = new URL(request.url);
    const rawId = url.searchParams.get('id');

    if (!rawId) {
      return NextResponse.json({ error: 'ID inválido para eliminación.' }, { status: 400 });
    }

    let whereClause = '';
    let params: Array<string | number> = [];

    if (rawId.includes('::')) {
      // Synthetic id for rows without an id column: marca::nombre.
      const [marca, ...rest] = rawId.split('::');
      whereClause = 'MARCA = ? AND NOMBRE = ?';
      params = [marca, rest.join('::')];
    } else {
      const numericId = Number(rawId);
      if (hasId && !Number.isNaN(numericId)) {
        whereClause = 'id = ?';
        params = [numericId];
      } else {
        return NextResponse.json({ error: 'ID inválido para eliminación.' }, { status: 400 });
      }
    }

    const [result] = await pool.query(`DELETE FROM PERFUMES WHERE ${whereClause}`, params);
    const affectedRows = (result as any).affectedRows ?? 0;
    if (affectedRows === 0) {
      return NextResponse.json({ error: 'Producto no encontrado.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete perfume:', error);
    return NextResponse.json({ error: 'No se pudo eliminar el perfume de la base de datos.' }, { status: 500 });
  }
}
