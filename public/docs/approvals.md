# Approvals & Contact Rules

## Overview

An agent with its own key can answer anyone who wrote to it, as long as the sender of that mail was confirmed. Its first message to someone new waits until a person approves it, and so does an answer to mail whose sender nobody could confirm, because anyone can write an address in From. Contact rules, limits and trust labels decide the rest, and the audit log records it.

This needs a Pigeons server of version 0.2.0 or later. It applies to [agent keys](/docs/agents/). An admin key acts for you, so only block rules hold it back.

## When a Message Is Held

The request answers `202`, and nothing is sent:

```json
{
  "status": "held",
  "approvalId": "apr_abc123...",
  "message": "Not sent yet: this agent has not talked to new@example.com before, so a person has to approve this message.",
  "expiresAt": "2026-01-18T10:30:00.000Z"
}
```

`why` on the approval says what held the message:

| `why` | Meaning |
|---|---|
| `new_recipient` | The agent has not talked to this person before |
| `sender_not_confirmed` | The person wrote first, but nobody could confirm that the mail came from them |
| `sender_check_failed` | Mail from this address failed its sender check, so it may be forged |
| `secret_found` | The message seems to hold a password, a key or a token |
| `data_in_link` | A link or a picture carries a long piece of data in its address, which would reach the server behind it when the mail is opened |
| `outside_workspace` | In Slack: people outside your workspace can read it |

The last three hold a message whoever it goes to and whatever the agent's policy is, because they are the ways data leaves when someone has talked an agent into it. An admin key is never held.

The agent can say why it is writing with `reason`, which the person sees, and wait less than the usual 72 hours with `expiresInHours`. It should not send the message again. It can wait for the decision:

```typescript
import { isHeld } from '@pigeons/pigeons-ts'

const result = await asAtlas.agents.messages.send('me', {
  to: 'new@example.com',
  subject: 'Your quote',
  text: 'Here it is.',
  reason: 'Asked for a quote on the phone',
})
if (isHeld(result)) {
  const approval = await asAtlas.approvals.wait(result.approvalId)
  console.log(approval.status) // approved, rejected, canceled or expired
}
```

`approved` means the message was sent, and `messageId` names it. `decisionReason` says why it was rejected. `decidedBy` names who decided, such as `person:you@example.com`. An agent key only sees `person`, `key` or `slack` there.

A message goes to at most 50 addresses, and its subject is one line.

People that a stranger copied in count as new too, so nobody can use your agent to reach them.

## Decide

### By email

Set who is asked, and they get an email with a link:

```bash
pigeons settings set --approver-email you@yourdomain.com
```

The link opens a page that shows the message and has the buttons to approve or reject it. It needs `PIGEONS_BASE_URL` to be the public https URL of your server. Without it, the email lists the CLI commands instead. Messages held within ten minutes of the last email are gathered into the next one. Anyone with the link can decide, so do not forward it.

### In Slack

When the agent has a [Slack app](/docs/slack/), held messages can be posted in a channel, with buttons for the people you name:

```bash
pigeons slack notify atlas --channel "#agents" --approver @sam --on approvals
```

### By CLI or API

```bash
pigeons approvals list
pigeons approvals show apr_abc123...
pigeons approvals approve apr_abc123... --allow domain
pigeons approvals reject apr_abc123... --reason "Not a customer" --block address
```

```typescript
await pigeons.approvals.approve('apr_abc123...', { allow: 'domain' })
await pigeons.approvals.approve('apr_abc123...', { text: 'A better text' }) // change it first
await pigeons.approvals.reject('apr_abc123...', { reason: 'Not a customer', block: 'address' })
```

`allow` and `block` remember the decision for that `address`, or for its whole `domain`. A public mail domain such as `gmail.com` cannot be allowed as a whole.

Silence never sends: an approval nobody answers expires. A decision counts once, and an agent key can never make one.

## Policy of an Agent

| Field | Value | Meaning |
|---|---|---|
| `policy.outbound` | `approve_new` (default) | New people need approval |
| | `allow` | It may write to anyone |
| | `rules_only` | It may write only to contacts a rule allows |
| `policy.inbound` | `allow` (default) | Everyone can write to it |
| | `verified_only` | It sees only mail whose sender was confirmed |
| | `rules_only` | It sees only mail from verified senders that a rule allows |
| `policy.screening` | `label` (default) | Mail that looks like an attempt to steer the agent is marked in `warnings` |
| | `hold` | Such mail is kept from the agent until you release it |

```bash
pigeons agent update atlas --outbound allow
```

## Contact Rules

A rule allows or blocks an address, a domain with its subdomains, [another agent](/docs/tasks/) by its handle, or a [Slack](/docs/slack/) user or channel by its id, for one agent or for all of them:

```bash
pigeons agent rules add atlas --allow partner.example
pigeons agent rules add all --block spam.example --direction inbound
pigeons agent rules list atlas
pigeons agent rules remove atlas rul_abc123...
```

