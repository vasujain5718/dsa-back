/**
 * Winnowing Module — Robust Fingerprint Selection
 * =================================================
 * Implements the Winnowing algorithm for document fingerprinting,
 * as described by Schleimer, Wilkerson, and Aiken (2003).
 *
 * Winnowing selects a subset of hash values ("fingerprints") from
 * a sequence of k-gram hashes using a sliding window of size w.
 * Within each window, the minimum hash is selected (rightmost on ties).
 *
 * Properties:
 *   - Every match of length ≥ w + k - 1 is guaranteed to share a fingerprint
 *   - Fingerprint set size is O(n/w), much smaller than the full shingle set
 *   - Detection accuracy is maintained while comparison cost is reduced
 *
 * Complexity: O(n) time and O(n/w) space for fingerprint storage
 */

'use strict';

/**
 * Apply the winnowing algorithm to select fingerprints from shingle hashes.
 *
 * @param {Uint32Array} shingleHashes - Ordered array of shingle hash values
 * @param {number} w - Window size for winnowing (default: 4)
 * @returns {{
 *   fingerprints: Set<number>,
 *   fingerprintPositions: Map<number, number[]>
 * }}
 */
function winnow(shingleHashes, w = 4) {
  const n = shingleHashes.length;
  const fingerprints = new Set();
  const fingerprintPositions = new Map();

  if (n === 0) {
    return { fingerprints, fingerprintPositions };
  }

  if (n < w) {
    // Window larger than input: select the global minimum
    let minHash = shingleHashes[0];
    let minPos = 0;
    for (let i = 1; i < n; i++) {
      if (shingleHashes[i] <= minHash) {
        minHash = shingleHashes[i];
        minPos = i;
      }
    }
    fingerprints.add(minHash);
    fingerprintPositions.set(minHash, [minPos]);
    return { fingerprints, fingerprintPositions };
  }

  // Sliding window minimum using the winnowing selection rule:
  // Select the rightmost minimum in each window
  let prevSelectedPos = -1;

  for (let windowStart = 0; windowStart <= n - w; windowStart++) {
    // Find the rightmost minimum in window [windowStart, windowStart + w - 1]
    let minHash = shingleHashes[windowStart];
    let minPos = windowStart;

    for (let j = windowStart + 1; j < windowStart + w; j++) {
      if (shingleHashes[j] <= minHash) {
        // <= ensures rightmost on tie
        minHash = shingleHashes[j];
        minPos = j;
      }
    }

    // Only record if this is a new selection (avoid duplicates from overlapping windows)
    if (minPos !== prevSelectedPos) {
      fingerprints.add(minHash);

      if (!fingerprintPositions.has(minHash)) {
        fingerprintPositions.set(minHash, []);
      }
      fingerprintPositions.get(minHash).push(minPos);

      prevSelectedPos = minPos;
    }
  }

  return { fingerprints, fingerprintPositions };
}

/**
 * Compute Jaccard similarity using winnowed fingerprints.
 *
 * @param {Set<number>} fpA - Fingerprints of document A
 * @param {Set<number>} fpB - Fingerprints of document B
 * @returns {number} Jaccard similarity between 0 and 1
 */
function winnowedJaccard(fpA, fpB) {
  if (fpA.size === 0 && fpB.size === 0) return 0;

  let intersection = 0;
  const [smaller, larger] = fpA.size <= fpB.size ? [fpA, fpB] : [fpB, fpA];

  for (const fp of smaller) {
    if (larger.has(fp)) {
      intersection++;
    }
  }

  const union = fpA.size + fpB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Build a global fingerprint inverted index for multi-document optimization.
 *
 * @param {Array<{id: string, fingerprints: Set<number>}>} docFingerprints
 * @returns {Map<number, Set<string>>} fingerprint → set of document IDs
 */
function buildFingerprintIndex(docFingerprints) {
  const index = new Map();

  for (const { id, fingerprints } of docFingerprints) {
    for (const fp of fingerprints) {
      if (!index.has(fp)) {
        index.set(fp, new Set());
      }
      index.get(fp).add(id);
    }
  }

  return index;
}

/**
 * Find candidate document pairs that share fingerprints.
 * This avoids O(n²) pairwise comparison by using the inverted index.
 *
 * @param {Map<number, Set<string>>} index - Fingerprint inverted index
 * @returns {Map<string, number>} pairKey → number of shared fingerprints
 */
function findCandidatePairs(index) {
  const pairCounts = new Map();

  for (const [, docSet] of index) {
    if (docSet.size < 2) continue;

    const docs = [...docSet].sort();
    for (let i = 0; i < docs.length; i++) {
      for (let j = i + 1; j < docs.length; j++) {
        const key = `${docs[i]}|${docs[j]}`;
        pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
      }
    }
  }

  return pairCounts;
}

module.exports = {
  winnow,
  winnowedJaccard,
  buildFingerprintIndex,
  findCandidatePairs,
};
