# Python SDK

## Install

```bash
pip install pigeons-py
```

## Initialize

```python
from pigeons import Pigeons

pigeons = Pigeons(
    base_url="https://pigeons.yourdomain.com",
    api_key="pgn_your_key_here",
)
```

Both options can be set via environment variables instead:

| Option | Env var | Description |
|---|---|---|
| `base_url` | `PIGEONS_URL` | Pigeons server URL (no default) |
| `api_key` | `PIGEONS_API_KEY` | API key starting with `pgn_` |

Constructor values take precedence over environment variables.

Every method takes a dictionary with the same field names as the API, and returns a dictionary.

---

## Emails

### Send an email

```python
email = pigeons.emails.send({
    "to": "alice@example.com",
    "subject": "Welcome!",
    "html": "<h1>Welcome aboard</h1>",
})

print(email["id"])      # msg_abc123...
print(email["status"])  # "queued"
```

`to` and `cc` also take a list of addresses.

### Send with a template

```python
email = pigeons.emails.send({
    "to": "alice@example.com",
    "templateId": "welcome-email",  # slug or tpl_ ID
    "data": {"name": "Alice", "company": "Acme"},
})
```

### Schedule an email

```python
email = pigeons.emails.send({
    "to": "alice@example.com",
    "subject": "Reminder",
    "text": "Your trial expires tomorrow.",
    "scheduledAt": "2030-06-01T09:00:00Z",
})

pigeons.emails.cancel(email["id"])  # while it is still queued
```

### Get and list emails

```python
email = pigeons.emails.get(email["id"])
print(email["status"])

page = pigeons.emails.list({"limit": 10, "status": "delivered"})
for email in page["data"]:
    print(email["id"], email["subject"], email["status"])

if page["has_more"]:
    next_page = pigeons.emails.list({"cursor": page["next_cursor"]})
```

### Batch send

```python
results = pigeons.emails.batch([
    {"to": "alice@example.com", "subject": "Hi Alice", "text": "Hello!"},
    {"to": "bob@example.com", "subject": "Hi Bob", "text": "Hello!"},
])
```

### Idempotent sends

```python
email = pigeons.emails.send(
    {"to": "alice@example.com", "subject": "Order #123", "text": "Thank you"},
    idempotency_key="order-123-confirmation",
)
```

---

## Contacts

```python
contact = pigeons.contacts.create({
    "email": "alice@example.com",
    "firstName": "Alice",
    "lastName": "Smith",
    "tags": ["newsletter", "beta"],
    "properties": {"plan": "pro"},
})

contact = pigeons.contacts.get("alice@example.com")  # by email or ID
pigeons.contacts.update(contact["id"], {"tags": ["newsletter", "vip"]})
page = pigeons.contacts.list({"tag": "newsletter", "limit": 50})
```

### Batch create

```python
result = pigeons.contacts.batch([
    {"email": "carol@example.com", "firstName": "Carol", "tags": ["import"]},
    {"email": "bob@example.com", "firstName": "Bob", "tags": ["import"]},
])
print(result["created"], result["skipped"])
```

### Unsubscribe, resubscribe and delete

```python
pigeons.contacts.unsubscribe(contact["id"])
pigeons.contacts.resubscribe(contact["id"])
pigeons.contacts.delete("carol@example.com")
```

---

## Templates

```python
template = pigeons.templates.create({
    "slug": "welcome-email",
    "name": "Welcome Email",
    "subject": "Welcome, {{name}}!",
    "body": "<h1>Welcome to {{company}}</h1><p>Hi {{name}},</p>",
    "sampleData": {"name": "Alice", "company": "Acme"},
})

preview = pigeons.templates.preview("welcome-email", {"name": "Alice", "company": "Acme"})
print(preview["subject"])  # "Welcome, Alice!"

pigeons.templates.update("welcome-email", {"subject": "Hello, {{name}}!"})
```

---

## Campaigns

```python
campaign = pigeons.campaigns.create({
    "name": "Product Launch",
    "templateId": template["id"],
    "templateData": {"company": "Acme"},
    "audienceFilter": {"tags": {"contains": "newsletter"}},
})

pigeons.campaigns.send(campaign["id"], scheduled_at="2030-06-01T09:00:00Z")  # or now, without a time
pigeons.campaigns.cancel(campaign["id"])

print(pigeons.campaigns.get(campaign["id"])["stats"])
```

