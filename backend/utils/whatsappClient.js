const crypto = require('crypto');

const WINDOW_MS = 24 * 60 * 60 * 1000;

function getWhatsAppConfig() {
  const version = (process.env.WHATSAPP_API_VERSION || 'v22.0').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const verifyToken = (process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
  const appSecret = (process.env.META_APP_SECRET || '').trim();
  const templateTripUpdate = (process.env.WHATSAPP_TEMPLATE_TRIP_UPDATE || 'trip_status_update').trim();
  const templateLang = (process.env.WHATSAPP_TEMPLATE_LANG || 'en_US').trim();

  const configured = Boolean(
    phoneNumberId &&
      accessToken &&
      !accessToken.includes('replace_with') &&
      !phoneNumberId.includes('replace_with')
  );

  return {
    version,
    phoneNumberId,
    accessToken,
    verifyToken,
    appSecret,
    templateTripUpdate,
    templateLang,
    configured,
  };
}

function isWithin24HourWindow(lastUserMessageAt) {
  if (!lastUserMessageAt) return false;
  return Date.now() - new Date(lastUserMessageAt).getTime() < WINDOW_MS;
}

function normalizePhoneDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

/**
 * Verifies Meta's X-Hub-Signature-256 header against exact raw request body bytes.
 */
function verifyWebhookSignature(rawBody, signatureHeader) {
  const { appSecret } = getWhatsAppConfig();
  if (!appSecret || appSecret.includes('replace_with')) {
    return { valid: false, reason: 'META_APP_SECRET is not configured on the server.' };
  }
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return { valid: false, reason: 'Missing or malformed X-Hub-Signature-256 header.' };
  }
  if (!rawBody || !Buffer.isBuffer(rawBody)) {
    return { valid: false, reason: 'Raw request body buffer is unavailable.' };
  }

  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const expected = `sha256=${expectedHex}`;

  try {
    const a = Buffer.from(signatureHeader, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) {
      return { valid: false, reason: 'Signature length mismatch.' };
    }
    const ok = crypto.timingSafeEqual(a, b);
    return ok ? { valid: true } : { valid: false, reason: 'Invalid X-Hub-Signature-256 signature.' };
  } catch {
    return { valid: false, reason: 'Signature verification failed.' };
  }
}

async function postToGraphAPI(to, messagePayload) {
  const cfg = getWhatsAppConfig();
  if (!cfg.configured) {
    return { ok: false, skipped: true, reason: 'WhatsApp Cloud API credentials not configured in .env.' };
  }

  const url = `https://graph.facebook.com/${cfg.version}/${cfg.phoneNumberId}/messages`;
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizePhoneDigits(to),
    ...messagePayload,
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error('[WhatsApp Cloud API Error]', res.status, JSON.stringify(data));
      return { ok: false, status: res.status, error: data };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    console.error('[WhatsApp Cloud API Network Error]', err.message);
    return { ok: false, error: err.message };
  }
}

// Official Cloud API message builders
const waBuilders = {
  text(text, previewUrl = false) {
    return { type: 'text', text: { preview_url: previewUrl, body: String(text).slice(0, 4096) } };
  },
  buttons(bodyText, buttons, headerText, footerText) {
    const interactive = {
      type: 'button',
      body: { text: String(bodyText).slice(0, 1024) },
      action: {
        buttons: buttons.slice(0, 3).map((b) => ({
          type: 'reply',
          reply: { id: String(b.id).slice(0, 256), title: String(b.title).slice(0, 20) },
        })),
      },
    };
    if (headerText) interactive.header = { type: 'text', text: String(headerText).slice(0, 60) };
    if (footerText) interactive.footer = { type: 'text', text: String(footerText).slice(0, 60) };
    return { type: 'interactive', interactive };
  },
  list(bodyText, buttonLabel, sections, headerText, footerText) {
    const interactive = {
      type: 'list',
      body: { text: String(bodyText).slice(0, 1024) },
      action: {
        button: String(buttonLabel).slice(0, 20),
        sections: sections.slice(0, 10).map((s) => ({
          title: String(s.title).slice(0, 24),
          rows: s.rows.slice(0, 10).map((r) => ({
            id: String(r.id).slice(0, 200),
            title: String(r.title).slice(0, 24),
            description: r.description ? String(r.description).slice(0, 72) : undefined,
          })),
        })),
      },
    };
    if (headerText) interactive.header = { type: 'text', text: String(headerText).slice(0, 60) };
    if (footerText) interactive.footer = { type: 'text', text: String(footerText).slice(0, 60) };
    return { type: 'interactive', interactive };
  },
  locationRequest(bodyText) {
    return {
      type: 'interactive',
      interactive: {
        type: 'location_request_message',
        body: { text: String(bodyText).slice(0, 1024) },
        action: { name: 'send_location' },
      },
    };
  },
  locationPin({ latitude, longitude, name, address }) {
    return {
      type: 'location',
      location: {
        latitude: Number(latitude),
        longitude: Number(longitude),
        name: String(name || 'Location').slice(0, 100),
        address: String(address || '').slice(0, 200),
      },
    };
  },
  template(templateName, languageCode, bodyParams = []) {
    return {
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode || 'en_US' },
        components: bodyParams.length
          ? [
              {
                type: 'body',
                parameters: bodyParams.map((p) => ({ type: 'text', text: String(p) })),
              },
            ]
          : [],
      },
    };
  },
};

module.exports = {
  getWhatsAppConfig,
  isWithin24HourWindow,
  normalizePhoneDigits,
  verifyWebhookSignature,
  postToGraphAPI,
  waBuilders,
};
