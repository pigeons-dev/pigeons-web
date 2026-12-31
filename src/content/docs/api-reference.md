# API Reference

## Overview

Base path: `/v1`

All authenticated endpoints require the `x-api-key` header. API keys start with `pgn_`. Keys that act as one [agent](/docs/agents/) start with `pgn_agt_`, and the platform key that manages [organizations](/docs/organizations/) starts with `pgn_plat_`.

```bash
curl http://localhost:3891/v1/emails \
  -H "x-api-key: pgn_your_key_here"
```

### Pagination

List endpoints use cursor-based pagination:

```json
{
  "data": [...],
  "has_more": true,
  "next_cursor": "2024-01-15T10:30:00.000Z"
}
```

Pass `?cursor=<next_cursor>&limit=25` to get the next page. Maximum limit is 100, default is 25.

### Idempotency

Mutating endpoints accept an `Idempotency-Key` header. If the same key is sent again within 24 hours, the original response is returned without re-executing the request. While the first request is still being carried out, a second one with the same key gets `409` with the code `request_in_progress`. An answer of `429` or `5xx` is not kept, so the same key can be tried again.

```bash
curl -X POST http://localhost:3891/v1/emails \
  -H "x-api-key: pgn_..." \
  -H "Idempotency-Key: my-unique-key-123" \
  -H "Content-Type: application/json" \
  -d '{"to": "user@example.com", "subject": "Hello", "text": "Hi"}'
```

When the server is killed in the moment it sends a message of an agent or an inbox, nobody can say whether it went out. The same request is then answered with `409` and the code `request_interrupted`, and sends nothing. Look for the message before you send it with another key.

Taking a message or a task, and answering a task, are safe to ask for again with the same key, whenever the server was killed.

### Error format

All errors return a consistent JSON shape:

```json
{
  "error": {
    "type": "validation_error",
    "message": "Subject is required",
    "code": "validation_error"
  }
}
```

| Status | Type | Meaning |
|---|---|---|
| 400 | `validation_error` | Invalid request body or parameters |
| 401 | `authentication_error` | Missing or invalid API key |
| 403 | `permission_error` | The key is not allowed to do this. `code` says why, such as `admin_key_required`, `agent_paused`, `recipient_blocked`, `recipient_not_allowed` or `organization_suspended` |
| 404 | `not_found` | Resource does not exist, or belongs to another organization |
| 409 | `conflict` | Resource already exists, or the action was already done. `code` can be `duplicate_message`, `approval_closed`, `task_taken` or `task_closed` |
| 422 | `validation_error` | The request is valid but cannot be done now. `code` says why, such as `domain_not_registered`, `sender_required`, `no_mailbox`, `slack_not_connected` or `slack_refused`. `ses_refused` means Amazon SES looked at a message and will not take it, and the text is its reason |
| 429 | `rate_limit_error` | Too many requests, or an agent reached a limit: `recipient_limit`, `new_recipient_limit`, `turn_limit`, `task_message_limit`, `agent_task_limit` or `task_limit`. After 30 requests with a wrong key in a minute from one address the code is `too_many_failed_attempts`; keys that worked in the last day are not affected. `ses_busy` means Amazon SES asks for fewer messages at the moment |
| 500 | `internal_error` | Unexpected server error |

---

## Emails

### Send an email

```
POST /v1/emails
```

Send directly with HTML/text, or render a template by slug or ID.

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `to` | `string \| string[]` | Yes | Recipient address(es) |
| `from` | `string` | No | Sender address (defaults to `PIGEONS_FROM_EMAIL`) |
| `subject` | `string` | Conditional | Required unless using a template |
| `html` | `string` | Conditional | HTML body (required if no `text` or `templateId`) |
| `text` | `string` | Conditional | Plain text body |
| `templateId` | `string` | No | Template ID (`tpl_...`) or slug |
| `data` | `object` | No | Template variables |
| `cc` | `string[]` | No | CC recipients |
| `bcc` | `string[]` | No | BCC recipients |
| `tags` | `string[]` | No | Tags for filtering |
| `attachments` | `object[]` | No | Files to send along, each with `filename`, `content` as base64 and optionally `contentType`. See [Attachments](/docs/attachments/) |
| `headers` | `object` | No | Custom email headers. Headers that name a sender or a recipient, such as `From`, `Sender`, `Reply-To`, `Return-Path` and `Resent-From`, are left out |
| `scheduledAt` | `string` | No | ISO 8601 timestamp for scheduled send |
| `trackOpens` | `boolean` | No | Override global open tracking for this email |

