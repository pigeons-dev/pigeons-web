# Data: Keeping, Deleting, Exporting

## Overview

Pigeons runs on your machine and keeps everything in your database and your S3 bucket. This page says what is kept and for how long, how to delete a message, a conversation or a person, and how to take everything out.

This needs a Pigeons server of version 0.2.0 or later.

## What is kept, and for how long

| What | Kept | Change it with |
|---|---|---|
| Mail in mailboxes, sent email, Slack messages, tasks | For ever | `messageRetentionDays` of the organization |
| Contacts, templates, campaigns, rules, the suppression list | Until you delete them | |
| Audit log | 90 days | `PIGEONS_AUDIT_DAYS` |
| Finished jobs, what was sent to webhooks, daily sending counts, scheduled messages that went or were canceled | 30 days | `PIGEONS_RETENTION_DAYS` |
| Approval links, stored answers to repeated requests | Until they run out, a day at most | |
| The original file of each received email, with its attachments | For ever, in your S3 bucket | A lifecycle rule on the bucket |
| Files sent with a message | Content 30 days after sending; name, size and checksum with the message | `PIGEONS_RETENTION_DAYS` |

The server clears out what is too old once a day, and once when it starts.

What is deleted is gone from the tables and from the search index. The database file can still hold its bytes until SQLite uses the space again. To be rid of them for certain, stop the server and run `sqlite3 pigeons.db VACUUM`, which writes the file anew.

## Keep messages for a set time

By default an organization keeps its messages for ever. Set a number of days and older ones are deleted: mail in every mailbox, sent email, Slack messages, tasks that are finished, and held messages that were decided. A conversation goes when its last message does. What still waits for a person is never deleted this way.

```bash
pigeons settings set --keep-messages 90
pigeons settings set --keep-messages forever
```

```bash
curl -X PATCH http://localhost:3891/v1/organization \
  -H "x-api-key: pgn_..." \
  -H "Content-Type: application/json" \
  -d '{ "messageRetentionDays": 90 }'
```

Shortening the time deletes mail at the next daily run, and it cannot be brought back. That is why this setting needs an admin key without scopes.

## Delete a message or a conversation

```bash
pigeons agent delete-message atlas imsg_abc123...
pigeons agent delete-thread atlas thr_abc123...
```

```bash
curl -X DELETE http://localhost:3891/v1/agents/atlas/messages/imsg_abc123... -H "x-api-key: pgn_..."
curl -X DELETE http://localhost:3891/v1/agents/atlas/threads/thr_abc123... -H "x-api-key: pgn_..."
```

The same two calls exist under `/v1/inboxes/:id`. Deleting a conversation deletes every message in it. Only an admin key deletes: an agent cannot remove what it received or sent, so the record of what it did stays whole. Each deletion is written to the audit log, without the text.

## Delete everything about a person

When someone asks you to delete what you hold about them, one call takes their address out of the organization:

```bash
pigeons data erase person@example.com --yes
```

```bash
curl -X POST http://localhost:3891/v1/organization/erase \
  -H "x-api-key: pgn_..." \
  -H "Content-Type: application/json" \
  -d '{ "address": "person@example.com" }'
```

```json
{
  "erased": true,
  "suppressed": true,
  "contacts": 1,
  "messages": 3,
  "emails": 1,
  "approvals": 1,
  "rules": 1,
  "rawMessagesLeftInStorage": 1
}
```

It deletes the contact and its place in sequences, every message from the address or to it, sent email to it, held messages that name it, rules for it, and records that quote it: webhook deliveries and stored answers. In the audit log the address is replaced by `[erased]`.

The address stays on the [suppression list](/docs/sending-protection/), stored as a hash that cannot be read back, so the next campaign does not write to the person you just deleted. Pass `"keepContactable": true`, or `--keep-contactable`, when they want to hear from you again.

What it cannot reach, and you have to do yourself:

- **The original files in S3.** `rawMessagesLeftInStorage` counts the received emails whose original file is still in your bucket. Pigeons never deletes from the bucket. Delete the files there, or set a lifecycle rule that does it after some days.
- **Text that mentions the person.** A message between two other people that quotes the address in its body is not found. Only senders and recipients are matched.
- **Backups** of the database, and what your own systems stored from webhooks.

A message to several people is deleted for all of them when one of them is erased. The call needs an admin key without scopes.

## Export

One call writes everything an organization holds to a JSON file: agents, mailboxes, conversations and messages, sent email, contacts, the suppression list, templates, campaigns, sequences, rules, held messages, tasks, Slack messages, webhooks, domains and the audit log.

```bash
pigeons data export --out acme-export.json
```

```bash
curl http://localhost:3891/v1/organization/export -H "x-api-key: pgn_..." -o acme-export.json
```

Left out on purpose, and named in the file under `notIncluded`:

- API keys, webhook secrets, Slack tokens and the keys of agents on other servers. A copy of a credential is a risk, and you create new ones where the data goes.
- The original files of received mail and their attachments, which are in your S3 bucket already.
- Work in progress: queued jobs, webhook deliveries, approval links.

The file holds mail and addresses in plain text. The CLI writes it readable by your user only and does not replace a file that is already there. The call needs an admin key without scopes, runs once at a time for an organization, and is written to the audit log.

An export is not a backup: it cannot be loaded back into a server. Back up the database file for that, see [Security](/docs/security/#what-you-have-to-do-yourself).

## With the SDKs

```typescript
await pigeons.organization.update({ messageRetentionDays: 90 })
await pigeons.agents.messages.delete('atlas', 'imsg_abc123...')
await pigeons.agents.threads.delete('atlas', 'thr_abc123...')
const result = await pigeons.organization.erase('person@example.com')
const everything = await pigeons.organization.export()
```

```python
pigeons.organization.update({"messageRetentionDays": 90})
pigeons.agents.messages.delete("atlas", "imsg_abc123...")
pigeons.agents.threads.delete("atlas", "thr_abc123...")
result = pigeons.organization.erase("person@example.com")
everything = pigeons.organization.export()
```

`export()` returns the whole export in memory. For an organization with a lot of mail, use the CLI or `curl`, which write it to a file as it arrives.
