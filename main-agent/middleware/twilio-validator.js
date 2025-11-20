const twilioHelper = require('../../libs/utils/twilio-helper');
const { logger } = require('../../libs/utils/logger');

// Middleware to validate Twilio webhook requests
const validateRequest = (req, res, next) => {
  // Skip validation in development if explicitly disabled
  if (process.env.NODE_ENV === 'development' && process.env.SKIP_TWILIO_VALIDATION === 'true') {
    logger.warn('Skipping Twilio signature validation (development mode)');
    return next();
  }
  
  try {
    const isValid = twilioHelper.validateRequest(req);
    
    if (!isValid) {
      logger.error('Invalid Twilio signature', {
        path: req.path,
        ip: req.ip
      });
      return res.status(403).send('Forbidden: Invalid signature');
    }
    
    next();
  } catch (error) {
    logger.error('Error validating Twilio request', {
      error: error.message,
      path: req.path
    });
    return res.status(500).send('Internal server error');
  }
};

module.exports = {
  validateRequest
};

