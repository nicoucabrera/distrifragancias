'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { parseExchangeRate, validateExchangeRate } from '@/lib/price-utils';
import { authFetch, readApiError } from '@/lib/auth-client';

interface PriceUpdateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentRate: number;
  onUpdated: () => void;
}

export function PriceUpdateDialog({
  open,
  onOpenChange,
  currentRate,
  onUpdated,
}: PriceUpdateDialogProps) {
  const [factor, setFactor] = useState(String(currentRate));
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  // Non-null = showing the confirmation step with the affected product count.
  const [pendingCount, setPendingCount] = useState<number | null>(null);

  const resetDialogState = () => {
    setError(null);
    setSuccess(null);
    setPendingCount(null);
  };

  // Step 1: validate the input and ask the server how many rows would change.
  const handleReview = async () => {
    const validation = validateExchangeRate(factor);
    if (validation) {
      setError(validation);
      return;
    }

    const parsed = parseExchangeRate(factor);
    setUpdating(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch('/api/perfumes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ factor: parsed, dryRun: true }),
      });

      if (!response.ok) {
        throw await readApiError(response, 'No se pudo calcular la vista previa.');
      }

      const result = await response.json();
      setPendingCount(Number(result.total) || 0);
    } catch (err: any) {
      setError(err?.message || 'No se pudo calcular la vista previa.');
    } finally {
      setUpdating(false);
    }
  };

  // Step 2: execute the bulk update after explicit confirmation.
  const handleConfirm = async () => {
    const validation = validateExchangeRate(factor);
    if (validation) {
      setError(validation);
      return;
    }

    const parsed = parseExchangeRate(factor);
    setUpdating(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch('/api/perfumes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ factor: parsed }),
      });

      if (!response.ok) {
        throw await readApiError(response, 'Error al actualizar los precios.');
      }

      const result = await response.json();
      setSuccess(`Se actualizaron ${result.updated} precios (USDT x ${parsed}).`);
      setPendingCount(null);
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'No se pudieron actualizar los precios.');
    } finally {
      setUpdating(false);
    }
  };

  const handleBack = () => {
    setPendingCount(null);
    setError(null);
  };

  const exampleFactor = parseExchangeRate(factor);
  const example =
    !Number.isNaN(exampleFactor) && exampleFactor > 0
      ? Math.round(26.5 * exampleFactor)
      : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) resetDialogState();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Actualizar precios en pesos</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          {pendingCount === null ? (
            <>
              <p className="text-sm text-muted-foreground">
                Ingresa el valor del dólar/USDT. El precio en pesos de cada producto se
                calculará multiplicando su columna USDT por este monto.
              </p>
              <div className="space-y-2">
                <Label htmlFor="priceFactor">Monto por USDT</Label>
                <Input
                  id="priceFactor"
                  inputMode="decimal"
                  value={factor}
                  onChange={(e) => {
                    setFactor(e.target.value);
                    setError(null);
                  }}
                  placeholder="Ej: 1550"
                />
              </div>

              {example !== null && (
                <p className="text-sm text-muted-foreground">
                  Ejemplo: USDT 26,50 x {exampleFactor} = ${example.toLocaleString('es-AR')}
                </p>
              )}
            </>
          ) : (
            <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 space-y-2">
              <p className="text-sm font-medium">
                Vas a reescribir los precios en pesos de {pendingCount} producto
                {pendingCount === 1 ? '' : 's'}.
              </p>
              <p className="text-sm text-muted-foreground">
                Regla: PESOS = USDT x {exampleFactor}
                {example !== null && (
                  <>
                    <br />
                    Ejemplo: USDT 26,50 → ${example.toLocaleString('es-AR')}
                  </>
                )}
              </p>
              <p className="text-sm font-medium text-destructive">
                Esta acción no se puede deshacer.
              </p>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
          {success && <p className="text-sm text-primary">{success}</p>}
        </div>
        <DialogFooter>
          {pendingCount === null ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
              <Button onClick={handleReview} disabled={updating} className="gap-2">
                {updating ? 'Calculando...' : 'Revisar actualización'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={handleBack} disabled={updating}>
                Volver
              </Button>
              <Button onClick={handleConfirm} disabled={updating} className="gap-2">
                {updating ? 'Actualizando...' : 'Sí, actualizar precios'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
