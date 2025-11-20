const express = require('express');
const router = express.Router();
const { logger, logCallEvent } = require('../../libs/utils/logger');
const twilioHelper = require('../../libs/utils/twilio-helper');
const sessionManager = require('../../libs/session/session-manager');
const { classifyIntent, getRoutingDecision } = require('../../libs/intent/classifier');
const { getUserByPhone, createUser, logAuditEvent } = require('../../libs/database/postgres-client');
const { validateRequest } = require('../middleware/twilio-validator');
const { parseConfirmation, parseSelection } = require('../../libs/utils/validators');
const axios = require('axios');

// POST /voice - Incoming call webhook
router.post('/voice', validateRequest, async (req, res) => {
  const { CallSid, From, To } = req.body;
  
  try {
    logCallEvent('incoming_call', null, CallSid, { from: From, to: To });
    
    // Get or create user
    let user = await getUserByPhone(From);
    if (!user) {
      user = await createUser(From);
      logger.info('New user created', { user_id: user.user_id, phone: From });
    }
    
    // Create session
    const session = await sessionManager.createNewSession(CallSid, From, user.user_id);
    
    // Log audit event
    await logAuditEvent(session.session_id, CallSid, user.user_id, 'call_started', null, null, { from: From, to: To });
    
    // Generate greeting with gather
    const gatherUrl = `${process.env.GOOGLE_REDIRECT_URI?.replace('/auth/google/callback', '') || 'https://your-domain.com'}/gather`;
    const twiml = twilioHelper.generateGreeting(gatherUrl);
    
    res.type('text/xml');
    res.send(twiml);
    
  } catch (error) {
    logger.error('Error handling incoming call', { 
      call_sid: CallSid, 
      error: error.message 
    });
    
    const errorResponse = twilioHelper.generateFinalResponse('Sorry, something went wrong. Please try again later.');
    res.type('text/xml');
    res.send(errorResponse);
  }
});

// POST /gather - Process speech input
router.post('/gather', validateRequest, async (req, res) => {
  const { CallSid, SpeechResult, Digits } = req.body;
  
  try {
    // Get session
    const session = await sessionManager.getSessionByCallSid(CallSid);
    
    if (!session) {
      logger.error('Session not found', { call_sid: CallSid });
      const errorResponse = twilioHelper.generateFinalResponse('Sorry, your session expired. Please call back.');
      res.type('text/xml');
      return res.send(errorResponse);
    }
    
    const transcript = SpeechResult || Digits || '';
    
    if (!transcript) {
      const noInputResponse = twilioHelper.generateResponseWithGather(
        "I didn't catch that. Please say something, or say 'goodbye' to end the call.",
        '/gather'
      );
      res.type('text/xml');
      return res.send(noInputResponse);
    }
    
    logCallEvent('speech_received', session.session_id, CallSid, { transcript });
    
    // Add to history
    await sessionManager.addTurnToHistory(session.session_id, 'user', transcript);
    
    // Handle based on session state
    if (session.state === 'awaiting_confirmation') {
      return await handleConfirmation(session, transcript, res);
    } else if (session.state === 'awaiting_selection') {
      return await handleSelection(session, transcript, res);
    } else {
      return await handleIntent(session, transcript, res);
    }
    
  } catch (error) {
    logger.error('Error processing gather', { 
      call_sid: CallSid, 
      error: error.message 
    });
    
    const errorResponse = twilioHelper.generateFinalResponse('Sorry, something went wrong. Please try again.');
    res.type('text/xml');
    res.send(errorResponse);
  }
});

// Handle intent classification and routing
async function handleIntent(session, transcript, res) {
  try {
    // Classify intent
    const classification = await classifyIntent(
      transcript, 
      session.session_id,
      { previous_turns: session.history }
    );
    
    await sessionManager.updateSessionWithIntent(
      session.session_id,
      { name: classification.intent, domain: classification.domain },
      classification.entities
    );
    
    // Log audit
    await logAuditEvent(
      session.session_id,
      session.call_sid,
      session.user_id,
      'intent_classified',
      classification.domain,
      classification.intent,
      { confidence: classification.confidence, entities: classification.entities }
    );
    
    // Get routing decision
    const decision = getRoutingDecision(classification);
    
    if (decision.action === 'route') {
      return await routeToSubAgent(session, classification, res);
    } else if (decision.action === 'respond') {
      const twiml = twilioHelper.generateResponseWithGather(decision.message, '/gather');
      await sessionManager.addTurnToHistory(session.session_id, 'agent', decision.message);
      res.type('text/xml');
      res.send(twiml);
    } else if (decision.action === 'clarify' || decision.action === 'fallback') {
      const twiml = twilioHelper.generateResponseWithGather(decision.message, '/gather');
      await sessionManager.addTurnToHistory(session.session_id, 'agent', decision.message);
      res.type('text/xml');
      res.send(twiml);
    }
    
  } catch (error) {
    logger.error('Error handling intent', { 
      session_id: session.session_id, 
      error: error.message 
    });
    throw error;
  }
}

