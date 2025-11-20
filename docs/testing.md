# Testing Guide

Comprehensive testing guide for the Voice Orchestrator system.

## Test Environment Setup

### 1. Local Development Setup

```bash
# Install dependencies
npm install

# Start services
# Terminal 1: ngrok
ngrok http 3000

# Terminal 2: Main Agent
npm run start:main

# Terminal 3: Calendar Agent
npm run start:calendar

# Terminal 4: Billing Agent
npm run start:billing
```

### 2. Test Data Setup

```sql
-- Create test user
INSERT INTO users (phone_number, email, preferred_timezone, account_number)
VALUES ('+15555551234', 'test@example.com', 'America/Los_Angeles', 'ACC-TEST-001');

-- Create test billing account
INSERT INTO billing_accounts (account_number, user_id, current_balance, next_due_date, next_due_amount)
SELECT 'ACC-TEST-001', user_id, 127.50, CURRENT_DATE + INTERVAL '10 days', 50.00
FROM users WHERE phone_number = '+15555551234';

-- Add test payments
INSERT INTO billing_payments (account_id, amount, payment_date, payment_method)
SELECT account_id, 50.00, '2025-10-05', 'credit_card'
FROM billing_accounts WHERE account_number = 'ACC-TEST-001';
```

## Unit Tests

### Testing Intent Classification

```javascript
const { classifyIntent } = require('./libs/intent/classifier');

// Test cases
const testCases = [
  {
    input: "What's on my calendar today?",
    expected: {
      domain: "calendar",
      intent: "calendar.get_events",
      confidence: "> 0.75"
    }
  },
  {
    input: "Move my 2 PM meeting to 3 PM",
    expected: {
      domain: "calendar",
      intent: "calendar.update_event",
      confidence: "> 0.75"
    }
  },
  {
    input: "What's my account balance?",
    expected: {
      domain: "billing",
      intent: "billing.check_balance",
      confidence: "> 0.75"
    }
  }
];

// Run tests
for (const test of testCases) {
  const result = await classifyIntent(test.input);
  console.log(`Input: "${test.input}"`);
  console.log(`Result:`, result);
  console.log(`Expected:`, test.expected);
  console.log('---');
}
```

### Testing Session Management

```javascript
const sessionManager = require('./libs/session/session-manager');

// Create session
const session = await sessionManager.createNewSession('CAtest123', '+15555551234', 1);
console.log('Session created:', session.session_id);

// Add turn
await sessionManager.addTurnToHistory(session.session_id, 'user', 'Hello');

// Get session
const retrieved = await sessionManager.getSession(session.session_id);
console.log('Retrieved session:', retrieved);

// Clean up
await sessionManager.endSession(session.session_id);
```

## Integration Tests

### Test Twilio Webhook (Simulate Call)

```bash
curl -X POST http://localhost:3000/voice \
  -d "CallSid=CAtest123456" \
  -d "From=+15555551234" \
  -d "To=+15555556789"
```

Expected: TwiML response with greeting

### Test Speech Processing

```bash
curl -X POST http://localhost:3000/gather \
  -d "CallSid=CAtest123456" \
  -d "SpeechResult=What meetings do I have today?" \
  -d "From=+15555551234"
```

Expected: TwiML response with calendar query result

### Test Calendar Agent

```bash
curl -X POST http://localhost:3001/handle_turn \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_123",
    "call_sid": "CAtest",
    "caller": "+15555551234",
    "transcript": "What meetings do I have today?",
    "intent": {
      "name": "calendar.get_events",
      "confidence": 0.95
    },
    "entities": {
      "date": "today"
    },
    "context": {
      "user_id": 1,
      "timezone": "America/Los_Angeles"
    }
  }'
```

### Test Billing Agent

```bash
curl -X POST http://localhost:3002/handle_turn \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_456",
    "call_sid": "CAtest",
    "caller": "+15555551234",
    "transcript": "What is my balance?",
    "intent": {
      "name": "billing.check_balance",
      "confidence": 0.96
    },
    "entities": {},
    "context": {
      "user_id": 1,
      "account_number": "ACC-TEST-001"
    }
  }'
```

