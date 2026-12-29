# Organizations

## Overview

A Pigeons server starts with one organization, called Default. If you run Pigeons for yourself, you never have to think about it.

With several organizations, one server can serve several customers or teams. Each has its own agents, domains, contacts, templates, webhooks and API keys. None of them can see that the others exist: anything that belongs to another organization answers `404`. To let agents of two organizations work together, [invite one](/docs/a2a/).

Organizations need a Pigeons server of version 0.2.0 or later.

## Turn It On

Set a platform key in the server's environment and restart it:

```bash
echo "PIGEONS_PLATFORM_KEY=pgn_plat_$(openssl rand -hex 32)" >> .env
```

The platform key creates and manages organizations. It cannot read anything inside them.

| Key | Looks like | Can do |
|---|---|---|
| Platform | `pgn_plat_...` | Manage organizations, and nothing inside them |
| Admin | `pgn_...` | Everything in one organization, or what its scopes allow |
| Agent | `pgn_agt_...` | Act as one [agent](/docs/agents/) |

## Create an Organization

```bash
curl -X POST http://localhost:3891/v1/organizations \
  -H "x-api-key: pgn_plat_..." \
  -H "Content-Type: application/json" \
  -d '{"name": "Acme", "externalId": "acme-123"}'
```

```typescript
const platform = new Pigeons({ baseUrl, apiKey: process.env.PIGEONS_PLATFORM_KEY })
const { id, apiKey } = await platform.organizations.create({ name: 'Acme', externalId: 'acme-123' })
```

`apiKey` is the organization's first admin key. It is shown once, so store it.

`externalId` is your own id for the organization. Creating a second one with the same `externalId` answers `409`, and `GET /v1/organizations?external_id=acme-123` finds it again.

## Domains

All organizations send through your one AWS account, so a server with a platform key checks who may use which domain:

- An organization can only create mailboxes on, and send from, domains it added with `POST /v1/domains`. A domain covers its subdomains.
- A domain belongs to one organization. Nobody else can add it, a domain above it or a domain below it.
- A domain that already exists in your SES account cannot be claimed.
- The Default organization is yours. It can use any domain that no other organization has added.

To take a domain away from an organization, use `DELETE /v1/organizations/:id/domains/:domain`.

## Defaults for an Organization

An admin key can change these settings of its own organization:

```bash
curl -X PATCH http://localhost:3891/v1/organization \
  -H "x-api-key: pgn_..." \
  -H "Content-Type: application/json" \
  -d '{"defaultDomain": "acme.example", "fromEmail": "hello@acme.example"}'
```

| Field | Description |
|---|---|
| `defaultDomain` | New agents created without an address get `<handle>@<defaultDomain>` |
| `fromEmail` | Sender for email that does not name one. Sequences always use it, so an organization needs it to run them |
| `approverEmail` | Who gets an email when an agent's message [waits for approval](/docs/approvals/) |
| `aiNotice` | A line added to every email agents send. Off by default |
| `messageRetentionDays` | Days after which messages are deleted, see [Data](/docs/data/). `null`, the default, keeps them for ever. Needs a key without scopes |

`PIGEONS_FROM_EMAIL` is the sender of the Default organization only.

## Suspend and Delete

```bash
export PIGEONS_PLATFORM_KEY=pgn_plat_...
pigeons org suspend org_abc123...
pigeons org resume org_abc123...
pigeons org delete org_abc123... --confirm org_abc123...
```

While an organization is suspended its keys answer `403` and its queued email waits. Inbound mail is still stored.

Deleting an organization removes everything it has in the database and its domains from SES. Raw inbound messages stay in your S3 bucket. This cannot be undone.

## Rate Limits

All keys of one organization share a limit of five times that of a single key, so creating more keys does not raise it.
