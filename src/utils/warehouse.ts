import { MaterialRequestItem, MaterialUsageRecord, WarehouseMaterialRequest } from '../types';

export function formatIQD(amount: number | undefined | null): string {
  const num = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
  return `${num.toLocaleString('en-US', { maximumFractionDigits: 0 })} د.ع`;
}

export function formatQuantity(qty: number | undefined | null): string {
  const num = typeof qty === 'number' && !isNaN(qty) ? qty : 0;
  return Number.isInteger(num) ? num.toLocaleString('en-US') : Number(num.toFixed(2)).toLocaleString('en-US');
}

export function getRequestItems(req: WarehouseMaterialRequest): MaterialRequestItem[] {
  if (Array.isArray(req.items) && req.items.length > 0) {
    return req.items;
  }
  return [
    {
      ...(req.materialId ? { materialId: req.materialId } : {}),
      materialName: req.materialName,
      unit: req.unit || 'قطعة',
      quantity: Number(req.quantity) || 1,
      disbursementPrice: Math.max(0, Math.round(Number(req.disbursementPrice) || 0)),
    },
  ];
}

export function summarizeRequestItemsTitle(items: MaterialRequestItem[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0].materialName.slice(0, 150);
  if (items.length === 2) {
    return `${items[0].materialName} + ${items[1].materialName}`.slice(0, 150);
  }
  return `${items[0].materialName} + ${items[1].materialName} (+${items.length - 2})`.slice(0, 150);
}

export function calculateUsageReturnAmounts(
  usage: Pick<MaterialUsageRecord, 'quantity' | 'totalAmount'>,
  returnQuantity: number
): {
  validReturnQty: number;
  remainingQty: number;
  refundAmount: number;
  remainingAmount: number;
  isFullReturn: boolean;
} {
  const origQty = Math.max(0, Number(usage.quantity) || 0);
  const origAmount = Math.max(0, Math.round(Number(usage.totalAmount) || 0));
  const clampedReturn = Math.max(0, Math.min(origQty, Number(returnQuantity) || 0));
  const roundedReturn = Number(clampedReturn.toFixed(3));
  const isFullReturn = origQty > 0 && roundedReturn >= Number((origQty - 0.0005).toFixed(3));

  if (isFullReturn) {
    return {
      validReturnQty: origQty,
      remainingQty: 0,
      refundAmount: origAmount,
      remainingAmount: 0,
      isFullReturn: true,
    };
  }

  const remainingQty = Number(Math.max(0, origQty - roundedReturn).toFixed(3));
  const refundAmount = origQty > 0 ? Math.min(origAmount, Math.round((origAmount * roundedReturn) / origQty)) : 0;
  const remainingAmount = Math.max(0, origAmount - refundAmount);

  return {
    validReturnQty: roundedReturn,
    remainingQty,
    refundAmount,
    remainingAmount,
    isFullReturn: false,
  };
}

