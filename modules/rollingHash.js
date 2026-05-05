/**
 * Rolling Hash Module — Rabin-Karp with Double Hashing
 * =====================================================
 * Detects exact substring matches of length k across documents
 * using two independent polynomial rolling hashes to minimize
 * false positives (collision probability ≈ 1/(M1*M2) ≈ 10^-18).
 *
 * Algorithm:
 *   h(s, p, M) = Σ hash(s[i]) * p^(k-1-i)  mod M
 *   Rolling update: h' = (h - s[old] * p^(k-1)) * p + s[new]  mod M
 *
 * Complexity:
 *   - Building hashes for one document: O(n) where n = number of words
 *   - Lookup per window: O(1) amortized (hash table)
 *   - Total for d documents: O(d * n)
 */

'use strict';

// Two large primes for double hashing
const MOD1 = 1000000007n;  // 10^9 + 7
const MOD2 = 998244353n;   // NTT-friendly prime
const BASE1 = 131n;
const BASE2 = 137n;

/**
 * Compute a simple integer hash for a word string.
 * Uses FNV-1a-like approach, returns a BigInt.
 */
function wordHash(word) {
  let h = 2166136261n;
  for (let i = 0; i < word.length; i++) {
    h ^= BigInt(word.charCodeAt(i));
    h = (h * 16777619n) % (1n << 32n);
  }
  return h;
}

/**
 * Build a global hash index from multiple documents and find exact matches.
 *
 * @param {Array<{id: string, words: string[]}>} documents - Preprocessed documents
 * @param {number} k - Window size (number of words per substring)
 * @returns {{
 *   matches: Array<{docA: string, docB: string, posA: number, posB: number, length: number}>,
 *   hashIndex: Map
 * }}
 */
function findExactMatches(documents, k = 8) {
  if (k < 1) k = 1;

  // Global hash index: "h1:h2" -> [{docId, position}]
  const hashIndex = new Map();
  const matches = [];

  for (const doc of documents) {
    const { id, words } = doc;
    const n = words.length;
    if (n < k) continue;

    // Precompute word hashes for this document
    const wh = new BigInt64Array(n);
    for (let i = 0; i < n; i++) {
      wh[i] = wordHash(words[i]);
    }

    // Precompute BASE^(k-1) mod M for rolling removal
    let pow1 = 1n;
    let pow2 = 1n;
    for (let i = 0; i < k - 1; i++) {
      pow1 = (pow1 * BASE1) % MOD1;
      pow2 = (pow2 * BASE2) % MOD2;
    }

    // Compute initial hash for first window [0..k-1]
    let h1 = 0n;
    let h2 = 0n;
    for (let i = 0; i < k; i++) {
      h1 = ((h1 * BASE1) % MOD1 + ((wh[i] % MOD1) + MOD1) % MOD1) % MOD1;
      h2 = ((h2 * BASE2) % MOD2 + ((wh[i] % MOD2) + MOD2) % MOD2) % MOD2;
    }

    // Process first window
    processWindow(hashIndex, matches, h1, h2, id, 0, words, k);

    // Roll the hash across the document
    for (let i = 1; i <= n - k; i++) {
      // Remove leftmost word, add new rightmost word
      h1 = ((((h1 - ((wh[i - 1] % MOD1 + MOD1) % MOD1 * pow1) % MOD1) + MOD1) % MOD1) * BASE1 + ((wh[i + k - 1] % MOD1) + MOD1) % MOD1) % MOD1;
      h2 = ((((h2 - ((wh[i - 1] % MOD2 + MOD2) % MOD2 * pow2) % MOD2) + MOD2) % MOD2) * BASE2 + ((wh[i + k - 1] % MOD2) + MOD2) % MOD2) % MOD2;

      processWindow(hashIndex, matches, h1, h2, id, i, words, k);
    }
  }

  // Merge overlapping/adjacent matches for the same document pair
  return { matches: mergeMatches(matches, k), hashIndex };
}

/**
 * Process a single hash window: check for matches in the global index,
 * then insert the current entry.
 */
function processWindow(hashIndex, matches, h1, h2, docId, position, words, k) {
  const key = `${h1}:${h2}`;

  if (hashIndex.has(key)) {
    const entries = hashIndex.get(key);
    for (const entry of entries) {
      if (entry.docId === docId) continue; // Skip self-matches

      // Verify match (collision guard) — compare actual words
      if (verifyMatch(entry.words, entry.position, words, position, k)) {
        matches.push({
          docA: entry.docId,
          docB: docId,
          posA: entry.position,
          posB: position,
          length: k,
        });
      }
    }
    entries.push({ docId, position, words });
  } else {
    hashIndex.set(key, [{ docId, position, words }]);
  }
}

/**
 * Verify that two windows actually contain the same words
 * (guards against hash collisions).
 */
function verifyMatch(wordsA, posA, wordsB, posB, k) {
  for (let i = 0; i < k; i++) {
    if (wordsA[posA + i] !== wordsB[posB + i]) return false;
  }
  return true;
}

/**
 * Merge overlapping or adjacent matches between the same document pair
 * into contiguous matched segments.
 */
function mergeMatches(matches, k) {
  if (matches.length === 0) return [];

  // Group by document pair
  const groups = new Map();
  for (const m of matches) {
    const pairKey = m.docA < m.docB ? `${m.docA}|${m.docB}` : `${m.docB}|${m.docA}`;
    if (!groups.has(pairKey)) groups.set(pairKey, []);
    groups.get(pairKey).push(m);
  }

  const merged = [];

  for (const [, group] of groups) {
    // Sort by posA
    group.sort((a, b) => a.posA - b.posA);

    let current = { ...group[0] };
    for (let i = 1; i < group.length; i++) {
      const next = group[i];
      // Check if next overlaps or is adjacent to current
      if (
        next.docA === current.docA &&
        next.docB === current.docB &&
        next.posA <= current.posA + current.length &&
        next.posB <= current.posB + current.length
      ) {
        // Extend
        const newEndA = Math.max(current.posA + current.length, next.posA + next.length);
        current.length = newEndA - current.posA;
      } else {
        merged.push(current);
        current = { ...next };
      }
    }
    merged.push(current);
  }

  return merged;
}

/**
 * Compute the exact match ratio for a pair of documents.
 *
 * @param {Array} mergedMatches - Merged match segments for one pair
 * @param {number} totalWordsA - Total words in document A
 * @param {number} totalWordsB - Total words in document B
 * @returns {number} Ratio between 0 and 1
 */
function exactMatchRatio(mergedMatches, totalWordsA, totalWordsB) {
  let coveredA = 0;
  let coveredB = 0;
  for (const m of mergedMatches) {
    coveredA += m.length;
    coveredB += m.length;
  }
  const ratioA = Math.min(coveredA / Math.max(totalWordsA, 1), 1);
  const ratioB = Math.min(coveredB / Math.max(totalWordsB, 1), 1);
  return (ratioA + ratioB) / 2;
}

module.exports = { findExactMatches, exactMatchRatio };
