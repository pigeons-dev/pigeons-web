# Security

## Overview

Pigeons gives agents a way to write to people and be written to, and that is exactly what an attacker wants to get hold of. This page says what the server does about it, what it leaves to you as the operator, and what it does not protect against.

It describes a server of version 0.2.0 or later.

## Who may do what

Every request carries an API key. Keys are stored as SHA-256 hashes and shown once, when they are created.

| Key | Starts with | May |
|---|---|---|
| Platform | `pgn_plat_` | Create, limit and remove [organizations](/docs/organizations/). Set in the environment, never stored |
| Admin | `pgn_` | Everything in one organization, or only the scopes it was given |
| Agent | `pgn_agt_` | Act as one [agent](/docs/agents/): its mail, tasks and Slack, under its policy |
| Outside agent | `pgn_a2a_` | Give tasks to one agent over [A2A](/docs/a2a/), nothing else |

- A key can be limited to scopes, made read-only, and given a day on which it ends. A key made with another key never gets more than that key has.
- An agent key cannot change its own policy, approve its own messages, read held mail, delete messages, or see another agent.
- Deleting a person, exporting everything and shortening how long messages are kept need an admin key without scopes.
- Thirty requests a minute with a wrong key from one address, and that address waits. Requests with a working key are not held up by it.

Each organization sees only its own rows. Every query in the server names the organization it is for, and a test fails the build when one does not.

## What is stored, and how

| What | Where | How |
|---|---|---|
| Messages, contacts, rules, the audit log | Your database | Plain text |
| Webhook secrets, Slack credentials, keys for other servers | Your database | Encrypted with `PIGEONS_ENCRYPTION_KEY`, when you set one |
| API keys | Your database | As hashes |
| The original of each received email, with attachments | Your S3 bucket | As SES wrote it |

The database file is created readable by the server's user only. For how long each kind of record is kept, and how to delete or export it, see [Data](/docs/data/).

## What is logged

The server's output says what it did, and not what was said. It holds no message text, no subject and no API key, with one exception: the first admin key is printed once, the first time a server starts without `PIGEONS_API_KEY`. Take it from there and clear that output.

When sending fails, the error from SES or Slack can quote an address. The log keeps the domain and replaces the rest, as in `***@example.com`.

