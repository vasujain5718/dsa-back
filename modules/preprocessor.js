/**
 * Preprocessor Module
 * ===================
 * Normalizes text for plagiarism analysis while maintaining
 * a mapping from normalized tokens back to original character ranges.
 *
 * Operations:
 *   1. Lowercase conversion
 *   2. Punctuation removal (preserving word boundaries)
 *   3. Tokenization into words
 *   4. Original-index mapping for highlight reconstruction
 *
 * Complexity: O(n) time and space where n = length of input text
 */

'use strict';

/**
 * Preprocess a raw document string.
 *
 * @param {string} text - Raw document text
 * @returns {{
 *   words: string[],
 *   originalRanges: {start: number, end: number}[],
 *   normalized: string,
 *   originalText: string
 * }}
 */
function preprocess(text) {
  if (!text || typeof text !== 'string') {
    return { words: [], originalRanges: [], normalized: '', originalText: '' };
  }

  const originalText = text;
  const words = [];
  const originalRanges = [];

  // Single-pass tokenizer: walk through characters, collect word spans
  const len = text.length;
  let i = 0;

  while (i < len) {
    // Skip non-word characters
    while (i < len && !isWordChar(text.charCodeAt(i))) {
      i++;
    }
    if (i >= len) break;

    // Mark start of word in original text
    const start = i;

    // Consume word characters
    while (i < len && isWordChar(text.charCodeAt(i))) {
      i++;
    }

    const rawWord = text.slice(start, i);
    // Normalize: lowercase and strip any remaining punctuation attached to word edges
    const normalized = rawWord.toLowerCase().replace(/[^a-z0-9]/g, '');

    if (normalized.length > 0) {
      words.push(normalized);
      originalRanges.push({ start, end: i });
    }
  }

  return {
    words,
    originalRanges,
    normalized: words.join(' '),
    originalText,
  };
}

/**
 * Check if a character code represents a word character (letter, digit, or apostrophe).
 * Kept inline-friendly for V8 optimization.
 */
function isWordChar(code) {
  // a-z
  if (code >= 97 && code <= 122) return true;
  // A-Z
  if (code >= 65 && code <= 90) return true;
  // 0-9
  if (code >= 48 && code <= 57) return true;
  // apostrophe (for contractions like "don't")
  if (code === 39) return true;
  return false;
}

module.exports = { preprocess };
