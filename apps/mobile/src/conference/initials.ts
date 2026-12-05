/**
 * Up to two initials for a person with no picture: first and last word, so
 * "UX Audit A" is "UA" and "Lan" is "L" — web's `utils/initials.ts`. Shared by the
 * pre-join preview, the call tile and the roster, so a person looks the same in
 * every place and on every device.
 *
 * Pure (no React Native imports), so it runs under `node --test`.
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  return picked.map((word) => word.charAt(0).toUpperCase()).join('');
}
