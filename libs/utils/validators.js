// Validation utilities

// Validate phone number (E.164 format)
const isValidPhoneNumber = (phone) => {
  const phoneRegex = /^\+[1-9]\d{1,14}$/;
  return phoneRegex.test(phone);
};

// Validate email
const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

// Validate session ID format
const isValidSessionId = (sessionId) => {
  return typeof sessionId === 'string' && sessionId.startsWith('s_');
};

// Validate Call SID format (Twilio)
const isValidCallSid = (callSid) => {
  return typeof callSid === 'string' && callSid.startsWith('CA');
};

// Validate confidence score
const isValidConfidence = (confidence) => {
  return typeof confidence === 'number' && confidence >= 0 && confidence <= 1;
};

// Validate intent object
const isValidIntent = (intent) => {
  return (
    intent &&
    typeof intent === 'object' &&
    typeof intent.name === 'string' &&
    intent.name.length > 0
  );
};

// Validate domain
const isValidDomain = (domain) => {
  const validDomains = ['calendar', 'billing', 'smalltalk', 'other'];
  return validDomains.includes(domain);
};

// Validate date format (YYYY-MM-DD or relative)
const isValidDate = (date) => {
  if (!date) return false;
  
  // Check relative dates
  const relativeDates = ['today', 'tomorrow', 'yesterday'];
  if (relativeDates.includes(date.toLowerCase())) {
    return true;
  }
  
  // Check ISO date format
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(date)) {
    return false;
  }
  
  const parsedDate = new Date(date);
  return parsedDate instanceof Date && !isNaN(parsedDate);
};

// Validate time format (HH:MM)
const isValidTime = (time) => {
  if (!time) return false;
  
  const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
  return timeRegex.test(time);
};

// Validate amount (for billing)
const isValidAmount = (amount) => {
  const num = parseFloat(amount);
  return !isNaN(num) && num > 0 && num < 1000000;
};

// Sanitize transcript (remove PII patterns)
const sanitizeTranscript = (transcript) => {
  if (!transcript) return '';
  
  // Remove potential credit card numbers
  let sanitized = transcript.replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED]');
  
  // Remove potential SSN
  sanitized = sanitized.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED]');
  
  return sanitized;
};

// Validate required fields
const validateRequiredFields = (obj, requiredFields) => {
  const missing = [];
  
  for (const field of requiredFields) {
    if (!(field in obj) || obj[field] === null || obj[field] === undefined || obj[field] === '') {
      missing.push(field);
    }
  }
  
  return {
    valid: missing.length === 0,
    missing
  };
};

// Validate sub-agent request
const validateSubAgentRequest = (request) => {
  const required = ['session_id', 'caller', 'transcript', 'intent', 'entities', 'context'];
  const validation = validateRequiredFields(request, required);
  
  if (!validation.valid) {
    return {
      valid: false,
      error: `Missing required fields: ${validation.missing.join(', ')}`
    };
  }
  
  if (!isValidSessionId(request.session_id)) {
    return { valid: false, error: 'Invalid session_id format' };
  }
  
  if (!isValidPhoneNumber(request.caller)) {
    return { valid: false, error: 'Invalid caller phone number' };
  }
  
  if (!isValidIntent(request.intent)) {
    return { valid: false, error: 'Invalid intent object' };
  }
  
  return { valid: true };
};

// Parse confirmation keyword
const parseConfirmation = (text) => {
  if (!text) return null;
  
  const normalized = text.toLowerCase().trim();
  
  const confirmKeywords = ['confirm', 'yes', 'yeah', 'yep', 'okay', 'ok', 'sure', 'correct', 'right'];
  const cancelKeywords = ['cancel', 'no', 'nope', 'abort', 'stop', 'nevermind', 'never mind'];
  
  if (confirmKeywords.some(keyword => normalized.includes(keyword))) {
    return 'confirm';
  }
  
  if (cancelKeywords.some(keyword => normalized.includes(keyword))) {
    return 'cancel';
  }
  
  return null;
};

// Parse selection (ordinal or digit)
const parseSelection = (text) => {
  if (!text) return null;
  
  const normalized = text.toLowerCase().trim();
  
  // Check for digit
  const digitMatch = normalized.match(/(\d+)/);
  if (digitMatch) {
    const num = parseInt(digitMatch[1], 10);
    if (num >= 1 && num <= 9) {
      return num;
    }
  }
  
  // Check for ordinal words
  const ordinals = {
    'one': 1, 'first': 1,
    'two': 2, 'second': 2,
    'three': 3, 'third': 3,
    'four': 4, 'fourth': 4,
    'five': 5, 'fifth': 5
  };
  
  for (const [word, num] of Object.entries(ordinals)) {
    if (normalized.includes(word)) {
      return num;
    }
  }
  
  return null;
};

module.exports = {
  isValidPhoneNumber,
  isValidEmail,
  isValidSessionId,
  isValidCallSid,
  isValidConfidence,
  isValidIntent,
  isValidDomain,
  isValidDate,
  isValidTime,
  isValidAmount,
  sanitizeTranscript,
  validateRequiredFields,
  validateSubAgentRequest,
  parseConfirmation,
  parseSelection
};

