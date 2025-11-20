const redis = require('redis');
const { logger } = require('../utils/logger');

// Create Redis client
const client = redis.createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  socket: {
    reconnectStrategy: (retries) => {
      if (retries > 10) {
        logger.error('Redis reconnection failed after 10 attempts');
        return new Error('Redis reconnection failed');
      }
      return Math.min(retries * 50, 500);
    }
  }
});

// Event handlers
client.on('connect', () => {
  logger.info('Redis client connecting...');
});

client.on('ready', () => {
  logger.info('Redis client ready');
});

client.on('error', (err) => {
  logger.error('Redis client error', { error: err.message });
});

client.on('reconnecting', () => {
  logger.warn('Redis client reconnecting...');
});

// Connect to Redis
const connectRedis = async () => {
  if (!client.isOpen) {
    await client.connect();
  }
};

// Initialize connection
connectRedis().catch(err => {
  logger.error('Failed to connect to Redis', { error: err.message });
});

// Session TTL in seconds (1 hour)
const SESSION_TTL = parseInt(process.env.SESSION_TTL || '3600', 10);

// Session key prefix
const SESSION_PREFIX = 'session:';
const CALL_SID_PREFIX = 'call_sid:';
const OAUTH_STATE_PREFIX = 'oauth_state:';
const RATE_LIMIT_PREFIX = 'rate_limit:';

// Session management functions
const createSession = async (sessionId, sessionData) => {
  const key = SESSION_PREFIX + sessionId;
  await client.setEx(key, SESSION_TTL, JSON.stringify(sessionData));
  logger.debug('Session created', { session_id: sessionId });
};

const getSession = async (sessionId) => {
  const key = SESSION_PREFIX + sessionId;
  const data = await client.get(key);
  
  if (data) {
    // Refresh TTL on access
    await client.expire(key, SESSION_TTL);
    return JSON.parse(data);
  }
  
  return null;
};

const updateSession = async (sessionId, updates) => {
  const key = SESSION_PREFIX + sessionId;
  const currentData = await getSession(sessionId);
  
  if (!currentData) {
    throw new Error(`Session ${sessionId} not found`);
  }
  
  const updatedData = { ...currentData, ...updates, last_activity: Date.now() };
  await client.setEx(key, SESSION_TTL, JSON.stringify(updatedData));
  
  logger.debug('Session updated', { session_id: sessionId });
};

const deleteSession = async (sessionId) => {
  const key = SESSION_PREFIX + sessionId;
  await client.del(key);
  logger.debug('Session deleted', { session_id: sessionId });
};

const getAllSessions = async () => {
  const keys = await client.keys(SESSION_PREFIX + '*');
  const sessions = [];
  
  for (const key of keys) {
    const data = await client.get(key);
    if (data) {
      sessions.push(JSON.parse(data));
    }
  }
  
  return sessions;
};

// Call SID to Session ID mapping
const mapCallToSession = async (callSid, sessionId) => {
  const key = CALL_SID_PREFIX + callSid;
  await client.setEx(key, SESSION_TTL, sessionId);
};

const getSessionByCallSid = async (callSid) => {
  const key = CALL_SID_PREFIX + callSid;
  const sessionId = await client.get(key);
  
  if (sessionId) {
    return await getSession(sessionId);
  }
  
  return null;
};

// OAuth state management
const saveOAuthState = async (state, phoneNumber, ttl = 300) => {
  const key = OAUTH_STATE_PREFIX + state;
  await client.setEx(key, ttl, phoneNumber);
};

const getOAuthStatePhone = async (state) => {
  const key = OAUTH_STATE_PREFIX + state;
  return await client.get(key);
};

const deleteOAuthState = async (state) => {
  const key = OAUTH_STATE_PREFIX + state;
  await client.del(key);
};

// Rate limiting
const checkRateLimit = async (identifier, maxRequests = 10, windowSeconds = 60) => {
  const key = RATE_LIMIT_PREFIX + identifier;
  const current = await client.get(key);
  
  if (!current) {
    await client.setEx(key, windowSeconds, '1');
    return { allowed: true, remaining: maxRequests - 1 };
  }
  
  const count = parseInt(current, 10);
  
  if (count >= maxRequests) {
    const ttl = await client.ttl(key);
    return { allowed: false, remaining: 0, retryAfter: ttl };
  }
  
  await client.incr(key);
  return { allowed: true, remaining: maxRequests - count - 1 };
};

// Health check
const healthCheck = async () => {
  try {
    await client.ping();
    return { status: 'healthy', redis: 'connected' };
  } catch (error) {
    return { status: 'unhealthy', redis: 'disconnected', error: error.message };
  }
};

// Graceful shutdown
const closeRedis = async () => {
  await client.quit();
  logger.info('Redis client closed');
};

module.exports = {
  client,
  connectRedis,
  // Session functions
  createSession,
  getSession,
  updateSession,
  deleteSession,
  getAllSessions,
  // Call mapping
  mapCallToSession,
  getSessionByCallSid,
  // OAuth
  saveOAuthState,
  getOAuthStatePhone,
  deleteOAuthState,
  // Rate limiting
  checkRateLimit,
  // Health
  healthCheck,
  closeRedis
};

