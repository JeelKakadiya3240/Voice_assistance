require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const { logger } = require('../../libs/utils/logger');
const { validateSubAgentRequest } = require('../../libs/utils/validators');

const app = express();
const PORT = process.env.PERSONAL_INFO_AGENT_PORT || 3001;

// Middleware
app.use(bodyParser.json());

// Request logging
app.use((req, res, next) => {
  logger.info('[Personal Info Agent] Incoming request', {
    method: req.method,
    path: req.path
  });
  next();
});

// Jeel's personal information
const PERSONAL_INFO = {
  name: 'Jeel Kakadiya',
  phone: '+1 602-620-3572',
  email: 'jeelkakadiya11@gmail.com',
  location: {
    city: 'Tempe',
    state: 'Arizona',
    country: 'USA'
  },
  education: {
    degree: "Master's in Information Technology",
    level: 'Graduate'
  }
};

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'personal-info-agent',
    version: '1.0.0',
    uptime: process.uptime()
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
    
    const { session_id, intent, transcript } = req.body;
    
    logger.info('[Personal Info Agent] Handling turn', {
      session_id,
      intent: intent?.name || 'unknown'
    });
    
    let replyText = '';
    
    // Handle different personal info intents
    switch (intent?.name) {
      case 'personal.about':
        replyText = `My name is ${PERSONAL_INFO.name}. I'm a graduate student with a ${PERSONAL_INFO.education.degree}, currently living in ${PERSONAL_INFO.location.city}, ${PERSONAL_INFO.location.state}. I specialize in full-stack development and cloud technologies.`;
        break;
        
      case 'personal.contact':
        replyText = `You can reach me at ${PERSONAL_INFO.phone}. My email is ${PERSONAL_INFO.email}.`;
        break;
        
      case 'personal.location':
        replyText = `I live in ${PERSONAL_INFO.location.city}, ${PERSONAL_INFO.location.state}, ${PERSONAL_INFO.location.country}.`;
        break;
        
      case 'personal.education':
        replyText = `I have a ${PERSONAL_INFO.education.degree}. I completed my graduate studies focusing on software engineering and modern web technologies.`;
        break;
        
      default:
        replyText = `I'm ${PERSONAL_INFO.name}, a software developer based in ${PERSONAL_INFO.location.city}, ${PERSONAL_INFO.location.state}. How can I help you learn more about me?`;
    }
    
    logger.info('[Personal Info Agent] Response generated', {
      session_id,
      intent: intent?.name
    });
    
    res.json({
      reply_text: replyText,
      requires_confirmation: false,
      action: null,
      context: {
        intent: intent?.name,
        handled: true
      }
    });
    
  } catch (error) {
    logger.error('[Personal Info Agent] Error handling turn', {
      error: error.message,
      stack: error.stack
    });
    
    res.status(500).json({
      error: true,
      error_code: 'INTERNAL_ERROR',
      reply_text: "I'm sorry, I encountered an error. Please try again."
    });
  }
});

// Start server
app.listen(PORT, () => {
  logger.info(`Personal Info Agent running on port ${PORT}`);
  console.log(`👤 Personal Info Agent listening on http://localhost:${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  process.exit(0);
});

