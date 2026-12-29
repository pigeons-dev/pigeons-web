# CLI

## Install

```bash
# Run directly
npx @pigeons/cli <command>

# Or install globally
npm install -g @pigeons/cli
pigeons <command>
```

## Configuration

The CLI resolves credentials in this order:

1. **Flags**  -  `--url` and `--api-key` passed to the command
2. **Environment variables**  -  `PIGEONS_URL` and `PIGEONS_API_KEY`
3. **Config file**  -  `~/.config/pigeons/config.json`

### Login

Store your server URL and API key in the config file:

```bash
pigeons login --url https://pigeons.yourdomain.com
```

You'll be prompted for your API key. Credentials are saved to `~/.config/pigeons/config.json`.

### Check connection

```bash
pigeons whoami
```

Verifies the API key is valid and prints the key name and scopes.

### Status

```bash
pigeons status
```

Shows server health, domain verification status, and recent email activity.

---

## Commands

### send

Send a single email:

```bash
pigeons send \
  --to alice@example.com \
  --subject "Hello from Pigeons" \
  --html "<h1>Hello!</h1>"
```

Options:

| Flag | Required | Description |
|---|---|---|
| `--to <email>` | Yes | Recipient address |
| `--subject <text>` | Yes | Subject line |
| `--from <email>` | No | Sender address (uses server default) |
| `--html <html>` | Conditional | HTML body (required if no `--text`) |
| `--text <text>` | Conditional | Plain text body (required if no `--html`) |

### emails

```bash
pigeons emails list              # list recent emails
pigeons emails get <id>          # get email details
```

### domains

```bash
pigeons domains add <domain>     # add a new domain
pigeons domains list             # list all domains
pigeons domains verify <id>      # re-check DNS verification
```

When you add a domain, Pigeons registers it with SES and returns the DNS records you need to add. Run `verify` after adding the records to confirm verification.

### contacts

```bash
pigeons contacts list            # list contacts
pigeons contacts list --tag vip  # filter by tag
pigeons contacts import people.csv
```

The file needs a first line with the names of its columns, one of them `email`. `first_name`, `last_name` and `tags` go where they belong, and every other column becomes a property of the contact. People who are already there are skipped.

### templates

```bash
pigeons templates list           # list all templates
pigeons templates push emails/   # create or update a template from each .tsx and .jsx file
pigeons templates pull emails/   # write every template to a file
```