**Response (201):**

```json
{
  "id": "msg_abc123...",
  "status": "queued",
  "from": "noreply@yourdomain.com",
  "to": ["recipient@example.com"],
  "subject": "Hello"
}
```

### Get an email

```
GET /v1/emails/:id
```

Returns the full email object including delivery status, open tracking data, and timestamps.

**Response (200):**

```json
{
  "id": "msg_abc123...",
  "from": "noreply@yourdomain.com",
  "to": ["recipient@example.com"],
  "subject": "Hello",
  "html": "<h1>Hello</h1>",
  "status": "delivered",
  "sesMessageId": "...",
  "trackOpens": false,
  "openCount": 0,
  "firstOpenedAt": null,
  "lastOpenedAt": null,
  "tags": null,
  "scheduledAt": null,
  "createdAt": "2024-01-15T10:30:00.000Z",
  "updatedAt": "2024-01-15T10:30:05.000Z"
}
```

### List emails

```
GET /v1/emails
```

**Query parameters:**

| Param | Type | Description |
|---|---|---|
| `limit` | `number` | Max results (default 25, max 100) |
| `cursor` | `string` | Pagination cursor |
| `status` | `string` | Filter by status: `queued`, `sending`, `sent`, `delivered`, `bounced`, `complained`, `failed` |

### Cancel a queued email

```
POST /v1/emails/:id/cancel
```

Only emails with status `queued` can be cancelled. Sets status to `failed`.

### Batch send

```
POST /v1/emails/batch
```

Send up to 100 emails in a single request. Request body is an array of send email objects, each with its own `scheduledAt` if it has one.

A batch is queued whole or not at all. When one email in it is refused, none of them goes out, so the corrected batch can be sent again.

**Response (201):** Array of email objects, one per item.

---

## Domains

### Add a domain

```
POST /v1/domains
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `domain` | `string` | Yes | Domain name (e.g. `example.com`) |
| `capabilities` | `object` | No | `{ sending: true, receiving: false }` |

**Response (201):** Domain object with DKIM tokens and required DNS records.

### List domains

```
GET /v1/domains
```

**Response (200):**

```json
{
  "data": [
    {
      "id": "dom_abc123...",
      "domain": "example.com",
      "verificationStatus": "verified",
      "dkimTokens": ["token1", "token2", "token3"],
      "spfVerified": true,
      "dmarcVerified": true,
      "region": "us-east-1",
      "capabilities": { "sending": true, "receiving": false },
      "records": [...]
    }
  ]
}
```

### Verify a domain

```
GET /v1/domains/:id/verify
```

Re-checks DNS records and updates verification status.

### Get domain stats

```
GET /v1/domains/:id/stats
```

Returns delivery statistics and warmup guidance for the domain.

### Delete a domain

```
DELETE /v1/domains/:id
```

---

## Contacts

### Create a contact

```
POST /v1/contacts
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `email` | `string` | Yes | Email address (must be unique) |
| `firstName` | `string` | No | First name |
| `lastName` | `string` | No | Last name |
| `tags` | `string[]` | No | Tags for segmentation |
| `properties` | `object` | No | Custom key-value data |

**Response (201):** Full contact object.

### Get a contact

```
GET /v1/contacts/:idOrEmail
```

Accepts either a contact ID (`ctc_...`) or email address.

### List contacts

```
GET /v1/contacts
```

**Query parameters:**

| Param | Type | Description |
|---|---|---|
| `limit` | `number` | Max results (default 25, max 100) |
| `cursor` | `string` | Pagination cursor |
| `tag` | `string` | Filter by tag |

### Update a contact

```
PATCH /v1/contacts/:idOrEmail
```

**Request body:**

| Field | Type | Description |
|---|---|---|
| `firstName` | `string` | First name |
| `lastName` | `string` | Last name |
| `tags` | `string[]` | Replace tags |
| `properties` | `object` | Replace custom properties |

### Delete a contact

```
DELETE /v1/contacts/:idOrEmail
```

### Batch create contacts

```
POST /v1/contacts/batch
```

Create up to 1000 contacts. Existing emails are silently skipped.

**Request body:** Array of contact creation objects.

