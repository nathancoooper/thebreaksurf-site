/**
 * Nightmail transactional email.
 *
 * Nightmail is the estate's email provider (SnailMail runs on it too). It is a
 * plain REST API, so no SDK is needed: POST /v1/emails/send returns 202 with an
 * id. Sending is queued — 202 means accepted, not delivered.
 *
 * Docs: https://nightmail.dev/docs.md
 */

export interface SendEmailInput {
  from: string;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string | string[];
  cc?: string[];
  bcc?: string[];
  headers?: Array<{ name: string; value: string }>;
  /**
   * Nightmail de-duplicates retries carrying the same key. Use a deterministic
   * value (order reference, session id, …) wherever a retry must not resend.
   */
  idempotencyKey?: string;
}

export interface SendEmailResult {
  id: string;
  status?: string;
  provider: 'nightmail';
}

function nightmailBase(): string {
  return (process.env.NIGHTMAIL_URL?.trim() || 'https://nightmail.dev').replace(/\/$/, '');
}

function nightmailKey(): string {
  const key = process.env.NIGHTMAIL_API_KEY?.trim();
  if (!key) throw new Error('NIGHTMAIL_API_KEY is not set');
  return key;
}

function asArray(value: string | string[] | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const key = nightmailKey();
  const to = asArray(input.to);
  if (to.length === 0) throw new Error('Nightmail send requires a recipient');

  const body: Record<string, unknown> = {
    from: input.from,
    to,
    subject: input.subject,
  };
  const replyTo = asArray(input.replyTo);
  if (replyTo.length) body.replyTo = replyTo;
  if (input.cc?.length) body.cc = input.cc;
  if (input.bcc?.length) body.bcc = input.bcc;
  if (input.html) body.html = input.html;
  if (input.text) body.text = input.text;
  if (input.headers?.length) body.headers = input.headers;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  if (input.idempotencyKey) headers['Idempotency-Key'] = input.idempotencyKey;

  const response = await fetch(`${nightmailBase()}/v1/emails/send`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({})) as {
    id?: string;
    status?: string;
    data?: { id?: string; status?: string };
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(data?.error?.message || `Nightmail send failed (${response.status})`);
  }

  const queued = data.data ?? data;
  const id = data.id ?? queued.id;
  if (!id) throw new Error('Nightmail did not return an email id');

  return {
    id,
    status: typeof queued.status === 'string' ? queued.status : data.status,
    provider: 'nightmail',
  };
}
