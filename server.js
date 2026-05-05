/**
 * Plagiarism Detection Engine — Express Server
 * ==============================================
 * Production-grade backend serving the plagiarism analysis API.
 */

'use strict';

const express = require('express');
const cors = require('cors');
const analyzeRoutes = require('./routes/analyze');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' })); // Support large documents

// Routes
app.use('/api', analyzeRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Start
app.listen(PORT, () => {
  console.log(`\n🔍 Plagiarism Detection Engine running on http://localhost:${PORT}`);
  console.log(`   POST /api/analyze   — Submit documents`);
  console.log(`   GET  /api/result/:id — Retrieve results\n`);
});