// Route request to sub-agent
async function routeToSubAgent(session, classification, res) {
  try {
    const subAgentUrl = classification.domain === 'personal'
      ? process.env.PERSONAL_INFO_AGENT_URL || 'http://localhost:3001'
      : process.env.SKILLS_AGENT_URL || 'http://localhost:3002';
    
    // Get user info
    const user = await getUserByPhone(session.caller);
    
    // Build request to sub-agent
    const request = {
      session_id: session.session_id,
      call_sid: session.call_sid,
      caller: session.caller,
      transcript: session.last_transcript,
      intent: {
        name: classification.intent,
        confidence: classification.confidence
      },
      entities: classification.entities,
      context: {
        user_id: user.user_id,
        timezone: user.preferred_timezone,
        account_number: user.account_number,
        previous_turns: session.history.slice(-3)
      }
    };
    
    logger.info('Routing to sub-agent', { 
      session_id: session.session_id,
      domain: classification.domain,
      url: subAgentUrl
    });
    
    // Call sub-agent
    const response = await axios.post(`${subAgentUrl}/handle_turn`, request, {
      timeout: 10000
    });
    
    const subAgentResponse = response.data;
    
    // Log audit
    await logAuditEvent(
      session.session_id,
      session.call_sid,
      session.user_id,
      'sub_agent_response',
      classification.domain,
      classification.intent,
      { requires_confirmation: subAgentResponse.requires_confirmation }
    );
    
    // Handle response
    if (subAgentResponse.error) {
      return await handleSubAgentError(session, subAgentResponse, res);
    }
    
    if (subAgentResponse.requires_confirmation) {
      // Store pending action
      await sessionManager.setPendingAction(session.session_id, {
        sub_agent: classification.domain,
        action_type: classification.intent,
        candidates: subAgentResponse.candidates,
        original_response: subAgentResponse
      });
      
      const twiml = twilioHelper.generateConfirmationPrompt(subAgentResponse.reply_text, '/gather');
      await sessionManager.addTurnToHistory(session.session_id, 'agent', subAgentResponse.reply_text);
      res.type('text/xml');
      res.send(twiml);
      
    } else if (subAgentResponse.requires_selection) {
      // Store selection options
      await sessionManager.setPendingAction(session.session_id, {
        sub_agent: classification.domain,
        action_type: classification.intent,
        candidates: subAgentResponse.candidates,
        original_response: subAgentResponse
      });
      await sessionManager.updateSessionState(session.session_id, 'awaiting_selection');
      
      const twiml = twilioHelper.generateSelectionPrompt(subAgentResponse.reply_text, '/gather');
      await sessionManager.addTurnToHistory(session.session_id, 'agent', subAgentResponse.reply_text);
      res.type('text/xml');
      res.send(twiml);
      
    } else {
      // Direct response
      const twiml = twilioHelper.generateResponseWithGather(subAgentResponse.reply_text, '/gather');
      await sessionManager.addTurnToHistory(session.session_id, 'agent', subAgentResponse.reply_text);
      res.type('text/xml');
      res.send(twiml);
    }
    
  } catch (error) {
    logger.error('Error routing to sub-agent', { 
      session_id: session.session_id, 
      error: error.message 
    });
    
    const errorMessage = "Sorry, I'm having trouble processing your request right now. Please try again.";
    const twiml = twilioHelper.generateResponseWithGather(errorMessage, '/gather');
    res.type('text/xml');
    res.send(twiml);
  }
}

// Handle confirmation response
async function handleConfirmation(session, transcript, res) {
  const confirmation = parseConfirmation(transcript);
  
  if (!confirmation) {
    const twiml = twilioHelper.generateConfirmationPrompt(
      "Please say 'confirm' to proceed or 'cancel' to abort.",
      '/gather'
    );
    res.type('text/xml');
    return res.send(twiml);
  }
  
  if (confirmation === 'cancel') {
    await sessionManager.clearPendingAction(session.session_id);
    const twiml = twilioHelper.generateResponseWithGather(
      "Okay, cancelled. What else can I help you with?",
      '/gather'
    );
    await sessionManager.addTurnToHistory(session.session_id, 'agent', 'Okay, cancelled.');
    res.type('text/xml');
    return res.send(twiml);
  }
  
  // Execute action
  const pendingAction = await sessionManager.getPendingAction(session.session_id);
  
  if (!pendingAction) {
    const twiml = twilioHelper.generateResponseWithGather(
      "Sorry, I lost track of what we were confirming. Please start over.",
      '/gather'
    );
    res.type('text/xml');
    return res.send(twiml);
  }
  
  return await executeSubAgentAction(session, pendingAction, res);
}

