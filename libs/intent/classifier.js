const OpenAI = require('openai');
const { logger, logIntentClassification } = require('../utils/logger');
const fs = require('fs');
const path = require('path');

// Initialize OpenAI client
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

// Load system prompt from prompts.md
const loadSystemPrompt = () => {
  const promptsPath = path.join(__dirname, 'prompts.md');
  const content = fs.readFileSync(promptsPath, 'utf8');
  
  // Extract the system prompt section
  const match = content.match(/## System Prompt \(Primary\)\s+```([\s\S]*?)```/);
  if (match && match[1]) {
    return match[1].trim();
  }
  
  // Fallback prompt if file read fails
  return `You are an intent classifier for a voice agent system. You will receive a user transcript from a phone call and must return ONLY a valid JSON object with no additional text, explanation, or markdown formatting.

The JSON must have exactly these fields:
- domain: string (one of: "calendar", "billing", "smalltalk", "other")
- intent: string (the specific intent name from the schema)
- entities: object (key-value pairs of extracted entities)
- confidence: number (between 0.0 and 1.0)

## Intent Schema:

### Calendar Domain:
- calendar.get_events: entities { date?, date_range?, person? }
- calendar.create_event: entities { title, date, start_time, duration?, attendees? }
- calendar.update_event: entities { event_ref, new_time?, new_date?, new_title?, date? }
- calendar.delete_event: entities { event_ref, date? }

### Billing Domain:
- billing.check_balance: entities { account_number? }
- billing.payment_history: entities { month?, year?, date_range? }
- billing.make_payment: entities { amount, account_number? }

### Other:
- smalltalk: entities {}
- unclear: entities {}

## Rules:
1. Return ONLY valid JSON, no markdown, no explanation
2. Use ISO date format for dates (YYYY-MM-DD)
3. Use 24-hour time format (HH:MM)
4. Relative dates should be resolved to "today", "tomorrow", or specific date
5. Lower confidence (<0.5) if transcript is ambiguous or unclear
6. If you cannot confidently classify, use domain "other" and intent "unclear"`;
};

const SYSTEM_PROMPT = loadSystemPrompt();
const MODEL = process.env.OPENAI_MODEL || 'gpt-4-turbo-preview';

// Classify intent from transcript
const classifyIntent = async (transcript, sessionId = null, context = null) => {
  const startTime = Date.now();
  
  try {
    // Build user message with optional context
    let userMessage = transcript;
    
    if (context && context.previous_turns && context.previous_turns.length > 0) {
      const recentTurns = context.previous_turns.slice(-3);
      const contextStr = recentTurns
        .map(turn => `- Turn ${turn.turn || ''} (${turn.speaker}): "${turn.text}"`)
        .join('\n');
      
      userMessage = `This is part of an ongoing conversation.\n\nPrevious turns:\n${contextStr}\n\nCurrent user input:\n"${transcript}"\n\nReturn ONLY a valid JSON object.`;
    }
    
    logger.debug('Classifying intent', { 
      session_id: sessionId,
      transcript: transcript.substring(0, 100),
      has_context: !!context
    });
    
    const response = await openai.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: 'system',
          content: SYSTEM_PROMPT
        },
        {
          role: 'user',
          content: userMessage
        }
      ],
      temperature: 0.3,
      max_tokens: 200
    });
    
    const rawContent = response.choices[0].message.content.trim();
    
    // Parse JSON response
    let result;
    try {
      // Remove markdown code blocks if present
      const cleanContent = rawContent.replace(/^```json?\s*|\s*```$/g, '');
      result = JSON.parse(cleanContent);
    } catch (parseError) {
      logger.error('Failed to parse OpenAI response', { 
        session_id: sessionId,
        raw_content: rawContent,
        error: parseError.message
      });
      
      // Retry once
      logger.info('Retrying intent classification');
      return await classifyIntent(transcript, sessionId, null);
    }
    
    // Validate result structure
    if (!result.domain || !result.intent || result.confidence === undefined) {
      throw new Error('Invalid response structure from OpenAI');
    }
    
    // Ensure confidence is a number between 0 and 1
    result.confidence = Math.max(0, Math.min(1, parseFloat(result.confidence) || 0));
    
    // Ensure entities is an object
    if (!result.entities || typeof result.entities !== 'object') {
      result.entities = {};
    }
    
    const duration = Date.now() - startTime;
    
    logger.info('Intent classified', {
      session_id: sessionId,
      domain: result.domain,
      intent: result.intent,
      confidence: result.confidence,
      duration_ms: duration
    });
    
    if (sessionId) {
      logIntentClassification(sessionId, transcript, result);
    }
    
    return result;
    
  } catch (error) {
    const duration = Date.now() - startTime;
    
    logger.error('Intent classification failed', {
      session_id: sessionId,
      error: error.message,
      duration_ms: duration
    });
    
    // Return fallback result
    return {
      domain: 'other',
      intent: 'unclear',
      entities: {},
      confidence: 0.0,
      error: error.message
    };
  }
};

