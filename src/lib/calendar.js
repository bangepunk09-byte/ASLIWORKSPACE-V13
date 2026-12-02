import { getAccessToken, clearCalendarAuth } from './auth';
import { sanitizeMeetUrl, extractMeetUrlFromEvent } from './meetUrl';

export { sanitizeMeetUrl, extractMeetUrlFromEvent };

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

export const listEvents = async (options = {}) => {
  const token = await getAccessToken(options.uid);
  if (!token) throw new Error('No access token');

  const timeMin = options.timeMin || new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
  const maxPages = Math.max(1, Math.min(5, Number(options.maxPages || 3)));
  const allItems = [];
  let pageToken = '';
  let lastData = null;

  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: String(options.maxResults || 250),
      timeMin,
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const response = await fetch(`${CALENDAR_API_BASE}/calendars/primary/events?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (response.status === 401 || response.status === 403) {
      clearCalendarAuth(options.uid);
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData?.error?.message || 'Sesi akses Google Calendar kedaluwarsa atau belum diizinkan.');
    }

    if (!response.ok) throw new Error('Gagal mengambil jadwal dari Google Calendar');
    lastData = await response.json();
    if (Array.isArray(lastData?.items)) {
      allItems.push(...lastData.items);
    }
    pageToken = lastData?.nextPageToken || '';
    if (!pageToken) break;
  }

  return {
    ...(lastData || {}),
    items: allItems,
    timeMin,
    completeWindow: !pageToken,
  };
};

export const createEvent = async (event, options = {}) => {
  const token = await getAccessToken(options.uid);
  if (!token) throw new Error('No access token');

  const { withMeet = true, ...rawEvent } = event || {};
  const payload = { ...rawEvent };
  if (withMeet && !payload.conferenceData) {
    payload.conferenceData = {
      createRequest: {
        requestId: `asli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  const params = new URLSearchParams({ conferenceDataVersion: '1' });
  if (Array.isArray(payload.attendees) && payload.attendees.length > 0) {
    params.set('sendUpdates', 'all');
  }

  const response = await fetch(`${CALENDAR_API_BASE}/calendars/primary/events?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (response.status === 401 || response.status === 403) {
    clearCalendarAuth(options.uid);
    throw new Error('Sesi Google Calendar kedaluwarsa.');
  }

  if (!response.ok) throw new Error('Failed to create event');
  return response.json();
};

export const attachMeetToEvent = async (eventId, options = {}) => {
  const token = await getAccessToken(options.uid);
  if (!token) throw new Error('Sesi Google Calendar tidak aktif. Silakan hubungkan ulang Google Calendar.');

  const cleanId = String(eventId || '').replace(/^gcal_/, '').trim();
  if (!cleanId) throw new Error('ID event Google Calendar tidak valid.');

  const response = await fetch(
    `${CALENDAR_API_BASE}/calendars/primary/events/${encodeURIComponent(cleanId)}?conferenceDataVersion=1`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        conferenceData: {
          createRequest: {
            requestId: `asli_meet_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      }),
    }
  );

  if (response.status === 401 || response.status === 403) {
    clearCalendarAuth(options.uid);
    throw new Error('Sesi Google Calendar berakhir. Klik Sync/Hubungkan Google Calendar terlebih dahulu.');
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData?.error?.message || 'Gagal membuat link Google Meet di Google Calendar.');
  }
  return response.json();
};

export const deleteEvent = async (eventId, options = {}) => {
  const token = await getAccessToken(options.uid);
  if (!token) throw new Error('No access token');

  const cleanId = String(eventId || '').replace(/^gcal_/, '');
  const response = await fetch(`${CALENDAR_API_BASE}/calendars/primary/events/${encodeURIComponent(cleanId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw new Error('Failed to delete event from Google Calendar');
  }
  return true;
};
