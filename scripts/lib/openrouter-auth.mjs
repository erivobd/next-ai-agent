export const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';

export function sanitizeOpenRouterKey(value) {
  let clean = String(value ?? '').replace(/[\r\n]/g, '').trim();
  clean = clean.replace(/^['"]+|['"]+$/g, '').trim();
  clean = clean.replace(/^Bearer\s+/i, '').trim();
  return clean.replace(/^['"]+|['"]+$/g, '').trim();
}

export function openRouterHeaders(key, extra = {}) {
  const cleanKey = sanitizeOpenRouterKey(key);
  return { ...extra, Authorization: 'Bearer ' + cleanKey };
}
