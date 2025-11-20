const { google } = require('googleapis');
const { getAuthenticatedClient } = require('../../../libs/auth/google-oauth');
const { logger } = require('../../../libs/utils/logger');

// Parse relative dates
const parseDate = (dateStr, timezone = 'America/Los_Angeles') => {
  const today = new Date();
  
  switch (dateStr?.toLowerCase()) {
    case 'today':
      return today.toISOString().split('T')[0];
    case 'tomorrow':
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      return tomorrow.toISOString().split('T')[0];
    case 'yesterday':
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      return yesterday.toISOString().split('T')[0];
    default:
      return dateStr;
  }
};

// Get events
const getEvents = async (userId, entities, timezone = 'America/Los_Angeles') => {
  try {
    const auth = await getAuthenticatedClient(userId);
    const calendar = google.calendar({ version: 'v3', auth });
    
    const date = parseDate(entities.date || 'today', timezone);
    const startOfDay = new Date(date + 'T00:00:00');
    const endOfDay = new Date(date + 'T23:59:59');
    
    const response = await calendar.events.list({
      calendarId: 'primary',
      timeMin: startOfDay.toISOString(),
      timeMax: endOfDay.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      timeZone: timezone
    });
    
    const events = response.data.items || [];
    
    if (events.length === 0) {
      return {
        reply_text: `You have no meetings ${entities.date === 'today' ? 'today' : `on ${date}`}.`,
        requires_confirmation: false,
        action: null,
        candidates: []
      };
    }
    
    // Format events for speech
    const eventList = events.map((event, index) => {
      const start = new Date(event.start.dateTime || event.start.date);
      const timeStr = start.toLocaleTimeString('en-US', { 
        hour: 'numeric', 
        minute: '2-digit',
        hour12: true 
      });
      return `${event.summary} at ${timeStr}`;
    }).join(', ');
    
    const reply = events.length === 1
      ? `You have one meeting: ${eventList}.`
      : `You have ${events.length} meetings: ${eventList}.`;
    
    return {
      reply_text: reply,
      requires_confirmation: false,
      action: null,
      candidates: events.map(e => ({
        id: e.id,
        summary: e.summary,
        start: e.start.dateTime || e.start.date,
        end: e.end.dateTime || e.end.date
      }))
    };
    
  } catch (error) {
    logger.error('Error getting events', { user_id: userId, error: error.message });
    throw error;
  }
};

// Prepare create event (returns confirmation prompt)
const prepareCreateEvent = async (userId, entities, timezone = 'America/Los_Angeles') => {
  try {
    if (!entities.title || !entities.date || !entities.start_time) {
      return {
        reply_text: "I need more information to create the event. Please provide a title, date, and time.",
        requires_confirmation: false,
        action: null
      };
    }
    
    const date = parseDate(entities.date, timezone);
    const startDateTime = new Date(`${date}T${entities.start_time}`);
    const duration = entities.duration || 60;
    const endDateTime = new Date(startDateTime.getTime() + duration * 60000);
    
    const timeStr = startDateTime.toLocaleTimeString('en-US', { 
      hour: 'numeric', 
      minute: '2-digit',
      hour12: true 
    });
    
    const dateStr = startDateTime.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    });
    
    const reply = `Create "${entities.title}" on ${dateStr} at ${timeStr} for ${duration} minutes. Say 'confirm' to proceed or 'cancel' to abort.`;
    
    return {
      reply_text: reply,
      requires_confirmation: true,
      action: null,
      candidates: [{
        title: entities.title,
        start: startDateTime.toISOString(),
        end: endDateTime.toISOString(),
        attendees: entities.attendees || []
      }],
      action_payload: {
        title: entities.title,
        start: startDateTime.toISOString(),
        end: endDateTime.toISOString(),
        attendees: entities.attendees
      }
    };
    
  } catch (error) {
    logger.error('Error preparing create event', { user_id: userId, error: error.message });
    throw error;
  }
};

// Prepare update event (search and return candidates)
const prepareUpdateEvent = async (userId, entities, timezone = 'America/Los_Angeles') => {
  try {
    const auth = await getAuthenticatedClient(userId);
    const calendar = google.calendar({ version: 'v3', auth });
    
    // Search for matching events
    const date = parseDate(entities.date || 'today', timezone);
    const startOfDay = new Date(date + 'T00:00:00');
    const endOfDay = new Date(date + 'T23:59:59');
    
    const response = await calendar.events.list({
      calendarId: 'primary',
      timeMin: startOfDay.toISOString(),
      timeMax: endOfDay.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      timeZone: timezone
    });
    
    const events = response.data.items || [];
    
    // Filter events based on event_ref
    const ref = entities.event_ref?.toLowerCase() || '';
    const candidates = events.filter(event => {
      const summary = event.summary?.toLowerCase() || '';
      const start = new Date(event.start.dateTime || event.start.date);
      const timeMatch = ref.includes(start.getHours().toString()) || 
                       ref.includes(start.toLocaleTimeString('en-US', { hour: 'numeric' }));
      const titleMatch = summary.includes(ref) || ref.includes(summary);
      
      return timeMatch || titleMatch;
    }).slice(0, 3); // Max 3 candidates
    
    if (candidates.length === 0) {
      return {
        reply_text: `I couldn't find any event matching "${entities.event_ref}". Please be more specific.`,
        requires_confirmation: false,
        action: null,
        candidates: []
      };
    }
    
    if (candidates.length === 1) {
      const event = candidates[0];
      const start = new Date(event.start.dateTime);
      const timeStr = start.toLocaleTimeString('en-US', { 
        hour: 'numeric', 
        minute: '2-digit',
        hour12: true 
      });
      
      let reply;
      if (entities.new_time) {
        const newStart = new Date(date + 'T' + entities.new_time);
        const newTimeStr = newStart.toLocaleTimeString('en-US', { 
          hour: 'numeric', 
          minute: '2-digit',
          hour12: true 
        });
        reply = `Move "${event.summary}" from ${timeStr} to ${newTimeStr}. Say 'confirm' to proceed or 'cancel' to abort.`;
        
        event.new_start = newStart.toISOString();
        event.new_end = new Date(newStart.getTime() + (new Date(event.end.dateTime) - start)).toISOString();
      } else {
        reply = `Update "${event.summary}" at ${timeStr}. Say 'confirm' to proceed or 'cancel' to abort.`;
      }
      
      return {
        reply_text: reply,
        requires_confirmation: true,
        action: null,
        candidates: candidates.map(e => ({
          id: e.id,
          summary: e.summary,
          start: e.start.dateTime,
          end: e.end.dateTime,
          new_start: e.new_start,
          new_end: e.new_end
        }))
      };
    }
    
    // Multiple candidates - ask for selection
    const optionsList = candidates.map((event, index) => {
      const start = new Date(event.start.dateTime);
      const timeStr = start.toLocaleTimeString('en-US', { 
        hour: 'numeric', 
        minute: '2-digit',
        hour12: true 
      });
      return `${index + 1} for "${event.summary}" at ${timeStr}`;
    }).join(', or say ');
    
    return {
      reply_text: `I found ${candidates.length} events. Say ${optionsList}.`,
      requires_confirmation: false,
      requires_selection: true,
      action: null,
      candidates: candidates.map(e => ({
        id: e.id,
        summary: e.summary,
        start: e.start.dateTime,
        end: e.end.dateTime
      }))
    };
    
  } catch (error) {
    logger.error('Error preparing update event', { user_id: userId, error: error.message });
    throw error;
  }
};

