# Voice Orchestrator Architecture

## System Overview

The Voice Orchestrator is a multi-agent voice AI system that intelligently routes phone calls to specialized sub-agents for handling calendar and billing operations.

```
┌──────────┐                                    ┌────────────────┐
│  Caller  │◄───────────────────────────────────┤    Twilio      │
└────┬─────┘                                    └───────┬────────┘
     │                                                  │
     │                                                  │ Voice API
     │                                                  ▼
     │                                          ┌───────────────┐
     │                                          │  Main Agent   │
     │                                          │ (Orchestrator)│
     │                                          └───────┬───────┘
     │                                                  │
     │                                          ┌───────▼───────┐
     │                                          │   Intent      │
     │                                          │ Classifier    │
     │                                          │  (OpenAI)     │
     │                                          └───────┬───────┘
     │                                                  │
     │                                    ┌─────────────┴─────────────┐
     │                                    │                           │
     │                              ┌─────▼─────┐              ┌─────▼─────┐
     │                              │ Calendar  │              │  Billing  │
     │                              │   Agent   │              │   Agent   │
     │                              └─────┬─────┘              └─────┬─────┘
     │                                    │                           │
     │                              ┌─────▼─────┐              ┌─────▼─────┐
     │                              │  Google   │              │  Billing  │
     │                              │ Calendar  │              │    DB     │
     │                              │    API    │              │  (Mock)   │
     │                              └───────────┘              └───────────┘
     │
     │                              ┌─────────────────────────────────────┐
     └──────────────────────────────┤      Session & Data Layer          │
                                    │  ┌─────────┐      ┌──────────┐    │
                                    │  │  Redis  │      │Postgres  │    │
                                    │  │(Session)│      │(Users,   │    │
                                    │  │         │      │ Audit)   │    │
                                    │  └─────────┘      └──────────┘    │
                                    └─────────────────────────────────────┘
```

## Components

### 1. Main Agent (Orchestrator)
**Port**: 3000  
**Responsibility**: Central coordinator for all voice interactions

#### Key Functions:
- Receive incoming calls from Twilio
- Manage conversation flow and state
- Route requests to appropriate sub-agents
- Handle confirmations and multi-turn conversations
- Manage OAuth flow for Google Calendar

#### Endpoints:
- `POST /voice` - Twilio incoming call webhook
- `POST /gather` - Process speech input
- `GET /auth/google/start` - Initiate OAuth
- `GET /auth/google/callback` - Complete OAuth
- `GET /health` - Health check

#### Key Files:
- `main-agent/server.js` - Express server
- `main-agent/routes/voice.js` - Voice handling logic
- `main-agent/routes/auth.js` - OAuth endpoints
- `main-agent/middleware/twilio-validator.js` - Webhook validation

### 2. Intent Classifier
**Technology**: OpenAI GPT-4  
**Responsibility**: Natural language understanding

#### Process:
1. Receive user transcript
2. Analyze with GPT-4 using strict JSON prompt
3. Return structured classification:
   - `domain`: calendar, billing, smalltalk, other
   - `intent`: Specific action (e.g., calendar.update_event)
   - `entities`: Extracted parameters (date, time, amount, etc.)
   - `confidence`: 0.0 to 1.0

#### Confidence Thresholds:
- **>= 0.75**: Route to sub-agent
- **0.40 - 0.74**: Ask for clarification
- **< 0.40**: Fallback response

#### Key Files:
- `libs/intent/classifier.js` - Classification logic
- `libs/intent/prompts.md` - System prompts
- `libs/intent/intent-schema.md` - Intent definitions

### 3. Calendar Agent
**Port**: 3001  
**Responsibility**: Google Calendar operations

#### Intents Handled:
- `calendar.get_events` - Retrieve events
- `calendar.create_event` - Create new event
- `calendar.update_event` - Modify existing event
- `calendar.delete_event` - Remove event

