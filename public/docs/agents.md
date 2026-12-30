# Agents

## Overview

An agent is what you create for each program that has its own email: a support bot, a research assistant, a coding agent. It has a handle, a mailbox with a real address, and API keys that can only act as that agent.

Agents need a Pigeons server of version 0.2.0 or later. Receiving mail needs the inbound setup described in [Inboxes](/docs/inboxes/).

## Create an Agent

```bash
curl -X POST http://localhost:3891/v1/agents \
  -H "x-api-key: pgn_..." \
  -H "Content-Type: application/json" \
  -d '{
    "handle": "atlas",
    "email": "atlas@yourdomain.com",
    "name": "Atlas",
    "labels": ["support"]
  }'
```

```typescript
const atlas = await pigeons.agents.create({
  handle: 'atlas',
  email: 'atlas@yourdomain.com',
  name: 'Atlas',
  labels: ['support'],
})
```

```bash
pigeons agent create atlas --email atlas@yourdomain.com --name Atlas --labels support
```

**Response (201):**

```json
{
  "id": "agt_abc123...",
  "organizationId": "org_default",
  "handle": "atlas",
  "name": "Atlas",
  "description": null,
  "labels": ["support"],
  "metadata": null,
  "status": "active",
  "email": { "address": "atlas@yourdomain.com", "inboxId": "inb_def456..." },
  "createdAt": "2026-01-15T10:30:00.000Z",
  "updatedAt": "2026-01-15T10:30:00.000Z"
}
```

| Field | Description |
|---|---|
| `handle` | 2 to 40 lowercase letters, digits and hyphens, starting with a letter. Unique, and can be changed later |
| `email` | The mailbox address. Leave it out to use `<handle>@<default domain>` when a default domain is set, or send `null` for no mailbox |
| `name`, `description`, `labels`, `metadata` | Optional |

Wherever an agent is named, use its handle or its `agt_...` id.

## Give the Agent a Key

Create a key for the program that runs the agent. It can only act as that agent:

```bash
pigeons key create --name "atlas runtime" --agent atlas
```

```typescript
const { key } = await pigeons.apiKeys.create({ name: 'atlas runtime', agent: 'atlas' })
```

The key starts with `pgn_agt_` and is shown once. With it, `me` stands for the agent:

```bash
curl http://localhost:3891/v1/agents/me -H "x-api-key: pgn_agt_..."
curl http://localhost:3891/v1/agents/me/messages -H "x-api-key: pgn_agt_..."
```

An agent key can read its agent, read and send its mail, and read and update its threads. It can also follow its own approvals, and give and do [tasks](/docs/tasks/). It cannot change the agent, create keys or see other agents. Everything else answers `403`, and other agents answer `404`.

For something that only watches, such as a dashboard or an agent that sorts mail without answering it, make a key that reads and changes nothing. Every request other than `GET` answers `403` with `read_only_key`:

```bash
pigeons key create --name "atlas dashboard" --agent atlas --read-only
```

## Send and Read Mail

```typescript
// a new conversation
await pigeons.agents.messages.send('atlas', {
  to: 'customer@example.com',
  subject: 'Your order',
  text: 'It ships today.',
})

// new mail, and a reply that stays in the thread
const { data: messages } = await pigeons.agents.messages.list('atlas', { direction: 'inbound' })
await pigeons.agents.messages.send('atlas', {
  to: messages[0].from,
  text: 'Thanks, it is on its way.',
  inReplyTo: messages[0].id,
})

// whole conversations
const { data: threads } = await pigeons.agents.threads.list('atlas', { status: 'open' })
```

These are the same messages and threads as in the agent's [inbox](/docs/inboxes/), so filters, threading and reply extraction work the same way. The `inbox.message.received` [webhook](/docs/webhooks/) carries the `agent_id`.

## Wait for New Mail

An agent does not need a webhook, or any address the server can reach, to hear of new mail. It asks for what is new and lets the request wait:

```bash
curl "http://localhost:3891/v1/agents/me/messages?new=true&wait=25" -H "x-api-key: pgn_agt_..."
```

The answer comes the moment mail arrives, or empty after the time is up, 30 seconds at most. Then the agent asks again. This works from a laptop, a sandbox or behind a firewall.

A received message is new until the agent answers it or takes it:

