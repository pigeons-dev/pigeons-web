# Webhooks

## Overview

Webhooks deliver real-time notifications when events happen in your Pigeons instance. When an event fires, Pigeons sends a POST request to each registered webhook that subscribes to that event type.

## Event Types

| Event | Fires when |
|---|---|
| `email.sent` | An email is accepted by SES |
| `email.delivered` | SES confirms delivery to the recipient |
| `email.bounced` | SES reports a bounce |
| `email.complained` | SES reports a spam complaint |
| `email.opened` | A recipient opens an email (requires open tracking) |
| `email.failed` | An email fails to send |
| `inbox.message.received` | An inbound email arrives at an inbox |
| `inbox.message.sent` | An outbound email is sent from an inbox |
| `inbox.message.delivered` | The receiving server accepted a message sent from an inbox |
| `inbox.message.bounced` | A message sent from an inbox bounced. `recipients` names who did not get it |
| `inbox.message.complained` | A recipient reported a message sent from an inbox as spam |
| `message.held` | An agent's message waits for a person to approve it |
| `message.approved` | A held message was approved and sent |
| `message.rejected` | A held message was rejected |
| `message.canceled` | A held message was withdrawn |
| `message.expired` | Nobody decided in time, so the message was not sent |
| `message.blocked` | A rule kept an inbound email from an agent |
| `message.review` | Mail was kept from an agent because it looks like an attempt to steer it. Only webhooks of the whole organization get this |
| `message.released` | An operator gave held mail to the agent |
| `thread.limit_reached` | An agent sent too many messages in one thread |
| `task.received` | An agent was given a task |
| `task.updated` | A task got an answer or a new state |
| `task.canceled` | A task was withdrawn |
| `task.limit_reached` | An agent reached a limit on tasks |
| `slack.message.received` | Someone wrote to an agent in Slack |
| `slack.message.sent` | An agent wrote in Slack |
| `slack.disconnected` | An agent's Slack app was removed |
| `contact.created` | A new contact is created |
| `contact.updated` | A contact is updated |
| `contact.unsubscribed` | A contact unsubscribes |
| `campaign.sent` | A campaign starts sending |
| `campaign.completed` | A campaign finishes sending to all recipients |
| `campaign.paused` | A campaign stopped because the organization is paused, its day is full, or its template is gone. `reason` says which |
| `suppression.created` | An address was added to the [suppression list](/docs/sending-protection/) |
| `sending.warning` | Too much of the organization's mail bounced or was reported as spam |
| `sending.paused` | The organization may not send email until it is resumed |
| `sending.resumed` | The organization may send email again |
| `sequence.step.sent` | A sequence step email is sent |

## Create a Webhook

```bash
curl -X POST http://localhost:3891/v1/webhooks \
  -H "x-api-key: pgn_..." \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://your-app.com/webhooks/pigeons",
    "events": ["email.delivered", "email.bounced", "inbox.message.received"]
  }'
```

```typescript
const webhook = await pigeons.webhooks.create({
  url: 'https://your-app.com/webhooks/pigeons',
  events: ['email.delivered', 'email.bounced', 'inbox.message.received'],
})

console.log(webhook.secret) // "whsec_..."  -  only returned on creation
```

A signing secret is auto-generated if you don't provide one (minimum 16 characters). The secret is only returned in the create response. Store it securely. The URL must use https.

To hear about one agent only, pass its handle or id as `agent`.

## Payload Format

Every webhook delivery is a POST request with a JSON body:

```json
{
  "event": "email.delivered",
  "data": {
    "email_id": "msg_abc123...",
    "delivered_at": "2024-01-15T10:30:05.000Z"
  }
}
```

### Headers

| Header | Description |
|---|---|
| `webhook-id` | Unique delivery ID (`wdl_...`). It stays the same when a delivery is retried or replayed |
| `webhook-timestamp` | When this attempt was sent, in seconds since 1970 |
| `webhook-signature` | Signature of the ID, the timestamp and the body |
| `X-Pigeons-Event` | Event type (e.g. `email.delivered`) |
| `X-Pigeons-Signature` | Older signature, of the body only. Deprecated, and removed in 0.3.0. Use `webhook-signature` |

### Example payloads

**email.delivered:**

```json
{
  "event": "email.delivered",
  "data": {
    "email_id": "msg_abc123...",
    "delivered_at": "2024-01-15T10:30:05.000Z"
  }
}
```

**email.bounced:**

```json
{
  "event": "email.bounced",
  "data": {
    "email_id": "msg_abc123...",
    "bounce_type": "Permanent",
    "bounced_at": "2024-01-15T10:30:05.000Z"
  }
}
```

**inbox.message.received:**

```json
{
  "event": "inbox.message.received",
  "data": {
    "agent_id": "agt_abc123...",
    "inbox_id": "inb_abc123...",
    "message_id": "imsg_xyz789...",
    "thread_id": "thr_def456..."
  }
}
```

The payload holds ids, not the message. Fetch it with `GET /v1/inboxes/:id/messages/:messageId`.

