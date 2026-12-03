/**
 * The public roster name convention for founding members: "First L.".
 *
 * One rule, shared by the ActBlue sync (which stamps display_name on insert),
 * the admin previews ("They show as ..."), and, in SQL, by
 * public.founding_member_public_name() which the founding_members_public view
 * falls back to. Keep the two in step: tests/public-name.test.mjs pins the
 * cases both must agree on.
 *
 * Never returns an email address or a full legal name. Returns null when there
 * is nothing safe to show, so callers fall through to "Anonymous".
 */
const SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v', 'md', 'phd', 'esq']);

const norm = (v) => (v == null ? '' : String(v).trim());

function words(s) {
  return norm(s).split(/\s+/).filter(Boolean);
}

export function publicDisplayName({ first_name: first, last_name: last, full_name: full } = {}) {
  const f = words(first).join(' ');
  const lastWords = words(last).filter((w) => !SUFFIXES.has(w.toLowerCase().replace(/[.,]/g, '')));
  const l = lastWords[lastWords.length - 1] || '';
  if (f && !f.includes('@')) {
    return l ? `${f} ${l[0].toUpperCase()}.` : f;
  }
  const fullStr = norm(full);
  if (!fullStr || fullStr.includes('@')) return null;
  const parts = words(fullStr.replace(/,/g, ' '))
    .filter((w, i) => i === 0 || !SUFFIXES.has(w.toLowerCase().replace(/\./g, '')));
  if (parts.length > 1) return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
  return parts[0] || null;
}