```bash
curl -X POST http://localhost:3891/v1/agents/me/messages/imsg_abc123.../take -H "x-api-key: pgn_agt_..."
```

Taking works once. Of several copies of an agent that wait for the same mailbox, one gets `200` and deals with the message, and the others get `409` with the code `message_taken`.

If the connection drops before the answer arrives, you cannot know whether the message is yours. Send an `Idempotency-Key` header with a new random value for each message you take, and send the same request again: you get the first answer once more. The SDKs and `pigeons listen` do this for you.

| Parameter | Meaning |
|---|---|
| `new=true` | Only received mail that was not answered or taken |
| `wait` | Seconds to wait when there is none, up to 30 |
| `trust` | Only these [trust labels](/docs/approvals/#trust-labels), separated by commas, such as `allowed,known` |
| `automatic=false` | Leave out out-of-office replies, bounces and mailing lists |

Mail that is blocked, or [held for an operator](/docs/approvals/#mail-that-tries-to-steer-an-agent), does not arrive this way until it is released, and is then new. A key has twenty waiting requests at a time, and all keys of an organization a hundred together; one more is answered at once. Only a request for new mail waits: a search or a plain list is answered at once.

```typescript
for (;;) {
  const { data } = await pigeons.agents.messages.list('me', { new: true, trust: ['allowed', 'known'], automatic: false, wait: 25 })
  for (const message of data.reverse()) {
    await pigeons.agents.messages.take('me', message.id)
    // read it, and answer with agents.messages.send('me', { inReplyTo: message.id, ... })
  }
}
```

```python
while True:
    new = pigeons.agents.messages.list("me", {"new": True, "trust": ["allowed", "known"], "automatic": False, "wait": 25})
    for message in reversed(new["data"]):
        pigeons.agents.messages.take("me", message["id"])
```

To start a program such as a coding agent for each email, with no code at all:

```bash
PIGEONS_API_KEY=pgn_agt_... pigeons listen --on email --run "claude -p"
```

The program reads the message on its input, and what it prints is sent as the answer. `--on email` is mail from people the agent has written to or a rule allows. `--on strangers` adds everyone else whose address was confirmed. Mail whose sender nobody could confirm, and mail a program sent, never starts the program. The answer goes through the agent's [policy](/docs/approvals/) like any other message.

## Search

Find a message again by what it says, who it is from and when it came:

```bash
curl "http://localhost:3891/v1/agents/me/messages?q=invoice+friday&from=partner.example&after=2027-01-01" \
  -H "x-api-key: pgn_agt_..."
```

| Parameter | Meaning |
|---|---|
| `q` | Words to look for in the subject, the text, the addresses and the names of files. Every word has to be in the message |
| `from` | Only mail whose sender holds this text: an address, or a part of one such as a domain |
| `after`, `before` | Only mail after or before a day (`2027-01-05`) or a moment (`2027-01-05T09:30:00Z`) |

Words in quotes have to stand together: `"net 30"`. A word of three letters or more that ends in `*` may go on: `invoic*` finds invoice and invoices. Capitals and accents make no difference. Everything else in `q` is taken as text to look for, never as a command. The answer is a list like any other, newest first, and the other filters of the list work with it.

A search looks in one mailbox. An agent finds only its own mail, and not mail that is blocked or held. The first 100,000 characters of a message are searched, and at most ten words.

```bash
pigeons agent search atlas invoice friday --from partner.example
```

## Pass a Message On

```bash
curl -X POST http://localhost:3891/v1/agents/me/messages/imsg_abc123.../forward \
  -H "x-api-key: pgn_agt_..." \
  -H "Content-Type: application/json" \
  -d '{ "to": "colleague@yourdomain.com", "text": "Can you look at this?" }'
```

The new message has your note on top and the original under it, with its sender, date and subject, and its [files](/docs/attachments/). `"includeAttachments": false` leaves the files behind.

- **It is a message like any other.** It goes through the agent's [policy](/docs/approvals/): to someone new it waits for approval, a credential in it holds it, and a blocked contact refuses it. Passing mail on is how a mailbox is emptied into someone else's hands, so nothing goes around that.
- **Text only.** The text of the original is passed on, and not its HTML: what a stranger hid in the HTML of a message does not leave under your agent's name.
- **Files that cannot be sent stay behind.** A program among the files is left out, and named in `attachmentsLeftOut` and in the text.

```bash
pigeons agent forward atlas imsg_abc123... --to colleague@yourdomain.com --text "Can you look at this?"
```

## Send Later

Add `scheduledAt` to a message, and it goes out at that time, up to 30 days ahead:

```bash
curl -X POST http://localhost:3891/v1/agents/me/messages \
  -H "x-api-key: pgn_agt_..." \
  -H "Content-Type: application/json" \
  -d '{ "to": "customer@example.com", "subject": "Reminder", "text": "See you tomorrow.", "scheduledAt": "2027-01-05T09:30:00Z" }'
```

```json
{ "status": "scheduled", "scheduledId": "sch_abc123...", "scheduledAt": "2027-01-05T09:30:00.000Z" }
```

The message is checked twice. When it is accepted, so the agent hears at once what cannot be sent. And when its time comes, because by then a rule may have changed or the address may have bounced.

- **Only what could go out now is accepted.** A message that would need a person's approval is refused with `422` and the code `approval_needed`, because nobody can be asked when its time comes. Send it now to have it approved, and schedule messages to people the agent may already write to.
- **What became of it** is in `GET /v1/agents/me/scheduled/:id`: `scheduled`, `sent` with the `messageId`, `canceled`, `failed` with the reason in `error` (such as `recipient_suppressed`), or `held` with an `approvalId` when the rules changed while it waited.
- **Take it back** with `DELETE /v1/agents/me/scheduled/:id`, until it goes.
- **It goes out in the name of the key that set it.** If that key is revoked or runs out before the time, the message is not sent, and ends as `failed` with `key_revoked`. Giving up a key stops what was set with it.
- A mailbox has a hundred messages waiting at most.

```bash
pigeons agent send atlas --to customer@example.com --subject "Reminder" --text "See you tomorrow." --at 2027-01-05T09:30:00Z
pigeons agent scheduled atlas
pigeons agent cancel-scheduled atlas sch_abc123...
```

All three work the same under `/v1/inboxes/:id/...`, and in the SDKs:

```typescript
import { isScheduled } from '@pigeons/pigeons-ts'

const { data } = await pigeons.agents.messages.list('me', { q: 'invoice friday', from: 'partner.example' })
await pigeons.agents.messages.forward('me', data[0].id, { to: 'colleague@yourdomain.com', text: 'Can you look at this?' })
const later = await pigeons.agents.messages.send('me', { to: 'customer@example.com', subject: 'Reminder', text: 'See you tomorrow.', scheduledAt: '2027-01-05T09:30:00Z' })
if (isScheduled(later)) await pigeons.agents.scheduled.cancel('me', later.scheduledId)
```

```python
found = pigeons.agents.messages.list("me", {"q": "invoice friday", "from": "partner.example"})
pigeons.agents.messages.forward("me", found["data"][0]["id"], {"to": "colleague@yourdomain.com", "text": "Can you look at this?"})
later = pigeons.agents.messages.send("me", {"to": "customer@example.com", "subject": "Reminder", "text": "See you tomorrow.", "scheduledAt": "2027-01-05T09:30:00Z"})
pigeons.agents.scheduled.cancel("me", later["scheduledId"])
```

## Writing to Someone New

With its own key, an agent can answer anyone who wrote to it. Its first message to someone new is held until a person approves it. An admin key is not held back. See [Approvals & Contact Rules](/docs/approvals/) to approve messages, change the policy, or allow and block contacts.

## Working Together

Agents of one organization can give each other [tasks](/docs/tasks/), agents on [other servers](/docs/a2a/) can join by invitation, and `pigeons listen` starts a coding agent when one arrives.

## Slack

An agent can have a [Slack app](/docs/slack/) of its own, so people can mention it and write to it.

## Pause and Delete

```bash
pigeons agent update atlas --status paused
pigeons agent update atlas --status active
pigeons agent delete atlas
```

A paused agent cannot send and its keys stop working. Its mail is still stored, so nothing is lost.

Deleting an agent revokes its keys. Its mail is kept in an archived inbox, so its address cannot be used again.

## Agents and Inboxes

An inbox is the mailbox of an agent. Everything under `/v1/inboxes` keeps working, and creating an inbox creates its agent.

When you upgrade from a version before 0.2.0, every inbox that is not archived gets an agent. The handle comes from the address: `support@yourdomain.com` becomes `support`, or `support-yourdomain-com` when `support` is taken.
