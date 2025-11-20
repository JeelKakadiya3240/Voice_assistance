# Quick Start Guide

Get your Voice Orchestrator up and running in 15 minutes!

## Prerequisites Check

```bash
# Check Node.js (need 18+)
node --version

# Check PostgreSQL
psql --version

# Check Redis
redis-cli --version

# Check ngrok
ngrok version
```

If any are missing, install them:
- **Node.js**: https://nodejs.org/
- **PostgreSQL**: `brew install postgresql@15` (macOS)
- **Redis**: `brew install redis` (macOS)
- **ngrok**: `brew install ngrok` (macOS)

## Step 1: Install Dependencies (2 min)

```bash
cd /Users/jeelkakadiya/Desktop/voiceagent
npm install
```

## Step 2: Set Up Environment Variables (3 min)

Create `.env` file:

```bash
cp .env.example .env
```

**Required Changes** (open `.env` in your editor):

1. **Twilio** (Get from https://console.twilio.com):
   ```env
   TWILIO_ACCOUNT_SID=ACxxx...
   TWILIO_AUTH_TOKEN=xxx...
   TWILIO_PHONE_NUMBER=+1234567890
   ```

2. **OpenAI** (Get from https://platform.openai.com/api-keys):
   ```env
   OPENAI_API_KEY=sk-xxx...
   ```

3. **Google OAuth** (Get from https://console.cloud.google.com):
   ```env
   GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=xxx
   ```

4. **Security Keys** (Generate random strings):
   ```bash
   # Generate JWT secret (32+ chars)
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   
   # Generate encryption key (exactly 32 chars)
   node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
   ```

   Add to `.env`:
   ```env
   JWT_SECRET=<output from first command>
   ENCRYPTION_KEY=<output from second command>
   ```

## Step 3: Set Up Database (2 min)

```bash
# Create database
createdb voiceagent

# Run schema
psql voiceagent < infra/schema.sql

# Verify
psql voiceagent -c "\dt"
```

You should see tables: users, audit_log, oauth_states, etc.

## Step 4: Start Services (2 min)

Open 4 terminal windows:

**Terminal 1 - Start ngrok:**
```bash
ngrok http 3000
```

Copy the HTTPS URL (e.g., `https://abc123.ngrok.io`)

**Terminal 2 - Main Agent:**
```bash
npm run start:main
```

**Terminal 3 - Calendar Agent:**
```bash
npm run start:calendar
```

**Terminal 4 - Billing Agent:**
```bash
npm run start:billing
```

## Step 5: Configure External Services (3 min)

### Update Google OAuth Redirect URI

1. Go to https://console.cloud.google.com/apis/credentials
2. Click on your OAuth 2.0 Client ID
3. Add to "Authorized redirect URIs":
   ```
   https://abc123.ngrok.io/auth/google/callback
   ```
   (Replace with your ngrok URL)
4. Click "Save"

### Update .env with ngrok URL

Open `.env` and update:
```env
GOOGLE_REDIRECT_URI=https://abc123.ngrok.io/auth/google/callback
```

Restart Main Agent (Terminal 2):
```bash
# Press Ctrl+C, then:
npm run start:main
```

### Configure Twilio Webhook

1. Go to https://console.twilio.com/us1/develop/phone-numbers/manage/incoming
2. Click on your phone number
3. Under "Voice & Fax", set:
   - **A CALL COMES IN**: `https://abc123.ngrok.io/voice` (POST)
4. Click "Save"

## Step 6: Create Test Data (1 min)

```bash
psql voiceagent << EOF
-- Create test user
INSERT INTO users (phone_number, email, preferred_timezone, account_number)
VALUES ('+15555551234', 'test@example.com', 'America/Los_Angeles', 'ACC-TEST-001');

-- Create billing account
INSERT INTO billing_accounts (account_number, user_id, current_balance, next_due_date, next_due_amount)
SELECT 'ACC-TEST-001', user_id, 127.50, CURRENT_DATE + INTERVAL '10 days', 50.00
FROM users WHERE phone_number = '+15555551234';

-- Add sample payment
INSERT INTO billing_payments (account_id, amount, payment_date, payment_method)
SELECT account_id, 50.00, CURRENT_DATE - INTERVAL '5 days', 'credit_card'
FROM billing_accounts WHERE account_number = 'ACC-TEST-001';
EOF
```

## Step 7: Test It! (2 min)

### Test 1: Health Checks

```bash
curl http://localhost:3000/health
curl http://localhost:3001/health
curl http://localhost:3002/health
```

All should return `status: "healthy"`.

### Test 2: Test Billing Query

```bash
curl -X POST http://localhost:3002/handle_turn \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_123",
    "call_sid": "CAtest",
    "caller": "+15555551234",
    "transcript": "What is my balance?",
    "intent": {"name": "billing.check_balance", "confidence": 0.96},
    "entities": {},
    "context": {"user_id": 1, "account_number": "ACC-TEST-001"}
  }'
```

Should return your balance: "$127.50"

### Test 3: Make a Real Call!

**Option A: Call from your phone**
1. Call your Twilio number from your cell phone
2. You should hear: "Hi, welcome to Acme. How can I help you today?"
3. Say: "What's my account balance?"
4. System should respond with balance

**Option B: Make test call via Twilio**
1. Go to https://console.twilio.com/us1/develop/phone-numbers/manage/incoming
2. Click your number → "Make Test Call"

## Common Issues

### "Cannot connect to database"
```bash
# Check if PostgreSQL is running
brew services list

# Start if stopped
brew services start postgresql@15
```

### "Redis connection refused"
```bash
# Check if Redis is running
redis-cli ping

# Start if stopped
brew services start redis
```

### "OpenAI API error"
- Verify API key is correct
- Check you have credits: https://platform.openai.com/usage

### "Twilio webhook not working"
- Verify ngrok is running
- Check URL matches in Twilio console
- Look at ngrok web UI: http://localhost:4040

### "Session not found"
- Redis might not be running
- Check logs: `tail -f logs/combined.log`

## Next Steps

### Link Google Calendar

1. From registered phone, call Twilio number
2. Say: "What's on my calendar today?"
3. System will send SMS with OAuth link
4. Click link and authorize
5. Call back and ask again!

### Try Other Features

- **Check calendar**: "What meetings do I have today?"
- **Create event**: "Schedule a meeting tomorrow at 3 PM"
- **Move event**: "Move my 2 PM meeting to 3 PM"
- **Check balance**: "What's my account balance?"
- **Payment history**: "Show me payments from last month"
- **Make payment**: "Pay $50"

### View Logs

```bash
# Real-time logs
tail -f logs/combined.log

# Errors only
grep ERROR logs/combined.log

# Search by session
grep "session_id\":\"s_abc123" logs/combined.log
```

### Monitor System

```bash
# Database stats
psql voiceagent -c "SELECT COUNT(*) FROM users;"
psql voiceagent -c "SELECT event_type, COUNT(*) FROM audit_log GROUP BY event_type;"

# Redis sessions
redis-cli KEYS "session:*"

# Check specific session
redis-cli GET "session:s_abc123"
```

## Development Tips

### Hot Reload

Install nodemon for auto-restart:
```bash
npm install -g nodemon

# Use dev commands
npm run dev:main
npm run dev:calendar
npm run dev:billing
```

### Debug Mode

Enable verbose logging:
```env
LOG_LEVEL=debug
```

### Skip Twilio Validation (Dev Only)

For testing without Twilio:
```env
SKIP_TWILIO_VALIDATION=true
```

Then test with curl:
```bash
curl -X POST http://localhost:3000/voice \
  -d "CallSid=CAtest123" \
  -d "From=+15555551234" \
  -d "To=+15555556789"
```

## Resources

- **Full Documentation**: See `README.md`
- **Architecture**: See `docs/architecture.md`
- **Testing Guide**: See `docs/testing.md`
- **Deployment**: See `docs/deployment.md`
- **API Contracts**:
  - Calendar: `subagents/calendar-agent/docs/contract.md`
  - Billing: `subagents/billing-agent/docs/contract.md`

## Getting Help

1. Check logs: `tail -f logs/combined.log`
2. Verify all services are running
3. Test each component individually
4. Check environment variables
5. Review documentation

## Success! 🎉

You now have a fully functional voice agent system!

**What you built:**
- ✅ Multi-agent orchestration
- ✅ Natural language understanding (OpenAI)
- ✅ Google Calendar integration
- ✅ Billing system
- ✅ OAuth authentication
- ✅ Session management
- ✅ Confirmation flows
- ✅ Audit logging

**Next**: Try making real calls and exploring the features!

