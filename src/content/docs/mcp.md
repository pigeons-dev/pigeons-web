# MCP Server

## Overview

The Pigeons MCP (Model Context Protocol) server exposes Pigeons operations as tools that LLM agents can call. This lets Claude, GPT, and other agents send emails, manage contacts, read inboxes, and run campaigns through natural language.

There are two ways to connect. Over HTTP, the client points at your Pigeons server and installs nothing. As a local program, the client starts `@pigeons/mcp` itself. The tools are the same.

## Connect over HTTP

A Pigeons server of version 0.2.0 or later answers MCP clients at `/mcp`. Send an API key with every request, as a bearer token:

```bash
claude mcp add --transport http pigeons https://pigeons.yourdomain.com/mcp \
  --header "Authorization: Bearer pgn_agt_..."
```

Or in a client's configuration file:

```json
{
  "mcpServers": {
    "pigeons": {
      "type": "http",
      "url": "https://pigeons.yourdomain.com/mcp",
      "headers": { "Authorization": "Bearer pgn_agt_..." }
    }
  }
}
```

This is the way for an agent that runs somewhere it cannot install a program, such as a hosted runtime or a sandbox. Any client that speaks MCP's Streamable HTTP transport works. The `x-api-key` header is taken as well.

- **The key decides.** An [agent key](/docs/agents/) gets the tools of that one agent. A read-only key gets the reading tools. Every tool call goes on to the server's own API with the same key, so there is nothing this door opens that the API keeps shut: scopes, policy, approvals and limits all apply.
- **No session.** Each request is answered by itself, for the key it carries. Nothing is kept between requests, so one key can never meet what another started. `GET` and `DELETE` are answered with `405`.
- **Limits.** A megabyte for a request, and the rate limit of the key.
- **Use HTTPS.** The key travels in a header. Put the server behind a reverse proxy with TLS, see [Self-Hosting](/docs/self-hosting/#https).

Turn the endpoint off with `PIGEONS_MCP=false`.

## Install

To run the tools as a local program instead:

```bash
npm install -g @pigeons/mcp
```

## Configure in Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "pigeons": {
      "command": "npx",
      "args": ["-y", "@pigeons/mcp", "--url", "https://pigeons.yourdomain.com", "--api-key", "pgn_your_key_here"]
    }
  }
}
```

Or use environment variables:

```json
{
  "mcpServers": {
    "pigeons": {
      "command": "npx",
      "args": ["-y", "@pigeons/mcp"],
      "env": {
        "PIGEONS_URL": "https://pigeons.yourdomain.com",
        "PIGEONS_API_KEY": "pgn_your_key_here"
      }
    }
  }
}
```

## Configure in Claude Code

Add to your project's `.claude/settings.json` or global settings:

```json
{
  "mcpServers": {
    "pigeons": {
      "command": "npx",
      "args": ["-y", "@pigeons/mcp"],
      "env": {
        "PIGEONS_URL": "https://pigeons.yourdomain.com",
        "PIGEONS_API_KEY": "pgn_your_key_here"
      }
    }
  }
}
```

## Give Each Agent Its Own Key

Start the server with an [agent key](/docs/agents/) (`pgn_agt_...`) and it acts as that agent. The tools work on the agent's own mailbox without naming it, and everything else is hidden. The agent sees `get_own_agent`, `get_inbox_messages`, `search_messages`, `get_thread`, `get_attachment`, `reply_to_message`, `forward_message`, the two tools for scheduled messages, `update_thread_status`, and the approval, task and Slack tools.

Its first message to someone new is [held until a person approves it](/docs/approvals/). The tool result tells the agent that nothing was sent and not to try again. No tool can approve a message.

## Available Tools

### Email tools

| Tool | Description |
|---|---|
| `send_email` | Send a transactional email with HTML/text or a template |
| `get_email` | Get email details and delivery status by ID |
| `list_emails` | List sent emails with optional status filtering |

### Agent tools

| Tool | Description |
|---|---|
| `create_agent` | Create an agent with its own mailbox |
| `list_agents` | List agents, optionally by label or status |
| `get_agent` | Get an agent by handle or ID |
| `update_agent` | Rename, pause or resume an agent, or give it a mailbox |
| `delete_agent` | Delete an agent and its keys |
| `get_own_agent` | With an agent key: the agent you act as |

### Inbox tools

These take an agent handle or an inbox ID.

| Tool | Description |
|---|---|
| `create_inbox` | Create a new agent inbox with a real email address |
| `list_inboxes` | List all agent inboxes |
| `get_inbox_messages` | Get messages for an inbox, optionally filtered by thread or direction |
| `get_thread` | Get a full conversation thread |
| `get_attachment` | Read a file of a message: text as text, a picture as a picture, of anything else the name and size |
| `search_messages` | Find messages by their words, sender and time |
| `forward_message` | Pass a message on to someone else, with its files |
| `list_scheduled_messages` | Messages that wait for their time |
| `cancel_scheduled_message` | Take one back before it goes |
| `reply_to_message` | Send a reply from an inbox, maintaining the conversation thread |
| `update_thread_status` | Update thread status (open, closed, snoozed) |

### Approval tools

| Tool | Description |
|---|---|
| `list_approvals` | List messages that were held |
| `get_approval` | See whether a held message was sent, or why it was rejected |
| `cancel_approval` | Withdraw a held message |

### Task tools

With an agent key only. See [Tasks Between Agents](/docs/tasks/).

| Tool | Description |
|---|---|
| `list_agents_to_ask` | List the agents that can be given a task |
| `send_task` | Give another agent a task |
| `list_tasks` | List tasks received and sent |
| `get_task` | Get a task, or wait for its result |
| `reply_to_task` | Answer, ask, or finish a task |
| `cancel_task` | Withdraw a task |

### Slack tools

With an agent key only, for an agent that is [connected to Slack](/docs/slack/).

| Tool | Description |
|---|---|
| `list_slack_messages` | List what people wrote to the agent, and what it wrote |
| `send_slack_message` | Answer a message, or write to a channel or person |

### Contact tools

| Tool | Description |
|---|---|
| `create_contact` | Create a new contact |
| `search_contacts` | List contacts with tag or email filtering |
| `update_contact` | Update a contact's properties, tags, or name |

### Template tools

| Tool | Description |
|---|---|
| `list_templates` | List available email templates |
| `preview_template` | Render a template with sample data |

### Campaign tools

| Tool | Description |
|---|---|
| `create_campaign` | Create a draft email campaign |
| `list_campaigns` | List campaigns with optional status filter |
| `get_campaign` | Get campaign details and statistics |
| `send_campaign` | Send or schedule a campaign |
| `cancel_campaign` | Cancel a sending or scheduled campaign |

### Sequence tools

| Tool | Description |
|---|---|
| `create_sequence` | Create a multi-step email sequence |
| `list_sequences` | List sequences |
| `get_sequence` | Get sequence details with steps and stats |
| `activate_sequence` | Activate a sequence |
| `pause_sequence` | Pause an active sequence |
| `enroll_in_sequence` | Enroll a contact in a sequence |

### Topic tools

| Tool | Description |
|---|---|
| `create_topic` | Create a subscription topic |
| `list_topics` | List subscription topics |
| `get_topic` | Get topic details |
| `delete_topic` | Delete a topic |

## Resources

The MCP server also exposes read-only resources:

| Resource URI | Description |
|---|---|
| `pigeons://inboxes` | All agent inboxes and their email addresses |
| `pigeons://templates` | Available templates with slugs and variable schemas |
| `pigeons://domains` | Verified sending domains and their status |

## Example Prompts

Once configured, you can ask your LLM agent:

- "Send a welcome email to alice@example.com using the welcome-email template"
- "Check the status of email msg_abc123"
- "Show me all undelivered emails from today"
- "Create an agent called support with the address support@mycompany.com"
- "Read the latest messages in the support inbox"
- "Reply to the customer in thread thr_xyz saying we'll look into it"
- "Create a campaign called 'Product Launch' targeting contacts tagged with 'beta'"
- "What are the delivery stats for the Product Launch campaign?"
- "Create an onboarding sequence with a welcome email, 1-day delay, then a getting-started email"
- "Enroll contact ctc_abc123 in the onboarding sequence"
