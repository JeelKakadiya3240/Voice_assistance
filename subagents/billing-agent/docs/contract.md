# Billing Agent API Contract

The Billing Agent handles all billing operations including balance checks, payment history, and payment processing (mock implementation).

**Base URL**: `http://localhost:3002` (development)

---

## Endpoints

### POST /handle_turn

Processes a conversation turn and determines the appropriate response.

#### Request

```json
{
  "session_id": "s_xyz789abc",
  "call_sid": "CAxxxxxxxxxxxxxxxxxxx",
  "caller": "+17778889999",
  "transcript": "What's my account balance?",
  "intent": {
    "name": "billing.check_balance",
    "confidence": 0.96
  },
  "entities": {},
  "context": {
    "user_id": 42,
    "account_number": "ACC-9876",
    "previous_turns": []
  }
}
```

#### Response - Check Balance

```json
{
  "reply_text": "Your current account balance is $127.50. Your next payment of $50 is due on December 1st.",
  "requires_confirmation": false,
  "action": null,
  "data": {
    "balance": 127.50,
    "currency": "USD",
    "next_due_date": "2025-12-01",
    "next_due_amount": 50.00,
    "status": "active"
  }
}
```

#### Response - Payment History

```json
{
  "reply_text": "In October, you made 2 payments: $50 on October 5th and $100 on October 20th.",
  "requires_confirmation": false,
  "action": null,
  "data": {
    "payments": [
      {
        "payment_id": 123,
        "date": "2025-10-05",
        "amount": 50.00,
        "method": "credit_card",
        "status": "completed"
      },
      {
        "payment_id": 124,
        "date": "2025-10-20",
        "amount": 100.00,
        "method": "credit_card",
        "status": "completed"
      }
    ],
    "total": 150.00,
    "currency": "USD"
  }
}
```

#### Response - Make Payment (Confirmation Required)

```json
{
  "reply_text": "You want to make a payment of $150. Your current balance is $127.50. Say 'confirm' to proceed or 'cancel' to abort.",
  "requires_confirmation": true,
  "action": null,
  "data": {
    "payment_amount": 150.00,
    "current_balance": 127.50,
    "new_balance": -22.50,
    "overpayment": true
  }
}
```

#### Response - Error

```json
{
  "error": true,
  "error_code": "ACCOUNT_NOT_FOUND",
  "reply_text": "I couldn't find an account associated with your phone number. Please contact support.",
  "metadata": {
    "error_detail": "No account linked to +17778889999"
  }
}
```

---

### POST /execute_action

Executes a confirmed payment action.

#### Request

```json
{
  "session_id": "s_xyz789abc",
  "action": {
    "type": "make_payment",
    "payload": {
      "account_number": "ACC-9876",
      "amount": 150.00,
      "payment_method": "default"
    }
  },
  "context": {
    "user_id": 42,
    "account_number": "ACC-9876"
  }
}
```

#### Response - Success

```json
{
  "success": true,
  "reply_text": "Payment of $150 has been processed. Your new balance is $22.50 credit. Confirmation number is TXN-98765.",
  "data": {
    "transaction_id": "TXN-98765",
    "payment_id": 125,
    "amount": 150.00,
    "new_balance": -22.50,
    "payment_date": "2025-11-20",
    "status": "completed"
  }
}
```

#### Response - Failure

```json
{
  "success": false,
  "error_code": "PAYMENT_DECLINED",
  "reply_text": "Sorry, the payment was declined. Please check your payment method and try again.",
  "metadata": {
    "decline_reason": "Insufficient funds",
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
  "service": "billing-agent",
  "version": "1.0.0",
  "uptime": 3600,
  "billing_api": "connected"
}
```

---

## Intent Handlers

### billing.check_balance

**Purpose**: Check current account balance

