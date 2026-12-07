const nf0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Integer minor units (paise) to "₹1,07,630" (decimals only when not whole rupees). */
export function formatINR(minor: number | null | undefined): string {
  if (minor === null || minor === undefined || !Number.isFinite(minor)) return "";
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const whole = abs % 100 === 0;
  const text = whole ? nf0.format(abs / 100) : nf2.format(abs / 100);
  return `${neg ? "-" : ""}₹${text}`;
}

/** Minor units to a plain major-unit string for schema.org ("10763" or "10763.50"). */
export function minorToMajorString(minor: number): string {
  const abs = Math.abs(Math.round(minor));
  const rupees = Math.floor(abs / 100);
  const paise = abs % 100;
  const sign = minor < 0 ? "-" : "";
  return paise === 0 ? `${sign}${rupees}` : `${sign}${rupees}.${String(paise).padStart(2, "0")}`;
}

/** Rate per gram (a float in rupees) to "₹11,358". */
export function formatRate(value: number): string {
  return `₹${nf0.format(Math.round(value))}`;
}

export function formatGrams(g: number | null | undefined): string {
  if (!g || g <= 0) return "";
  return `${Number(g.toFixed(3))} g`;
}
