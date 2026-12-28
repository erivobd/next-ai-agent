/** Bengali-safe text normalization. Unicode marks are essential to Bengali grapheme clusters. */
export function sanitizeBengaliHeadline(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\uFFFD/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s\-.,!?\u0027\"।:;\u200C\u200D]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}
