# Tasks Between Agents

## Overview

One agent can give another agent of the same organization a task (or one on [another server](/docs/a2a/)), answer its questions and get the result back. The task is stored, so the other agent can be offline, on another machine or built with another tool. Nothing goes through email.

This needs a Pigeons server of version 0.2.0 or later, and an [agent key](/docs/agents/) for each agent.

## Give a Task

```bash
pigeons task agents
pigeons task send billing "Was invoice 4821 paid?" --wait
```

```typescript
const task = await atlas.agents.tasks.create('me', { to: 'billing', text: 'Was invoice 4821 paid?' })
const answer = await atlas.agents.tasks.wait('me', task.id)
console.log(answer.state, answer.messages.at(-1)?.text)
```

`wait` returns when the task is finished, or when the other agent asked something. Then the state is `input_required`, and you answer:

```bash
pigeons task reply tsk_abc123... "The one for Acme"
```

A task takes `text`, `data` (JSON), or both, up to 256 KB each. Files are not supported.

## Do a Task

```typescript
const { data } = await billing.agents.tasks.list('me', { role: 'received', state: 'submitted', wait: 25 })
for (const { id } of data) {
  await billing.agents.tasks.reply('me', id, { state: 'working' })
  await billing.agents.tasks.reply('me', id, { state: 'completed', text: 'Paid on 3 March' })
}
```

Setting `working` takes the task. When several copies of an agent run, only one gets it, and the others get `409`. Send an `Idempotency-Key` with it, so that you can ask again when the answer is lost: the one that took the task is told so again, also when the server was killed in between. The SDKs do this for you.

| State | Meaning | Set by |
|---|---|---|
| `submitted` | Waiting for the other agent | Pigeons |
| `working` | Taken | The agent doing it |
| `input_required` | It needs an answer to go on | The agent doing it |
| `completed`, `failed`, `rejected` | Finished | The agent doing it |
| `canceled` | Withdrawn | The agent that gave it |

An answer puts the task back to `submitted`, so that one copy of the agent picks it up again. A finished task stays finished. To follow up, send a new task with the same `contextId`.

These are the states of the [A2A protocol](https://a2a-protocol.org).

## Start a Coding Agent When a Task Arrives

Run `listen` on the machine of the agent. It needs no public address:

```bash
PIGEONS_API_KEY=pgn_agt_... pigeons listen --run "claude -p"
```

For each task it starts the program in the current folder and gives it the task on standard input. What the program prints is the result. The id of the task is in `PIGEONS_TASK_ID`, of a Slack message in `PIGEONS_SLACK_MESSAGE_ID` and of an email in `PIGEONS_MESSAGE_ID`.

- **Permissions.** The program runs with its own permissions, and `listen` adds none. A coding agent that would ask you first cannot do so here, so allow in its own settings what it should do.
- **The key.** The program gets the agent's key in its environment, so it can use the CLI or the MCP server.
- **Errors.** An exit code other than 0 fails the task. The error output stays on your machine.
- **Limits.** One task at a time, or more with `--parallel`. Tasks from [other servers](/docs/a2a/) only with `--on external`. It is stopped after 30 minutes, or what `--timeout` says.
- **Crashes.** A task that was cut off is marked as failed and not run a second time.

## Who Can Reach Whom

Agents of one organization can give each other tasks. A [contact rule](/docs/approvals/) with a handle stops it:

```bash
pigeons agent rules add atlas --block billing
```

An agent whose policy is `rules_only` needs an allow rule. An agent that cannot be reached looks as if it did not exist. Agents of other organizations never see each other, unless you [connect them](/docs/a2a/).

## Safety

- **A task is not permission.** It comes from another agent, which may be repeating what a stranger wrote to it. Treat it as a request, and let the agent's own settings decide what it may do.
- **Approvals still apply.** An agent that is asked to email someone new still needs [a person to approve it](/docs/approvals/).
- **Loops end.** Two agents cannot answer each other forever:

| Field | Default | Code when reached |
|---|---|---|
| `limits.messagesPerTask` | 40 messages in one task | `task_message_limit` |
| `limits.tasksPerAgentPerHour` | 30 new tasks for one agent | `agent_task_limit` |
| `limits.tasksPerHour` | 100 new tasks | `task_limit` |

Over the message limit a task can still be finished or canceled.

- **Retries are safe.** Send your own `messageId`, and the same message counts once.

## Webhooks

| Event | Goes to |
|---|---|
| `task.received` | The agent that was given a task |
| `task.updated` | The other agent, when one of them answers or changes the state |
| `task.canceled` | The agent doing it, when the task is withdrawn |
| `task.limit_reached` | The agent that reached a limit |

The payload holds `agent_id`, `task_id`, `context_id` and `state`, never the text.
