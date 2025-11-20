const { Pool } = require('pg');
const { logger } = require('../utils/logger');

// Create PostgreSQL connection pool
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost') ? false : {
    rejectUnauthorized: false
  },
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Test connection
pool.on('connect', () => {
  logger.info('Connected to PostgreSQL database');
});

pool.on('error', (err) => {
  logger.error('Unexpected error on idle PostgreSQL client', { error: err.message });
});

// Helper function to run queries
const query = async (text, params) => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    logger.debug('Executed query', { text, duration, rows: res.rowCount });
    return res;
  } catch (error) {
    logger.error('Database query error', { text, error: error.message });
    throw error;
  }
};

// User management functions
const getUserByPhone = async (phoneNumber) => {
  const result = await query(
    'SELECT * FROM users WHERE phone_number = $1 AND is_active = true',
    [phoneNumber]
  );
  return result.rows[0] || null;
};

const getUserById = async (userId) => {
  const result = await query(
    'SELECT * FROM users WHERE user_id = $1 AND is_active = true',
    [userId]
  );
  return result.rows[0] || null;
};

const createUser = async (phoneNumber, email = null, timezone = 'America/Los_Angeles') => {
  const result = await query(
    `INSERT INTO users (phone_number, email, preferred_timezone) 
     VALUES ($1, $2, $3) 
     RETURNING *`,
    [phoneNumber, email, timezone]
  );
  return result.rows[0];
};

const updateUserTokens = async (userId, refreshToken) => {
  const result = await query(
    `UPDATE users 
     SET google_refresh_token = $2, 
         google_access_token_expiry = NULL,
         updated_at = CURRENT_TIMESTAMP
     WHERE user_id = $1 
     RETURNING *`,
    [userId, refreshToken]
  );
  return result.rows[0];
};

const updateLastCallTime = async (userId) => {
  await query(
    'UPDATE users SET last_call_at = CURRENT_TIMESTAMP WHERE user_id = $1',
    [userId]
  );
};

// Audit log functions
const logAuditEvent = async (sessionId, callSid, userId, eventType, domain, intent, payload, success = true, errorMessage = null) => {
  await query(
    `INSERT INTO audit_log 
     (session_id, call_sid, user_id, event_type, domain, intent, payload, success, error_message)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [sessionId, callSid, userId, eventType, domain, intent, JSON.stringify(payload), success, errorMessage]
  );
};

// OAuth state management
const createOAuthState = async (state, phoneNumber, expiresInMinutes = 5) => {
  await query(
    `INSERT INTO oauth_states (state, phone_number, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '${expiresInMinutes} minutes')`,
    [state, phoneNumber]
  );
};

const getOAuthState = async (state) => {
  const result = await query(
    'SELECT * FROM oauth_states WHERE state = $1 AND expires_at > NOW()',
    [state]
  );
  return result.rows[0] || null;
};

const deleteOAuthState = async (state) => {
  await query('DELETE FROM oauth_states WHERE state = $1', [state]);
};

// Call session backup (fallback for Redis)
const saveCallSession = async (sessionId, callSid, userId, caller, state, intentData, history, pendingAction) => {
  await query(
    `INSERT INTO call_sessions 
     (session_id, call_sid, user_id, caller, state, last_intent, conversation_history, pending_action, last_activity_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
     ON CONFLICT (session_id) 
     DO UPDATE SET 
       state = $5,
       last_intent = $6,
       conversation_history = $7,
       pending_action = $8,
       last_activity_at = CURRENT_TIMESTAMP`,
    [sessionId, callSid, userId, caller, state, intentData, JSON.stringify(history), JSON.stringify(pendingAction)]
  );
};

const getCallSession = async (sessionId) => {
  const result = await query(
    'SELECT * FROM call_sessions WHERE session_id = $1',
    [sessionId]
  );
  return result.rows[0] || null;
};

// Billing functions (mock)
const getBillingAccount = async (accountNumber) => {
  const result = await query(
    'SELECT * FROM billing_accounts WHERE account_number = $1 AND status = $2',
    [accountNumber, 'active']
  );
  return result.rows[0] || null;
};

const getBillingAccountByUserId = async (userId) => {
  const result = await query(
    'SELECT * FROM billing_accounts WHERE user_id = $1 AND status = $2',
    [userId, 'active']
  );
  return result.rows[0] || null;
};

const getPaymentHistory = async (accountId, startDate = null, endDate = null) => {
  let queryText = 'SELECT * FROM billing_payments WHERE account_id = $1';
  const params = [accountId];
  
  if (startDate) {
    params.push(startDate);
    queryText += ` AND payment_date >= $${params.length}`;
  }
  
  if (endDate) {
    params.push(endDate);
    queryText += ` AND payment_date <= $${params.length}`;
  }
  
  queryText += ' ORDER BY payment_date DESC LIMIT 50';
  
  const result = await query(queryText, params);
  return result.rows;
};

const createPayment = async (accountId, amount, paymentMethod = 'default') => {
  const transactionId = `TXN-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  
  const result = await query(
    `INSERT INTO billing_payments 
     (account_id, amount, payment_date, payment_method, transaction_id, status)
     VALUES ($1, $2, CURRENT_DATE, $3, $4, 'completed')
     RETURNING *`,
    [accountId, amount, paymentMethod, transactionId]
  );
  
  // Update account balance
  await query(
    'UPDATE billing_accounts SET current_balance = current_balance - $1 WHERE account_id = $2',
    [amount, accountId]
  );
  
  return result.rows[0];
};

// Health check
const healthCheck = async () => {
  try {
    await query('SELECT NOW()');
    return { status: 'healthy', database: 'connected' };
  } catch (error) {
    return { status: 'unhealthy', database: 'disconnected', error: error.message };
  }
};

// Graceful shutdown
const closePool = async () => {
  await pool.end();
  logger.info('PostgreSQL pool closed');
};

module.exports = {
  query,
  pool,
  // User functions
  getUserByPhone,
  getUserById,
  createUser,
  updateUserTokens,
  updateLastCallTime,
  // Audit functions
  logAuditEvent,
  // OAuth functions
  createOAuthState,
  getOAuthState,
  deleteOAuthState,
  // Session functions
  saveCallSession,
  getCallSession,
  // Billing functions
  getBillingAccount,
  getBillingAccountByUserId,
  getPaymentHistory,
  createPayment,
  // Health
  healthCheck,
  closePool
};