#### Process Flow:
1. Receive request from Main Agent
2. Authenticate with Google Calendar API (OAuth)
3. Search/modify events as requested
4. Return confirmation prompt or direct answer
5. Execute action after user confirms

#### Key Features:
- Fuzzy event matching ("2 PM meeting")
- Multiple candidate selection
- Time zone handling
- Attendee management

#### Key Files:
- `subagents/calendar-agent/server.js` - Express server
- `subagents/calendar-agent/lib/google-calendar.js` - Google Calendar logic

### 4. Billing Agent
**Port**: 3002  
**Responsibility**: Account and payment operations

#### Intents Handled:
- `billing.check_balance` - Current balance
- `billing.payment_history` - Past payments
- `billing.make_payment` - Process payment

#### Process Flow:
1. Receive request from Main Agent
2. Query billing database (Postgres)
3. Format response for speech
4. Handle payment confirmations
5. Update account balance

#### Key Features:
- Balance calculation
- Payment history filtering (by month/year)
- Overpayment detection
- Transaction tracking

#### Key Files:
- `subagents/billing-agent/server.js` - Express server
- `subagents/billing-agent/lib/billing-api.js` - Billing logic

### 5. Session Management
**Technology**: Redis (primary), Postgres (backup)  
**Responsibility**: Track conversation state

#### Session Structure:
```javascript
{
  session_id: "s_uuid",
  call_sid: "CAxxx",
  caller: "+1234567890",
  user_id: 42,
  state: "idle" | "awaiting_confirmation" | "awaiting_selection",
  intent: { name, domain },
  entities: { date, time, amount, etc. },
  pending_action: { action_type, candidates, ... },
  history: [ { turn, speaker, text, timestamp }, ... ],
  created_at: timestamp,
  last_activity: timestamp
}
```

#### Key Features:
- Auto-expiring sessions (1 hour TTL)
- Conversation history (last 8 turns)
- Pending action storage
- Redis with Postgres fallback

#### Key Files:
- `libs/session/redis-client.js` - Redis operations
- `libs/session/session-manager.js` - Session logic

### 6. Google OAuth Handler
**Responsibility**: Secure Google Calendar access

#### OAuth Flow:
1. User needs calendar access
2. Main Agent sends SMS with OAuth link
3. User clicks link → redirected to Google
4. User grants permissions
5. System receives authorization code
6. Exchange code for tokens
7. Encrypt and store refresh token
8. Use access token for API calls

#### Token Management:
- Refresh tokens encrypted at rest (AES-256-GCM)
- Access tokens refreshed automatically
- Expired token detection
- Reauth prompting

#### Key Files:
- `libs/auth/google-oauth.js` - OAuth logic
- `libs/auth/encryption.js` - Token encryption

### 7. Database Layer
**Technology**: PostgreSQL  
**Responsibility**: Persistent data storage

#### Tables:
- **users**: Phone numbers, OAuth tokens, preferences
- **audit_log**: All system events for debugging
- **oauth_states**: Temporary OAuth state validation
- **call_sessions**: Session backup (Redis fallback)
- **billing_accounts**: Mock billing data
- **billing_payments**: Payment records

#### Key Files:
- `infra/schema.sql` - Database schema
- `libs/database/postgres-client.js` - DB operations

## Data Flow Examples

### Example 1: Check Calendar

```
1. Caller → Twilio → Main Agent
   "What's on my calendar today?"

2. Main Agent → Intent Classifier
   Transcript: "What's on my calendar today?"
   
3. Intent Classifier → Main Agent
   {
     domain: "calendar",
     intent: "calendar.get_events",
     entities: { date: "today" },
     confidence: 0.95
   }

4. Main Agent → Calendar Agent
   POST /handle_turn
   { intent, entities, context: { user_id, timezone } }

5. Calendar Agent → Google Calendar API
   events.list(timeMin: today_start, timeMax: today_end)

6. Google Calendar API → Calendar Agent
   [ { summary: "Team Sync", start: "14:00", ... } ]

7. Calendar Agent → Main Agent
   {
     reply_text: "You have 3 meetings: Daily Standup at 9 AM, Team Sync at 2 PM, Planning at 4 PM.",
     requires_confirmation: false
   }

8. Main Agent → Twilio → Caller
   TwiML: <Say>You have 3 meetings...</Say>
```

