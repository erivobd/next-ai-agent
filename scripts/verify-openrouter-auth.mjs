import assert from 'node:assert/strict';
import { OPENROUTER_CHAT_URL, OPENROUTER_MODELS_URL, openRouterHeaders, sanitizeOpenRouterKey } from './lib/openrouter-auth.mjs';

const cases = [
  [' sk-or-test-key \r\n', 'sk-or-test-key'],
  ['"sk-or-test-key"', 'sk-or-test-key'],
  ["'sk-or-test-key'", 'sk-or-test-key'],
  ['Bearer sk-or-test-key', 'sk-or-test-key'],
  ['  Bearer "sk-or-test-key"  ', 'sk-or-test-key'],
];
for (const [input, expected] of cases) {
  assert.equal(sanitizeOpenRouterKey(input), expected);
  assert.equal(openRouterHeaders(input, { 'Content-Type': 'application/json' }).Authorization, 'Bearer ' + expected);
}
assert.equal(OPENROUTER_CHAT_URL, 'https://openrouter.ai/api/v1/chat/completions');
assert.equal(OPENROUTER_MODELS_URL, 'https://openrouter.ai/api/v1/models');
console.log('OpenRouter auth sanitization, Authorization header and canonical URLs passed.');
