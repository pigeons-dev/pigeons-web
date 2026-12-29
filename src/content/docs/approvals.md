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
| | `rules_only` | It sees only mail from verified senders that a rule allows |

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

Verified means that DMARC passed, or, for a domain without DMARC, that SPF passed for exactly the domain in From. The From line must also name one address and nothing else that looks like one. `warnings` lists what looked odd, and never blocks a message:

| Warning | Meaning |
|---|---|
| `sender_check_failed` | The mail failed DMARC, so replies need approval |
| `hidden_text` | The HTML holds text a person would not see |
| `invisible_characters` | The text holds characters that do not show |
| `reply_to_differs` | Replies would go to another domain than the sender's |
| `truncated` | The message was longer than 1 MB of text or HTML, and only the start is kept |

`automatic` is `true` for out-of-office replies, bounces and mailing lists. An agent should not answer those.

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
