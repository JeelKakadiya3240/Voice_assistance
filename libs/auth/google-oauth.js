const { google } = require('googleapis');
const { encrypt, decrypt } = require('./encryption');
const { logger } = require('../utils/logger');
const db = require('../database/postgres-client');

// OAuth2 configuration
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;

// Required scopes
const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email'
];

// Create OAuth2 client
const createOAuth2Client = () => {
  return new google.auth.OAuth2(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI
  );
};

// Generate authorization URL
const generateAuthUrl = (state) => {
  const oauth2Client = createOAuth2Client();
  
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    state: state,
    prompt: 'consent' // Always prompt for consent to ensure refresh token
  });
  
  logger.info('Generated OAuth URL', { state });
  
  return authUrl;
};

// Exchange authorization code for tokens
const exchangeCodeForTokens = async (code) => {
  const oauth2Client = createOAuth2Client();
  
  try {
    const { tokens } = await oauth2Client.getToken(code);
    
    logger.info('Exchanged code for tokens', { 
      has_refresh_token: !!tokens.refresh_token 
    });
    
    return tokens;
  } catch (error) {
    logger.error('Failed to exchange code for tokens', { error: error.message });
    throw error;
  }
};

// Store tokens for user
const storeUserTokens = async (userId, tokens) => {
  try {
    // Encrypt refresh token before storing
    const encryptedRefreshToken = encrypt(tokens.refresh_token);
    
    await db.updateUserTokens(userId, encryptedRefreshToken);
    
    logger.info('Stored user tokens', { user_id: userId });
    
    return true;
  } catch (error) {
    logger.error('Failed to store user tokens', { 
      user_id: userId, 
      error: error.message 
    });
    throw error;
  }
};

// Get access token for user (with refresh if needed)
const getAccessToken = async (userId) => {
  try {
    const user = await db.getUserById(userId);
    
    if (!user || !user.google_refresh_token) {
      throw new Error('User not linked to Google account');
    }
    
    // Decrypt refresh token
    const refreshToken = decrypt(user.google_refresh_token);
    
    const oauth2Client = createOAuth2Client();
    oauth2Client.setCredentials({
      refresh_token: refreshToken
    });
    
    // Get fresh access token
    const { credentials } = await oauth2Client.refreshAccessToken();
    
    logger.debug('Refreshed access token', { user_id: userId });
    
    return credentials.access_token;
  } catch (error) {
    logger.error('Failed to get access token', { 
      user_id: userId, 
      error: error.message 
    });
    
    // If token expired or invalid, throw specific error
    if (error.message.includes('invalid_grant') || error.message.includes('Token has been expired')) {
      throw new Error('AUTH_EXPIRED');
    }
    
    throw error;
  }
};

// Get authenticated OAuth2 client for user
const getAuthenticatedClient = async (userId) => {
  const accessToken = await getAccessToken(userId);
  
  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({
    access_token: accessToken
  });
  
  return oauth2Client;
};

// Check if user has valid Google connection
const hasValidGoogleAuth = async (userId) => {
  try {
    const user = await db.getUserById(userId);
    
    if (!user || !user.google_refresh_token) {
      return false;
    }
    
    // Try to get access token
    await getAccessToken(userId);
    
    return true;
  } catch (error) {
    return false;
  }
};

// Revoke user's Google access (disconnect)
const revokeAccess = async (userId) => {
  try {
    const user = await db.getUserById(userId);
    
    if (!user || !user.google_refresh_token) {
      return;
    }
    
    const refreshToken = decrypt(user.google_refresh_token);
    
    const oauth2Client = createOAuth2Client();
    oauth2Client.setCredentials({
      refresh_token: refreshToken
    });
    
    await oauth2Client.revokeCredentials();
    
    // Clear tokens from database
    await db.updateUserTokens(userId, null);
    
    logger.info('Revoked Google access', { user_id: userId });
  } catch (error) {
    logger.error('Failed to revoke access', { 
      user_id: userId, 
      error: error.message 
    });
  }
};

// Get user's Google email
const getUserEmail = async (userId) => {
  try {
    const oauth2Client = await getAuthenticatedClient(userId);
    
    const oauth2 = google.oauth2({
      auth: oauth2Client,
      version: 'v2'
    });
    
    const { data } = await oauth2.userinfo.get();
    
    return data.email;
  } catch (error) {
    logger.error('Failed to get user email', { 
      user_id: userId, 
      error: error.message 
    });
    return null;
  }
};

module.exports = {
  createOAuth2Client,
  generateAuthUrl,
  exchangeCodeForTokens,
  storeUserTokens,
  getAccessToken,
  getAuthenticatedClient,
  hasValidGoogleAuth,
  revokeAccess,
  getUserEmail,
  SCOPES
};

