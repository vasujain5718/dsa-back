/**
 * Suffix Array Module — O(n log n) Prefix Doubling
 * ==================================================
 * Constructs a suffix array using the prefix-doubling algorithm
 * (also known as the "doubling" or "Karp-Miller-Rosenberg" approach).
 *
 * For multi-document analysis, documents are concatenated with unique
 * sentinel characters (char codes 1, 2, 3, ...) so that suffixes never
 * cross document boundaries. Each position is tagged with its document
 * of origin.
 *
 * Algorithm:
 *   1. Assign initial ranks based on character values
 *   2. Repeatedly double the sort length, using radix sort on rank pairs
 *   3. Stop when all ranks are unique
 *
 * Complexity: O(n log n) time, O(n) space
 */

'use strict';

/**
 * Concatenate multiple documents with unique sentinels.
 *
 * @param {Array<{id: string, words: string[]}>} documents
 * @returns {{
 *   concatenated: string[],
 *   docOrigin: Uint32Array,
 *   docIds: string[],
 *   boundaries: number[]
 * }}
 */
function concatenateDocuments(documents) {
  const concatenated = [];
  const originList = [];
  const docIds = documents.map((d) => d.id);
  const boundaries = []; // start index of each document in concatenated array

  for (let d = 0; d < documents.length; d++) {
    boundaries.push(concatenated.length);
    const words = documents[d].words;
    for (let i = 0; i < words.length; i++) {
      concatenated.push(words[i]);
      originList.push(d);
    }
    // Add unique sentinel (will sort before any real word)
    concatenated.push(`\x00SENTINEL_${d}`);
    originList.push(d);
  }

  const docOrigin = new Uint32Array(originList);
  return { concatenated, docOrigin, docIds, boundaries };
}

/**
 * Build a suffix array from an array of tokens using prefix-doubling.
 *
 * @param {string[]} tokens - Array of word tokens (concatenated with sentinels)
 * @returns {Int32Array} Suffix array (array of starting indices, sorted by suffix order)
 */
function buildSuffixArray(tokens) {
  const n = tokens.length;
  if (n === 0) return new Int32Array(0);

  // Step 1: Initial ranking by token identity
  // Map each unique token to an integer rank
  const tokenSet = [...new Set(tokens)].sort();
  const tokenRankMap = new Map();
  for (let i = 0; i < tokenSet.length; i++) {
    tokenRankMap.set(tokenSet[i], i + 1); // rank 0 reserved
  }

  let rank = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    rank[i] = tokenRankMap.get(tokens[i]);
  }

  let sa = new Int32Array(n);
  for (let i = 0; i < n; i++) sa[i] = i;

  let tmpRank = new Int32Array(n);
  let step = 1;

  while (step < n) {
    // Sort by (rank[i], rank[i + step]) using radix sort (2-pass)
    // Pass 1: sort by second key
    sa = countingSort(sa, n, (i) => (i + step < n ? rank[i + step] + 1 : 0), tokenSet.length + 2);
    // Pass 2: sort by first key (stable)
    sa = countingSort(sa, n, (i) => rank[i] + 1, tokenSet.length + 2);

    // Recompute ranks
    tmpRank[sa[0]] = 1;
    for (let i = 1; i < n; i++) {
      const prev = sa[i - 1];
      const curr = sa[i];
      if (
        rank[prev] === rank[curr] &&
        (prev + step < n ? rank[prev + step] : -1) === (curr + step < n ? rank[curr + step] : -1)
      ) {
        tmpRank[curr] = tmpRank[prev];
      } else {
        tmpRank[curr] = tmpRank[prev] + 1;
      }
    }

    // Swap
    [rank, tmpRank] = [tmpRank, rank];

    // If all ranks are unique, we're done
    if (rank[sa[n - 1]] === n) break;

    step *= 2;
  }

  return sa;
}

/**
 * Counting sort helper for radix sort.
 *
 * @param {Int32Array} sa - Current suffix array order
 * @param {number} n - Length
 * @param {function} keyFn - Function mapping suffix index to sort key
 * @param {number} maxKey - Maximum possible key value + 1
 * @returns {Int32Array} Sorted suffix array
 */
function countingSort(sa, n, keyFn, maxKey) {
  const count = new Int32Array(maxKey + 1);
  for (let i = 0; i < n; i++) {
    count[keyFn(sa[i])]++;
  }
  // Prefix sum
  for (let i = 1; i <= maxKey; i++) {
    count[i] += count[i - 1];
  }
  // Place elements (iterate in reverse for stability)
  const output = new Int32Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const key = keyFn(sa[i]);
    count[key]--;
    output[count[key]] = sa[i];
  }
  return output;
}

module.exports = { buildSuffixArray, concatenateDocuments };
