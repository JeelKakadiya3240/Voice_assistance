# Voice Orchestrator - Multi-Agent Voice System

A sophisticated voice agent orchestration system that handles phone calls via Twilio, intelligently routes requests to specialized sub-agents (Calendar & Billing), and manages complex multi-turn conversations with confirmation flows.

## 🏗️ Architecture

```
Caller → Twilio → Main Agent (Orchestrator)
                       ↓
                Intent Classifier (OpenAI GPT-4)
                       ↓
                    Router
                   /      \
         Calendar Agent  Billing Agent
           (Google Cal)   (Mock API)
                   \      /
                       ↓
              Main Agent → Twilio → Caller
```

## ✨ Features

- **Intelligent Intent Classification**: Uses OpenAI GPT-4 to understand natural language and route to appropriate sub-agents
- **Multi-Agent Architecture**: Specialized agents for calendar and billing operations
- **Confirmation Flows**: Safe multi-turn conversations with explicit confirmation before actions
- **Google OAuth Integration**: Secure calendar access with token refresh
- **Session Management**: Redis-based ephemeral storage with Postgres backup
- **Candidate Selection**: Handles ambiguous requests with multiple options
- **Rate Limiting & Security**: Request validation, encryption, and audit logging

## 🛠️ Tech Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **Database**: PostgreSQL (users, audit logs)
- **Cache**: Redis (session state)
- **Voice**: Twilio Voice API
- **AI**: OpenAI GPT-4 (intent classification)
- **OAuth**: Google OAuth 2.0
- **Dev Tools**: ngrok (local tunneling)

## 📁 Project Structure

```
/voice-orchestrator
├── /main-agent                 # Orchestrator service (port 3000)
│   ├── server.js               # Main Express server
│   ├── /routes                 # API endpoints
│   │   ├── voice.js            # Twilio voice webhooks
│   │   ├── classify.js         # Intent classification
│   │   └── auth.js             # OAuth endpoints
│   ├── /middleware             # Express middleware
│   │   ├── twilio-validator.js # Webhook signature validation
│   │   └── rate-limiter.js     # Rate limiting
│   └── /docs                   # Documentation
├── /subagents
│   ├── /calendar-agent         # Calendar operations (port 3001)
│   │   ├── server.js
│   │   ├── /lib
│   │   │   └── google-calendar.js
│   │   └── /docs
│   │       └── contract.md
│   └── /billing-agent          # Billing operations (port 3002)
│       ├── server.js
│       ├── /lib
│       │   └── billing-api.js
│       └── /docs
│           └── contract.md
├── /libs                       # Shared utilities
│   ├── /intent                 # Intent classification
│   │   ├── prompts.md          # LLM prompts
│   │   ├── intent-schema.md    # Intent definitions
│   │   └── classifier.js
│   ├── /auth                   # OAuth utilities
│   │   ├── google-oauth.js
│   │   └── encryption.js
│   ├── /session                # Session management
│   │   ├── redis-client.js
│   │   └── session-manager.js
│   ├── /database               # Database utilities
│   │   └── postgres-client.js
│   └── /utils                  # Common utilities
│       ├── logger.js
│       ├── twilio-helper.js
│       └── validators.js
├── /infra                      # Infrastructure
│   ├── schema.sql              # Database schema
│   └── redis.md                # Redis documentation
├── /docs                       # Project documentation
│   ├── architecture.md
│   ├── deployment.md
│   └── testing.md
├── .env.example                # Environment template
├── .gitignore
├── package.json
└── README.md
```

## 🚀 Quick Start

### Prerequisites

1. **Node.js 18+**
   ```bash
   node --version
   ```

2. **PostgreSQL**
   ```bash
   # macOS
   brew install postgresql@15
   brew services start postgresql@15
   
   # Linux
   sudo apt install postgresql postgresql-contrib
   sudo systemctl start postgresql
   ```

3. **Redis**
   ```bash
   # macOS
   brew install redis
   brew services start redis
   
   # Linux
   sudo apt install redis-server
   sudo systemctl start redis
   ```

4. **ngrok** (for development)
   ```bash
   brew install ngrok
   ngrok config add-authtoken YOUR_TOKEN
   ```

### Installation

1. **Clone and Install Dependencies**
   ```bash
   cd /Users/jeelkakadiya/Desktop/voiceagent
   npm install
   ```

2. **Set Up Environment Variables**
   ```bash
   cp .env.example .env
   # Edit .env with your credentials
   ```

3. **Create Database**
   ```bash
   # Create database
   createdb voiceagent
   
   # Run schema
   psql voiceagent < infra/schema.sql
   ```

4. **Verify Services**
   ```bash
   # Test PostgreSQL
   psql voiceagent -c "SELECT NOW();"
   
   # Test Redis
   redis-cli PING
   # Should return: PONG
   ```

### Running the System

**Terminal 1 - Start ngrok:**
```bash
ngrok http 3000
# Note the HTTPS URL (e.g., https://abc123.ngrok.io)
```

**Terminal 2 - Main Agent:**
```bash
npm run start:main
# Running on http://localhost:3000
```

**Terminal 3 - Calendar Agent:**
```bash
npm run start:calendar
# Running on http://localhost:3001
```

**Terminal 4 - Billing Agent:**
```bash
npm run start:billing
# Running on http://localhost:3002
```

Or start all at once:
```bash
npm run start:all
```

### Configure External Services

1. **Twilio Webhook**
   - Go to: Twilio Console → Phone Numbers → Your Number
   - Set "A Call Comes In": `https://YOUR_NGROK.ngrok.io/voice` (POST)

2. **Google OAuth**
   - Go to: Google Cloud Console → APIs & Services → Credentials
   - Add redirect URI: `https://YOUR_NGROK.ngrok.io/auth/google/callback`

