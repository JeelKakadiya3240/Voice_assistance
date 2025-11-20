-- Voice Orchestrator Database Schema
-- PostgreSQL 13+

-- Create database (run separately if needed)
-- CREATE DATABASE voiceagent;

-- Users table - stores caller information and OAuth tokens
CREATE TABLE IF NOT EXISTS users (
    user_id SERIAL PRIMARY KEY,
    phone_number VARCHAR(20) UNIQUE NOT NULL,
    email VARCHAR(255),
    google_refresh_token TEXT, -- encrypted
    google_access_token_expiry TIMESTAMP,
    preferred_timezone VARCHAR(50) DEFAULT 'America/Los_Angeles',
    account_number VARCHAR(50), -- for billing agent
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_call_at TIMESTAMP,
    
    -- Indexes
    CONSTRAINT phone_number_format CHECK (phone_number ~ '^\+[1-9]\d{1,14}$')
);

CREATE INDEX idx_users_phone ON users(phone_number);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_active ON users(is_active);

-- Audit log - tracks all system events and actions
CREATE TABLE IF NOT EXISTS audit_log (
    log_id SERIAL PRIMARY KEY,
    session_id VARCHAR(100),
    call_sid VARCHAR(100),
    user_id INTEGER REFERENCES users(user_id),
    event_type VARCHAR(50) NOT NULL,
    domain VARCHAR(20), -- calendar, billing, auth, etc.
    intent VARCHAR(50),
    payload JSONB,
    success BOOLEAN,
    error_message TEXT,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_session ON audit_log(session_id);
CREATE INDEX IF NOT EXISTS idx_audit_call ON audit_log(call_sid);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_event ON audit_log(event_type);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp);

-- OAuth states - temporary storage for OAuth flow (can also use Redis)
CREATE TABLE IF NOT EXISTS oauth_states (
    state VARCHAR(100) PRIMARY KEY,
    phone_number VARCHAR(20) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_oauth_phone ON oauth_states(phone_number);
CREATE INDEX IF NOT EXISTS idx_oauth_expires ON oauth_states(expires_at);

-- Call sessions - persistent backup for Redis sessions
CREATE TABLE IF NOT EXISTS call_sessions (
    session_id VARCHAR(100) PRIMARY KEY,
    call_sid VARCHAR(100) UNIQUE NOT NULL,
    user_id INTEGER REFERENCES users(user_id),
    caller VARCHAR(20) NOT NULL,
    state VARCHAR(50) DEFAULT 'idle',
    last_intent VARCHAR(50),
    conversation_history JSONB DEFAULT '[]',
    pending_action JSONB,
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_activity_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sessions_call ON call_sessions(call_sid);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON call_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_state ON call_sessions(state);
CREATE INDEX IF NOT EXISTS idx_sessions_activity ON call_sessions(last_activity_at);

-- Billing mock data - for testing billing agent
CREATE TABLE IF NOT EXISTS billing_accounts (
    account_id SERIAL PRIMARY KEY,
    account_number VARCHAR(50) UNIQUE NOT NULL,
    user_id INTEGER REFERENCES users(user_id),
    current_balance DECIMAL(10, 2) DEFAULT 0.00,
    currency VARCHAR(3) DEFAULT 'USD',
    next_due_date DATE,
    next_due_amount DECIMAL(10, 2),
    status VARCHAR(20) DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS billing_payments (
    payment_id SERIAL PRIMARY KEY,
    account_id INTEGER REFERENCES billing_accounts(account_id),
    amount DECIMAL(10, 2) NOT NULL,
    payment_date DATE NOT NULL,
    payment_method VARCHAR(50),
    status VARCHAR(20) DEFAULT 'completed',
    transaction_id VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_payments_account ON billing_payments(account_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON billing_payments(payment_date);

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Clean up expired OAuth states (run periodically)
CREATE OR REPLACE FUNCTION cleanup_expired_oauth_states()
RETURNS void AS $$
BEGIN
    DELETE FROM oauth_states WHERE expires_at < CURRENT_TIMESTAMP;
END;
$$ LANGUAGE plpgsql;

-- Sample data for development (optional)
-- INSERT INTO users (phone_number, email, preferred_timezone, account_number) 
-- VALUES ('+15555551234', 'test@example.com', 'America/Los_Angeles', 'ACC-1234');

-- INSERT INTO billing_accounts (account_number, user_id, current_balance, next_due_date, next_due_amount)
-- VALUES ('ACC-1234', 1, 127.50, CURRENT_DATE + INTERVAL '12 days', 50.00);

-- Comments for documentation
COMMENT ON TABLE users IS 'Stores user information and Google OAuth tokens';
COMMENT ON TABLE audit_log IS 'Tracks all system events and actions for debugging and compliance';
COMMENT ON TABLE oauth_states IS 'Temporary storage for OAuth state validation';
COMMENT ON TABLE call_sessions IS 'Persistent backup for Redis-based call sessions';
COMMENT ON TABLE billing_accounts IS 'Mock billing account data for testing';
COMMENT ON COLUMN users.google_refresh_token IS 'Encrypted OAuth refresh token for Google Calendar access';

