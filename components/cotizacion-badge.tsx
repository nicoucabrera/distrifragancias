'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useRate } from '@/lib/rate-context';
import { parseExchangeRate, validateExchangeRate } from '@/lib/price-utils';
import { DollarSign, Pencil, Check } from 'lucide-react';

export function CotizacionBadge() {
  const { rate, setRate } = useRate();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(String(rate));

  const handleSave = () => {
    if (validateExchangeRate(draft)) return;
    setRate(parseExchangeRate(draft));
    setOpen(false);
  };

  const handleOpen = (isOpen: boolean) => {
    if (isOpen) {
      setDraft(String(rate));
    }
    setOpen(isOpen);
  };

  return (
    <Popover open={open} onOpenChange={handleOpen}>
      <PopoverTrigger asChild>
        <button className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-border bg-card px-2 sm:px-3 py-1 sm:py-1.5 text-xs sm:text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-secondary/60 cursor-pointer max-w-full">
          <DollarSign className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-primary flex-shrink-0" />
          <span className="truncate">
            Cotización:{' '}
            <span className="font-bold text-primary">
              ${rate.toLocaleString('es-AR')}
            </span>{' '}
            <span className="hidden sm:inline">ARS/USDT</span>
          </span>
          <Pencil className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-muted-foreground ml-0.5 sm:ml-1 flex-shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-64">
        <div className="space-y-3">
          <Label className="text-sm font-medium">Cotización USDT → ARS</Label>
          <div className="flex gap-2">
            <Input
              type="number"
              inputMode="decimal"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
              placeholder="Ej: 1560"
              className="flex-1"
              autoFocus
            />
            <Button size="icon" onClick={handleSave}>
              <Check className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            1 USDT = ${draft ? parseFloat(draft.replace(',', '.')).toLocaleString('es-AR') : '—'} ARS
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