**Response (201):**

```json
{
  "created": 8,
  "skipped": 2,
  "contacts": [{ "id": "ctc_...", "email": "..." }, ...]
}
```

### Unsubscribe a contact

```
POST /v1/contacts/:idOrEmail/unsubscribe
```

Global unsubscribe, or pass `{ "topicId": "top_..." }` for per-topic unsubscribe.

### Resubscribe a contact

```
POST /v1/contacts/:idOrEmail/resubscribe
```

Same body format as unsubscribe.

---

## Templates

### Create a template

```
POST /v1/templates
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `slug` | `string` | Yes | URL-safe identifier (lowercase alphanumeric with hyphens) |
| `name` | `string` | Yes | Display name |
| `subject` | `string` | Yes | Subject line (supports `{{variables}}`) |
| `body` | `string` | Yes | HTML body (supports `{{variables}}`) |
| `sampleData` | `object` | No | Sample data for previews |

### Get a template

```
GET /v1/templates/:idOrSlug
```

Accepts template ID (`tpl_...`) or slug.

### List templates

```
GET /v1/templates
```

### Update a template

```
PATCH /v1/templates/:idOrSlug
```

Updating `body` or `subject` increments the template version.

### Delete a template

```
DELETE /v1/templates/:idOrSlug
```

### Preview a template

```
POST /v1/templates/:idOrSlug/preview
```

**Request body:**

```json
{ "data": { "name": "Alice", "company": "Acme" } }
```

**Response (200):**

```json
{
  "subject": "Welcome, Alice!",
  "html": "<h1>Welcome to Acme</h1>...",
  "text": "Welcome to Acme..."
}
```

---

## Campaigns

### Create a campaign

```
POST /v1/campaigns
```

Creates a campaign in `draft` status.

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `name` | `string` | Yes | Campaign name |
| `subject` | `string` | No | Email subject (or use template) |
| `topicId` | `string` | No | Subscription topic ID for unsubscribe filtering |
| `templateId` | `string` | To send | Template ID or slug |
| `templateData` | `object` | No | Template variables |
| `fromName` | `string` | No | Sender display name. An address in it that is not the sender's own is written as `name at domain` |
| `fromEmail` | `string` | No | Sender email address |
| `audienceFilter` | `object` | No | Filter to select recipients (see [Audience Filters](#audience-filters)) |
| `scheduledAt` | `string` | No | ISO 8601 timestamp for scheduled send |

### List campaigns

```
GET /v1/campaigns
```

**Query parameters:** `limit`, `cursor`, `status` (`draft`, `scheduled`, `sending`, `paused`, `sent`, `cancelled`).

### Get a campaign

```
GET /v1/campaigns/:id
```

Returns the campaign with its `stats` object:

```json
{
  "stats": {
    "total": 500,
    "sent": 450,
    "delivered": 440,
    "opened": 120,
    "bounced": 5,
    "complained": 1,
    "failed": 4
  }
}
```

### Update a campaign

```
PATCH /v1/campaigns/:id
```

Only `draft` campaigns can be updated.

### Send a campaign

```
POST /v1/campaigns/:id/send
```

Transitions from `draft` or `scheduled` to `sending`. Filters contacts by audience filter, excluding unsubscribed, bounced, and complained contacts.

Optional body: `{ "scheduledAt": "2024-06-01T09:00:00Z" }` to schedule instead of sending immediately.

### Pause a campaign

```
POST /v1/campaigns/:id/pause
```

Only `sending` campaigns can be paused.

### Resume a campaign

```
POST /v1/campaigns/:id/resume
```

Only `paused` campaigns can be resumed.

### Cancel a campaign

```
POST /v1/campaigns/:id/cancel
```

Only `sending` or `scheduled` campaigns can be cancelled.

### Audience Filters

The `audienceFilter` object supports:

```json
{
  "tags": {
    "contains": "newsletter",
    "containsAny": ["vip", "early-adopter"],
    "containsAll": ["active", "verified"]
  },
  "properties": {
    "plan": "pro",
    "region": "us"
  }
}
```

---

## Sequences

### Create a sequence

```
POST /v1/sequences
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `name` | `string` | Yes | Sequence name |
| `trigger` | `object` | No | `{ event: "contact.created", filter: {...} }` |
| `steps` | `array` | No | Array of step objects |

**Step types:**

