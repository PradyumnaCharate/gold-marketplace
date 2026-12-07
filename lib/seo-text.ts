/** Cut text to at most `max` characters at a word boundary, with an ellipsis (search engines show about 60 title / 155 description characters). */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}
export const clipTitle = (t: string) => clip(t, 70);
export const clipDescription = (t: string) => clip(t, 160);