### Test OAuth Flow

```bash
# Start OAuth
open "http://localhost:3000/auth/google/start?caller=%2B15555551234"

# Complete in browser, check database
psql voiceagent -c "SELECT user_id, phone_number, google_refresh_token IS NOT NULL as has_token FROM users WHERE phone_number = '+15555551234';"
```

## End-to-End Tests

### Test Scenario 1: Check Calendar (Linked User)

1. **Call Twilio number** from registered phone
2. **System**: "Hi, welcome to Acme. How can I help you today?"
3. **User**: "What's on my calendar today?"
4. **System**: Lists events or "You have no meetings today"
5. **User**: "Thank you"
6. **System**: "You're welcome! Anything else?"
7. **User**: "Goodbye"
8. **System**: "Goodbye! Have a great day!"

**✅ Expected**: Conversation flows smoothly, events are retrieved

### Test Scenario 2: Move Meeting (With Confirmation)

1. **Call Twilio number**
2. **System**: Greeting
3. **User**: "Move my 2 PM meeting to 3 PM"
4. **System**: "I found 'Team Sync' at 2 PM. Move it to 3 PM today? Say 'confirm' to proceed."
5. **User**: "Confirm"
6. **System**: "Done! I've moved 'Team Sync' to 3 PM."

**✅ Expected**: Meeting is actually moved in Google Calendar

### Test Scenario 3: Check Balance

1. **Call Twilio number**
2. **System**: Greeting
3. **User**: "What's my account balance?"
4. **System**: "Your current account balance is $127.50. Your next payment of $50 is due on December 1st."

**✅ Expected**: Correct balance from database

### Test Scenario 4: Make Payment (With Confirmation)

1. **Call Twilio number**
2. **System**: Greeting
3. **User**: "Pay $50"
4. **System**: "You want to make a payment of $50.00. Your current balance is $127.50. Your new balance will be $77.50. Say 'confirm' to proceed."
5. **User**: "Confirm"
6. **System**: "Payment of $50.00 has been processed. Your new balance is $77.50. Confirmation number is TXN-xxxxx."

**✅ Expected**: Payment recorded in database, balance updated

### Test Scenario 5: OAuth Linking (New User)

1. **Call Twilio number** from unlinked phone
2. **System**: Greeting
3. **User**: "What's on my calendar?"
4. **System**: "I've sent you a text message with a link to connect your Google Calendar."
5. **User receives SMS**, clicks link
6. **User completes OAuth** in browser
7. **User sees**: "All Set! Your Google Calendar is now connected."
8. **User calls back**
9. **System**: Now able to access calendar

**✅ Expected**: OAuth flow completes, tokens stored, calendar accessible

### Test Scenario 6: Multiple Candidates Selection

1. **Call Twilio number**
2. **System**: Greeting
3. **User**: "Cancel my meeting tomorrow"
4. **System**: "I found 2 events. Say 1 for 'Daily Standup' at 9 AM, or 2 for 'Team Sync' at 2 PM."
5. **User**: "Two"
6. **System**: "You selected 'Team Sync'. Say 'confirm' to proceed."
7. **User**: "Confirm"
8. **System**: "Deleted 'Team Sync'."

**✅ Expected**: Correct event deleted

## Error Handling Tests

### Test Expired OAuth Token

```bash
# Manually expire token in database
psql voiceagent -c "UPDATE users SET google_access_token_expiry = NOW() - INTERVAL '1 hour' WHERE user_id = 1;"

# Try to access calendar
# Expected: System prompts to reconnect
```

### Test Invalid Intent

1. **User**: "Blah blah blah gibberish"
2. **System**: "I'm sorry, I didn't quite understand that. Could you please rephrase?"

**✅ Expected**: Fallback response, no crash

### Test Database Connection Failure