### Example 2: Move Meeting (With Confirmation)

```
1. Caller: "Move my 2 PM to 3 PM"

2. Intent Classification:
   {
     domain: "calendar",
     intent: "calendar.update_event",
     entities: { event_ref: "2 PM", new_time: "15:00" }
   }

3. Calendar Agent:
   - Search events at 2 PM
   - Find "Team Sync"
   - Return confirmation prompt

4. Main Agent → Caller:
   "I found 'Team Sync' at 2 PM. Move it to 3 PM? Say 'confirm'."
   
5. Session State:
   state = "awaiting_confirmation"
   pending_action = { type: "update_event", event_id: "evt_123", new_start: "15:00" }

6. Caller: "Confirm"

7. Main Agent:
   - Detect confirmation
   - Retrieve pending_action
   - Call Calendar Agent /execute_action

8. Calendar Agent:
   - Call Google Calendar API events.patch()
   - Update event time

9. Main Agent → Caller:
   "Done! I've moved 'Team Sync' to 3 PM."

10. Session State:
    state = "idle"
    pending_action = null
```

## Security Architecture

### 1. Authentication
- Phone number as primary identifier
- Google OAuth for calendar access
- Twilio webhook signature validation

### 2. Authorization
- User-scoped data access
- OAuth token per user
- Session-based state management

### 3. Encryption
- Refresh tokens encrypted (AES-256-GCM)
- TLS for all network communication
- Secure environment variable management

### 4. Privacy
- Minimal PII in logs
- Transcript sanitization
- Audit logging for compliance

## Scaling Considerations

### Horizontal Scaling
- Stateless main agent (multiple instances)
- Sub-agents can scale independently
- Load balancer for traffic distribution

### Database Scaling
- Connection pooling (20 connections per instance)
- Read replicas for audit queries
- Partitioning for large tables

### Redis Scaling
- Redis Cluster for high availability
- Session affinity for load balancers
- Backup to Postgres for resilience

### Performance Optimizations
- Intent classification caching
- Google Calendar API batching
- Database query optimization
- Async/non-blocking operations

## Monitoring & Observability

### Metrics to Track
- Call volume per hour
- Intent classification accuracy
- Sub-agent response times
- Google Calendar API latency
- Error rates by component
- Session duration
- Confirmation rates

### Logging Strategy
- Structured JSON logs
- Session ID tracking
- Request/response logging
- Error stack traces
- Audit trail for actions

### Health Checks
- `/health` endpoints on all services
- Database connection status
- Redis connection status
- External API availability

## Failure Modes & Recovery

### Main Agent Failure
- Load balancer routes to healthy instance
- Active calls may drop
- Redis sessions persist

### Sub-Agent Failure
- Main agent returns error message
- Graceful degradation
- Retry logic

### Database Failure
- Connection pool retries
- Fallback to cached data
- Alert operations team

### Redis Failure
- Fall back to Postgres sessions
- Performance degradation
- Alert operations team

### Google API Failure
- Detect token expiration
- Prompt user to reauth
- Graceful error messages

## Future Enhancements

1. **Additional Sub-Agents**
   - Support agent
   - Scheduling agent
   - Notification agent

2. **Enhanced NLU**
   - Fine-tuned models
   - Multi-language support
   - Sentiment analysis

3. **Advanced Features**
   - Voice biometrics
   - Proactive notifications
   - Multi-party conferencing

4. **Analytics Dashboard**
   - Real-time metrics
   - User behavior analysis
   - System performance monitoring

---

**Architecture Version**: 1.0  
**Last Updated**: November 2025

