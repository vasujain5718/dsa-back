/**
 * Result Store — In-Memory Result Storage
 * =========================================
 * Simple in-memory Map for storing analysis results keyed by UUID.
 * Easily swappable for Redis, a database, etc.
 */

'use strict';

const store = new Map();

function save(id, result) {
  store.set(id, {
    ...result,
    createdAt: new Date().toISOString(),
  });
}

function get(id) {
  return store.get(id) || null;
}

function has(id) {
  return store.has(id);
}

module.exports = { save, get, has };
