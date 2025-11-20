require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const { logger } = require('../../libs/utils/logger');
const { validateSubAgentRequest } = require('../../libs/utils/validators');

const app = express();
const PORT = process.env.SKILLS_AGENT_PORT || 3002;

// Middleware
app.use(bodyParser.json());

// Request logging
app.use((req, res, next) => {
  logger.info('[Skills Agent] Incoming request', {
    method: req.method,
    path: req.path
  });
  next();
});

// Jeel's technical skills
const SKILLS = {
  frontend: [
    'React.js',
    'Vue.js',
    'Next.js',
    'HTML5',
    'CSS3',
    'JavaScript',
    'TypeScript',
    'Tailwind CSS',
    'Material-UI'
  ],
  backend: [
    'Node.js',
    'Express.js',
    'Python',
    'Django',
    'Flask',
    'RESTful APIs',
    'GraphQL'
  ],
  databases: [
    'PostgreSQL',
    'MongoDB',
    'MySQL',
    'Redis'
  ],
  cloud: [
    'AWS (EC2, S3, Lambda, RDS)',
    'Docker',
    'Kubernetes',
    'CI/CD (GitHub Actions, Jenkins)'
  ],
  tools: [
    'Git',
    'GitHub',
    'VS Code',
    'Cursor',
    'Postman',
    'Jira'
  ]
};

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'skills-agent',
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
    
    logger.info('[Skills Agent] Handling turn', {
      session_id,
      intent: intent?.name || 'unknown'
    });
    
    let replyText = '';
    
    // Handle different skills intents
    switch (intent?.name) {
      case 'skills.technical':
        replyText = `I have expertise in full-stack development. On the frontend, I work with ${SKILLS.frontend.slice(0, 3).join(', ')}, and more. For backend, I use ${SKILLS.backend.slice(0, 3).join(', ')}. I'm also experienced with cloud platforms like AWS, Docker, and modern DevOps practices.`;
        break;
        
      case 'skills.frontend':
        replyText = `My frontend skills include ${SKILLS.frontend.slice(0, 5).join(', ')}, and ${SKILLS.frontend[5]}. I build modern, responsive user interfaces with a focus on performance and user experience.`;
        break;
        
      case 'skills.backend':
        replyText = `For backend development, I work with ${SKILLS.backend.join(', ')}. I have experience building scalable APIs and microservices architectures.`;
        break;
        
      case 'skills.cloud':
        replyText = `I have cloud and DevOps experience with ${SKILLS.cloud.join(', ')}. I can deploy and manage applications in cloud environments and set up continuous integration and deployment pipelines.`;
        break;
        
      case 'skills.database':
        replyText = `I'm proficient with databases including ${SKILLS.databases.join(', ')}. I can design database schemas, optimize queries, and work with both SQL and NoSQL databases.`;
        break;
        
      default:
        // General technical overview
        replyText = `I'm a full-stack developer with experience in React, Node.js, Python, and AWS. I work with modern databases and deployment tools. Would you like to know more about a specific technology area?`;
    }
    
    logger.info('[Skills Agent] Response generated', {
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
    logger.error('[Skills Agent] Error handling turn', {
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
  logger.info(`Skills Agent running on port ${PORT}`);
  console.log(`💻 Skills Agent listening on http://localhost:${PORT}`);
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

