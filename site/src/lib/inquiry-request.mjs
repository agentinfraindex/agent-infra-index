import { categories } from './submission-schema.mjs';
import { isEmail, isPlainText, isPublicUrl, isSubmissionSpam, validateSubmission } from './submission-validation.mjs';

export const maxBodyBytes = 32 * 1024;
const formTypes = ['application/x-www-form-urlencoded', 'multipart/form-data'];
const formLimits = {
  provider: { name: 120, website: 500, category: 40, pricing_url: 500, email: 254, notes: 2000 },
  sponsor: { company: 120, email: 254, offering: 20, website: 500, message: 2000 },
};
const guardLimits = { company_website: 200, fill_ms: 16, 'cf-turnstile-response': 2048 };
const offerings = ['newsletter', 'featured', 'bundle', 'paid_research', 'not_sure'];

export class InquiryRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function checkRequest(request, kind) {
  if (!Object.hasOwn(formLimits, kind)) throw new TypeError('Unknown inquiry type');
  if (request.method !== 'POST') throw new InquiryRequestError(405, 'Use POST to send an inquiry.');
  const type = (request.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
  if (!formTypes.includes(type) && !(type === 'application/json' && kind === 'provider')) {
    throw new InquiryRequestError(415, 'Unsupported inquiry media type.');
  }
  checkSize(Number(request.headers.get('content-length')));
  return type;
}

function checkSize(size) {
  if (size > maxBodyBytes) throw new InquiryRequestError(413, 'Request exceeds 32 KiB.');
}

export async function boundedBody(request) {
  checkSize(Number(request.headers.get('content-length')));
  const bytes = new Uint8Array(maxBodyBytes);
  const reader = request.body?.getReader();
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (size + value.byteLength > bytes.length) {
          void reader.cancel().catch(() => {});
          checkSize(size + value.byteLength);
        }
        bytes.set(value, size);
        size += value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
  }
  return bytes.subarray(0, size);
}

function urlEncodedEntries(text) {
  const decode = value => decodeURIComponent(value.replaceAll('+', ' '));
  return text.split('&').filter(Boolean).map(pair => {
    const split = pair.indexOf('=');
    return split < 0 ? [decode(pair), ''] : [decode(pair.slice(0, split)), decode(pair.slice(split + 1))];
  });
}

export function validateFormFields(kind, fields) {
  const limits = formLimits[kind];
  if (!limits || !fields || typeof fields !== 'object' || Array.isArray(fields)) return 'Invalid form.';
  for (const [key, value] of Object.entries(fields)) {
    if (!Object.hasOwn(limits, key)) return 'Unexpected form field.';
    if (!isPlainText(value) || value.length > limits[key] || value !== value.trim()) return 'Invalid text for ' + key;
  }
  if (fields.website && !isPublicUrl(fields.website)) return 'Use a public HTTP(S) website.';
  if (fields.email && !isEmail(fields.email)) return 'Use a valid contact email.';
  if (kind === 'provider') {
    if (!fields.name || !fields.website || !categories.includes(fields.category)) return 'Enter a name, website and category.';
    if (fields.pricing_url && !isPublicUrl(fields.pricing_url)) return 'Use a public HTTP(S) pricing URL.';
    if (isSubmissionSpam(fields.name, fields.notes)) return 'Remove markup or excessive links.';
  } else {
    if (!fields.company || !fields.email || !offerings.includes(fields.offering)) return 'Enter a company, email and offering.';
    if (fields.offering === 'paid_research' && !fields.message) return 'Describe the research request.';
    if (isSubmissionSpam(fields.company, fields.message)) return 'Remove markup or excessive links.';
  }
  return null;
}

function parseForm(kind, entries) {
  const limits = { ...formLimits[kind], ...guardLimits };
  const fields = Object.fromEntries(Object.keys(formLimits[kind]).map(key => [key, '']));
  const guard = {};
  const seen = new Set();
  for (const [key, value] of entries) {
    if (!Object.hasOwn(limits, key) || seen.has(key)) throw new InquiryRequestError(400, 'Unexpected or repeated form field.');
    if (!isPlainText(value) || value.length > limits[key]) throw new InquiryRequestError(400, 'Invalid text for ' + key);
    seen.add(key);
    if (Object.hasOwn(guardLimits, key)) guard[key] = value;
    else fields[key] = value.trim();
  }
  const error = validateFormFields(kind, fields);
  if (error) throw new InquiryRequestError(400, error);
  return {
    kind, format: 'form', fields, token: guard['cf-turnstile-response'] || '',
    honeypot: Boolean(guard.company_website?.trim()),
    fillMs: /^\d+$/.test(guard.fill_ms || '') ? Number(guard.fill_ms) : null,
  };
}

export async function parseInquiry(request, kind) {
  const type = checkRequest(request, kind);
  const bytes = await boundedBody(request);
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (type === 'application/json') {
      const fields = JSON.parse(text);
      const error = validateSubmission(fields);
      if (error) throw new InquiryRequestError(400, error);
      return { kind, format: 'json', fields };
    }
    const entries = type === formTypes[0] ? urlEncodedEntries(text) :
      await new Response(bytes, { headers: { 'Content-Type': request.headers.get('content-type') } }).formData();
    return parseForm(kind, entries);
  } catch (error) {
    if (error instanceof InquiryRequestError) throw error;
    throw new InquiryRequestError(400, 'Malformed inquiry body.');
  }
}
