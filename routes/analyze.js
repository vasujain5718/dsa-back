/**
 * Analyze Routes — API Endpoints for Plagiarism Detection
 * ========================================================
 * POST /api/analyze  — Submit documents for analysis
 * GET  /api/result/:id — Retrieve analysis results
 */

'use strict';

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { preprocess } = require('../modules/preprocessor');
const { findExactMatches, exactMatchRatio } = require('../modules/rollingHash');
const { buildSuffixArray, concatenateDocuments } = require('../modules/suffixArray');
const { buildLCPArray, findLongestCommonSubstrings, lcsScore } = require('../modules/lcp');
const { generateShingles, jaccardSimilarity, findCommonShinglePositions } = require('../modules/shingling');
const { winnow, winnowedJaccard, buildFingerprintIndex, findCandidatePairs } = require('../modules/winnowing');
const { computePairScore, generateSummary } = require('../modules/scoring');
const resultStore = require('../store/resultStore');

const router = express.Router();

// Configuration constants
const ROLLING_HASH_K = 8;  // Window size for rolling hash
const SHINGLE_K = 5;       // Shingle size (word-level k-grams)
const WINNOW_W = 4;        // Winnowing window size
const LCS_MIN_LENGTH = 3;  // Minimum LCS length to report

/**
 * POST /api/analyze
 * Body: { documents: [{ id, title, content }] }
 * Returns: { resultId }
 */
