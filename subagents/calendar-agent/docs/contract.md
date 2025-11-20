# Calendar Agent API Contract

The Calendar Agent handles all calendar operations including querying, creating, updating, and deleting events via Google Calendar API.

**Base URL**: `http://localhost:3001` (development)

---

## Endpoints

### POST /handle_turn

Processes a conversation turn and determines the appropriate response.

#### Request

```json
{
  "session_id": "s_abc123def456",
  "call_sid": "CAxxxxxxxxxxxxxxxxxxx",
  "caller": "+17778889999",
  "transcript": "Move my 2 PM meeting to 3 PM today",
  "intent": {
    "name": "calendar.update_event",
    "confidence": 0.92
  },
  "entities": {
    "event_ref": "2 PM meeting",
    "new_time": "15:00",
    "date": "today"
  },
  "context": {
    "user_id": 42,
    "timezone": "America/Los_Angeles",
    "previous_turns": [
      {
        "speaker": "user",
        "text": "What's on my calendar?",
        "timestamp": "2025-11-20T10:00:00Z"
      }
    ]
  }
}
```

#### Response - Confirmation Required

```json
{
  "reply_text": "I found 'Team Sync' at 2 PM. Would you like to move it to 3 PM today? Say 'confirm' to proceed or 'cancel' to abort.",
  "requires_confirmation": true,
  "action": null,
  "candidates": [
    {
      "id": "evt_abc123",
      "summary": "Team Sync",
      "start": "2025-11-20T14:00:00-07:00",
      "end": "2025-11-20T15:00:00-07:00",
      "attendees": [
        {"email": "alex@example.com", "displayName": "Alex"}
      ]
    }
  ],
  "metadata": {
    "matched_confidence": 0.85,
    "search_strategy": "fuzzy_match"
  }
}
```

#### Response - Multiple Candidates

```json
{
  "reply_text": "I found 2 meetings at 2 PM. Say 1 for 'Team Sync' or 2 for 'Client Call'.",
  "requires_confirmation": false,
  "requires_selection": true,
  "action": null,
  "candidates": [
    {
      "id": "evt_abc",
      "summary": "Team Sync",
      "start": "2025-11-20T14:00:00-07:00",
      "end": "2025-11-20T15:00:00-07:00"
    },
    {
      "id": "evt_def",
      "summary": "Client Call",
      "start": "2025-11-20T14:00:00-07:00",
      "end": "2025-11-20T15:30:00-07:00"
    }
  ],
  "metadata": {
    "selection_type": "ordinal",
    "max_candidates": 3
  }
}
```

#### Response - Direct Answer (No Confirmation)

```json
{
  "reply_text": "You have 3 meetings today: 'Daily Standup' at 9 AM, 'Team Sync' at 2 PM, and 'Planning' at 4 PM.",
  "requires_confirmation": false,
  "action": null,
  "candidates": [
    {"id": "evt_1", "summary": "Daily Standup", "start": "2025-11-20T09:00:00-07:00"},
    {"id": "evt_2", "summary": "Team Sync", "start": "2025-11-20T14:00:00-07:00"},
    {"id": "evt_3", "summary": "Planning", "start": "2025-11-20T16:00:00-07:00"}
  ],
  "metadata": {
    "total_events": 3,
    "date_range": "2025-11-20"
  }
}
```

#### Response - Error

```json
{
  "error": true,
  "error_code": "AUTH_EXPIRED",
  "reply_text": "I can't access your calendar right now. You may need to reconnect your Google account.",
  "requires_reauth": true,
  "metadata": {
    "error_detail": "Token expired at 2025-11-19T12:00:00Z"
  }
}
```

---

### POST /execute_action

Executes a confirmed action after user approval.

#### Request

```json
{
  "session_id": "s_abc123def456",
  "action": {
    "type": "update_event",
    "event_id": "evt_abc123",
    "payload": {
      "start": "2025-11-20T15:00:00-07:00",
      "end": "2025-11-20T16:00:00-07:00"
    }
  },
  "context": {
    "user_id": 42,
    "timezone": "America/Los_Angeles"
  }
}
```

#### Response - Success

```json
{
  "success": true,
  "reply_text": "Done! I've moved 'Team Sync' to 3 PM.",
  "event": {
    "id": "evt_abc123",
    "summary": "Team Sync",
    "start": "2025-11-20T15:00:00-07:00",
    "end": "2025-11-20T16:00:00-07:00",
    "htmlLink": "https://calendar.google.com/event?eid=xxx"
  },
  "metadata": {
    "updated_fields": ["start", "end"]
  }
}
```

#### Response - Failure