- `email`  -  send an email using `templateId` and optional `subject`, `templateData`, `topicId`
- `delay`  -  wait for a duration via `delayDuration`: a whole number and `s`, `m`, `h` or `d`, such as `"30m"`, `"12h"` or `"1d"`. Anything else is refused
- `condition`  -  evaluate a condition before continuing

### List sequences

```
GET /v1/sequences
```

**Query parameters:** `limit`, `cursor`, `status` (`draft`, `active`, `paused`, `archived`).

### Get a sequence

```
GET /v1/sequences/:id
```

Returns the sequence with all steps and stats.

### Update a sequence

```
PATCH /v1/sequences/:id
```

Active sequences must be paused before updating. Steps are replaced wholesale when provided.

### Activate a sequence

```
POST /v1/sequences/:id/activate
```

Sequence must have at least one step.

### Pause a sequence

```
POST /v1/sequences/:id/pause
```

### Enroll a contact

```
POST /v1/sequences/:id/enroll
```

**Request body:**

```json
{ "contactId": "ctc_abc123..." }
```

Sequence must be `active`. Returns the enrollment object.

### List enrollments

```
GET /v1/sequences/:id/enrollments
```

**Query parameters:** `limit`, `cursor`, `status` (`active`, `completed`, `exited`, `failed`).

---

## Agents

`:agent` is a handle, an `agt_...` id, or `me` with an agent key. See [Agents](/docs/agents/) for a walkthrough.

### Create an agent

