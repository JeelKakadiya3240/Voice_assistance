const winston = require('winston');

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({
      format: 'YYYY-MM-DD HH:mm:ss'
    }),
    winston.format.errors({ stack: true }),
    winston.format.splat(),
    winston.format.json()
  ),
  defaultMeta: { service: process.env.SERVICE_NAME || 'voice-orchestrator' },
  transports: [
    // Write all logs with importance level of `error` or less to `error.log`
    new winston.transports.File({ 
      filename: 'logs/error.log', 
      level: 'error' 
    }),
    // Write all logs to `combined.log`
    new winston.transports.File({ 
      filename: 'logs/combined.log' 
    })
  ]
});

// If we're not in production, log to console as well
if (process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple()
    )
  }));
}

// Helper functions for structured logging
const logWithContext = (level, message, context = {}) => {
  logger.log(level, message, {
    ...context,
    timestamp: new Date().toISOString()
  });
};

const logCallEvent = (event, sessionId, callSid, data = {}) => {
  logWithContext('info', `Call event: ${event}`, {
    event,
    session_id: sessionId,
    call_sid: callSid,
    ...data
  });
};

const logIntentClassification = (sessionId, transcript, result) => {
  logWithContext('info', 'Intent classified', {
    session_id: sessionId,
    transcript: transcript.substring(0, 100), // Truncate for privacy
    domain: result.domain,
    intent: result.intent,
    confidence: result.confidence
  });
};

const logApiCall = (service, endpoint, duration, success, error = null) => {
  logWithContext(success ? 'info' : 'error', `API call to ${service}`, {
    service,
    endpoint,
    duration_ms: duration,
    success,
    error: error ? error.message : null
  });
};

const logError = (error, context = {}) => {
  logger.error('Error occurred', {
    error: error.message,
    stack: error.stack,
    ...context
  });
};

module.exports = {
  logger,
  logWithContext,
  logCallEvent,
  logIntentClassification,
  logApiCall,
  logError
};

