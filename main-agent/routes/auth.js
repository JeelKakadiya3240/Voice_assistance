const express = require('express');
const router = express.Router();
const { logger } = require('../../libs/utils/logger');
const { generateOAuthState } = require('../../libs/auth/encryption');
const { generateAuthUrl, exchangeCodeForTokens, storeUserTokens, getUserEmail } = require('../../libs/auth/google-oauth');
const { createOAuthState, getOAuthState, deleteOAuthState } = require('../../libs/database/postgres-client');
const { saveOAuthState, getOAuthStatePhone, deleteOAuthState: deleteRedisOAuthState } = require('../../libs/session/redis-client');
const { getUserByPhone, createUser, updateUserTokens } = require('../../libs/database/postgres-client');

// GET /auth/google/start?caller=+1234567890
router.get('/google/start', async (req, res) => {
  const { caller } = req.query;
  
  if (!caller) {
    return res.status(400).json({ error: 'Missing caller parameter' });
  }
  
  try {
    // Generate secure state
    const state = generateOAuthState();
    
    // Store state with phone number (in both Redis and Postgres)
    await saveOAuthState(state, caller, 300); // 5 min TTL
    await createOAuthState(state, caller, 5);
    
    logger.info('OAuth flow started', { caller, state });
    
    // Generate OAuth URL
    const authUrl = generateAuthUrl(state);
    
    // Redirect user to Google OAuth
    res.redirect(authUrl);
    
  } catch (error) {
    logger.error('Error starting OAuth flow', { caller, error: error.message });
    res.status(500).send('Error starting authentication. Please try again.');
  }
});

// GET /auth/google/callback?code=...&state=...
router.get('/google/callback', async (req, res) => {
  const { code, state, error: oauthError } = req.query;
  
  if (oauthError) {
    logger.error('OAuth error', { error: oauthError });
    return res.status(400).send(`Authentication failed: ${oauthError}`);
  }
  
  if (!code || !state) {
    return res.status(400).send('Missing code or state parameter');
  }
  
  try {
    // Verify state (try Redis first, then Postgres)
    let phoneNumber = await getOAuthStatePhone(state);
    
    if (!phoneNumber) {
      const stateRecord = await getOAuthState(state);
      phoneNumber = stateRecord?.phone_number;
    }
    
    if (!phoneNumber) {
      logger.error('Invalid or expired OAuth state', { state });
      return res.status(400).send('Invalid or expired authentication request. Please start over.');
    }
    
    // Exchange code for tokens
    const tokens = await exchangeCodeForTokens(code);
    
    if (!tokens.refresh_token) {
      logger.error('No refresh token received', { phone_number: phoneNumber });
      return res.status(400).send('Authentication incomplete. Please try again.');
    }
    
    // Get or create user
    let user = await getUserByPhone(phoneNumber);
    
    if (!user) {
      user = await createUser(phoneNumber);
      logger.info('New user created during OAuth', { user_id: user.user_id, phone: phoneNumber });
    }
    
    // Store tokens
    await storeUserTokens(user.user_id, tokens);
    
    // Get user's email
    const email = await getUserEmail(user.user_id);
    if (email && !user.email) {
      // Update user email
      await updateUserTokens(user.user_id, tokens.refresh_token);
    }
    
    // Clean up state
    await deleteRedisOAuthState(state);
    await deleteOAuthState(state);
    
    logger.info('OAuth flow completed', { 
      user_id: user.user_id, 
      phone: phoneNumber,
      email: email
    });
    
    // Success page
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Connected!</title>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            margin: 0;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            text-align: center;
            padding: 20px;
          }
          .container {
            max-width: 400px;
            background: rgba(255, 255, 255, 0.1);
            backdrop-filter: blur(10px);
            border-radius: 20px;
            padding: 40px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1);
          }
          h1 {
            margin: 0 0 20px 0;
            font-size: 2.5em;
          }
          p {
            font-size: 1.1em;
            line-height: 1.6;
            margin: 10px 0;
          }
          .icon {
            font-size: 4em;
            margin-bottom: 20px;
          }
          .phone {
            background: rgba(255, 255, 255, 0.2);
            padding: 10px 20px;
            border-radius: 10px;
            margin-top: 20px;
            font-weight: bold;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="icon">✅</div>
          <h1>All Set!</h1>
          <p>Your Google Calendar is now connected.</p>
          <p>You can close this page and call us back to manage your calendar.</p>
          <div class="phone">${phoneNumber}</div>
        </div>
      </body>
      </html>
    `);
    
  } catch (error) {
    logger.error('Error in OAuth callback', { error: error.message, stack: error.stack });
    res.status(500).send('Error completing authentication. Please try again.');
  }
});

// GET /auth/status/:phone - Check auth status
router.get('/status/:phone', async (req, res) => {
  const { phone } = req.params;
  
  try {
    const user = await getUserByPhone(phone);
    
    if (!user) {
      return res.json({ 
        authenticated: false, 
        message: 'User not found' 
      });
    }
    
    const hasAuth = !!user.google_refresh_token;
    
    res.json({
      authenticated: hasAuth,
      user_id: user.user_id,
      email: user.email,
      linked_at: user.updated_at
    });
    
  } catch (error) {
    logger.error('Error checking auth status', { phone, error: error.message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;