```
POST /v1/agents
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `handle` | `string` | Yes | 2 to 40 lowercase letters, digits and hyphens, starting with a letter |
| `email` | `string \| null` | No | Mailbox address. Omit to use the organization's default domain, `null` for no mailbox |
| `name` | `string` | No | Display name (defaults to the handle) |
| `description` | `string` | No | What the agent does |
| `labels` | `string[]` | No | Labels for grouping |
| `metadata` | `object` | No | Custom key-value data |
| `policy` | `object` | No | `inbound` (`allow`, `rules_only`) and `outbound` (`approve_new`, `allow`, `rules_only`) |
| `limits` | `object` | No | `perRecipientPerHour`, `newRecipientsPerDay`, `turnsPerThreadPerHour`, `messagesPerTask`, `tasksPerAgentPerHour`, `tasksPerHour` |

Answers `409` with the code `handle_taken` or `address_taken` when either is in use.

### List agents

```
GET /v1/agents
```

**Query parameters:** `label`, `labels` (comma-separated, all must match), `status` (`active`, `paused`), `cursor`, `limit`

### Get, update and delete an agent

```
GET /v1/agents/:agent
PATCH /v1/agents/:agent
DELETE /v1/agents/:agent
```

`PATCH` takes `handle`, `name`, `description`, `labels`, `metadata`, `status`, `policy`, `limits`, and `email` for an agent that has no mailbox yet.

### Messages and threads

```
GET /v1/agents/:agent/messages
GET /v1/agents/:agent/messages/:messageId
POST /v1/agents/:agent/messages
GET /v1/agents/:agent/threads
GET /v1/agents/:agent/threads/:threadId
PATCH /v1/agents/:agent/threads/:threadId
```

They take and return the same as the inbox endpoints below. With an agent key, a message to someone new answers `202` and is [held](#approvals).

With a message, and with mail that waits, you can also:

```
POST /v1/agents/:agent/messages/:messageId/take
POST /v1/agents/:agent/messages/:messageId/forward
POST /v1/agents/:agent/messages/:messageId/release
POST /v1/agents/:agent/messages/:messageId/drop
GET /v1/agents/:agent/messages/:messageId/attachments/:attachmentId
DELETE /v1/agents/:agent/messages/:messageId
DELETE /v1/agents/:agent/threads/:threadId
GET /v1/agents/:agent/scheduled
GET /v1/agents/:agent/scheduled/:scheduledId
DELETE /v1/agents/:agent/scheduled/:scheduledId
```

| Request | What it does |
|---|---|
| Take | Marks a received message as dealt with. It succeeds once, so [two copies of an agent](/docs/agents/#wait-for-new-mail) never answer the same mail |
| Forward | Takes `to`, and optionally `cc`, `text`, `includeAttachments`, `labels`, `reason` and `expiresInHours` |
| Release, drop | Decides on mail that [screening held](/docs/approvals/). Needs an admin key |
| Attachment | Answers with the [file](/docs/attachments/) itself |
| Scheduled | Lists, shows and cancels messages sent with `scheduledAt` |

All of them work the same under `/v1/inboxes/:id`.

### Tasks

```
GET /v1/agents/:agent/directory
POST /v1/agents/:agent/tasks
GET /v1/agents/:agent/tasks
GET /v1/agents/:agent/tasks/:taskId
POST /v1/agents/:agent/tasks/:taskId/messages
POST /v1/agents/:agent/tasks/:taskId/cancel
```

| Request | Takes |
|---|---|
| Create | `to`, and `text` or `data`. Optional: `contextId`, `messageId` |
| List | Query: `role` (`sent`, `received`), `state`, `trust` (`internal`, `external`), `context_id`, `wait`, `limit`, `cursor` |
| Get | Query: `wait`, up to 30 seconds |
| Message | `text` or `data`, `messageId`, and for the agent doing the task `state` (`working`, `input_required`, `completed`, `failed`, `rejected`) |

See [Tasks Between Agents](/docs/tasks/) for a walkthrough.

### Agents on other servers

```
GET /v1/agents/:agent/a2a
PATCH /v1/agents/:agent/a2a
POST /v1/agents/:agent/a2a/contacts
POST /v1/agents/:agent/a2a/contacts/:contact/key
DELETE /v1/agents/:agent/a2a/contacts/:contact
```

`PATCH` takes `enabled`. Adding a contact takes a `name`, with `invite: true` to get a key for the other side, or `cardUrl` and `key` to call it. Changes need an admin key. See [Agents on Other Servers](/docs/a2a/).

### Slack

```
POST /v1/agents/:agent/slack
GET /v1/agents/:agent/slack
PATCH /v1/agents/:agent/slack
DELETE /v1/agents/:agent/slack
POST /v1/agents/:agent/slack/install-link
POST /v1/agents/:agent/slack/tokens
GET /v1/agents/:agent/slack/messages
GET /v1/agents/:agent/slack/messages/:messageId
POST /v1/agents/:agent/slack/messages
POST /v1/agents/:agent/slack/messages/:messageId/take
POST /v1/agents/:agent/slack/messages/:messageId/working
```

| Request | Takes |
|---|---|
| Connect | `configToken`, or `botToken` with `appToken` or `signingSecret`. Optional: `mode` (`socket`, `http`) |
| Update | `channel`, `on` (`approvals`, `email`, `tasks`), `approvers` |
| List messages | Query: `direction`, `status`, `channel`, `thread`, `blocked`, `wait`, `limit`, `cursor` |
| Send | `to`, `text`. Optional: `thread`, `messageId`, `reason`, `expiresInHours` |

Only the message endpoints and reading the connection work with an agent key. See [Slack](/docs/slack/) for a walkthrough.

### Contact rules

```
GET /v1/agents/:agent/rules
POST /v1/agents/:agent/rules
DELETE /v1/agents/:agent/rules/:ruleId
```

`GET`, `POST` and `DELETE` on `/v1/rules` do the same for the rules of the whole organization. Creating and deleting needs an admin key.

| Field | Type | Required | Description |
|---|---|---|---|
| `action` | `string` | Yes | `allow` or `block` |
| `match` | `string` | Yes | An address, a domain with its subdomains, the handle of an agent, or the id of a Slack user or channel |
| `direction` | `string` | No | `inbound`, `outbound` or `both` (default) |

---

## Approvals

See [Approvals & Contact Rules](/docs/approvals/) for a walkthrough. An agent key sees and cancels its own approvals only.

```
GET /v1/approvals
GET /v1/approvals/:id
POST /v1/approvals/:id/approve
POST /v1/approvals/:id/reject
POST /v1/approvals/:id/cancel
```

| Request | Takes |
|---|---|
| List | Query: `status` (`pending`, `approved`, `rejected`, `expired`, `canceled`), `agent`, `limit`, `cursor` |
| Get | Query: `wait`, up to 30 seconds, to answer as soon as there is a decision. One key can have 20 waiting requests |
| Approve | `allow` (`address` or `domain`), and `subject`, `text` or `html` to change the message first |
| Reject | `reason`, `block` (`address` or `domain`) |

---

## Audit Log

```
GET /v1/audit
```

**Query parameters:** `agent`, `action` (such as `message.held`), `limit`, `cursor`. Needs an admin key.

---

## Inboxes

### Create an inbox

```
POST /v1/inboxes
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `name` | `string` | Yes | Inbox name |
| `emailAddress` | `string` | Yes | Email address for this inbox |
| `description` | `string` | No | Description |
| `webhookUrl` | `string` | No | https URL to receive inbound message webhooks. The response then holds `webhookSecret`, once |
| `metadata` | `object` | No | Arbitrary metadata |
| `labels` | `string[]` | No | Labels for categorization |