```bash
# Stop PostgreSQL temporarily
brew services stop postgresql

# Try to make call
# Expected: Graceful error handling, not 500
```

### Test Redis Connection Failure

```bash
# Stop Redis
brew services stop redis

# Try to make call
# Expected: Falls back to Postgres, continues working
```

## Load Testing

### Using Artillery

Install:
```bash
npm install -g artillery
```

Create `load-test.yml`:

```yaml
config:
  target: "http://localhost:3000"
  phases:
    - duration: 60
      arrivalRate: 5
      name: "Warm up"
    - duration: 120
      arrivalRate: 10
      name: "Sustained load"

scenarios:
  - name: "Simulate calls"
    flow:
      - post:
          url: "/voice"
          form:
            CallSid: "CAtest{{ $randomNumber() }}"
            From: "+15555551234"
            To: "+15555556789"
```

Run:
```bash
artillery run load-test.yml
```

## Performance Benchmarks

Target metrics:
- **Intent Classification**: < 2 seconds
- **Calendar API Call**: < 3 seconds
- **Billing Query**: < 500ms
- **Session Create/Retrieve**: < 100ms
- **Overall Turn Processing**: < 5 seconds

## Monitoring Tests

### Check Health Endpoints

```bash
# All services
curl http://localhost:3000/health
curl http://localhost:3001/health
curl http://localhost:3002/health

# Expected: All return 200 with status: "healthy"
```

### Check Logs

```bash
# View real-time logs
tail -f logs/combined.log

# Search for errors
grep ERROR logs/combined.log

# Check specific session
grep "session_id\":\"s_abc123" logs/combined.log
```

### Check Database

```bash
# Active sessions
psql voiceagent -c "SELECT COUNT(*) FROM call_sessions WHERE ended_at IS NULL;"

# Recent audit events
psql voiceagent -c "SELECT event_type, COUNT(*) FROM audit_log WHERE timestamp > NOW() - INTERVAL '1 hour' GROUP BY event_type;"

# User statistics
psql voiceagent -c "SELECT COUNT(*) as total_users, COUNT(google_refresh_token) as linked_users FROM users WHERE is_active = true;"
```

### Check Redis

```bash
# Active sessions
redis-cli KEYS "session:*" | wc -l

# Memory usage
redis-cli INFO memory | grep used_memory_human
```

## Automated Test Suite

Create `test/integration.test.js`:

```javascript
const request = require('supertest');
const app = require('../main-agent/server');

describe('Voice Orchestrator Integration Tests', () => {
  test('Health check returns 200', async () => {
    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('healthy');
  });
  
  test('Voice endpoint returns TwiML', async () => {
    const response = await request(app)
      .post('/voice')
      .send({
        CallSid: 'CAtest123',
        From: '+15555551234',
        To: '+15555556789'
      });
    
    expect(response.status).toBe(200);
    expect(response.text).toContain('<Response>');
  });
  
  // Add more tests...
});
```

Run:
```bash
npm test
```

## Continuous Integration

Create `.github/workflows/test.yml`:

```yaml
name: Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    
    services:
      postgres:
        image: postgres:15
        env:
          POSTGRES_DB: voiceagent_test
          POSTGRES_PASSWORD: postgres
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
      
      redis:
        image: redis:7
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm ci
      - run: npm test
        env:
          DATABASE_URL: postgresql://postgres:postgres@localhost:5432/voiceagent_test
          REDIS_URL: redis://localhost:6379
```

## Troubleshooting Tests

### Test Fails: "Session not found"
- Check Redis is running
- Verify session TTL hasn't expired
- Check session creation succeeded

### Test Fails: "Auth expired"
- Refresh OAuth tokens
- Check ENCRYPTION_KEY matches

### Test Fails: "Intent not classified"
- Verify OpenAI API key
- Check API quota
- Review transcript format

---

**Testing Best Practices:**
1. Test after every major change
2. Run full test suite before deployment
3. Monitor production with synthetic tests
4. Keep test data separate from production
5. Document all test scenarios