router.post('/analyze', (req, res) => {
  try {
    const { documents } = req.body;

    if (!documents || !Array.isArray(documents) || documents.length < 2) {
      return res.status(400).json({ error: 'At least 2 documents are required.' });
    }

    // Validate documents
    for (const doc of documents) {
      if (!doc.id || !doc.content) {
        return res.status(400).json({ error: 'Each document must have an id and content.' });
      }
    }

    const startTime = Date.now();

    // ─── Step 1: Preprocess all documents ───────────────────────
    const preprocessed = documents.map((doc) => {
      const result = preprocess(doc.content);
      return {
        id: doc.id,
        title: doc.title || doc.id,
        content: doc.content,
        ...result,
      };
    });

    // ─── Step 2: Rolling Hash (Exact Match Detection) ───────────
    const rollingHashDocs = preprocessed.map((d) => ({
      id: d.id,
      words: d.words,
    }));
    const { matches: exactMatches } = findExactMatches(rollingHashDocs, ROLLING_HASH_K);

    // ─── Step 3: Suffix Array + LCP (Longest Common Substrings) ─
    const saDocs = preprocessed.map((d) => ({
      id: d.id,
      words: d.words,
    }));
    const { concatenated, docOrigin, docIds, boundaries } = concatenateDocuments(saDocs);
    const sa = buildSuffixArray(concatenated);
    const lcpArr = buildLCPArray(concatenated, sa);
    const lcsMatches = findLongestCommonSubstrings(
      sa, lcpArr, docOrigin, docIds, LCS_MIN_LENGTH
    );

    // Adjust LCS positions to be relative to their document start
    const adjustedLcsMatches = lcsMatches.map((m) => {
      const docAIdx = docIds.indexOf(m.docA);
      const docBIdx = docIds.indexOf(m.docB);
      return {
        ...m,
        posA: m.posA - boundaries[docAIdx],
        posB: m.posB - boundaries[docBIdx],
      };
    });

    // ─── Step 4: Shingling + Winnowing (Near-Match Detection) ───
    const shingleData = new Map();
    const winnowData = new Map();

    for (const doc of preprocessed) {
      const shingles = generateShingles(doc.words, SHINGLE_K);
      shingleData.set(doc.id, shingles);

      const fingerprints = winnow(shingles.shingleHashes, WINNOW_W);
      winnowData.set(doc.id, fingerprints);
    }

    // Build fingerprint index for multi-document optimization
    const fpEntries = preprocessed.map((d) => ({
      id: d.id,
      fingerprints: winnowData.get(d.id).fingerprints,
    }));
    const fpIndex = buildFingerprintIndex(fpEntries);
    const candidatePairs = findCandidatePairs(fpIndex);

    // ─── Step 5: Score all document pairs ───────────────────────
    const pairScores = [];
    const n = preprocessed.length;

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dA = preprocessed[i];
        const dB = preprocessed[j];

        // Filter exact matches for this pair
        const pairExact = exactMatches.filter(
          (m) =>
            (m.docA === dA.id && m.docB === dB.id) ||
            (m.docA === dB.id && m.docB === dA.id)
        ).map((m) => ({
          ...m,
          posA: m.docA === dA.id ? m.posA : m.posB,
          posB: m.docA === dA.id ? m.posB : m.posA,
        }));

        // Filter LCS matches for this pair
        const pairLcs = adjustedLcsMatches.filter(
          (m) =>
            (m.docA === dA.id && m.docB === dB.id) ||
            (m.docA === dB.id && m.docB === dA.id)
        ).map((m) => ({
          ...m,
          posA: m.docA === dA.id ? m.posA : m.posB,
          posB: m.docA === dA.id ? m.posB : m.posA,
        }));

        // Compute shingle similarity (using winnowed fingerprints for efficiency)
        const fpA = winnowData.get(dA.id).fingerprints;
        const fpB = winnowData.get(dB.id).fingerprints;
        const shingleSim = winnowedJaccard(fpA, fpB);

        // Also compute full Jaccard for comparison
        const fullJaccard = jaccardSimilarity(
          shingleData.get(dA.id).shingleSet,
          shingleData.get(dB.id).shingleSet
        );

        // Find common shingle positions for near-match highlighting
        const commonShingles = findCommonShinglePositions(
          shingleData.get(dA.id).shinglePositions,
          shingleData.get(dB.id).shinglePositions,
          shingleData.get(dA.id).shingleSet,
          shingleData.get(dB.id).shingleSet
        );

        // Convert common shingles to segment format
        const shingleSegments = commonShingles.slice(0, 30).map((cs) => ({
          posA: cs.posA[0],
          posB: cs.posB[0],
          length: SHINGLE_K,
        }));

        const score = computePairScore({
          exactMatchRatio: exactMatchRatio(pairExact, dA.words.length, dB.words.length),
          lcsScore: lcsScore(pairLcs, dA.words.length, dB.words.length),
          shingleSimilarity: Math.max(shingleSim, fullJaccard),
          exactSegments: pairExact,
          lcsSegments: pairLcs,
          shingleSegments,
          docA: {
            id: dA.id,
            totalWords: dA.words.length,
            originalRanges: dA.originalRanges,
          },
          docB: {
            id: dB.id,
            totalWords: dB.words.length,
            originalRanges: dB.originalRanges,
          },
        });

        // Add performance metrics
        score.performanceMetrics = {
          fullJaccard: Math.round(fullJaccard * 1000) / 10,
          winnowedJaccard: Math.round(shingleSim * 1000) / 10,
          fingerprintsA: fpA.size,
          fingerprintsB: fpB.size,
          shinglesA: shingleData.get(dA.id).shingleSet.size,
          shinglesB: shingleData.get(dB.id).shingleSet.size,
        };

        pairScores.push(score);
      }
    }

    const summary = generateSummary(pairScores);
    const elapsed = Date.now() - startTime;

    // Build result
    const resultId = uuidv4();
    const result = {
      resultId,
      ...summary,
      documents: preprocessed.map((d) => ({
        id: d.id,
        title: d.title,
        content: d.content,
        wordCount: d.words.length,
      })),
      analysisTimeMs: elapsed,
      config: {
        rollingHashK: ROLLING_HASH_K,
        shingleK: SHINGLE_K,
        winnowW: WINNOW_W,
        lcsMinLength: LCS_MIN_LENGTH,
      },
    };

    resultStore.save(resultId, result);

    res.json({ resultId, analysisTimeMs: elapsed });
  } catch (err) {
    console.error('Analysis error:', err);
    res.status(500).json({ error: 'Analysis failed.', details: err.message });
  }
});

/**
 * GET /api/result/:id
 * Returns full analysis result
 */
router.get('/result/:id', (req, res) => {
  const result = resultStore.get(req.params.id);
  if (!result) {
    return res.status(404).json({ error: 'Result not found.' });
  }
  res.json(result);
});

module.exports = router;