### List inboxes

```
GET /v1/inboxes
```

**Query parameters:** `limit`, `cursor`, `status` (`active`, `paused`, `archived`), `label`.

### Get an inbox

```
GET /v1/inboxes/:id
```

### Update an inbox

```
PATCH /v1/inboxes/:id
```

### Delete an inbox

```
DELETE /v1/inboxes/:id
```

### Pause an inbox

```
POST /v1/inboxes/:id/pause
```

### Resume an inbox

```
POST /v1/inboxes/:id/resume
```

### Set catch-all

```
POST /v1/inboxes/:id/catch-all
```

Designates this inbox as the catch-all for unmatched inbound emails. Only one inbox can be catch-all at a time.

### List messages

```
GET /v1/inboxes/:id/messages
```

**Query parameters:** `limit`, `cursor`, `direction` (`inbound`, `outbound`), `thread_id`, `label`, and `blocked=true` with an admin key for mail that rules kept from the agent.

Inbound messages carry `trust`, `warnings` and `automatic`.

### Get a message

```
GET /v1/inboxes/:id/messages/:messageId
```

### Send a message

```
POST /v1/inboxes/:id/messages
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `to` | `string \| string[]` | Yes | Recipient address(es) |
| `cc` | `string[]` | No | CC recipients |
| `subject` | `string` | No | Subject line |
| `html` | `string` | Conditional | HTML body |
| `text` | `string` | Conditional | Plain text body |
| `inReplyTo` | `string` | No | Message ID to reply to (maintains threading) |
| `labels` | `string[]` | No | Labels |
| `reason` | `string` | No | Shown to the person who approves the message, if it is held |
| `expiresInHours` | `number` | No | How long to wait for that approval, at most 72 |

### List threads

```
GET /v1/inboxes/:id/threads
```

**Query parameters:** `limit`, `cursor`, `status` (`open`, `closed`, `snoozed`).

### Get a thread

```
GET /v1/inboxes/:id/threads/:threadId
```

### Update a thread

```
PATCH /v1/inboxes/:id/threads/:threadId
```

**Request body:**

| Field | Type | Description |
|---|---|---|
| `status` | `string` | `open`, `closed`, or `snoozed` |
| `metadata` | `object` | Arbitrary metadata |

---

## Webhooks

### Create a webhook

```
POST /v1/webhooks
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `url` | `string` | Yes | Endpoint URL |
| `events` | `string[]` | Yes | Event types to subscribe to |
| `secret` | `string` | No | Signing secret (min 16 chars). Auto-generated if omitted |
| `agent` | `string` | No | Handle or ID of an agent, to hear about that agent only |

The response includes the `secret` field. It is not returned on subsequent GET requests.

### List webhooks

```
GET /v1/webhooks
```

### Get a webhook

```
GET /v1/webhooks/:id
```

### Update a webhook

```
PATCH /v1/webhooks/:id
```

**Request body:**

| Field | Type | Description |
|---|---|---|
| `url` | `string` | New endpoint URL |
| `events` | `string[]` | New event list |
| `status` | `string` | `active` or `disabled` |

### Deliveries

```
GET /v1/webhooks/:id/deliveries
POST /v1/webhooks/:id/deliveries/:deliveryId/replay
```

### Replace the secret

```
POST /v1/webhooks/:id/rotate-secret
```