`pause` and `resume` work on a campaign that is being sent.

---

## Sequences

```python
sequence = pigeons.sequences.create({
    "name": "Onboarding",
    "steps": [
        {"type": "email", "templateId": template["id"], "subject": "Welcome!"},
        {"type": "delay", "delayDuration": "1d"},
        {"type": "email", "templateId": template["id"], "subject": "Getting Started"},
    ],
})

pigeons.sequences.activate(sequence["id"])
enrollment = pigeons.sequences.enroll(sequence["id"], contact["id"])
page = pigeons.sequences.enrollments(sequence["id"], status="active")
```

---

## Agents

```python
pigeons.agents.create({"handle": "atlas", "email": "atlas@yourdomain.com"})
pigeons.agents.messages.send("atlas", {"to": "user@example.com", "subject": "Hello", "text": "Hi"})
messages = pigeons.agents.messages.list("atlas", {"direction": "inbound"})["data"]

# a key that can only act as this agent
key = pigeons.api_keys.create({"name": "atlas runtime", "agent": "atlas"})["key"]
as_atlas = Pigeons(base_url="https://pigeons.yourdomain.com", api_key=key)
as_atlas.agents.messages.list("me")

# the first message to someone new waits for a person
result = as_atlas.agents.messages.send("me", {"to": "new@example.com", "subject": "Hello", "text": "Hi"})
if result.get("status") == "held":
    pigeons.approvals.approve(result["approvalId"], {"allow": "address"})
    print(as_atlas.approvals.wait(result["approvalId"])["status"])  # "approved"
```

More in [Agents](/docs/agents/), [Tasks Between Agents](/docs/tasks/) and [Approvals & Contact Rules](/docs/approvals/).

---

## Inboxes

```python
inbox = pigeons.inboxes.create({
    "name": "Support",
    "emailAddress": "support@yourdomain.com",
    "webhookUrl": "https://your-app.com/webhooks/email",
})

sent = pigeons.inboxes.messages.create(inbox["id"], {
    "to": "customer@example.com",
    "subject": "Your ticket",
    "text": "Thanks for reaching out.",
})  # add "inReplyTo" with a message ID to answer in its thread

messages = pigeons.inboxes.messages.list(inbox["id"], {"direction": "outbound", "limit": 10})["data"]
message = pigeons.inboxes.messages.get(inbox["id"], sent["id"])

threads = pigeons.inboxes.threads.list(inbox["id"], {"status": "open"})["data"]
thread = pigeons.inboxes.threads.get(inbox["id"], sent["threadId"])
pigeons.inboxes.threads.update(inbox["id"], sent["threadId"], {"status": "closed"})

pigeons.inboxes.set_catch_all(inbox["id"])
pigeons.inboxes.pause(inbox["id"])
pigeons.inboxes.resume(inbox["id"])
```

---

## Webhooks

```python
webhook = pigeons.webhooks.create({
    "url": "https://your-app.com/webhooks/pigeons",
    "events": ["email.delivered", "email.bounced", "inbox.message.received"],
})

# The secret is only returned on creation
print(webhook["secret"])  # "whsec_..."
```

---

## Domains

```python
domain = pigeons.domains.add({"domain": "example.com"})
print(domain["records"])  # DNS records to add

verified = pigeons.domains.verify(domain["id"])
print(verified["verificationStatus"])
```

---

## Error Handling

All errors extend `PigeonsError`:

```python
from pigeons import PigeonsError, NotFoundError, AuthError, RateLimitError

try:
    pigeons.emails.get("msg_nonexistent")
except NotFoundError as e:
    print(e)              # "Email 'msg_nonexistent' not found"
    print(e.status_code)  # 404
    print(e.code)         # "not_found"
except PigeonsError as e:
    print(f"API error: {e}")
```

Error classes:

| Class | Status | When |
|---|---|---|
| `PigeonsError` | varies | Base class for all errors |
| `ValidationError` | 400 | Invalid request parameters |
| `AuthError` | 401 | Missing or invalid API key |
| `NotFoundError` | 404 | Resource not found |
| `RateLimitError` | 429 | Rate limit exceeded |
