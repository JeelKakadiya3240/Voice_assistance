# Redis Configuration and Usage

## Overview

Redis is used for fast, ephemeral session storage during active calls. All session data has a TTL and expires automatically.

## Installation

### macOS
```bash
brew install redis
brew services start redis
```

### Linux (Ubuntu/Debian)
```bash
sudo apt update
sudo apt install redis-server
sudo systemctl start redis
sudo systemctl enable redis
```

### Docker
```bash
docker run -d -p 6379:6379 --name redis redis:7-alpine
```

## Configuration

Edit `/etc/redis/redis.conf` (Linux) or `/usr/local/etc/redis.conf` (macOS):

```conf
# Bind to localhost only (development)
bind 127.0.0.1

# Set password (production)
requirepass your_secure_password

# Memory management
maxmemory 256mb
maxmemory-policy allkeys-lru

# Persistence (optional for sessions)
save ""
appendonly no
```

## Data Structures Used

### Session Keys
```
session:{session_id} → JSON object
TTL: 3600 seconds (1 hour)
```

**Example:**
```json
{
  "session_id": "s_abc123def",
  "call_sid": "CAxxxxxxxxxxx",
  "caller": "+17778889999",
  "user_id": 42,
  "state": "awaiting_confirmation",
  "last_transcript": "Move my 2 PM meeting to 3 PM",
  "intent": {
    "domain": "calendar",
    "name": "calendar.update_event",
    "confidence": 0.92
  },
  "entities": {
    "event_ref": "2 PM meeting",
    "new_time": "15:00"
  },
  "pending_action": {
    "action_id": "a_123",
    "sub_agent": "calendar-agent",
    "type": "update_event",
    "payload": {
      "event_id": "evt_abc",
      "new_start": "2025-11-20T15:00:00-07:00"
    }
  },
  "history": [
    {"turn": 1, "speaker": "user", "text": "What's on my calendar?", "timestamp": 1700000000},
    {"turn": 2, "speaker": "agent", "text": "You have 3 meetings...", "timestamp": 1700000005}
  ],
  "created_at": 1700000000,
  "last_activity": 1700000120
}
```

### OAuth State Keys
```
oauth_state:{state_string} → phone_number
TTL: 300 seconds (5 minutes)
```

### Rate Limiting Keys
```
rate_limit:{phone_number}:{endpoint} → count
TTL: 60 seconds
```

### Call-to-User Mapping
```
call_sid:{call_sid} → session_id
TTL: 3600 seconds
```

## Redis CLI Commands

### Monitor Sessions
```bash
# List all session keys
redis-cli KEYS "session:*"

# Get session data
redis-cli GET "session:s_abc123"

# Get TTL
redis-cli TTL "session:s_abc123"

# Delete session
redis-cli DEL "session:s_abc123"

# Monitor all commands in real-time
redis-cli MONITOR
```

### Clear All Sessions
```bash
redis-cli FLUSHDB
```

### Check Memory Usage
```bash
redis-cli INFO memory
```

## Session Management Rules

1. **Create on Call Start** (`POST /voice`)
   - Generate unique session_id
   - Store with TTL = 3600s
   - Map call_sid → session_id

2. **Update on Each Turn** (`POST /gather`)
   - Refresh TTL on every interaction
   - Append to history (keep last 8 turns)
   - Update state machine

3. **Expire on Call End**
   - Twilio status callback triggers cleanup
   - Backup important data to Postgres audit_log
   - Let TTL expire naturally

4. **Handle Redis Failures**
   - Fall back to Postgres call_sessions table
   - Warn caller if session lost
   - Always log to audit_log

## Performance Tuning

### Connection Pooling
Use `ioredis` or native `redis` client with connection pooling:
```javascript
const redis = require('redis');
const client = redis.createClient({
  url: process.env.REDIS_URL,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 50, 500)
  }
});
```

### Pipeline Commands
Batch multiple operations:
```javascript
const pipeline = redis.pipeline();
pipeline.set('session:abc', sessionData);
pipeline.expire('session:abc', 3600);
await pipeline.exec();
```

## Monitoring

### Metrics to Track
- Active session count
- Memory usage
- Hit/miss ratio
- Command latency

### Health Check
```bash
redis-cli PING
# Should return: PONG
```

## Backup & Persistence

For development, persistence is disabled. For production:

```conf
# Enable AOF (Append Only File)
appendonly yes
appendfsync everysec
```

## Security

### Production Checklist
- [ ] Set `requirepass` in redis.conf
- [ ] Bind to private network only
- [ ] Use TLS for connections
- [ ] Disable dangerous commands (FLUSHALL, CONFIG)
- [ ] Enable firewall rules (port 6379)

## Troubleshooting

### Connection Refused
```bash
# Check if Redis is running
redis-cli ping

# Start Redis
brew services start redis  # macOS
sudo systemctl start redis  # Linux
```

### Out of Memory
```bash
# Check memory usage
redis-cli INFO memory

# Clear old keys
redis-cli --scan --pattern "session:*" | xargs redis-cli DEL
```

### Slow Queries
```bash
# Check slow log
redis-cli SLOWLOG GET 10
```

