require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const { logger } = require('../../libs/utils/logger');
const { validateSubAgentRequest } = require('../../libs/utils/validators');
const billingLib = require('./lib/billing-api');

const app = express();
const PORT = process.env.BILLING_AGENT_PORT || 3002;

// Middleware
app.use(bodyParser.json());

// Request logging
app.use((req, res, next) => {
  logger.info('[Billing Agent] Incoming request', {
    method: req.method,
    path: req.path
  });
  next();
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'billing-agent',
    version: '1.0.0',
    uptime: process.uptime(),
    billing_api: 'connected'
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
    
    logger.info('[Billing Agent] Handling turn', {
      session_id,
      intent: intent.name
    });
    
    // Route to appropriate handler based on intent
    let result;
    
    switch (intent.name) {
      case 'billing.check_balance':
        result = await billingLib.checkBalance(context.user_id, entities);
        break;
        
      case 'billing.payment_history':
        result = await billingLib.getPaymentHistory(context.user_id, entities);
        break;
        
      case 'billing.make_payment':
        result = await billingLib.preparePayment(context.user_id, entities);
        break;
        
      default:
        result = {
          reply_text: "I'm not sure how to help with that billing request.",
          requires_confirmation: false,
          action: null
        };
    }
    
    res.json(result);
    
  } catch (error) {
    logger.error('[Billing Agent] Error handling turn', { 
      error: error.message,
      stack: error.stack
    });
    
    // Check for account not found
    if (error.message === 'ACCOUNT_NOT_FOUND') {
      return res.json({
        error: true,
        error_code: 'ACCOUNT_NOT_FOUND',
        reply_text: "I couldn't find an account associated with your phone number. Please contact support."
      });
    }
    
    res.json({
      error: true,
      error_code: 'INTERNAL_ERROR',
      reply_text: "Sorry, I had trouble accessing your account. Please try again."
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
    
    logger.info('[Billing Agent] Executing action', {
      session_id,
      action_type: action.type
    });
    
    let result;
    
    switch (action.type) {
      case 'billing.make_payment':
        result = await billingLib.executePayment(context.user_id, action.payload);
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
    logger.error('[Billing Agent] Error executing action', { 
      error: error.message 
    });
    
    res.json({
      success: false,
      error_code: 'EXECUTION_ERROR',
      reply_text: "Sorry, I couldn't complete that payment. Please try again."
    });
  }
});

// Error handler
app.use((err, req, res, next) => {
  logger.error('[Billing Agent] Unhandled error', {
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
  logger.info(`Billing Agent running on port ${PORT}`);
  console.log(`💰 Billing Agent listening on http://localhost:${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down Billing Agent');
  server.close(() => {
    logger.info('Billing Agent closed');
    process.exit(0);
  });
});

module.exports = app;

