export function sanitizeMeetUrl(raw) {
  let str = String(raw || '').trim();
  if (!str) return '';
  str = str.replace(/[.,;)>\]\\]+$/, '').trim();
  if (/^(meet\.google\.com|([a-z0-9-]+\.)?zoom\.us)\//i.test(str)) {
    str = `https://${str}`;
  }
  if (!/^https?:\/\//i.test(str)) return '';
  // Reject legacy placeholder codes (e.g., https://meet.google.com/asli-xxxx)
  if (/^https?:\/\/meet\.google\.com\/asli-/i.test(str)) return '';
  try {
    const parsed = new URL(str);
    if (!['https:', 'http:'].includes(parsed.protocol)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function extractMeetUrlFromEvent(ev) {
  if (!ev || typeof ev !== 'object') return '';
  const direct = sanitizeMeetUrl(ev.hangoutLink);
  if (direct) return direct;
  const entryPoints = Array.isArray(ev.conferenceData?.entryPoints) ? ev.conferenceData.entryPoints : [];
  for (const ep of entryPoints) {
    if (ep?.entryPointType === 'video') {
      const u = sanitizeMeetUrl(ep.uri);
      if (u) return u;
    }
  }
  for (const ep of entryPoints) {
    const u = sanitizeMeetUrl(ep?.uri);
    if (u) return u;
  }
  const combined = `${ev.location || ''} ${ev.description || ''}`;
  const match = combined.match(/https?:\/\/(?:meet\.google\.com\/[a-zA-Z0-9_-]+|(?:[a-z0-9-]+\.)?zoom\.us\/j\/[^\s<>"')]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s<>"')]+)/i);
  return match ? sanitizeMeetUrl(match[0]) : '';
}