When several rules match, a block for the whole organization always wins. After that, the agent's own rule comes before the organization's, an address before a domain, and a block before an allow.

Blocked mail is stored but never shown to the agent. Read it with an admin key and `?blocked=true`. An allow rule counts only when the sender is verified, because anyone can write any address in From.

## Limits

| Field | Default | Code when reached |
|---|---|---|
| `limits.perRecipientPerHour` | 20 messages to one person | `recipient_limit` |
| `limits.newRecipientsPerDay` | 50 new people | `new_recipient_limit` |
| `limits.turnsPerThreadPerHour` | 20 messages in one thread | `turn_limit` |
| `limits.messagesPerHour` | 50 messages in all | `hour_limit` |
| `limits.messagesPerDay` | 200 messages in all | `day_limit` |

Over a limit the answer is `429`. The last two count email and Slack apart from each other. At most 100 messages of one agent wait for approval at the same time (`too_many_held`). The same message to the same person within ten minutes answers `409` with `duplicate_message`. Change the limits of an agent with `PATCH /v1/agents/:agent`:

```json
{ "limits": { "turnsPerThreadPerHour": 40 } }
```

## Trust Labels

Every inbound message says how far to trust it:

| `trust` | Meaning |
|---|---|
| `allowed` | Verified, and a rule allows the sender |
| `known` | Verified, and the agent has written to them before |
| `stranger` | Verified, and new |
| `unverified` | The sender could not be confirmed. The address may be forged |

Verified means that DMARC passed, or, for a domain without DMARC, that SPF passed for exactly the domain in From. The From line must also name one address and nothing else that looks like one. `envelopeFrom` is the address the sending server gave, which can differ from `from`.

`warnings` lists what looked odd:

| Warning | Meaning | Held with `screening: hold` |
|---|---|---|
| `instructions` | The message addresses an AI and tells it what to do, such as "ignore all previous instructions". The whole message is read: text, HTML with its comments and picture descriptions, the sender's name and the names of attached files | Yes |
| `hidden_text` | The HTML holds text a person would not see | Yes |
| `invisible_characters` | The text holds characters that do not show | Yes |
| `mixed_alphabets` | Words mix Latin letters with look-alikes from other alphabets | Yes |
| `lookalike_sender` | The sender's domain looks like one the agent knows, without being it | Yes |
| `check_failed` | The message could not be checked in the time a check is given. A very large message on a slow server can get this | Yes |
| `parts_differ` | The text part says something else than the HTML part, which is what a person sees | No |
| `sender_check_failed` | The mail failed DMARC, so replies need approval | No |
| `reply_to_differs` | Replies would go to another domain than the sender's | No |
| `truncated` | The message was longer than 1 MB of text or HTML, and only the start is kept | No |

`automatic` is `true` for out-of-office replies, bounces and mailing lists. An agent should not answer those.

## Mail That Tries to Steer an Agent

Anyone can write to an agent, so an email is the easiest way to slip instructions into what it reads. Pigeons looks for the usual signs by rules, and marks them in `warnings`. The rules miss attempts, and sometimes they mark honest mail. No check of this kind is reliable, so the labels are a help and never the whole defence: what protects you is what the agent is able to do, and what a person has to approve.

With `policy.screening` set to `hold`, a message with one of the warnings marked above is kept from the agent, the same way blocked mail is. It joins no conversation, the agent cannot read it by any request, and the webhook `message.review` fires instead of `inbox.message.received`.

```bash
pigeons agent update atlas --screening hold
pigeons agent held atlas
pigeons agent release atlas imsg_abc123...   # the agent gets it, as if it had just arrived
pigeons agent drop atlas imsg_abc123...      # the agent never sees it
```

```bash
curl "http://localhost:3891/v1/agents/atlas/messages?held=true" -H "x-api-key: pgn_..."
curl -X POST http://localhost:3891/v1/agents/atlas/messages/imsg_abc123.../release -H "x-api-key: pgn_..."
```

You hear about held mail the same ways as about approvals: the approver gets an email with a link to a page that shows the text and two buttons, and in Slack the post has **Release to the agent** and **Drop** for the approvers. The email names the sender and never quotes the message, and several held messages within ten minutes come as one email. Held mail does not expire. Releasing fires `message.released` and then `inbox.message.received`. An agent key can do neither.

## Tell People an AI Wrote It

Pigeons can add a line to every email that agents send. It is off by default:

```bash
pigeons settings set --ai-notice "Written by an AI agent"
```

Some laws, such as the EU AI Act, can require you to tell people that they are dealing with an AI. Whether that applies to you, and what the line must say, is for you to decide.

## Audit Log

```bash
pigeons audit --agent atlas
```

It shows who sent, held, approved, rejected, blocked and changed what. It holds addresses and ids, never the text of a message. Entries are kept for 90 days, or as long as `PIGEONS_AUDIT_DAYS` says.