## 🔧 Configuration

### Environment Variables

Copy `.env.example` to `.env` and configure:

```env
# Twilio
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_PHONE_NUMBER=+1234567890

# OpenAI
OPENAI_API_KEY=sk-xxxxxxxxxxxxxxx
OPENAI_MODEL=gpt-4-turbo-preview

# Google OAuth
GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxx
GOOGLE_REDIRECT_URI=https://your-ngrok.ngrok.io/auth/google/callback

# Database
DATABASE_URL=postgresql://localhost:5432/voiceagent

# Redis
REDIS_URL=redis://localhost:6379

# Security
JWT_SECRET=your_random_secret_min_32_chars
ENCRYPTION_KEY=your_32_char_key_for_token_encryption

# Ports
MAIN_AGENT_PORT=3000
CALENDAR_AGENT_PORT=3001
BILLING_AGENT_PORT=3002
```

## 🧪 Testing

### Health Checks
```bash
curl http://localhost:3000/health
curl http://localhost:3001/health
curl http://localhost:3002/health
```

### Test Intent Classification
```bash
curl -X POST http://localhost:3000/classify \
  -H "Content-Type: application/json" \
  -d '{
    "transcript": "What meetings do I have today?",
    "session_id": "test_123"
  }'
```

Expected response:
```json
{
  "domain": "calendar",
  "intent": "calendar.get_events",
  "entities": {"date": "today"},
  "confidence": 0.95
}
```

### Test Twilio Webhook (Simulate)
```bash
curl -X POST http://localhost:3000/voice \
  -d "CallSid=CAtest123" \
  -d "From=+15555551234" \
  -d "To=+15555556789"
```

Should return TwiML XML.

### Make a Real Test Call

1. Call your Twilio number from your phone
2. Listen to the greeting
3. Say: "What's on my calendar today?"
4. Check terminal logs for processing flow

## 📚 API Documentation

### Main Agent Endpoints

- `POST /voice` - Twilio webhook for incoming calls (returns TwiML)
- `POST /gather` - Processes caller speech input
- `POST /classify` - Internal intent classification
- `POST /route` - Internal routing to sub-agents
- `POST /confirm` - Handles confirmation responses
- `GET /auth/google/start` - Initiates OAuth flow
- `GET /auth/google/callback` - OAuth callback
- `GET /health` - Health check

### Sub-Agent Endpoints

Both Calendar and Billing agents expose:

- `POST /handle_turn` - Process conversation turn
- `POST /execute_action` - Execute confirmed action
- `GET /health` - Health check

See `/subagents/*/docs/contract.md` for detailed API contracts.

## 🔐 Security Features

- ✅ Twilio webhook signature validation
- ✅ OAuth refresh token encryption at rest
- ✅ HTTPS enforced (production)
- ✅ Rate limiting per endpoint
- ✅ Request validation and sanitization
- ✅ Comprehensive audit logging
- ✅ PII minimization in logs
- ✅ JWT-based session tokens

## 📊 Monitoring & Logging

All logs are structured JSON with these fields:
```json
{
  "timestamp": "2025-11-20T10:30:00Z",
  "level": "info",
  "session_id": "s_abc123",
  "call_sid": "CAxxx",
  "event": "intent_classified",
  "data": {...}
}
```

View logs:
```bash
tail -f logs/main-agent.log
tail -f logs/calendar-agent.log
tail -f logs/billing-agent.log
```

## 🐛 Troubleshooting

| Issue | Solution |
|-------|----------|
| Cannot connect to database | Check PostgreSQL: `brew services list` |
| Redis connection refused | Start Redis: `brew services start redis` |
| Twilio webhook not reached | Verify ngrok URL in Twilio console |
| OAuth error | Check redirect URI matches in Google Console |
| Intent not classified | Check OpenAI API key and quota |
| Session not found | Check Redis: `redis-cli KEYS "session:*"` |

## 📖 Documentation

- [Architecture Overview](docs/architecture.md)
- [Intent Schema](libs/intent/intent-schema.md)
- [Classification Prompts](libs/intent/prompts.md)
- [Calendar Agent Contract](subagents/calendar-agent/docs/contract.md)
- [Billing Agent Contract](subagents/billing-agent/docs/contract.md)
- [Redis Setup](infra/redis.md)
- [Deployment Guide](docs/deployment.md)
- [Testing Guide](docs/testing.md)

## 🎯 Example Conversation Flow

```
Caller: [Calls Twilio number]
System: "Hi, welcome to Acme. How can I help you today?"

Caller: "What meetings do I have today?"
System: [Classifies → calendar.get_events → Routes to Calendar Agent]
System: "You have 3 meetings today: Daily Standup at 9 AM, 
         Team Sync at 2 PM, and Planning at 4 PM."

Caller: "Move the 2 PM to 3 PM"
System: [Classifies → calendar.update_event → Routes to Calendar Agent]
System: "I found 'Team Sync' at 2 PM. Would you like to move it 
         to 3 PM today? Say 'confirm' to proceed or 'cancel' to abort."

Caller: "Confirm"
System: [Executes action via Google Calendar API]
System: "Done! I've moved 'Team Sync' to 3 PM. Anything else?"

Caller: "No, thanks"
System: "Goodbye!"
```

## 🚢 Deployment

See [docs/deployment.md](docs/deployment.md) for production deployment instructions.

**Quick deploy options:**
- Heroku (with Postgres & Redis add-ons)
- Render (with managed databases)
- AWS ECS/Fargate
- Google Cloud Run
- DigitalOcean App Platform

## 🤝 Contributing

This is a private project for internal use.

## 📝 License

Private - Internal Use Only

## 🆘 Support

For issues or questions, contact the development team.

---

Built with ❤️ for reliable, intelligent voice interactions.

