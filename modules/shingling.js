/**
 * Shingling Module — K-Gram Generation with FNV-1a Hashing
 * =========================================================
 * Generates word-level k-grams (shingles) from a document and hashes
 * them for efficient set-based similarity computation.
 *
 * A shingle is a contiguous sequence of k words. For example, with k=3:
 *   "the quick brown fox jumps" → {"the quick brown", "quick brown fox", "brown fox jumps"}
 *
 * Each shingle is hashed using FNV-1a (32-bit) for compact representation.
 * The resulting set of hashes is used for Jaccard similarity computation.
 *
 * Complexity: O(n) time and space where n = number of words
 */

'use strict';

// FNV-1a constants (32-bit)
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * Compute FNV-1a 32-bit hash of a string.
 *
 * @param {string} str - Input string
 * @returns {number} 32-bit hash value
 */
function fnv1a(str) {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0; // unsigned 32-bit multiply
  }
  return hash;
}

/**
 * Generate hashed shingles from a word array.
 *
 * @param {string[]} words - Array of normalized words
 * @param {number} k - Shingle size (number of words per shingle)
 * @returns {{
 *   shingleHashes: Uint32Array,
 *   shingleSet: Set<number>,
 *   shinglePositions: Map<number, number[]>
 * }}
 *   - shingleHashes: ordered array of hash values (one per position)
 *   - shingleSet: deduplicated set of all hash values
 *   - shinglePositions: maps hash → list of starting positions (for highlighting)
 */
function generateShingles(words, k = 5) {
  const n = words.length;
  if (n < k) {
    return {
      shingleHashes: new Uint32Array(0),
      shingleSet: new Set(),
      shinglePositions: new Map(),
    };
  }

  const numShingles = n - k + 1;
  const shingleHashes = new Uint32Array(numShingles);
  const shingleSet = new Set();
  const shinglePositions = new Map();

  for (let i = 0; i < numShingles; i++) {
    // Build shingle string by joining k consecutive words
    // Use a separator that won't appear in normalized text
    let shingle = words[i];
    for (let j = 1; j < k; j++) {
      shingle += ' ' + words[i + j];
    }

    const hash = fnv1a(shingle);
    shingleHashes[i] = hash;
    shingleSet.add(hash);

    if (!shinglePositions.has(hash)) {
      shinglePositions.set(hash, []);
    }
    shinglePositions.get(hash).push(i);
  }

  return { shingleHashes, shingleSet, shinglePositions };
}

/**
 * Compute Jaccard similarity between two shingle sets.
 *
 * J(A, B) = |A ∩ B| / |A ∪ B|
 *
 * @param {Set<number>} setA - Shingle hashes of document A
 * @param {Set<number>} setB - Shingle hashes of document B
 * @returns {number} Jaccard similarity between 0 and 1
 */
function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 0;

  let intersection = 0;
  // Iterate over the smaller set for efficiency
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];

  for (const hash of smaller) {
    if (larger.has(hash)) {
      intersection++;
    }
  }

  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Find common shingle positions between two documents for highlighting.
 *
 * @param {Map<number, number[]>} positionsA - Shingle positions for doc A
 * @param {Map<number, number[]>} positionsB - Shingle positions for doc B
 * @param {Set<number>} setA - Shingle hashes of doc A
 * @param {Set<number>} setB - Shingle hashes of doc B
 * @returns {Array<{posA: number[], posB: number[]}>} Common shingle matches
 */
function findCommonShinglePositions(positionsA, positionsB, setA, setB) {
  const commonPositions = [];

  const [smaller, larger, isASmaller] =
    setA.size <= setB.size ? [setA, setB, true] : [setB, setA, false];

  for (const hash of smaller) {
    if (larger.has(hash)) {
      const pA = isASmaller ? positionsA.get(hash) : positionsB.get(hash);
      const pB = isASmaller ? positionsB.get(hash) : positionsA.get(hash);
      if (pA && pB) {
        commonPositions.push({
          posA: isASmaller ? pA : pB,
          posB: isASmaller ? pB : pA,
        });
      }
    }
  }

  return commonPositions;
}

module.exports = {
  generateShingles,
  jaccardSimilarity,
  findCommonShinglePositions,
  fnv1a,
};