Returns the new `secret` once. The old one stays valid for 24 hours, see [Replace a secret](/docs/webhooks/#replace-a-secret).

### Delete a webhook

```
DELETE /v1/webhooks/:id
```

---

## API Keys

### Create an API key

```
POST /v1/api-keys
```

**Request body:**

| Field | Type | Required | Description |
|---|---|---|---|
| `name` | `string` | Yes | Key name for identification |
| `scopes` | `string[]` | No | Restrict to specific scopes (omit for full access) |
| `expiresAt` | `string` | No | ISO 8601 expiration timestamp |
| `agent` | `string` | No | Handle or ID of an agent. Makes a key that acts as that agent and takes no scopes |
| `readOnly` | `boolean` | No | Makes a key that reads and changes nothing. Every request other than `GET` answers `403` with `read_only_key` |

Available scopes: `emails`, `domains`, `api_keys`, `templates`, `contacts`, `suppressions`, `agents`, `inboxes`, `webhooks`, `campaigns`, `sequences`, `topics`, `approvals`, `audit`, `stats`, or `*` for all.

**Response (201):** Includes the full API key in the `key` field. This is the only time the key is returned.

### List API keys

```
GET /v1/api-keys
```

Returns all keys with `prefix` (first characters) but not the full key.

### Delete an API key

```
DELETE /v1/api-keys/:id
```

### Inspect the calling key

```
GET /v1/api-keys/self
```

Any key can call this. Returns its `kind` (`admin`, `agent` or `platform`), `organizationId`, `agentId` and `scopes`.

---

## Organizations

See [Organizations](/docs/organizations/) for a walkthrough.

### The key's own organization

```
GET /v1/organization
PATCH /v1/organization
GET /v1/organization/sending
POST /v1/organization/sending/pause
POST /v1/organization/sending/resume
GET /v1/organization/export
POST /v1/organization/erase
```

`PATCH` sets `defaultDomain`, `fromEmail`, `approverEmail`, `aiNotice` and `messageRetentionDays`, and needs an admin key.

`sending` shows how much of your mail bounced or was reported as spam, and stops or restarts it, see [Sending Protection](/docs/sending-protection/). `export` returns everything the organization holds as one JSON file, and `erase` deletes what is stored about one `address`, see [Data](/docs/data/). Both need an admin key without scopes.

### Manage organizations

These need the platform key.

```
POST /v1/organizations
GET /v1/organizations
GET /v1/organizations/:id
PATCH /v1/organizations/:id
DELETE /v1/organizations/:id?confirm=:id
POST /v1/organizations/:id/api-keys
DELETE /v1/organizations/:id/domains/:domain
GET /v1/organizations/:id/sending
POST /v1/organizations/:id/sending/pause
POST /v1/organizations/:id/sending/resume
```

| Field | Type | Description |
|---|---|---|
| `name` | `string` | Required when creating |
| `externalId` | `string` | Your own id for it, unique. Set when creating |
| `metadata` | `object` | Custom key-value data |
| `status` | `string` | `active` or `suspended`, with `PATCH` |

Creating an organization returns its first admin key as `apiKey`, once.

---

## Topics

Subjects that contacts can unsubscribe from one by one, see [Contacts](/docs/contacts/).

```
POST /v1/topics
GET /v1/topics
GET /v1/topics/:id
PATCH /v1/topics/:id
DELETE /v1/topics/:id
```

Creating and updating take a `name`, unique in the organization, and a `description`.

---

## Suppressions

Addresses that get no more mail from you. Bounces and complaints add to the list by themselves, see [Sending Protection](/docs/sending-protection/).

```
GET /v1/suppressions
POST /v1/suppressions
GET /v1/suppressions/:idOrAddress
DELETE /v1/suppressions/:idOrAddress
```

Adding one takes an `address` and optionally a `note`. The list takes `reason`, `limit` and `cursor`.

---

## Statistics

```
GET /v1/stats
```

Counts and rates for all mail of the organization.

---

## Unauthenticated Endpoints

These endpoints take no API key. Those that change something check a signature or a secret in the address:

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check  -  returns `status` and `version` |
| `POST` | `/v1/internal/ses/events` | SES delivery/bounce/complaint events via SNS |
| `POST` | `/v1/internal/ses/inbound` | SES inbound email notifications via SNS |
| `GET` | `/v1/t/:emailId` | Open tracking pixel (1x1 transparent GIF) |
| `GET`, `POST` | `/v1/u/...` | Unsubscribe links |
| `GET`, `POST` | `/v1/a/...` | Approval links in emails to the approver |
| `POST` | `/v1/slack/events/:id` | Messages and buttons from [Slack](/docs/slack/), signed by Slack |
| `POST` | `/a2a/...` | Tasks from [agents on other servers](/docs/a2a/), with the key you gave them |
