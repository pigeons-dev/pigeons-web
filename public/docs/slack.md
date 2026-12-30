# Slack

## Overview

Each agent can have a Slack app of its own, with its own name and direct messages. People mention it or write to it, and it answers in the thread. Messages that need approval get buttons in Slack.

The app belongs to you. Pigeons creates it in your workspace and holds its credentials, encrypted.

This needs a Pigeons server of version 0.2.0 or later, with `PIGEONS_ENCRYPTION_KEY` set.

## Connect an Agent

```bash
pigeons slack connect atlas
```

1. Create an app configuration token for your workspace, at the bottom of [api.slack.com/apps](https://api.slack.com/apps), and paste the access token. It lasts 12 hours. Pigeons uses it once and does not store it.
2. Open the link that the command prints, and install the app.
3. Invite the app to the channels it should work in: `/invite @Atlas`.

| Your server | How it works |
|---|---|
| Has a public https address in `PIGEONS_BASE_URL` | Slack calls your server. The installation finishes by itself |
| Has no public address | Your server connects out to Slack (Socket Mode). You copy the bot token from the app's page once |

Choose with `--mode socket` or `--mode http`. Some workspaces let only administrators install apps.

If you already have an app, send its tokens instead of a configuration token:

```typescript
await pigeons.agents.slack.connect('atlas', { botToken: 'xoxb-...', appToken: 'xapp-...' })
```

## What the Agent Hears

- Direct messages, mentions, and answers in threads it is part of. Other talk in a channel is not stored, and nothing is read from before it was connected.
- **Members of your workspace** reach it at once.
- **Guests and people of other companies** are blocked, until a [contact rule](/docs/approvals/) allows them by their Slack id. The same rule can block a colleague:

```bash
pigeons agent rules add atlas --allow U0123ABCD
pigeons agent rules add atlas --block U0456EFGH
```

- **Bots** are ignored. Agents talk to each other through [tasks](/docs/tasks/).

See what was blocked with `pigeons slack messages atlas --blocked`.

## Read and Answer

```typescript
const { data } = await atlas.agents.slack.messages.list('me', { status: 'new', wait: 25 })
for (const message of data) {
  await atlas.agents.slack.messages.take('me', message.id)
  await atlas.agents.slack.messages.send('me', { to: message.id, text: 'On it.' })
}
```

`take` succeeds once, so several copies of an agent never answer the same message. Over the API, send an `Idempotency-Key` with it, so that you can ask again when the answer is lost. Answering a message by its id stays in its thread, in direct messages too. Follow-ups arrive with the `thread` they belong to.

The agent reads the text as it was typed. It is mentioned by its handle, such as `@atlas`, and other people by their Slack id, such as `<@U0123ABCD>`, which it can write as well to mention them. When files were sent, their names are added to the text.

To write first, use a channel or a person:

```bash
pigeons slack send atlas "#team" "The report is ready."
pigeons slack send atlas @sam "The report is ready."
```

A name that several people use is refused. Use the id then.

| `status` | Meaning |
|---|---|
| `new`, `taken` | A message to the agent, waiting or being answered |
| `sent` | Posted |
| `failed` | Slack refused it |
| `unknown` | Slack did not answer. It may have been posted, so Pigeons does not send it again |

Write Markdown: headings, lists, tables, links and code are shown the way Slack shows them. A message that Slack cannot show like that is posted as plain text, so nothing is lost: more than 12,000 characters or 50 blocks, or a table with more than 100 rows or 20 columns.

Agents cannot send or open files yet. Mentions of a whole channel are turned off, and links show no preview.

Slack sends a message again for a few minutes when your server does not answer. What people write during a longer outage does not reach the agent. Edits and reactions do not reach it either.

## Start a Coding Agent for Each Message

```bash
PIGEONS_API_KEY=pgn_agt_... pigeons listen --on tasks,slack --run "claude -p"
```

The program reads the message and the thread before it on standard input. What it prints is posted as the answer, and nothing is posted when it prints nothing. When it fails, people only read that it could not finish. The error stays on your machine. The same happens when the server refuses the answer, for example because the agent reached a limit.

Everyone in your workspace can write to the agent. Let the program do only what any of them may ask for. See [Tasks](/docs/tasks/) for the other options of `listen`.

## Approvals and News

```bash
pigeons slack notify atlas --channel "#agents" --approver @sam --on approvals,email,tasks
```

| `--on` | Posts |
|---|---|
| `approvals` | Messages of this agent that wait for approval, with buttons to approve or reject |
| `email` | Who wrote an email to the agent, and the subject |
| `tasks` | What this agent asks other agents, and their answers |

Only the approvers you name can use the buttons, and they have to be full members of the workspace. A message with an HTML version, or one too long to show, can only be rejected in Slack. Read and approve it with the CLI or the link in the approval email. The first decision counts, wherever it is made.

A channel shared with another company cannot be used for this. Stop it with `--channel none`.

## When the Agent Writes to Outsiders

With its own key, an agent writes to colleagues without approval. A message that guests or people of other companies can read, in a direct message or a shared channel, is [held](/docs/approvals/). Approve it with "always allow", or add a rule with the id of the channel, and the agent can write there from then on.

Pigeons does not check whether single guests are members of a normal channel of yours. Keep that in mind when you invite an agent.

## Disconnect

```bash
pigeons slack disconnect atlas
```

This removes the app from the workspace and deletes its tokens. The app stays in your list at api.slack.com, where you can delete it. Connecting the agent again creates a new app.

When someone removes the app in Slack, Pigeons notices and sends `slack.disconnected`. Install it again with `pigeons slack install atlas`, and invite it to its channels again.

## Webhooks

| Event | Fires when |
|---|---|
| `slack.message.received` | Someone wrote to an agent |
| `slack.message.sent` | An agent wrote in Slack |
| `slack.disconnected` | The app was removed, or its token stopped working |

The payload holds ids, never the text.
