'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCart } from '@/lib/cart-context';
import { User, Phone } from 'lucide-react';

export function ClientForm() {
  // Bound directly to the cart context: loading a saved quote updates the
  // form immediately (no duplicated local state to drift out of sync).
  const { clientInfo, setClientInfo } = useCart();

  return (
    <div className="bg-card rounded-xl border border-border p-4 sm:p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
        <User className="w-5 h-5 text-primary" />
        Datos del Cliente
      </h2>
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="nombre" className="text-sm font-medium text-foreground">
            Nombre
          </Label>
          <Input
            id="nombre"
            placeholder="Ingrese el nombre del cliente"
            value={clientInfo.nombre}
            onChange={(e) => setClientInfo({ ...clientInfo, nombre: e.target.value })}
            className="bg-background"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="tel" className="text-sm font-medium text-foreground">
            Teléfono
          </Label>
          <div className="relative">
            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              id="tel"
              type="tel"
              placeholder="Ej: +54 9 11 1234-5678"
              value={clientInfo.tel}
              onChange={(e) => setClientInfo({ ...clientInfo, tel: e.target.value })}
              className="bg-background pl-10"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
