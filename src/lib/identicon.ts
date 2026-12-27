/**
 * Deterministic identicons for Stellar addresses (issue #193).
 *
 * Two addresses can share a long prefix and suffix, which makes a phishing
 * address look like the real one. A small coloured pattern derived from the
 * full address gives the eye a second, non-text cue. It is decorative only:
 * the exact address stays in the link text, title and copy button.
 *
 * Kept pure here so tests can pin determinism without rendering React. The
 * hash is FNV-1a over the trimmed address, followed by a small xorshift PRNG;
 * no crypto API is needed and output is identical on server and client.
 */

interface IdenticonCell {
  x: number;
  y: number;
}

export interface IdenticonData {
  /** Grid width and height in cells. */
  size: number;
  /** CSS colour for the filled cells. */
  color: string;
  /** Filled cell coordinates, mirrored left to right. */
  cells: IdenticonCell[];
}

function hashAddress(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function nextRandom(state: { value: number }): number {
  let x = state.value;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.value = x >>> 0;
  return state.value;
}

/**
 * Build a symmetric 5x5 (by default) identicon from an address.
 * The same address always gives the same cells and colour.
 */
export function identiconFor(address: string, size = 5): IdenticonData {
  const clampedSize = Math.max(1, Math.min(9, Math.floor(size)));
  const seed = hashAddress(address.trim());
  const random = { value: seed || 0x9e3779b9 };

  // Hue from the hash; keep saturation/lightness fixed so it stays readable
  // on both the dark and light palettes.
  const hue = nextRandom(random) % 360;
  const color = `hsl(${hue} 70% 58%)`;

  const half = Math.ceil(clampedSize / 2);
  const cells: IdenticonCell[] = [];
  for (let y = 0; y < clampedSize; y += 1) {
    for (let x = 0; x < half; x += 1) {
      if ((nextRandom(random) & 1) === 0) continue;
      cells.push({ x, y });
      const mirror = clampedSize - 1 - x;
      if (mirror !== x) cells.push({ x: mirror, y });
    }
  }

  // A completely empty grid would be invisible; light the centre cell so a
  // real address never looks like a missing icon.
  if (cells.length === 0) {
    const mid = Math.floor(clampedSize / 2);
    cells.push({ x: mid, y: mid });
  }

  return { size: clampedSize, color, cells };
}
