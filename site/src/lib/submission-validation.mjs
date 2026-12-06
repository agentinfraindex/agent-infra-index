import { parse } from 'tldts';
import { submissionSchema } from './submission-schema.mjs';

function validHostname(hostname) {
  return hostname.length <= 253 && hostname.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

function vendorDomain(hostname) {
  if (!validHostname(hostname)) return null;
  const { domain, isIcann, isPrivate } = parse(hostname, { allowPrivateDomains: true });
  return (isIcann || isPrivate) && domain;
}

export function isPublicUrl(value) {
  if (!/^https?:\/\/[^/?#]/.test(value) || /[\s\\]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && Boolean(vendorDomain(url.hostname));
  } catch {
    return false;
  }
}

export function isEmail(value) {
  const match = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@([A-Z0-9-]+(?:\.[A-Z0-9-]+)+)$/i.exec(value);
  if (!match || value.indexOf('@') > 64 || value.startsWith('.') || value.includes('..') || value.includes('.@')) return false;
  return validHostname(match[1]);
}

export function isPlainText(value) {
  return typeof value === 'string' && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
}

export function validateSubmission(fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return 'Send one JSON object.';
  for (const key of submissionSchema.required) {
    if (!Object.hasOwn(fields, key)) return 'Missing field: ' + key;
  }
  for (const [key, value] of Object.entries(fields)) {
    if (!Object.hasOwn(submissionSchema.properties, key)) return 'Unexpected field. Check the submission schema.';
    const rule = submissionSchema.properties[key];
    if (!isPlainText(value) || !value.trim() || value !== value.trim() || [...value].length > rule.maxLength) return 'Invalid text for ' + key;
    if (rule.enum && !rule.enum.includes(value)) return 'Unsupported value for ' + key;
    if (rule.pattern && !(new RegExp(rule.pattern)).test(value)) return 'Invalid format for ' + key;
    if (rule.format === 'uri' && !isPublicUrl(value)) return 'Use a public HTTP(S) URL for ' + key;
  }

  if (!isEmail(fields.email) || vendorDomain(fields.email.split('@')[1]) !== vendorDomain(new URL(fields.website).hostname)) {
    return 'Use a contact email at the vendor website domain.';
  }

  if (isSubmissionSpam(fields.name, fields.notes, fields.benchmark_note)) return 'Remove markup or excessive links from the submission.';
  return null;
}

export function isSubmissionSpam(name, ...notes) {
  return /(?:https?:\/\/|www\.|[<>\r\n])/i.test(name) ||
      notes.some(note => note && (/<(?:\/?[a-z][\w:-]*(?=[\s/>]|$)|!--)|\[url[=\]]/i.test(note) ||
        (note.match(/https?:\/\//gi) || []).length > 5));
}
