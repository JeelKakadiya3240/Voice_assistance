require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const helmet = require('helmet');
const cors = require('cors');
const { logger } = require('../libs/utils/logger');
const { healthCheck: dbHealth } = require('../libs/database/postgres-client');
const { healthCheck: redisHealth } = require('../libs/session/redis-client');

// Import routes
const voiceRoutes = require('./routes/voice');
const authRoutes = require('./routes/auth');

const app = express();
const PORT = process.env.MAIN_AGENT_PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());

// Request logging
app.use((req, res, next) => {
  logger.info('Incoming request', {
    method: req.method,
    path: req.path,
    ip: req.ip
  });
  next();
});

// Health check endpoint
app.get('/health', async (req, res) => {
  const db = await dbHealth();
  const redis = await redisHealth();
  
  const health = {
    status: 'healthy',
    service: 'main-agent',
    version: '1.0.0',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    dependencies: {
      database: db.status,
      redis: redis.status
    }
  };
  
  const overallStatus = db.status === 'healthy' && redis.status === 'healthy' 
    ? 200 
    : 503;
  
  res.status(overallStatus).json(health);
});

// API routes
app.use('/', voiceRoutes);
app.use('/auth', authRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error', {
    error: err.message,
    stack: err.stack,
    path: req.path
  });
  
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// Start server
const server = app.listen(PORT, () => {
  logger.info(`Main Agent server running on port ${PORT}`);
  console.log(`🚀 Main Agent listening on http://localhost:${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

module.exports = app;

