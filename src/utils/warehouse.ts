export function formatIQD(amount: number | undefined | null): string {
  const num = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
  return `${num.toLocaleString('en-US', { maximumFractionDigits: 0 })} د.ع`;
}

export function formatQuantity(qty: number | undefined | null): string {
  const num = typeof qty === 'number' && !isNaN(qty) ? qty : 0;
  return Number.isInteger(num) ? num.toLocaleString('en-US') : Number(num.toFixed(2)).toLocaleString('en-US');
}
