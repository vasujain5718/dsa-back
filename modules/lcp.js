/**
 * LCP Array Module — Kasai's Algorithm
 * ======================================
 * Builds the Longest Common Prefix (LCP) array from a suffix array in O(n).
 *
 * Kasai's key insight: if lcp(sa[i-1], sa[i]) = h, then
 * lcp(sa[rank[sa[i-1]+1]-1], sa[rank[sa[i-1]+1]]) >= h - 1
 * This allows us to compute LCP values in amortized O(1) per suffix.
 *
 * For plagiarism detection, we scan the LCP array for positions where
 * adjacent suffixes belong to different documents — these represent
 * the longest common substrings shared between document pairs.
 *
 * Complexity: O(n) time and space
 */

'use strict';

/**
 * Compute the LCP array using Kasai's algorithm.
 *
 * @param {string[]} tokens - The concatenated token array
 * @param {Int32Array} sa - The suffix array
 * @returns {Int32Array} LCP array where lcp[i] = length of longest common
 *                       prefix between tokens[sa[i-1]..] and tokens[sa[i]..]
 */
function buildLCPArray(tokens, sa) {
  const n = tokens.length;
  const lcp = new Int32Array(n);
  const rank = new Int32Array(n);

  // Build inverse suffix array (rank)
  for (let i = 0; i < n; i++) {
    rank[sa[i]] = i;
  }

  let h = 0; // current LCP height

  for (let i = 0; i < n; i++) {
    if (rank[i] > 0) {
      const j = sa[rank[i] - 1]; // previous suffix in sorted order

      // Extend the match
      while (
        i + h < n &&
        j + h < n &&
        tokens[i + h] === tokens[j + h]
      ) {
        h++;
      }

      lcp[rank[i]] = h;

      // Key: decrease by at most 1 for the next suffix
      if (h > 0) h--;
    } else {
      h = 0;
    }
  }

  return lcp;
}

/**
 * Find the longest common substrings between different documents
 * using the suffix array and LCP array.
 *
 * @param {Int32Array} sa - Suffix array
 * @param {Int32Array} lcp - LCP array
 * @param {Uint32Array} docOrigin - Document origin for each position
 * @param {string[]} docIds - Document ID strings
 * @param {number} minLength - Minimum substring length to report
 * @returns {Array<{docA: string, docB: string, posA: number, posB: number, length: number}>}
 */
function findLongestCommonSubstrings(sa, lcp, docOrigin, docIds, minLength = 3) {
  const n = sa.length;
  const results = [];

  // Track the best LCS per document pair
  const pairBest = new Map();

  for (let i = 1; i < n; i++) {
    if (lcp[i] < minLength) continue;

    const docA = docOrigin[sa[i - 1]];
    const docB = docOrigin[sa[i]];

    // Only interested in cross-document matches
    if (docA === docB) continue;

    const pairKey =
      docA < docB
        ? `${docIds[docA]}|${docIds[docB]}`
        : `${docIds[docB]}|${docIds[docA]}`;

    const posA = docA < docB ? sa[i - 1] : sa[i];
    const posB = docA < docB ? sa[i] : sa[i - 1];
    const dA = docA < docB ? docIds[docA] : docIds[docB];
    const dB = docA < docB ? docIds[docB] : docIds[docA];

    const entry = {
      docA: dA,
      docB: dB,
      posA,
      posB,
      length: lcp[i],
    };

    if (!pairBest.has(pairKey) || lcp[i] > pairBest.get(pairKey).length) {
      pairBest.set(pairKey, entry);
    }

    // Also collect substantial matches (not just the single best)
    if (lcp[i] >= minLength) {
      results.push(entry);
    }
  }

  // Deduplicate and keep top matches per pair
  return deduplicateResults(results, minLength);
}

/**
 * Remove overlapping LCS results and keep the most significant ones.
 */
function deduplicateResults(results, minLength) {
  if (results.length === 0) return [];

  // Sort by length descending
  results.sort((a, b) => b.length - a.length);

  // Keep top results, skipping those that overlap with already-kept ones
  const kept = [];
  const coveredA = new Set();
  const coveredB = new Set();

  for (const r of results) {
    // Check if this result overlaps significantly with already kept results
    let dominated = false;

    // Simple overlap check: is the start position already covered?
    const keyA = `${r.docA}:${r.posA}`;
    const keyB = `${r.docB}:${r.posB}`;

    if (coveredA.has(keyA) || coveredB.has(keyB)) {
      dominated = true;
    }

    if (!dominated) {
      kept.push(r);
      // Mark positions as covered
      for (let i = 0; i < r.length; i++) {
        coveredA.add(`${r.docA}:${r.posA + i}`);
        coveredB.add(`${r.docB}:${r.posB + i}`);
      }
    }

    // Limit to avoid excessive results
    if (kept.length >= 50) break;
  }

  return kept;
}

/**
 * Compute a normalized LCS score for a document pair.
 *
 * @param {Array} lcsMatches - LCS matches for one pair
 * @param {number} totalWordsA - Total words in document A
 * @param {number} totalWordsB - Total words in document B
 * @returns {number} Score between 0 and 1
 */
function lcsScore(lcsMatches, totalWordsA, totalWordsB) {
  if (lcsMatches.length === 0) return 0;

  let totalMatchedWords = 0;
  for (const m of lcsMatches) {
    totalMatchedWords += m.length;
  }

  const shorter = Math.min(totalWordsA, totalWordsB);
  return Math.min(totalMatchedWords / Math.max(shorter, 1), 1);
}

module.exports = { buildLCPArray, findLongestCommonSubstrings, lcsScore };
