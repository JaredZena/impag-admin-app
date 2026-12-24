import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/utils/currencyUtils';
import { estimateStorePrice, validateOnlineSaleInput, type PriceHold } from '@/utils/onlineSale';
import type { ConfirmPriceInput, OnlineSale } from '@/types/api';

interface ConfirmPriceDialogProps {
  hold: PriceHold;
  onlineSale: OnlineSale;
  iva?: boolean | null;
  currency?: string;
  storeUrl: string;
  storeTitle: string;
  saving: boolean;
  onConfirm: (input: ConfirmPriceInput) => void;
  onClose: () => void;
}

const UNITS = ['pieza', 'caja', 'paquete', 'bolsa', 'rollo', 'metro', 'kg'];
const PACKS = ['caja', 'paquete', 'bolsa', 'rollo'];

const sameUnit = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A price over 5x away from the page's is almost always a box or roll price on
// a page that sells by the piece or metre. So the unit starts empty and the
// person sees the exact sentence the customer will read before saying yes.
const ConfirmPriceDialog: React.FC<ConfirmPriceDialogProps> = ({
  hold,
  onlineSale,
  iva,
  currency,
  storeUrl,
  storeTitle,
  saving,
  onConfirm,
  onClose,
}) => {
  const [unit, setUnit] = useState('');
  const [minQty, setMinQty] = useState(String(onlineSale.min_qty));
  const [maxQty, setMaxQty] = useState(String(onlineSale.max_qty));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saving, onClose]);

  const withIva = estimateStorePrice(hold.price, iva, currency);
  const newPrice = withIva ?? hold.price;
  const oldPrice = (withIva != null && estimateStorePrice(hold.store_price, iva, currency)) || hold.store_price;
  const ivaText = withIva == null || !iva ? ' sin IVA' : ' con IVA';
  const label = unit.trim();
  const min = Number(minQty);

  const handleConfirm = () => {
    if (saving) return;
    if (!label) {
      setError('Elige la unidad: ¿este precio es por pieza, por caja, por rollo…?');
      return;
    }
    const input: ConfirmPriceInput = { price: hold.price, unit_label: label, min_qty: min, max_qty: Number(maxQty) };
    const problem = validateOnlineSaleInput({
      enabled: true,
      delivery: onlineSale.delivery,
      stock_status: onlineSale.stock_status,
      unit_label: input.unit_label,
      min_qty: input.min_qty,
      max_qty: input.max_qty,
    });
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    onConfirm(input);
  };

  return createPortal(
    // Portal events still bubble through React to the row's onClick.
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4 cursor-default"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <Card
        role="dialog"
        aria-modal="true"
        aria-label="Confirmar precio"
        className="w-full max-w-md max-h-[90vh] overflow-y-auto p-5 text-sm"
      >
        <h2 className="text-lg font-semibold text-gray-900">Confirmar precio</h2>
        <a href={storeUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-emerald-700 underline">
          {storeTitle || 'Ver la página'}
        </a>

        <fieldset className="mt-4">
          <legend className="font-medium text-gray-800">
            ¿{formatCurrency(newPrice, 'MXN')}
            {ivaText} es el precio de qué?
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {UNITS.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={sameUnit(unit, u)}
                onClick={() => {
                  setUnit(u);
                  setError(null);
                }}
                className={`rounded-full border px-3 py-1.5 ${
                  sameUnit(unit, u)
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-gray-300 text-gray-700 hover:border-emerald-600'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
          <Input
            aria-label="Se vende por"
            value={unit}
            onChange={(e) => {
              setUnit(e.target.value);
              setError(null);
            }}
            maxLength={60}
            placeholder="o escríbela: caja de 50 piezas"
            className="mt-2 h-9"
          />
          {PACKS.some((u) => sameUnit(u, unit)) && (
            <p className="mt-1 text-xs text-gray-600">
              Escribe cuánto trae para que el cliente lo sepa, por ejemplo «{label} de{' '}
              {label.toLowerCase() === 'rollo' ? '10 metros' : '50 piezas'}».
            </p>
          )}
        </fieldset>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="font-medium text-gray-800">Mínimo por pedido</span>
            <Input type="number" min="1" step="1" value={minQty} onChange={(e) => setMinQty(e.target.value)} className="mt-1 h-9" />
          </label>
          <label className="block">
            <span className="font-medium text-gray-800">Máximo por pedido</span>
            <Input type="number" min="1" step="1" value={maxQty} onChange={(e) => setMaxQty(e.target.value)} className="mt-1 h-9" />
          </label>
        </div>

        {label && (
          <div className="mt-4 rounded-md bg-emerald-50 p-3 text-emerald-900" data-testid="customer-preview">
            <div>El cliente va a ver:</div>
            <div className="text-base font-semibold break-words">
              {formatCurrency(newPrice, 'MXN')}
              {ivaText} por {label}
            </div>
            {Number.isInteger(min) && min > 1 && (
              <div>
                Lo menos que puede comprar son {min}: {formatCurrency(newPrice * min, 'MXN')}
              </div>
            )}
          </div>
        )}
        {label && sameUnit(label, onlineSale.unit_label) && (
          <p className="mt-2 rounded-md bg-amber-50 p-3 text-amber-900">
            Ojo: la página ya vendía por {onlineSale.unit_label} a {formatCurrency(oldPrice, 'MXN')}. Confirma solo si de
            verdad cambió tanto; si el precio es de la caja o del rollo, cambia la unidad.
          </p>
        )}

        {error && (
          <p role="alert" className="mt-3 text-red-600">
            {error}
          </p>
        )}
        <p className="mt-3 text-xs text-gray-500">Después de confirmar, pulsa Publicar.</p>

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button size="sm" onClick={handleConfirm} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
            {saving ? 'Guardando…' : 'Confirmar precio'}
          </Button>
        </div>
      </Card>
    </div>,
    document.body,
  );
};

export default ConfirmPriceDialog;