// Handle selection response
async function handleSelection(session, transcript, res) {
  const selection = parseSelection(transcript);
  
  if (!selection) {
    const twiml = twilioHelper.generateSelectionPrompt(
      "Please say a number, like 'one' or 'two'.",
      '/gather'
    );
    res.type('text/xml');
    return res.send(twiml);
  }
  
  const pendingAction = await sessionManager.getPendingAction(session.session_id);
  
  if (!pendingAction || !pendingAction.candidates) {
    const twiml = twilioHelper.generateResponseWithGather(
      "Sorry, I lost track of the options. Please start over.",
      '/gather'
    );
    res.type('text/xml');
    return res.send(twiml);
  }
  
  if (selection > pendingAction.candidates.length) {
    const twiml = twilioHelper.generateSelectionPrompt(
      `Please choose a number between 1 and ${pendingAction.candidates.length}.`,
      '/gather'
    );
    res.type('text/xml');
    return res.send(twiml);
  }
  
  // Update pending action with selected candidate
  const selectedCandidate = pendingAction.candidates[selection - 1];
  pendingAction.selected_candidate = selectedCandidate;
  
  await sessionManager.setPendingAction(session.session_id, pendingAction);
  
  // Now ask for confirmation
  const confirmMessage = `You selected "${selectedCandidate.summary}". Say 'confirm' to proceed or 'cancel' to abort.`;
  const twiml = twilioHelper.generateConfirmationPrompt(confirmMessage, '/gather');
  await sessionManager.addTurnToHistory(session.session_id, 'agent', confirmMessage);
  res.type('text/xml');
  res.send(twiml);
}

// Execute action via sub-agent
async function executeSubAgentAction(session, pendingAction, res) {
  try {
    const subAgentUrl = pendingAction.sub_agent === 'calendar'
      ? process.env.CALENDAR_AGENT_URL || 'http://localhost:3001'
      : process.env.BILLING_AGENT_URL || 'http://localhost:3002';
    
    const actionRequest = {
      session_id: session.session_id,
      action: {
        type: pendingAction.action_type,
        candidate: pendingAction.selected_candidate || pendingAction.candidates?.[0],
        payload: pendingAction.original_response?.action_payload || {}
      },
      context: {
        user_id: session.user_id
      }
    };
    
    logger.info('Executing sub-agent action', { 
      session_id: session.session_id,
      sub_agent: pendingAction.sub_agent
    });
    
    const response = await axios.post(`${subAgentUrl}/execute_action`, actionRequest, {
      timeout: 10000
    });
    
    const result = response.data;
    
    await sessionManager.clearPendingAction(session.session_id);
    
    // Log audit
    await logAuditEvent(
      session.session_id,
      session.call_sid,
      session.user_id,
      'action_executed',
      pendingAction.sub_agent,
      pendingAction.action_type,
      { success: result.success }
    );
    
    if (result.success) {
      const twiml = twilioHelper.generateResponseWithGather(
        result.reply_text + " What else can I help you with?",
        '/gather'
      );
      await sessionManager.addTurnToHistory(session.session_id, 'agent', result.reply_text);
      res.type('text/xml');
      res.send(twiml);
    } else {
      const twiml = twilioHelper.generateResponseWithGather(
        result.reply_text || "Sorry, that didn't work. Please try again.",
        '/gather'
      );
      res.type('text/xml');
      res.send(twiml);
    }
    
  } catch (error) {
    logger.error('Error executing action', { 
      session_id: session.session_id, 
      error: error.message 
    });
    
    await sessionManager.clearPendingAction(session.session_id);
    
    const twiml = twilioHelper.generateResponseWithGather(
      "Sorry, something went wrong. Please try again.",
      '/gather'
    );
    res.type('text/xml');
    res.send(twiml);
  }
}

// Handle sub-agent errors
async function handleSubAgentError(session, subAgentResponse, res) {
  if (subAgentResponse.error_code === 'AUTH_EXPIRED' || subAgentResponse.requires_reauth) {
    // Send OAuth link
    const oauthUrl = `${process.env.GOOGLE_REDIRECT_URI?.replace('/auth/google/callback', '') || 'https://your-domain.com'}/auth/google/start?caller=${encodeURIComponent(session.caller)}`;
    
    await twilioHelper.sendOAuthLink(session.caller, oauthUrl);
    
    const twiml = twilioHelper.generateFinalResponse(
      "I've sent you a text message with a link to reconnect your Google Calendar. Please follow the link and call back."
    );
    res.type('text/xml');
    res.send(twiml);
  } else {
    const twiml = twilioHelper.generateResponseWithGather(
      subAgentResponse.reply_text || "Sorry, something went wrong. Please try again.",
      '/gather'
    );
    res.type('text/xml');
    res.send(twiml);
  }
}

module.exports = router;

