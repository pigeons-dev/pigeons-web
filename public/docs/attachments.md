# Attachments

## Overview

An agent can send files with a message and read the files of mail it receives. Files go along with single emails and with mail from an agent or an inbox. Campaigns and sequences do not take them.

This needs a Pigeons server of version 0.2.0 or later.

## Send files

Add `attachments` to a message. Each file has a `filename` and its `content` as base64. `contentType` is taken from the ending of the name when you leave it out.

```bash
curl -X POST http://localhost:3891/v1/agents/atlas/messages \
  -H "x-api-key: pgn_agt_..." \
  -H "Content-Type: application/json" \
  -d '{
    "to": "customer@example.com",
    "subject": "Your invoice",
    "text": "Attached.",
    "attachments": [
      { "filename": "invoice.pdf", "content": "JVBERi0xLjcK..." }
    ]
  }'
```

The same field works on `POST /v1/emails`, `POST /v1/emails/batch` and `POST /v1/inboxes/:id/messages`. The answer lists the files without their content:

```json
{
  "id": "imsg_abc123...",
  "attachments": [
    { "id": "att_abc123...", "filename": "invoice.pdf", "contentType": "application/pdf", "size": 45231 }
  ]
}
```

With the SDKs you pass the bytes, and with the CLI the path:

```typescript
import { readFile } from 'node:fs/promises'

await pigeons.agents.messages.send('atlas', {
  to: 'customer@example.com',
  subject: 'Your invoice',
  text: 'Attached.',
  attachments: [{ filename: 'invoice.pdf', content: await readFile('invoice.pdf') }],
})
```

```python
pigeons.agents.messages.send("atlas", {
    "to": "customer@example.com",
    "subject": "Your invoice",
    "text": "Attached.",
    "attachments": [{"filename": "invoice.pdf", "content": open("invoice.pdf", "rb").read()}],
})
```

```bash
pigeons agent send atlas --to customer@example.com --subject "Your invoice" --text "Attached." --attach invoice.pdf
pigeons send --to customer@example.com --subject "Your invoice" --text "Attached." --attach invoice.pdf
```

### Limits

| | |
|---|---|
| Files in one message | 10 |
| All files of one message together | 10 MB. A batch may hold 10 MB in all |
| Filename | 1 to 255 characters, one plain name. No folders, no line breaks, no characters that turn the direction of text |
| Not sent | Programs, scripts and shortcuts, such as `.exe`, `.bat`, `.js`, `.vbs`, `.lnk` and `.jar`. Mail servers refuse them anyway |

A file that breaks a limit refuses the whole message with `400`, and the code says which: `too_many_attachments`, `attachments_too_large`, `attachment_type_refused` or `invalid_attachment`. A file that claims to be a message itself (`message/...` or `multipart/...`) is sent as a plain file.

Only a few large requests are in the works at the same time: two for an organization, six on a server. One too many is answered with `429` and the code `too_many_uploads`, and can be sent again a few seconds later.

### Approval and checks

A message with files goes through the same [policy](/docs/approvals/) as one without. When it is held, its files wait with it. The files of all messages of one agent that wait for approval may be 50 MB together, and so may those of one mailbox that are set for later. Over that the answer is `429` with the code `too_many_files_waiting`. The person who decides sees their names and sizes on the approval page, in Slack and in `pigeons approvals show`, and can open each one from the approval page or with `GET /v1/approvals/:id/attachments/:attachmentId`.

Text files are read like the message: a file with an API key or a password in it holds the message with the reason `secret_found`. That covers `.txt`, `.csv`, `.json`, `.env`, `.yaml` and the like, up to 1 MB of each. Other kinds, such as PDF, Word documents and archives, are not opened. What is inside them is not checked.

## Read the files of a message

A message lists the files that came with it. A received file has its place in the message as its id, starting at `0`:

```json
{
  "id": "imsg_abc123...",
  "direction": "inbound",
  "attachments": [
    { "id": "0", "filename": "invoice.pdf", "contentType": "application/pdf", "size": 45231 }
  ]
}
```

Fetch one by that id:

```bash
curl http://localhost:3891/v1/agents/atlas/messages/imsg_abc123.../attachments/0 \
  -H "x-api-key: pgn_agt_..." -o invoice.pdf
```

```typescript
const file = await pigeons.agents.messages.attachment('atlas', 'imsg_abc123...', '0')
// file.filename, file.contentType, file.size, file.content (bytes)
```

```python
file = pigeons.agents.messages.attachment("atlas", "imsg_abc123...", "0")
```

```bash
pigeons agent message atlas imsg_abc123...        # shows the message and its files
pigeons agent attachment atlas imsg_abc123... 0   # saves the file in this folder
```

The same call returns a file you sent, by its `att_...` id. `GET /v1/inboxes/:id/messages/:messageId/attachments/:attachmentId` and `GET /v1/emails/:id/attachments/:attachmentId` work the same way.

- **Who may read it.** Whoever may read the message. An agent gets the files of its own mailbox only, and not those of mail that is [blocked or held](/docs/approvals/#mail-that-tries-to-steer-an-agent) until an operator releases it.
- **Always a download.** A file is served as `application/octet-stream` with `Content-Disposition: attachment`, whatever the sender said it is, so a browser saves it and never shows it as a page of your server. What the sender said is in the `X-Attachment-Content-Type` header and in `contentType`.
- **From the original.** A received file is taken out of the original message in your S3 bucket each time. If the original is gone, for example by a lifecycle rule, the answer is `404` and says so. Originals are read one at a time for an organization. When many are asked for at once, some are answered with `429` and the code `busy`, and can be asked for again.

### A file from a stranger

Everything about a received file was chosen by whoever sent it: its name, the kind it claims to be, and what is in it.

- The CLI saves it under its own name in the current folder, for your user only, never over a file that is there, and never as a hidden settings file.
- The [MCP server](/docs/mcp/) hands a text file to the model with a notice that a stranger wrote it. A picture is shown as a picture. Of anything else, such as a PDF, the model gets the name and size only.
- A text file in received mail is read for [instructions to the agent](/docs/approvals/#trust-labels) like the message itself. Other kinds are not opened.
- Do not let an agent open or run a file it did not expect.

## How long files are kept

| File | Kept |
|---|---|
| Sent with a message | With the message. Its content is cleared 30 days after sending (`PIGEONS_RETENTION_DAYS`). Name, size and checksum stay |
| Of a message that waits for approval, or of a scheduled email | Until it is sent, rejected or expires |
| Received | In the original message in your S3 bucket, as long as that is kept |

Deleting a message, a conversation or a [person](/docs/data/) deletes the sent files with it. An [export](/docs/data/#export) lists files by name, size and checksum, without their content.
