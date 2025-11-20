# Deployment Guide

This guide covers deploying the Voice Orchestrator system to production.

## Pre-Deployment Checklist

- [ ] All environment variables configured
- [ ] Database migrations run
- [ ] Redis instance provisioned
- [ ] Twilio phone number configured
- [ ] Google OAuth credentials set up
- [ ] Domain/SSL certificates configured
- [ ] Monitoring/logging configured

## Environment Setup

### Production Environment Variables

```env
NODE_ENV=production
LOG_LEVEL=info

# Twilio (Production)
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=...
TWILIO_PHONE_NUMBER=+1...

# OpenAI
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4-turbo-preview

# Google OAuth (Production)
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://your-domain.com/auth/google/callback

# Database (Production)
DATABASE_URL=postgresql://user:pass@host:5432/voiceagent

# Redis (Production)
REDIS_URL=redis://user:pass@host:6379

# Security (Generate new values!)
JWT_SECRET=...
ENCRYPTION_KEY=...

# Service URLs
CALENDAR_AGENT_URL=http://calendar-agent:3001
BILLING_AGENT_URL=http://billing-agent:3002

# Ports
MAIN_AGENT_PORT=3000
CALENDAR_AGENT_PORT=3001
BILLING_AGENT_PORT=3002
```

## Deployment Options

### Option 1: Heroku

```bash
# Install Heroku CLI
brew install heroku/brew/heroku

# Login
heroku login

# Create apps
heroku create voiceagent-main
heroku create voiceagent-calendar
heroku create voiceagent-billing

# Add PostgreSQL
heroku addons:create heroku-postgresql:mini -a voiceagent-main

# Add Redis
heroku addons:create heroku-redis:mini -a voiceagent-main

# Set config vars
heroku config:set TWILIO_ACCOUNT_SID=AC... -a voiceagent-main
# ... (set all environment variables)

# Deploy
git push heroku main
```

### Option 2: Render

1. Create new Web Service for each component:
   - `main-agent`
   - `calendar-agent`
   - `billing-agent`

2. Configure build & start commands:
   - **Build Command**: `npm install`
   - **Start Command (Main)**: `npm run start:main`
   - **Start Command (Calendar)**: `npm run start:calendar`
   - **Start Command (Billing)**: `npm run start:billing`

3. Add PostgreSQL and Redis:
   - Create PostgreSQL database
   - Create Redis instance
   - Link to services

4. Set environment variables in Render dashboard

5. Deploy from GitHub repo

### Option 3: Docker + Docker Compose

Create `docker-compose.yml`:

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: voiceagent
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: password
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./infra/schema.sql:/docker-entrypoint-initdb.d/schema.sql
    ports:
      - "5432:5432"

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

  main-agent:
    build: .
    command: npm run start:main
    environment:
      - NODE_ENV=production
      - DATABASE_URL=postgresql://postgres:password@postgres:5432/voiceagent
      - REDIS_URL=redis://redis:6379
      - CALENDAR_AGENT_URL=http://calendar-agent:3001
      - BILLING_AGENT_URL=http://billing-agent:3002
    env_file:
      - .env
    ports:
      - "3000:3000"
    depends_on:
      - postgres
      - redis

  calendar-agent:
    build: .
    command: npm run start:calendar
    environment:
      - NODE_ENV=production
      - DATABASE_URL=postgresql://postgres:password@postgres:5432/voiceagent
      - REDIS_URL=redis://redis:6379
    env_file:
      - .env
    ports:
      - "3001:3001"
    depends_on:
      - postgres
      - redis

  billing-agent:
    build: .
    command: npm run start:billing
    environment:
      - NODE_ENV=production
      - DATABASE_URL=postgresql://postgres:password@postgres:5432/voiceagent
      - REDIS_URL=redis://redis:6379
    env_file:
      - .env
    ports:
      - "3002:3002"
    depends_on:
      - postgres
      - redis

volumes:
  postgres_data:
```

Create `Dockerfile`:

```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .

RUN mkdir -p logs

EXPOSE 3000 3001 3002

CMD ["npm", "run", "start:main"]
```

Deploy:

```bash
docker-compose up -d
```

### Option 4: AWS (ECS/Fargate)

1. Create ECR repositories
2. Build and push Docker images
3. Create ECS cluster
4. Create task definitions for each service
5. Create services with load balancers
6. Set up RDS (PostgreSQL) and ElastiCache (Redis)
7. Configure security groups
8. Update environment variables

## Post-Deployment Steps

### 1. Database Setup

```bash
# Connect to production database
psql $DATABASE_URL