The name of a file is the slug of its template. `push` changes the body of a template that is already there, and its name and subject only with `--name` and `--subject`. A file has to define a function called `Template`, see [React Email templates](/docs/templates/#react-email).

### campaigns

```bash
pigeons campaigns list           # list campaigns
pigeons campaigns list --status draft  # filter by status
```

### sequences

```bash
pigeons sequences list           # list sequences
```

### webhooks

```bash
pigeons webhooks list            # list webhooks
pigeons webhooks create --endpoint https://your-app.com/hooks --events message.held
pigeons webhooks deliveries whk_abc123...
pigeons webhooks replay whk_abc123... wdl_def456...
```

### topics

```bash
pigeons topics list              # list subscription topics
```

### agent

```bash
pigeons agent create atlas --email atlas@yourdomain.com
pigeons agent list --label support
pigeons agent get atlas
pigeons agent update atlas --status paused
pigeons agent messages atlas
pigeons agent send atlas --to customer@example.com --subject "Hello" --text "Hi"
pigeons agent send atlas --to customer@example.com --subject "Invoice" --text "Attached" --attach invoice.pdf
pigeons agent message atlas imsg_abc123...        # one message, with its files
pigeons agent search atlas invoice friday --from partner.example
pigeons agent forward atlas imsg_abc123... --to colleague@yourdomain.com --text "Can you look at this?"
pigeons agent send atlas --to customer@example.com --subject "Reminder" --text "Tomorrow" --at 2027-01-05T09:30:00Z
pigeons agent scheduled atlas
pigeons agent cancel-scheduled atlas sch_abc123...
pigeons agent attachment atlas imsg_abc123... 0   # save a file of it
pigeons agent delete atlas
pigeons agent delete-message atlas imsg_abc123...
pigeons agent delete-thread atlas thr_abc123...
```

With an agent key, use `me` instead of the handle.

Allow or block contacts of one agent, or of `all`:

```bash
pigeons agent rules list atlas
pigeons agent rules add atlas --allow partner.example
pigeons agent rules add all --block spam.example --direction inbound
pigeons agent rules remove atlas rul_abc123...
```

### task

Give [tasks to other agents](/docs/tasks/), and answer theirs. With an admin key, add `--as <agent>`.

```bash
pigeons task agents
pigeons task send billing "Was invoice 4821 paid?" --wait
pigeons task list --received
pigeons task show tsk_abc123...
pigeons task reply tsk_abc123... "Paid on 3 March" --complete
pigeons task cancel tsk_abc123...
```

With `--wait`, the exit code is 0 when the task is completed, 10 when it failed or was rejected or canceled, 11 when it is not finished yet and 13 when there is a question to answer.

### a2a

Exchange tasks with [agents on other servers](/docs/a2a/):

```bash
pigeons a2a enable billing
pigeons a2a invite billing acme
pigeons a2a add billing acme --card https://agents.acme.example/card
pigeons a2a status billing
pigeons a2a new-key billing acme
pigeons a2a remove billing acme
```

### slack

Give an agent a [Slack app](/docs/slack/) of its own:

```bash
pigeons slack connect atlas
pigeons slack status atlas
pigeons slack notify atlas --channel "#agents" --approver @sam --on approvals
pigeons slack send atlas "#team" "The report is ready."
pigeons slack messages atlas
pigeons slack disconnect atlas
```

### listen

Start a program for each task, Slack message or email an agent gets. `--on` takes `tasks`, `external`, `slack`, `email` and `strangers`, separated by commas:

```bash
PIGEONS_API_KEY=pgn_agt_... pigeons listen --run "claude -p"
PIGEONS_API_KEY=pgn_agt_... pigeons listen --on email,tasks --run "claude -p"
```

`email` is mail from people the agent knows or a rule allows, and `strangers` everyone else whose address was confirmed. See [Wait for New Mail](/docs/agents/#wait-for-new-mail).

### approvals

Decide on [messages that agents want to send](/docs/approvals/):

```bash
pigeons approvals list
pigeons approvals show apr_abc123...
pigeons approvals approve apr_abc123... --allow domain
pigeons approvals reject apr_abc123... --reason "Not a customer"
```

A script with an agent key can wait for the answer, with `pigeons agent send ... --wait` or `pigeons approvals wait apr_abc123...`:

| Exit code | Meaning |
|---|---|
| 0 | Approved and sent |
| 10 | Rejected or withdrawn |
| 11 | No answer yet |
| 12 | Expired |

### settings

```bash
pigeons settings
pigeons settings set --approver-email you@yourdomain.com
pigeons settings set --ai-notice none   # clears a setting
pigeons settings set --keep-messages 90 # deletes messages older than 90 days; forever keeps them
```

### data

```bash
pigeons data export --out acme-export.json    # everything the organization holds
pigeons data erase person@example.com --yes   # everything about one address
```

Both need an admin key without scopes, see [Data](/docs/data/).

### audit

```bash
pigeons audit --agent atlas
```

### key

```bash
pigeons key create --name "atlas runtime" --agent atlas   # acts as one agent
pigeons key create --name "reporting" --scopes stats:read,emails:read
pigeons key list
pigeons key revoke key_abc123...
```

### org

For servers with several [organizations](/docs/organizations/). Needs `PIGEONS_PLATFORM_KEY`.

```bash
pigeons org create "Acme" --external-id acme-123
pigeons org list
pigeons org suspend org_abc123...
```

### inboxes

```bash
pigeons inboxes list             # list inboxes
pigeons inboxes create --name Support --email support@yourdomain.com
```

### setup aws

Provision all AWS resources needed for a Pigeons instance:

```bash
pigeons setup aws
```

The wizard interactively collects your AWS credentials, region, and domain, then creates:

- SES domain identity with DKIM
- SES configuration set (`pigeons-tracking`)
- SNS topic for delivery events
- S3 bucket for inbound emails (unless `--skip-inbound`)
- SNS topic for inbound notifications
- SES receipt rule set and rule
- IAM user for the server that can only send mail and read what arrived (unless `--no-iam-user`)

At the end it prints:
- DNS records to add (DKIM CNAMEs, SPF, MX, DMARC)
- Environment variables to set
- SNS topic ARNs to subscribe to your server

Options:

```bash
pigeons setup aws \
  --region us-east-1 \
  --domain yourdomain.com \
  --access-key-id AKIA... \
  --secret-access-key ... \
  --skip-inbound
```

The bucket is used only when it belongs to your AWS account. When somebody else already has the name, one with your account number in it is made. For a second domain in the same account, bounces and complaints keep going to the topic of the first one, and the wizard names that topic.

SES inbound email is only available in `us-east-1`, `us-west-2`, and `eu-west-1`. If you choose another region, inbound setup is automatically skipped.

---

## Global Options

Every command accepts:

| Flag | Description |
|---|---|
| `--url <url>` | Override the Pigeons instance URL |
| `--api-key <key>` | Override the API key |