// Prepare delete event
const prepareDeleteEvent = async (userId, entities, timezone = 'America/Los_Angeles') => {
  // Similar logic to update, but for deletion
  return await prepareUpdateEvent(userId, entities, timezone);
};

// Create event (execute)
const createEvent = async (userId, eventData) => {
  try {
    const auth = await getAuthenticatedClient(userId);
    const calendar = google.calendar({ version: 'v3', auth });
    
    const event = {
      summary: eventData.title,
      start: {
        dateTime: eventData.start,
        timeZone: 'America/Los_Angeles'
      },
      end: {
        dateTime: eventData.end,
        timeZone: 'America/Los_Angeles'
      }
    };
    
    if (eventData.attendees && eventData.attendees.length > 0) {
      event.attendees = eventData.attendees.map(email => ({ email }));
    }
    
    const response = await calendar.events.insert({
      calendarId: 'primary',
      resource: event
    });
    
    logger.info('Event created', { user_id: userId, event_id: response.data.id });
    
    return {
      success: true,
      reply_text: `Created "${eventData.title}".`,
      event: {
        id: response.data.id,
        summary: response.data.summary,
        start: response.data.start.dateTime,
        htmlLink: response.data.htmlLink
      }
    };
    
  } catch (error) {
    logger.error('Error creating event', { user_id: userId, error: error.message });
    return {
      success: false,
      error_code: 'CREATE_FAILED',
      reply_text: "Sorry, I couldn't create that event. Please try again."
    };
  }
};

// Update event (execute)
const updateEvent = async (userId, eventData) => {
  try {
    const auth = await getAuthenticatedClient(userId);
    const calendar = google.calendar({ version: 'v3', auth });
    
    const updates = {};
    
    if (eventData.new_start) {
      updates.start = {
        dateTime: eventData.new_start,
        timeZone: 'America/Los_Angeles'
      };
    }
    
    if (eventData.new_end) {
      updates.end = {
        dateTime: eventData.new_end,
        timeZone: 'America/Los_Angeles'
      };
    }
    
    const response = await calendar.events.patch({
      calendarId: 'primary',
      eventId: eventData.id,
      resource: updates
    });
    
    logger.info('Event updated', { user_id: userId, event_id: eventData.id });
    
    const start = new Date(response.data.start.dateTime);
    const timeStr = start.toLocaleTimeString('en-US', { 
      hour: 'numeric', 
      minute: '2-digit',
      hour12: true 
    });
    
    return {
      success: true,
      reply_text: `Done! I've moved "${response.data.summary}" to ${timeStr}.`,
      event: {
        id: response.data.id,
        summary: response.data.summary,
        start: response.data.start.dateTime
      }
    };
    
  } catch (error) {
    logger.error('Error updating event', { user_id: userId, error: error.message });
    return {
      success: false,
      error_code: 'UPDATE_FAILED',
      reply_text: "Sorry, I couldn't update that event. Please try again."
    };
  }
};

// Delete event (execute)
const deleteEvent = async (userId, eventData) => {
  try {
    const auth = await getAuthenticatedClient(userId);
    const calendar = google.calendar({ version: 'v3', auth });
    
    await calendar.events.delete({
      calendarId: 'primary',
      eventId: eventData.id
    });
    
    logger.info('Event deleted', { user_id: userId, event_id: eventData.id });
    
    return {
      success: true,
      reply_text: `Deleted "${eventData.summary}".`,
      event: {
        id: eventData.id
      }
    };
    
  } catch (error) {
    logger.error('Error deleting event', { user_id: userId, error: error.message });
    return {
      success: false,
      error_code: 'DELETE_FAILED',
      reply_text: "Sorry, I couldn't delete that event. Please try again."
    };
  }
};

module.exports = {
  getEvents,
  prepareCreateEvent,
  prepareUpdateEvent,
  prepareDeleteEvent,
  createEvent,
  updateEvent,
  deleteEvent,
  parseDate
};