# Verify schema
\dt

# Add sample data if needed
INSERT INTO users (phone_number, email, preferred_timezone) 
VALUES ('+15555551234', 'test@example.com', 'America/Los_Angeles');
```

### 2. Update Twilio Webhooks

1. Go to Twilio Console
2. Navigate to Phone Numbers → Your Number
3. Update webhook URL:
   - **Voice**: `https://your-domain.com/voice` (POST)
   - **Status Callback**: `https://your-domain.com/status` (POST)

### 3. Update Google OAuth

1. Go to Google Cloud Console
2. Navigate to APIs & Services → Credentials
3. Update redirect URI:
   - `https://your-domain.com/auth/google/callback`

### 4. SSL/TLS Setup

**Option A: Let's Encrypt (Free)**
```bash
sudo certbot --nginx -d your-domain.com
```

**Option B: CloudFlare (Free)**
1. Add domain to CloudFlare
2. Enable SSL/TLS
3. Update DNS records

### 5. Health Checks

Set up monitoring for:
- `https://your-domain.com/health`
- `https://your-domain.com:3001/health`
- `https://your-domain.com:3002/health`

## Monitoring & Logging

### Sentry (Error Tracking)

```bash
npm install @sentry/node

# In each server.js
const Sentry = require('@sentry/node');
Sentry.init({ dsn: process.env.SENTRY_DSN });
```

### LogDNA / Datadog

```bash
# Install agent
npm install @logdna/logger

# Configure in logger.js
const Logger = require('@logdna/logger');
const logger = Logger.createLogger(process.env.LOGDNA_KEY);
```

### Uptime Monitoring

Use services like:
- UptimeRobot (free)
- Pingdom
- StatusCake

## Scaling Considerations

### Horizontal Scaling

- Run multiple instances of each service
- Use load balancer (ALB, nginx, HAProxy)
- Enable session affinity if needed

### Database Scaling

- Enable connection pooling
- Add read replicas
- Consider PgBouncer

### Redis Scaling

- Enable Redis Cluster
- Use Redis Sentinel for HA
- Consider Redis Enterprise

## Backup Strategy

### Database Backups

```bash
# Daily automated backup
pg_dump $DATABASE_URL > backup_$(date +%Y%m%d).sql

# Restore
psql $DATABASE_URL < backup_20251120.sql
```

### Environment Variables Backup

```bash
# Export (DO NOT commit)
heroku config -a voiceagent-main > config_backup.txt
```

## Security Best Practices

1. **Rotate secrets regularly**
   - ENCRYPTION_KEY
   - JWT_SECRET
   - API keys

2. **Enable rate limiting**
   - Already implemented in code
   - Consider Cloudflare or AWS WAF

3. **Monitor for suspicious activity**
   - Failed auth attempts
   - Unusual call patterns
   - API abuse

4. **Keep dependencies updated**
```bash
npm audit
npm update
```

5. **Use secrets manager**
   - AWS Secrets Manager
   - HashiCorp Vault
   - Doppler

## Troubleshooting

### Service Won't Start

```bash
# Check logs
docker-compose logs main-agent
heroku logs --tail -a voiceagent-main

# Check environment variables
env | grep TWILIO
```

### Database Connection Issues

```bash
# Test connection
psql $DATABASE_URL -c "SELECT NOW();"

# Check pool settings
# Increase max connections if needed
```

### Twilio Webhooks Not Working

1. Verify URL is HTTPS
2. Check signature validation
3. Test with Twilio webhook tester
4. Review firewall rules

## Rollback Plan

```bash
# Heroku
heroku releases -a voiceagent-main
heroku rollback v123 -a voiceagent-main

# Docker
docker-compose down
docker-compose up -d --build
```

## Cost Optimization

1. **Right-size instances**
   - Start small, scale as needed
   
2. **Use spot instances** (AWS)
   - For non-critical workloads

3. **Optimize API calls**
   - Cache OpenAI responses
   - Batch Google Calendar requests

4. **Database optimization**
   - Use appropriate indexes
   - Archive old audit logs

## Support Contacts

- Twilio Support: https://support.twilio.com
- Google Cloud Support: https://cloud.google.com/support
- OpenAI Support: https://help.openai.com

---

**Last Updated**: November 2025