// Determine routing based on confidence and domain
const getRoutingDecision = (classificationResult) => {
  const { domain, intent, confidence } = classificationResult;
  
  // High confidence - route to sub-agent
  if (confidence >= 0.75) {
    if (domain === 'personal' || domain === 'skills') {
      return {
        action: 'route',
        target: domain,
        intent,
        message: null
      };
    } else if (domain === 'smalltalk') {
      return {
        action: 'respond',
        target: null,
        intent,
        message: getSmallTalkResponse(intent)
      };
    }
  }
  
  // Medium confidence - ask for clarification
  if (confidence >= 0.4 && confidence < 0.75) {
    return {
      action: 'clarify',
      target: null,
      intent,
      message: getClarificationMessage(domain, intent)
    };
  }
  
  // Low confidence - fallback
  return {
    action: 'fallback',
    target: null,
    intent: 'unclear',
    message: "I'm sorry, I didn't quite understand that. Could you please rephrase? For example, you can ask about Jeel's background or technical skills."
  };
};

// Generate smalltalk responses
const getSmallTalkResponse = (intent) => {
  const responses = {
    greeting: [
      "Hello! What would you like to know about Jeel?",
      "Hi there! How can I tell you about Jeel today?",
      "Good day! What would you like to learn about Jeel Kakadiya?"
    ],
    thanks: [
      "You're welcome! Anything else you'd like to know about Jeel?",
      "Happy to help! Any other questions?",
      "My pleasure! What else can I tell you?"
    ],
    goodbye: [
      "Goodbye! Have a great day!",
      "Take care! Feel free to call back anytime.",
      "See you later!"
    ],
    default: [
      "I can tell you about Jeel's background and technical skills. What would you like to know?",
      "I'm here to share information about Jeel Kakadiya. How can I help?",
      "What would you like to know about Jeel?"
    ]
  };
  
  const category = intent.includes('greeting') ? 'greeting' 
    : intent.includes('thanks') ? 'thanks'
    : intent.includes('goodbye') ? 'goodbye'
    : 'default';
  
  const options = responses[category];
  return options[Math.floor(Math.random() * options.length)];
};

// Generate clarification messages
const getClarificationMessage = (domain, intent) => {
  if (domain === 'personal') {
    return "It sounds like you're asking about Jeel's personal information. Could you be more specific? For example, 'Tell me about Jeel' or 'Where does Jeel live?'";
  }
  
  if (domain === 'skills') {
    return "It sounds like you're asking about Jeel's technical skills. Could you clarify? For example, 'What are Jeel's skills?' or 'Does Jeel know React?'";
  }
  
  return "Could you please be more specific? I can tell you about Jeel's background or technical skills.";
};

// Batch classification (for testing)
const classifyBatch = async (transcripts) => {
  const results = [];
  
  for (const transcript of transcripts) {
    const result = await classifyIntent(transcript);
    results.push({
      transcript,
      ...result
    });
  }
  
  return results;
};

module.exports = {
  classifyIntent,
  getRoutingDecision,
  getSmallTalkResponse,
  getClarificationMessage,
  classifyBatch
};

