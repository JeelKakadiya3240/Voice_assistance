const { v4: uuidv4 } = require('uuid');
const redisClient = require('./redis-client');
const db = require('../database/postgres-client');
const { logger } = require('../utils/logger');

const MAX_HISTORY_LENGTH = parseInt(process.env.SESSION_HISTORY_LENGTH || '8', 10);

// Create a new session
const createNewSession = async (callSid, caller, userId = null) => {
  const sessionId = `s_${uuidv4()}`;
  
  const sessionData = {
    session_id: sessionId,
    call_sid: callSid,
    caller,
    user_id: userId,
    state: 'idle',
    last_transcript: null,
    intent: null,
    entities: null,
    pending_action: null,
    history: [],
    created_at: Date.now(),
    last_activity: Date.now()
  };
  
  // Save to Redis
  await redisClient.createSession(sessionId, sessionData);
  
  // Map call_sid to session_id
  await redisClient.mapCallToSession(callSid, sessionId);
  
  // Backup to Postgres
  try {
    await db.saveCallSession(
      sessionId,
      callSid,
      userId,
      caller,
      'idle',
      null,
      [],
      null
    );
  } catch (error) {
    logger.error('Failed to backup session to Postgres', { 
      session_id: sessionId, 
      error: error.message 
    });
  }
  
  logger.info('New session created', { session_id: sessionId, call_sid: callSid });
  
  return sessionData;
};

// Get session by ID (with Postgres fallback)
const getSession = async (sessionId) => {
  // Try Redis first
  let session = await redisClient.getSession(sessionId);
  
  if (session) {
    return session;
  }
  
  // Fallback to Postgres
  logger.warn('Session not in Redis, falling back to Postgres', { session_id: sessionId });
  
  try {
    const dbSession = await db.getCallSession(sessionId);
    
    if (dbSession) {
      // Reconstruct session format
      session = {
        session_id: dbSession.session_id,
        call_sid: dbSession.call_sid,
        caller: dbSession.caller,
        user_id: dbSession.user_id,
        state: dbSession.state,
        last_transcript: null,
        intent: dbSession.last_intent,
        entities: null,
        pending_action: dbSession.pending_action,
        history: dbSession.conversation_history || [],
        created_at: new Date(dbSession.started_at).getTime(),
        last_activity: new Date(dbSession.last_activity_at).getTime()
      };
      
      // Restore to Redis
      await redisClient.createSession(sessionId, session);
      
      return session;
    }
  } catch (error) {
    logger.error('Failed to fetch session from Postgres', { 
      session_id: sessionId, 
      error: error.message 
    });
  }
  
  return null;
};

// Get session by call SID
const getSessionByCallSid = async (callSid) => {
  const session = await redisClient.getSessionByCallSid(callSid);
  
  if (session) {
    return session;
  }
  
  logger.warn('Session not found by call_sid', { call_sid: callSid });
  return null;
};

// Update session state
const updateSessionState = async (sessionId, state) => {
  await redisClient.updateSession(sessionId, { state });
  logger.debug('Session state updated', { session_id: sessionId, state });
};

// Add turn to conversation history
const addTurnToHistory = async (sessionId, speaker, text) => {
  const session = await getSession(sessionId);
  
  if (!session) {
    throw new Error(`Session ${sessionId} not found`);
  }
  
  const turn = {
    turn: session.history.length + 1,
    speaker,
    text,
    timestamp: Date.now()
  };
  
  // Keep only last N turns
  const updatedHistory = [...session.history, turn].slice(-MAX_HISTORY_LENGTH);
  
  await redisClient.updateSession(sessionId, {
    history: updatedHistory,
    last_transcript: speaker === 'user' ? text : session.last_transcript
  });
  
  logger.debug('Turn added to history', { 
    session_id: sessionId, 
    speaker, 
    turn: turn.turn 
  });
};

// Update session with classification result
const updateSessionWithIntent = async (sessionId, intent, entities) => {
  await redisClient.updateSession(sessionId, {
    intent,
    entities
  });
  
  logger.debug('Session updated with intent', { 
    session_id: sessionId, 
    intent: intent.name 
  });
};

// Set pending action (waiting for confirmation)
const setPendingAction = async (sessionId, action) => {
  await redisClient.updateSession(sessionId, {
    pending_action: action,
    state: 'awaiting_confirmation'
  });
  
  logger.debug('Pending action set', { 
    session_id: sessionId, 
    action_type: action.type 
  });
};

// Get and clear pending action
const getPendingAction = async (sessionId) => {
  const session = await getSession(sessionId);
  return session?.pending_action || null;
};

const clearPendingAction = async (sessionId) => {
  await redisClient.updateSession(sessionId, {
    pending_action: null,
    state: 'idle'
  });
  
  logger.debug('Pending action cleared', { session_id: sessionId });
};

// Update user_id when user is identified
const setSessionUser = async (sessionId, userId) => {
  await redisClient.updateSession(sessionId, { user_id: userId });
  logger.debug('Session user set', { session_id: sessionId, user_id: userId });
};

// End session
const endSession = async (sessionId) => {
  const session = await getSession(sessionId);
  
  if (!session) {
    return;
  }
  
  // Backup final state to Postgres
  try {
    await db.saveCallSession(
      session.session_id,
      session.call_sid,
      session.user_id,
      session.caller,
      'ended',
      session.intent,
      session.history,
      session.pending_action
    );
  } catch (error) {
    logger.error('Failed to backup final session state', { 
      session_id: sessionId, 
      error: error.message 
    });
  }
  
  // Delete from Redis
  await redisClient.deleteSession(sessionId);
  
  logger.info('Session ended', { session_id: sessionId });
};

// Get session summary for context
const getSessionSummary = async (sessionId) => {
  const session = await getSession(sessionId);
  
  if (!session) {
    return null;
  }
  
  return {
    session_id: session.session_id,
    state: session.state,
    last_intent: session.intent?.name || null,
    turn_count: session.history.length,
    has_pending_action: !!session.pending_action,
    recent_turns: session.history.slice(-3)
  };
};

module.exports = {
  createNewSession,
  getSession,
  getSessionByCallSid,
  updateSessionState,
  addTurnToHistory,
  updateSessionWithIntent,
  setPendingAction,
  getPendingAction,
  clearPendingAction,
  setSessionUser,
  endSession,
  getSessionSummary
};

