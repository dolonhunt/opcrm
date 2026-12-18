// OP CHA — phone normalisation (spec §5): always +8801XXXXXXXXX
// regex ^\+8801[3-9]\d{8}$; invalid input returns null.

/** Normalise any raw phone input to the canonical +8801XXXXXXXXX form. */
export function normPhone(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("880")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return /^1[3-9]\d{8}$/.test(d) ? "+880" + d : null;
}

/** Pretty local display form: 01712-345678 */
export function prettyPhone(phoneNorm: string): string {
  const local = phoneNorm.replace("+880", "0");
  return `${local.slice(0, 5)}-${local.slice(5)}`;
}