```json
{
  "success": false,
  "error_code": "API_ERROR",
  "reply_text": "Sorry, I couldn't update that meeting. Google Calendar returned an error. Please try again.",
  "metadata": {
    "api_error": "Resource has been modified",
    "retry_recommended": true
  }
}
```

---

### GET /health

Health check endpoint.

#### Response

```json
{
  "status": "healthy",
  "service": "calendar-agent",
  "version": "1.0.0",
  "uptime": 3600,
  "google_calendar_api": "connected"
}
```

---

## Intent Handlers

### calendar.get_events

**Purpose**: Retrieve events from calendar

**Input Entities**:
- `date` (optional): "today", "tomorrow", or YYYY-MM-DD
- `date_range` (optional): {start, end}
- `person` (optional): Filter by attendee name

**Response**: List of events with details

**Confirmation**: Not required

---

### calendar.create_event

**Purpose**: Create a new event

**Input Entities**:
- `title` (required)
- `date` (required)
- `start_time` (required)
- `duration` (optional, default: 60 minutes)
- `attendees` (optional)

**Response**: Confirmation prompt with event details

**Confirmation**: Required before creating

---

### calendar.update_event

**Purpose**: Modify existing event

**Input Entities**:
- `event_ref` (required): Reference to event
- `new_time` (optional)
- `new_date` (optional)
- `new_title` (optional)

**Processing**:
1. Search for matching events
2. If 1 match: return confirmation prompt
3. If multiple: return selection prompt (max 3)
4. If 0 matches: return "not found" message

**Confirmation**: Required before updating

---

### calendar.delete_event

**Purpose**: Delete an event

**Input Entities**:
- `event_ref` (required)
- `date` (optional): Context for finding event

**Processing**: Same as update_event

**Confirmation**: Required before deleting

---

## Error Codes

| Code | Meaning | Action |
|------|---------|--------|
| `AUTH_EXPIRED` | OAuth token expired | Trigger reauth flow |
| `AUTH_MISSING` | User not linked | Send OAuth link via SMS |
| `API_ERROR` | Google Calendar API failure | Retry or inform user |
| `INVALID_INPUT` | Missing required entities | Ask for clarification |
| `NOT_FOUND` | Event not found | Inform user |
| `RATE_LIMIT` | Too many API requests | Ask user to retry later |
| `CONFLICT` | Event has been modified | Refresh and retry |
| `PERMISSION_DENIED` | Insufficient permissions | Check OAuth scopes |

---

## Event Search Algorithm

When searching for events by reference (e.g., "2 PM meeting"):

1. **Exact time match**: Find events starting at specified time
2. **Title fuzzy match**: Use Levenshtein distance or contains
3. **Attendee match**: Check if person name in attendees
4. **Recent context**: Prioritize events mentioned in conversation history

**Scoring**:
- Exact time + exact title: 1.0
- Exact time + partial title: 0.8
- Exact time only: 0.6
- Fuzzy title match: 0.5

Return candidates with score >= 0.5, max 3 results.

---

## Google Calendar API Integration

### Required Scopes
```
https://www.googleapis.com/auth/calendar.events
```

### API Calls Used
- `calendar.events.list` - Get events
- `calendar.events.get` - Get single event
- `calendar.events.insert` - Create event
- `calendar.events.patch` - Update event
- `calendar.events.delete` - Delete event

### Rate Limits
- 1,000 queries per 100 seconds per user
- Implement exponential backoff on 429 errors

---

## Testing

### Example cURL Commands

**Get events:**
```bash
curl -X POST http://localhost:3001/handle_turn \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_123",
    "caller": "+15555551234",
    "transcript": "What meetings do I have today?",
    "intent": {"name": "calendar.get_events", "confidence": 0.95},
    "entities": {"date": "today"},
    "context": {"user_id": 1, "timezone": "America/Los_Angeles"}
  }'
```

**Update event:**
```bash
curl -X POST http://localhost:3001/handle_turn \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_123",
    "caller": "+15555551234",
    "transcript": "Move my 2 PM to 3 PM",
    "intent": {"name": "calendar.update_event", "confidence": 0.88},
    "entities": {"event_ref": "2 PM meeting", "new_time": "15:00"},
    "context": {"user_id": 1, "timezone": "America/Los_Angeles"}
  }'
```

**Execute action:**
```bash
curl -X POST http://localhost:3001/execute_action \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_123",
    "action": {
      "type": "update_event",
      "event_id": "evt_abc123",
      "payload": {"start": "2025-11-20T15:00:00-07:00"}
    },
    "context": {"user_id": 1}
  }'
```

---

## Notes

- All times are in ISO 8601 format with timezone
- Default timezone from user profile or "America/Los_Angeles"
- Event IDs are Google Calendar event IDs
- Maximum 3 candidates returned for selection
- History kept for context-aware matching