The [audit log](/docs/approvals/#audit-log) is a table, not output. It records who did what: keys created, messages held and approved, policies changed, people erased, exports made. It names addresses, because that is its use, and is cleared after 90 days.

## Mail that comes in

- **It really comes from SES.** The two endpoints that take mail and delivery reports check the signature of every notification, and accept only topics of your AWS account or those in `PIGEONS_SNS_TOPIC_ARNS`.
- **Size.** A message that is too large or cannot be read is dropped, and long text is cut at 1 MB. The checks on a message are limited in time, so one email cannot stall the server.
- **Spam and viruses.** Mail that SES marks as failing its spam or virus scan is not delivered to a mailbox.
- **Who sent it.** Every message carries a [trust label](/docs/approvals/#trust-labels). A sender counts as confirmed when DMARC passed, or SPF passed for exactly the domain in From. A From line with two addresses, or one made to look like another, is not confirmed.
- **What it says.** `warnings` marks hidden text, invisible characters, look-alike letters and domains, and text that tells an AI what to do. With `screening: hold`, such mail waits for a person, see [Mail That Tries to Steer an Agent](/docs/approvals/#mail-that-tries-to-steer-an-agent).
- **How it arrives.** An agent can wait for new mail on a request of its own, so nothing outside has to reach the agent. Mail that is blocked or held never arrives that way.
- **Who may write.** An agent's [inbound policy and rules](/docs/approvals/#policy-of-an-agent) keep mail from the agent before it reads it. Blocked and held mail is not readable with an agent key by any request.

## Mail that goes out

- **A person in between.** By default an agent's first message to someone new [waits for approval](/docs/approvals/). So does a reply to mail whose sender failed the check.
- **Secrets.** A message from an agent that holds an API key, a private key or a password is held, in email and in Slack, and a task that carries one to an agent on another server is refused. So is an email or Slack message with a link or picture whose address carries a long encoded value. That is how data leaves through an email.
- **Limits.** An agent has [limits](/docs/approvals/#limits) for each recipient, for new recipients, and for everything it sends in an hour and a day.
- **Reputation.** Bounced addresses are not written to again, and an organization whose mail comes back too often is paused, see [Sending Protection](/docs/sending-protection/).
- **Your domains only.** On a server with several organizations, a sender address must be on a domain that organization registered. No organization can send as another.
- **One sender.** The name of a sender cannot read as somebody else's address, and an API call cannot add a `Sender` or `Resent-From` header. SES would send both.

## Other protections

- **Templates** run in a sandbox without access to files, the network or the server's memory, on a thread of their own, for three seconds at most.
- **Webhooks** are [signed](/docs/webhooks/#signature-verification) with a time stamp, and a secret can be replaced without a gap. Pigeons does not call addresses inside your network, see [SSRF Protection](/docs/webhooks/#ssrf-protection). The same holds for agents on other servers.
- **Repeated requests.** With an `Idempotency-Key`, a request that is sent twice, or twice at the same moment, runs once.
- **Rate limits** for each key and route, and for pages that take no key by caller address.
- **Approval links** are long random values, stored as hashes. They work for a limited time, and the page asks for a click before anything is decided, so a mail scanner that opens links approves nothing.
- **MCP over HTTP** at `/mcp` asks for a key with every request and keeps nothing between requests. Its tools call the server's own API with that key, so it grants nothing the key does not have.
- **Open tracking** is off unless you turn it on.

## What you have to do yourself

1. **Put HTTPS in front.** Pigeons serves HTTP. Use a reverse proxy, and set `PIGEONS_TRUST_PROXY`, see [Self-Hosting](/docs/self-hosting/#https).
2. **Set `PIGEONS_ENCRYPTION_KEY`** before you create webhooks or connect Slack, and keep a copy somewhere else. Without the key, what it encrypted cannot be read again.
3. **Protect the database.** It holds every message in plain text. Keep it on an encrypted disk, and treat its backups the same way.
4. **Back it up.** While the server runs, use `(umask 077; sqlite3 pigeons.db "VACUUM INTO 'copy.db'")`. It copies one moment of the database, and mail goes on meanwhile. The copy must not exist yet, and only your user can read it. Do not use `.backup` for this: it starts again whenever the server stores something, so on a busy server it never ends. Copying the file is only right when the server is stopped: while it runs, the latest messages are in `pigeons.db-wal` beside it. An [export](/docs/data/#export) is not a backup.
5. **Close the S3 bucket.** No public access, and a lifecycle rule if received mail should not stay for ever.
6. **Give AWS only what is needed.** `pigeons setup aws` creates a user with a narrow policy. Do not run the server with an administrator's AWS key.
7. **Hand out narrow keys.** An agent gets an agent key, a dashboard a read-only key, a script the scopes it needs. Give keys an end date where you can.
8. **Name an approver,** and decide for each agent whether suspicious mail is labelled or held.
9. **Keep the server current.** Fixes go into the latest release only.

## What Pigeons does not protect against

- **An agent that follows what it reads.** The labels and the hold catch the usual attempts to steer an agent by email, not all of them. No such check is reliable, here or anywhere. Give an agent only the tools and the reach it needs, and keep approval on for what must not go wrong.
- **Someone who has an admin key.** There are no user accounts and no second factor. Whoever holds the key holds the organization.
- **Someone who can read the disk.** Messages are not encrypted in the database.
- **Dangerous attachments and links.** Pigeons passes on what SES let through, serves every file as a download, and reads only text files for instructions and credentials. What is inside a PDF, a document or an archive is not checked. Do not let an agent open or run what a stranger sent.
- **HTML from strangers.** The `html` of a received message is what the sender wrote. Clean it before you show it in a browser.
- **A sender who is who they say, and lies.** A confirmed sender is not a trustworthy one.
- **More than one server.** Rate limits, and the guard against repeated requests at the same moment, are kept in the memory of one process.

## Report a vulnerability

Please do not open a public issue. Report it privately on GitHub: open the **Security** tab of the [repository](https://github.com/pigeons-dev/pigeons/security/advisories/new) and choose **Report a vulnerability**. You get an answer within 48 hours.
