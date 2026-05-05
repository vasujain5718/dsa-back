/**
 * Scoring Module — Weighted Plagiarism Scoring Engine
 * ====================================================
 * Combines signals from three analysis layers into a final
 * plagiarism assessment per document pair.
 *
 * Signals:
 *   1. Exact match ratio (Rolling Hash)     — weight 0.40
 *   2. Long common substring score (SA+LCP) — weight 0.30
 *   3. Shingle/Winnowing similarity         — weight 0.30
 *
 * Outputs per pair:
 *   - plagiarismPercentage: 0-100
 *   - confidenceScore: "low" | "medium" | "high"
 *   - matchedSegments with original character ranges
 *   - breakdown of individual signal scores
 */

'use strict';

const WEIGHTS = {
  exactMatch: 0.40,
  lcsScore: 0.30,
  shingleSimilarity: 0.30,
};

/**
 * Compute the final plagiarism score for a document pair.
 *
 * @param {{
 *   exactMatchRatio: number,
 *   lcsScore: number,
 *   shingleSimilarity: number,
 *   exactSegments: Array,
 *   lcsSegments: Array,
 *   shingleSegments: Array,
 *   docA: {id: string, totalWords: number, originalRanges: Array},
 *   docB: {id: string, totalWords: number, originalRanges: Array}
 * }} params
 * @returns {{
 *   docA: string,
 *   docB: string,
 *   plagiarismPercentage: number,
 *   confidenceScore: string,
 *   breakdown: {exactMatch: number, lcsScore: number, shingleSimilarity: number},
 *   matchedSegments: Array<{
 *     type: string,
 *     docA: {startWord: number, endWord: number, startChar: number, endChar: number},
 *     docB: {startWord: number, endWord: number, startChar: number, endChar: number}
 *   }>
 * }}
 */
function computePairScore({
  exactMatchRatio,
  lcsScore: lcsVal,
  shingleSimilarity,
  exactSegments = [],
  lcsSegments = [],
  shingleSegments = [],
  docA,
  docB,
}) {
  // Weighted combination
  const rawScore =
    WEIGHTS.exactMatch * exactMatchRatio +
    WEIGHTS.lcsScore * lcsVal +
    WEIGHTS.shingleSimilarity * shingleSimilarity;

  const plagiarismPercentage = Math.round(Math.min(rawScore * 100, 100) * 10) / 10;

  // Confidence: based on agreement between signals
  const signals = [exactMatchRatio, lcsVal, shingleSimilarity];
  const mean = signals.reduce((a, b) => a + b, 0) / signals.length;
  const variance =
    signals.reduce((sum, s) => sum + (s - mean) ** 2, 0) / signals.length;
  const stdDev = Math.sqrt(variance);

  let confidenceScore;
  if (stdDev < 0.1) {
    confidenceScore = 'high'; // All signals agree
  } else if (stdDev < 0.25) {
    confidenceScore = 'medium'; // Moderate agreement
  } else {
    confidenceScore = 'low'; // Signals disagree significantly
  }

  // Convert word-level segments to character-level ranges
  const matchedSegments = [];

  // Exact match segments
  for (const seg of exactSegments) {
    matchedSegments.push(
      buildSegment('exact', seg, docA, docB)
    );
  }

  // LCS segments
  for (const seg of lcsSegments) {
    matchedSegments.push(
      buildSegment('lcs', seg, docA, docB)
    );
  }

  // Shingle segments (near-match)
  for (const seg of shingleSegments) {
    matchedSegments.push(
      buildSegment('near', seg, docA, docB)
    );
  }

  return {
    docA: docA.id,
    docB: docB.id,
    plagiarismPercentage,
    confidenceScore,
    breakdown: {
      exactMatch: Math.round(exactMatchRatio * 1000) / 10,
      lcsScore: Math.round(lcsVal * 1000) / 10,
      shingleSimilarity: Math.round(shingleSimilarity * 1000) / 10,
    },
    matchedSegments,
  };
}

/**
 * Build a matched segment with both word-level and character-level ranges.
 */
function buildSegment(type, seg, docA, docB) {
  const startWordA = seg.posA;
  const endWordA = seg.posA + seg.length - 1;
  const startWordB = seg.posB;
  const endWordB = seg.posB + seg.length - 1;

  // Map to character ranges in original text
  const startCharA =
    docA.originalRanges[startWordA]
      ? docA.originalRanges[startWordA].start
      : 0;
  const endCharA =
    docA.originalRanges[Math.min(endWordA, docA.originalRanges.length - 1)]
      ? docA.originalRanges[Math.min(endWordA, docA.originalRanges.length - 1)].end
      : 0;
  const startCharB =
    docB.originalRanges[startWordB]
      ? docB.originalRanges[startWordB].start
      : 0;
  const endCharB =
    docB.originalRanges[Math.min(endWordB, docB.originalRanges.length - 1)]
      ? docB.originalRanges[Math.min(endWordB, docB.originalRanges.length - 1)].end
      : 0;

  return {
    type,
    docA: { startWord: startWordA, endWord: endWordA, startChar: startCharA, endChar: endCharA },
    docB: { startWord: startWordB, endWord: endWordB, startChar: startCharB, endChar: endCharB },
  };
}

/**
 * Generate a comprehensive analysis summary for all document pairs.
 *
 * @param {Array} pairScores - Array of per-pair score objects
 * @returns {{ pairs: Array, overallMaxPlagiarism: number }}
 */
function generateSummary(pairScores) {
  let overallMax = 0;
  for (const ps of pairScores) {
    if (ps.plagiarismPercentage > overallMax) {
      overallMax = ps.plagiarismPercentage;
    }
  }

  return {
    pairs: pairScores,
    overallMaxPlagiarism: overallMax,
    totalPairsAnalyzed: pairScores.length,
  };
}

module.exports = { computePairScore, generateSummary, WEIGHTS };
