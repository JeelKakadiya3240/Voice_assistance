#!/bin/bash

# Voice Orchestrator Setup Script
# This script helps with initial setup and verification

set -e

echo "🎙️  Voice Orchestrator Setup Script"
echo "===================================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Print colored message
print_success() {
    echo -e "${GREEN}✓${NC} $1"
}

print_error() {
    echo -e "${RED}✗${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}⚠${NC} $1"
}

print_info() {
    echo "ℹ️  $1"
}

# Check prerequisites
echo "Checking prerequisites..."
echo ""

PREREQ_OK=true

# Node.js
if command_exists node; then
    NODE_VERSION=$(node --version)
    print_success "Node.js installed: $NODE_VERSION"
    
    # Check if version is 18 or higher
    NODE_MAJOR=$(node --version | cut -d'.' -f1 | sed 's/v//')
    if [ "$NODE_MAJOR" -lt 18 ]; then
        print_warning "Node.js version should be 18 or higher"
        PREREQ_OK=false
    fi
else
    print_error "Node.js not installed"
    echo "   Install from: https://nodejs.org/"
    PREREQ_OK=false
fi

# PostgreSQL
if command_exists psql; then
    PSQL_VERSION=$(psql --version | awk '{print $3}')
    print_success "PostgreSQL installed: $PSQL_VERSION"
else
    print_error "PostgreSQL not installed"
    echo "   Install: brew install postgresql@15"
    PREREQ_OK=false
fi

# Redis
if command_exists redis-cli; then
    REDIS_VERSION=$(redis-cli --version | awk '{print $2}')
    print_success "Redis installed: $REDIS_VERSION"
else
    print_error "Redis not installed"
    echo "   Install: brew install redis"
    PREREQ_OK=false
fi

# ngrok
if command_exists ngrok; then
    print_success "ngrok installed"
else
    print_warning "ngrok not installed (optional for development)"
    echo "   Install: brew install ngrok"
fi

echo ""

if [ "$PREREQ_OK" = false ]; then
    print_error "Please install missing prerequisites and run again"
    exit 1
fi

# Check if services are running
echo "Checking services..."
echo ""

# PostgreSQL
if pg_isready >/dev/null 2>&1; then
    print_success "PostgreSQL is running"
else
    print_warning "PostgreSQL is not running"
    echo "   Start: brew services start postgresql@15"
fi

# Redis
if redis-cli ping >/dev/null 2>&1; then
    print_success "Redis is running"
else
    print_warning "Redis is not running"
    echo "   Start: brew services start redis"
fi

echo ""

# Install npm dependencies
echo "Installing npm dependencies..."
if [ -f "package.json" ]; then
    npm install
    print_success "Dependencies installed"
else
    print_error "package.json not found"
    exit 1
fi

echo ""

# Check for .env file
echo "Checking configuration..."
if [ ! -f ".env" ]; then
    print_warning ".env file not found"
    
    if [ -f ".env.example" ]; then
        read -p "Create .env from .env.example? (y/n) " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            cp .env.example .env
            print_success ".env created"
            print_warning "Please edit .env with your API keys"
            
            # Generate random secrets
            JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
            ENCRYPTION_KEY=$(node -e "console.log(require('crypto').randomBytes(16).toString('hex'))")
            
            # Update .env with generated secrets
            if [[ "$OSTYPE" == "darwin"* ]]; then
                sed -i '' "s/your_random_jwt_secret_min_32_chars/$JWT_SECRET/" .env
                sed -i '' "s/your_32_character_encryption_key_here/$ENCRYPTION_KEY/" .env
            else
                sed -i "s/your_random_jwt_secret_min_32_chars/$JWT_SECRET/" .env
                sed -i "s/your_32_character_encryption_key_here/$ENCRYPTION_KEY/" .env
            fi
            
            print_success "Generated JWT_SECRET and ENCRYPTION_KEY"
        fi
    fi
else
    print_success ".env file exists"
    
    # Check if required variables are set
    source .env
    
    MISSING_VARS=()
    
    [ -z "$TWILIO_ACCOUNT_SID" ] && MISSING_VARS+=("TWILIO_ACCOUNT_SID")
    [ -z "$OPENAI_API_KEY" ] && MISSING_VARS+=("OPENAI_API_KEY")
    [ -z "$GOOGLE_CLIENT_ID" ] && MISSING_VARS+=("GOOGLE_CLIENT_ID")
    
    if [ ${#MISSING_VARS[@]} -gt 0 ]; then
        print_warning "Missing environment variables:"
        for var in "${MISSING_VARS[@]}"; do
            echo "   - $var"
        done
    else
        print_success "Key environment variables are set"
    fi
fi

echo ""

# Database setup
echo "Setting up database..."
DB_NAME="voiceagent"

if psql -lqt | cut -d \| -f 1 | grep -qw "$DB_NAME"; then
    print_success "Database '$DB_NAME' exists"
else
    read -p "Create database '$DB_NAME'? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        createdb "$DB_NAME"
        print_success "Database created"
    fi
fi

# Run schema
if [ -f "infra/schema.sql" ]; then
    read -p "Run database schema? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        psql "$DB_NAME" < infra/schema.sql > /dev/null 2>&1
        print_success "Schema applied"
    fi
fi

echo ""

# Create logs directory
if [ ! -d "logs" ]; then
    mkdir -p logs
    print_success "Created logs directory"
fi

echo ""
echo "===================================="
echo "✨ Setup Complete!"
echo "===================================="
echo ""
echo "Next steps:"
echo "1. Edit .env with your API keys"
echo "2. Start services:"
echo "   Terminal 1: ngrok http 3000"
echo "   Terminal 2: npm run start:main"
echo "   Terminal 3: npm run start:calendar"
echo "   Terminal 4: npm run start:billing"
echo ""
echo "3. Configure Twilio webhook and Google OAuth"
echo "4. Make a test call!"
echo ""
echo "📚 See QUICKSTART.md for detailed instructions"
echo ""

