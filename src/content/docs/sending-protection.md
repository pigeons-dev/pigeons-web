# Sending Protection

## Overview

Mail that bounces or is reported as spam costs you your reputation as a sender. AWS reviews an SES account when 5% of its mail bounces or 0.1% is reported as spam, and pauses it at 10% or 0.5%. With several organizations on one server, that pause would hit all of them.

Pigeons guards against this in three ways: it stops writing to addresses that bounced or complained, it pauses an organization whose mail comes back too often, and it lets the operator of a server limit how much a new organization sends.

This needs a Pigeons server of version 0.2.0 or later.

## The suppression list

An address goes on the list of an organization when mail to it bounces for good (the address does not exist), when its owner reports a message as spam, or when you add it. A bounce that may pass, such as a full mailbox, does not count.

Every way of sending refuses an address on the list: single emails, mail from an agent or an inbox, campaigns and sequences. The answer is `422` with the code `recipient_suppressed`, and it names the address. Campaigns and sequences leave the address out and go on.

```bash
curl http://localhost:3891/v1/suppressions -H "x-api-key: pgn_..."
```

```json
{
  "data": [
    { "id": "sup_abc123...", "address": "gone@example.com", "reason": "bounce", "detail": "NoEmail", "createdAt": "2027-01-05T09:30:00.000Z" }
  ],
  "has_more": false,
  "next_cursor": null
}
```

| Reason | Meaning |
|---|---|
| `bounce` | The receiving server said the address does not exist |
| `complaint` | The owner of the address reported a message as spam |
| `manual` | You added it |

Add an address, for example when someone asks you to stop writing:

```bash
curl -X POST http://localhost:3891/v1/suppressions \
  -H "x-api-key: pgn_..." \
  -H "Content-Type: application/json" \
  -d '{ "address": "person@example.com", "note": "Asked us to stop" }'
```

Take one off the list with `DELETE /v1/suppressions/:idOrAddress`. If the address bounces again, it comes back and counts against you. A key needs the `suppressions` scope, and an agent key cannot read or change the list.

```bash
pigeons suppressions list
pigeons suppressions add person@example.com --note "Asked us to stop"
pigeons suppressions remove person@example.com
```

## What became of a message

A message sent from a mailbox says what SES reported about it:

| Field | Meaning |
|---|---|
| `deliveryStatus` | `delivered`, `bounced` or `complained`. Empty until SES reports it |
| `failedRecipients` | The recipients that did not get it, or that reported it as spam |

A later report never makes a message look better: when one recipient bounced, a delivery to another does not change `bounced` back. The webhooks `inbox.message.delivered`, `inbox.message.bounced` and `inbox.message.complained` carry the same news, so an agent learns that an address is gone without asking.

## The pause

Pigeons counts, for each organization, how many recipients outside its own domains it wrote to in the last 7 days, and how many of them bounced for good or complained. Mail an organization sends to itself is left out, so it cannot water down the share.

| Share of recipients | Bounced | Reported as spam |
|---|---|---|
| Warning | 2.5% | 0.05% |
| Pause | 5% | 0.1% |

Nothing is judged before 100 such recipients. A warning is a `sending.warning` webhook and an entry in the audit log, at most once a day. A pause refuses every email the organization tries to send with `403` and the code `sending_paused`, and fires `sending.paused`. Mail that was already accepted fails with the same reason. Slack messages and tasks are not affected.

```bash
pigeons sending
```

```text
Sending:     paused since 2027-01-05T09:30:00.000Z, because too much of its mail bounced
Today:       212 recipients, 180 of them outside your domains
Daily limit: none
Last 7 days: 1000 recipients outside your domains, 50 bounced (5.0%), 0 reported as spam (0.00%)
Paused at:   5.0% bounced or 0.10% reported as spam, once 100 outside recipients were written to
```

Find out why the mail came back before you resume: the list of suppressed addresses shows which ones, and usually it is an old or bought list of addresses. Resuming starts the count afresh, so the next bounce does not pause the organization again at once.

```bash
pigeons sending resume              # a server with one organization
pigeons org resume-sending org_abc  # a server with several, with the platform key
```

On a server with several organizations only the platform key pauses and resumes, because the pause protects the others. Read the state with `GET /v1/organization/sending`, or `GET /v1/organizations/:id/sending` with the platform key.

Turn the automatic pause off with `PIGEONS_SENDING_PROTECTION=false`. Bounced addresses are still suppressed.

## The daily limit

The operator of a server can limit how many recipients outside its own domains an organization writes to in a day. Mail to addresses on a domain the organization registered and verified does not count. A domain that is only added, without its DNS records, is not its own. Over the limit the answer is `429` with the code `daily_limit`. A campaign that reaches the limit is paused where it is and fires `campaign.paused`; resume it the next day and it goes on with the contacts that have not got it yet.

A server with one organization has no limit. On a server with several, a new organization starts at 200 a day until the operator changes it:

```bash
pigeons org create "Acme" --daily-limit 1000
pigeons org limit org_abc 5000
pigeons org limit org_abc none
```

```bash
curl -X PATCH http://localhost:3891/v1/organizations/org_abc \
  -H "x-api-key: pgn_plat_..." \
  -H "Content-Type: application/json" \
  -d '{ "dailyRecipientLimit": 5000 }'
```

An agent has limits of its own on everything it sends, see [Approvals & Contact Rules](/docs/approvals/#limits).

## The SES account

SES can keep its own list of bounced and complained addresses for the whole account, and drops mail to them whatever a server asks for. `pigeons setup aws` turns it on. The server says so at startup when it is off.