**message.held:**

```json
{
  "event": "message.held",
  "data": {
    "approval_id": "apr_abc123...",
    "agent_id": "agt_abc123...",
    "inbox_id": "inb_abc123...",
    "status": "pending"
  }
}
```

**email.opened:**

```json
{
  "event": "email.opened",
  "data": {
    "email_id": "msg_abc123...",
    "opened_at": "2024-01-15T14:22:00.000Z"
  }
}
```

## Signature Verification

Anyone who knows the address of your endpoint can post to it, so check every delivery before you act on it. Both SDKs do it in one call: they check the signature, and refuse a delivery that is more than five minutes old, so a captured one cannot be sent again later. Pass the raw request body, not parsed JSON.

### Node.js

```typescript
import express from 'express'
import { verifyWebhook, WebhookVerificationError } from '@pigeons/pigeons-ts'

app.post('/webhooks/pigeons', express.raw({ type: 'application/json' }), async (req, res) => {
  let event
  try {
    event = await verifyWebhook(req.body, req.headers, process.env.PIGEONS_WEBHOOK_SECRET!)
  } catch (err) {
    if (err instanceof WebhookVerificationError) return res.status(400).send('Invalid signature')
    throw err
  }

  console.log(`Received ${event.event}:`, event.data)
  res.status(200).send('ok')
})
```

### Python

```python
from pigeons import verify_webhook, WebhookVerificationError

try:
    event = verify_webhook(raw_body, request.headers, os.environ["PIGEONS_WEBHOOK_SECRET"])
except WebhookVerificationError:
    abort(400)

print(event["event"], event["data"])
```

Deliveries are signed the [Standard Webhooks](https://www.standardwebhooks.com) way, so its libraries for other languages verify them too.

### Replace a secret

When a secret may have leaked, replace it. The new one is returned once:

```bash
curl -X POST http://localhost:3891/v1/webhooks/whk_abc123.../rotate-secret -H "x-api-key: pgn_..."
```

For the next 24 hours every delivery carries two signatures, one for each secret, and `previousSecretExpiresAt` on the webhook says until when. Give your receiver both secrets, deploy it, and take the old one out after that time:

```typescript
const event = await verifyWebhook(req.body, req.headers, [newSecret, oldSecret])
```

### The older signature

`X-Pigeons-Signature` is the hex HMAC-SHA256 of the body alone. It has no time in it, so a delivery that someone captured can be sent to you again and still verifies. It is only signed with the current secret, and it will be removed in version 0.3.0. Use `webhook-signature`.

## Retry Policy

Failed deliveries are retried with exponential backoff:

| Attempt | Delay |
|---|---|
| 1 | Immediate |
| 2 | 1 minute |
| 3 | 5 minutes |
| 4 | 15 minutes |
| 5 | 1 hour |
| 6 | 3 hours |
| 7 | 6 hours |
| 8 (final) | 12 hours |

A delivery is considered failed if:

- The endpoint returns a non-2xx status code
- The request times out (10 second timeout)
- The connection fails

After the eighth attempt, about 22 hours after the first, the delivery is abandoned. You can still replay it.

### When your endpoint is down

After 10 failures in a row, Pigeons takes your endpoint to be down. It then tries one delivery now and then, at first every minute and later every 15 minutes, and the others wait without using up their attempts. As soon as one arrives, the rest follow within a minute or so. `failingSince` in the webhook says since when nothing arrived, and is `null` otherwise.

When nothing has arrived for three days, the webhook is disabled (status set to `disabled`), and the [audit log](/docs/api-reference/#audit-log) has an entry `webhook.disabled`. A disabled webhook misses the events of that time. Enable it again by updating the webhook:

```bash
curl -X PATCH http://localhost:3891/v1/webhooks/whk_abc123... \
  -H "x-api-key: pgn_..." \
  -H "Content-Type: application/json" \
  -d '{"status": "active"}'
```

## Manage Webhooks

### List

```bash
curl http://localhost:3891/v1/webhooks -H "x-api-key: pgn_..."
```

The list response does not include secrets.

### Update

```bash
curl -X PATCH http://localhost:3891/v1/webhooks/whk_abc123... \
  -H "x-api-key: pgn_..." \
  -H "Content-Type: application/json" \
  -d '{"events": ["email.delivered", "email.bounced", "email.complained"]}'
```

### Deliveries and replay

See what was sent and how your endpoint answered, and send a delivery again:

```bash
pigeons webhooks deliveries whk_abc123...
pigeons webhooks replay whk_abc123... wdl_def456...
```

A replayed delivery keeps its `webhook-id`, so your endpoint can tell that it already handled it.

### Delete

```bash
curl -X DELETE http://localhost:3891/v1/webhooks/whk_abc123... \
  -H "x-api-key: pgn_..."
```

## SSRF Protection

Webhook URLs are validated before every delivery to prevent SSRF attacks. URLs pointing to private IP ranges, localhost, or link-local addresses are rejected.
