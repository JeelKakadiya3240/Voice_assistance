const twilio = require('twilio');
const { logger } = require('./logger');

// Twilio credentials
const ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const TWILIO_PHONE = process.env.TWILIO_PHONE_NUMBER;

// Initialize Twilio client
const client = twilio(ACCOUNT_SID, AUTH_TOKEN);

// Validate Twilio webhook signature
const validateRequest = (req) => {
  const signature = req.headers['x-twilio-signature'];
  const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
  const params = req.body;
  
  return twilio.validateRequest(AUTH_TOKEN, signature, url, params);
};

// Generate TwiML response
const generateTwiML = (message, gatherOptions = null) => {
  const response = new twilio.twiml.VoiceResponse();
  
  if (gatherOptions) {
    const gather = response.gather(gatherOptions);
    gather.say(message);
  } else {
    response.say(message);
  }
  
  return response.toString();
};

// Generate greeting with gather for speech input
const generateGreeting = (gatherUrl) => {
  const response = new twilio.twiml.VoiceResponse();
  
  const gather = response.gather({
    input: 'speech',
    action: gatherUrl,
    method: 'POST',
    speechTimeout: 'auto',
    speechModel: 'phone_call',
    enhanced: true,
    language: 'en-US'
  });
  
  gather.say({
    voice: 'Polly.Joanna'
  }, 'Hi, thanks for calling! This is Jeel Kakadiya\'s voice assistant. Ask me about Jeel\'s background or technical skills.');
  
  // If no input, reprompt
  response.say({
    voice: 'Polly.Joanna'
  }, "I didn't hear anything. Please call back when you're ready.");
  
  response.hangup();
  
  return response.toString();
};

// Generate response with gather for next turn
const generateResponseWithGather = (message, gatherUrl) => {
  const response = new twilio.twiml.VoiceResponse();
  
  const gather = response.gather({
    input: 'speech',
    action: gatherUrl,
    method: 'POST',
    speechTimeout: 'auto',
    speechModel: 'phone_call',
    enhanced: true,
    language: 'en-US',
    timeout: 5
  });
  
  gather.say({
    voice: 'Polly.Joanna'
  }, message);
  
  // Timeout fallback
  response.say({
    voice: 'Polly.Joanna'
  }, "I didn't catch that. Let me know if you need anything else.");
  
  response.redirect(gatherUrl);
  
  return response.toString();
};

// Generate final response (no gather)
const generateFinalResponse = (message) => {
  const response = new twilio.twiml.VoiceResponse();
  
  response.say({
    voice: 'Polly.Joanna'
  }, message);
  
  response.say({
    voice: 'Polly.Joanna'
  }, 'Goodbye!');
  
  response.hangup();
  
  return response.toString();
};

// Generate confirmation prompt
const generateConfirmationPrompt = (message, confirmUrl) => {
  const response = new twilio.twiml.VoiceResponse();
  
  const gather = response.gather({
    input: 'speech',
    action: confirmUrl,
    method: 'POST',
    speechTimeout: 'auto',
    hints: 'confirm, yes, okay, cancel, no, abort',
    language: 'en-US',
    timeout: 5
  });
  
  gather.say({
    voice: 'Polly.Joanna'
  }, message);
  
  // Timeout
  response.say({
    voice: 'Polly.Joanna'
  }, "I didn't hear a response. Say 'confirm' to proceed or 'cancel' to abort.");
  
  response.redirect(confirmUrl);
  
  return response.toString();
};

// Generate selection prompt (for multiple candidates)
const generateSelectionPrompt = (message, gatherUrl) => {
  const response = new twilio.twiml.VoiceResponse();
  
  const gather = response.gather({
    input: 'speech dtmf',
    action: gatherUrl,
    method: 'POST',
    speechTimeout: 'auto',
    hints: 'one, two, three, 1, 2, 3',
    numDigits: 1,
    timeout: 5
  });
  
  gather.say({
    voice: 'Polly.Joanna'
  }, message);
  
  // Timeout
  response.say({
    voice: 'Polly.Joanna'
  }, "I didn't hear a selection. Please try again.");
  
  response.redirect(gatherUrl);
  
  return response.toString();
};

// Send SMS
const sendSMS = async (to, message) => {
  try {
    const result = await client.messages.create({
      body: message,
      from: TWILIO_PHONE,
      to: to
    });
    
    logger.info('SMS sent', { to, message_sid: result.sid });
    return result;
  } catch (error) {
    logger.error('Failed to send SMS', { to, error: error.message });
    throw error;
  }
};

// Send OAuth link via SMS
const sendOAuthLink = async (phoneNumber, oauthUrl) => {
  const message = `Please link your Google Calendar by visiting this link: ${oauthUrl}`;
  return await sendSMS(phoneNumber, message);
};

// Make outbound call (for testing or follow-up)
const makeCall = async (to, twimlUrl) => {
  try {
    const call = await client.calls.create({
      url: twimlUrl,
      to: to,
      from: TWILIO_PHONE
    });
    
    logger.info('Outbound call initiated', { to, call_sid: call.sid });
    return call;
  } catch (error) {
    logger.error('Failed to make call', { to, error: error.message });
    throw error;
  }
};

// Get call details
const getCallDetails = async (callSid) => {
  try {
    const call = await client.calls(callSid).fetch();
    return call;
  } catch (error) {
    logger.error('Failed to fetch call details', { call_sid: callSid, error: error.message });
    return null;
  }
};

module.exports = {
  client,
  validateRequest,
  generateTwiML,
  generateGreeting,
  generateResponseWithGather,
  generateFinalResponse,
  generateConfirmationPrompt,
  generateSelectionPrompt,
  sendSMS,
  sendOAuthLink,
  makeCall,
  getCallDetails
};

