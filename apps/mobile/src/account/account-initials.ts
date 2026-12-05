/**
 * The two letters an account shows without a photo — exactly web's rule for the
 * account page, the sidebar and the team's member rows (`initials` in
 * `profile-section.tsx`): the first letters of the first and last words of the name,
 * or the first two characters when those two words are the same one. The email
 * stands in only when there is no name at all, as on web. Counted by code point, so
 * an emoji or a letter outside the BMP is never cut in half.
 *
 * The meeting tiles keep their own rule (`conference/initials.ts`), as web's do.
 */
export function accountInitials(name: string | null, email: string): string {
  const source = (name ?? email).trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  const letters =
    first !== undefined && last !== undefined && first !== last
      ? [Array.from(first)[0] ?? '', Array.from(last)[0] ?? '']
      : Array.from(source).slice(0, 2);
  return letters.join('').toUpperCase();
}