**Input Entities**:
- `account_number` (optional): Specific account (defaults to user's primary)

**Response**: Current balance, next due date, next due amount

**Confirmation**: Not required

---

### billing.payment_history

**Purpose**: Retrieve payment history

**Input Entities**:
- `month` (optional): Month number (1-12)
- `year` (optional): Year (YYYY)
- `date_range` (optional): {start, end}

**Processing**:
- Default: Last 3 months if no filters
- Month only: Use current year
- Year only: Entire year

**Response**: List of payments with dates and amounts

**Confirmation**: Not required

---

### billing.make_payment

**Purpose**: Process a payment

**Input Entities**:
- `amount` (required): Payment amount
- `account_number` (optional): Account to pay

**Processing**:
1. Validate amount > 0
2. Check current balance
3. Warn if overpayment
4. Require confirmation
5. Process payment

**Response**: Confirmation prompt with details

**Confirmation**: Required before processing

---

## Error Codes

| Code | Meaning | Action |
|------|---------|--------|
| `ACCOUNT_NOT_FOUND` | No account for user | Contact support |
| `INVALID_AMOUNT` | Amount <= 0 or too large | Ask for valid amount |
| `PAYMENT_DECLINED` | Payment failed | Check payment method |
| `API_ERROR` | Billing API failure | Retry or inform user |
| `INSUFFICIENT_BALANCE` | (if applicable) | Inform user |
| `RATE_LIMIT` | Too many requests | Ask user to retry later |

---

## Mock Data Structure

### Billing Account
```json
{
  "account_id": 1,
  "account_number": "ACC-9876",
  "user_id": 42,
  "current_balance": 127.50,
  "currency": "USD",
  "next_due_date": "2025-12-01",
  "next_due_amount": 50.00,
  "status": "active",
  "payment_method": {
    "type": "credit_card",
    "last_4": "1234",
    "expiry": "12/2026"
  }
}
```

### Payment Record
```json
{
  "payment_id": 123,
  "account_id": 1,
  "amount": 50.00,
  "payment_date": "2025-10-05",
  "payment_method": "credit_card",
  "status": "completed",
  "transaction_id": "TXN-12345",
  "created_at": "2025-10-05T14:30:00Z"
}
```

---

## Business Rules

### Balance Display
- Positive balance = amount owed
- Negative balance = credit
- Zero balance = "Your account is paid in full"

### Payment Processing
- Minimum payment: $1.00
- Maximum payment: $10,000.00
- Overpayment allowed (creates credit)
- Same-day processing

### Payment History
- Default: Last 3 months
- Maximum: 24 months (2 years)
- Sorted by date (descending)
- Include pending payments

---

## Testing

### Example cURL Commands

**Check balance:**
```bash
curl -X POST http://localhost:3002/handle_turn \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_456",
    "caller": "+15555551234",
    "transcript": "What is my balance?",
    "intent": {"name": "billing.check_balance", "confidence": 0.96},
    "entities": {},
    "context": {"user_id": 1, "account_number": "ACC-1234"}
  }'
```

**Payment history:**
```bash
curl -X POST http://localhost:3002/handle_turn \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_456",
    "caller": "+15555551234",
    "transcript": "Show me payments from October",
    "intent": {"name": "billing.payment_history", "confidence": 0.89},
    "entities": {"month": "10"},
    "context": {"user_id": 1, "account_number": "ACC-1234"}
  }'
```

**Make payment:**
```bash
curl -X POST http://localhost:3002/handle_turn \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_456",
    "caller": "+15555551234",
    "transcript": "Pay $50",
    "intent": {"name": "billing.make_payment", "confidence": 0.91},
    "entities": {"amount": 50},
    "context": {"user_id": 1, "account_number": "ACC-1234"}
  }'
```

**Execute payment:**
```bash
curl -X POST http://localhost:3002/execute_action \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test_456",
    "action": {
      "type": "make_payment",
      "payload": {"account_number": "ACC-1234", "amount": 50.00}
    },
    "context": {"user_id": 1, "account_number": "ACC-1234"}
  }'
```

---

## Mock API Behavior

### Development Mode
- All payments succeed
- Instant balance updates
- Predictable transaction IDs

### Testing Mode
- Simulate failures (amounts ending in .99)
- Simulate delays (amounts ending in .88)
- Simulate rate limits (> 10 requests/minute)

---

## Future Enhancements

- Real payment gateway integration (Stripe, PayPal)
- Multiple payment methods
- Scheduled payments
- Payment plans
- Invoice generation
- Email receipts
- SMS confirmations

---

## Notes

- This is a mock implementation for MVP
- Production requires PCI compliance
- Store minimal payment data
- Always log transactions to audit_log
- Currency is USD only for MVP

