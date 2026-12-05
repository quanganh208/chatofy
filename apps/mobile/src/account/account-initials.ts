/**
 * The two letters an account shows without a photo — web's rule for the account
 * page, the sidebar and the team's member rows: the first letters of the first and
 * last words of the name, or the first two characters of a one-word name. With no
 * name, the email stands in for it. Counted by code point, so an emoji or a letter
 * outside the BMP is never cut in half.
 *
 * The meeting tiles keep their own rule (`conference/initials.ts`), as web's do.
 */
export function accountInitials(name: string | null, email: string): string {
  const source = (name ?? '').trim() || email.trim();
  const words = source.split(/\s+/).filter(Boolean);
  const first = words[0];
  const last = words[words.length - 1];
  const letters =
    first !== undefined && last !== undefined && words.length > 1
      ? [Array.from(first)[0] ?? '', Array.from(last)[0] ?? '']
      : Array.from(source).slice(0, 2);
  return letters.join('').toUpperCase();
}
