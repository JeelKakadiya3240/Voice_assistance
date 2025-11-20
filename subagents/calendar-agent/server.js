require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const { logger } = require('../../libs/utils/logger');
const { validateSubAgentRequest } = require('../../libs/utils/validators');
const calendarLib = require('./lib/google-calendar');

const app = express();
const PORT = process.env.CALENDAR_AGENT_PORT || 3001;

// Middleware
app.use(bodyParser.json());

// Request logging
app.use((req, res, next) => {
  logger.info('[Calendar Agent] Incoming request', {
    method: req.method,
    path: req.path
  });
  next();
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'calendar-agent',
    version: '1.0.0',
    uptime: process.uptime(),
    google_calendar_api: 'configured'
  });
});

// POST /handle_turn - Process conversation turn
app.post('/handle_turn', async (req, res) => {
  try {
    const validation = validateSubAgentRequest(req.body);
    
    if (!validation.valid) {
      return res.status(400).json({ 
        error: true, 
        error_code: 'INVALID_REQUEST',
        reply_text: validation.error 
      });
    }
    
    const { session_id, intent, entities, context } = req.body;
    
    logger.info('[Calendar Agent] Handling turn', {
      session_id,
      intent: intent.name
    });
    
    // Route to appropriate handler based on intent
    let result;
    
    switch (intent.name) {
      case 'calendar.get_events':
        result = await calendarLib.getEvents(context.user_id, entities, context.timezone);
        break;
        
      case 'calendar.create_event':
        result = await calendarLib.prepareCreateEvent(context.user_id, entities, context.timezone);
        break;
        
      case 'calendar.update_event':
        result = await calendarLib.prepareUpdateEvent(context.user_id, entities, context.timezone);
        break;
        
      case 'calendar.delete_event':
        result = await calendarLib.prepareDeleteEvent(context.user_id, entities, context.timezone);
        break;
        
      default:
        result = {
          reply_text: "I'm not sure how to help with that calendar request.",
          requires_confirmation: false,
          action: null
        };
    }
    
    res.json(result);
    
  } catch (error) {
    logger.error('[Calendar Agent] Error handling turn', { 
      error: error.message,
      stack: error.stack
    });
    
    // Check for auth errors
    if (error.message === 'AUTH_EXPIRED' || error.message.includes('invalid_grant')) {
      return res.json({
        error: true,
        error_code: 'AUTH_EXPIRED',
        reply_text: "I can't access your calendar right now. You may need to reconnect your Google account.",
        requires_reauth: true
      });
    }
    
    res.json({
      error: true,
      error_code: 'INTERNAL_ERROR',
      reply_text: "Sorry, I had trouble accessing your calendar. Please try again."
    });
  }
});

// POST /execute_action - Execute confirmed action
app.post('/execute_action', async (req, res) => {
  try {
    const { session_id, action, context } = req.body;
    
    if (!action || !action.type) {
      return res.status(400).json({
        success: false,
        error_code: 'INVALID_REQUEST',
        reply_text: 'Missing action type'
      });
    }
    
    logger.info('[Calendar Agent] Executing action', {
      session_id,
      action_type: action.type
    });
    
    let result;
    
    switch (action.type) {
      case 'calendar.create_event':
        result = await calendarLib.createEvent(context.user_id, action.candidate || action.payload);
        break;
        
      case 'calendar.update_event':
        result = await calendarLib.updateEvent(context.user_id, action.candidate);
        break;
        
      case 'calendar.delete_event':
        result = await calendarLib.deleteEvent(context.user_id, action.candidate);
        break;
        
      default:
        return res.json({
          success: false,
          error_code: 'UNKNOWN_ACTION',
          reply_text: 'Unknown action type'
        });
    }
    
    res.json(result);
    
  } catch (error) {
    logger.error('[Calendar Agent] Error executing action', { 
      error: error.message 
    });
    
    res.json({
      success: false,
      error_code: 'EXECUTION_ERROR',
      reply_text: "Sorry, I couldn't complete that action. Please try again."
    });
  }
});

// Error handler
app.use((err, req, res, next) => {
  logger.error('[Calendar Agent] Unhandled error', {
    error: err.message,
    stack: err.stack
  });
  
  res.status(500).json({
    error: true,
    error_code: 'INTERNAL_ERROR',
    reply_text: 'Internal server error'
  });
});

// Start server
const server = app.listen(PORT, () => {
  logger.info(`Calendar Agent running on port ${PORT}`);
  console.log(`📅 Calendar Agent listening on http://localhost:${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down Calendar Agent');
  server.close(() => {
    logger.info('Calendar Agent closed');
    process.exit(0);
  });
});

module.exports = app;

