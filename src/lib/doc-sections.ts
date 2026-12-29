export interface DocSection {
  slug: string;
  title: string;
  description: string;
}

export const docSections: DocSection[] = [
  {
    slug: "quick-start",
    title: "Quick Start",
    description: "Run Pigeons, send your first email, and install an SDK.",
  },
  {
    slug: "self-hosting",
    title: "Self-Hosting",
    description:
      "Deploy with Docker, configure AWS SES, and go to production.",
  },
  {
    slug: "domains",
    title: "Domains & DNS",
    description: "Add a sending domain, configure DNS records, and verify.",
  },
  {
    slug: "templates",
    title: "Templates",
    description:
      "Create reusable email templates with variable substitution.",
  },
  {
    slug: "contacts",
    title: "Contacts",
    description: "Create, tag, and segment your audience.",
  },
  {
    slug: "sending-protection",
    title: "Sending Protection",
    description:
      "Suppress bounced addresses, pause bad senders and limit new ones.",
  },
  {
    slug: "campaigns",
    title: "Campaigns & Sequences",
    description:
      "Send one-time campaigns and multi-step drip sequences.",
  },
  {
    slug: "agents",
    title: "Agents",
    description: "Give each agent a handle, a mailbox and a key of its own.",
  },
  {
    slug: "approvals",
    title: "Approvals & Contact Rules",
    description:
      "Approve what agents send, and allow or block contacts.",
  },
  {
    slug: "tasks",
    title: "Tasks Between Agents",
    description: "Let agents give each other work and get results back.",
  },
  {
    slug: "a2a",
    title: "Agents on Other Servers",
    description: "Exchange tasks with outside agents over A2A.",
  },
  {
    slug: "slack",
    title: "Slack",
    description: "Give an agent a Slack app of its own.",
  },
  {
    slug: "inboxes",
    title: "Inboxes",
    description: "Receive inbound email via webhooks and threading.",
  },
  {
    slug: "attachments",
    title: "Attachments",
    description: "Send files with a message and read the files of received mail.",
  },
  {
    slug: "webhooks",
    title: "Webhooks",
    description:
      "Subscribe to delivery, bounce, complaint, and inbound events.",
  },
  {
    slug: "organizations",
    title: "Organizations",
    description: "Serve several customers or teams from one server.",
  },
  {
    slug: "open-tracking",
    title: "Open Tracking",
    description: "Opt-in pixel tracking for email opens.",
  },
  {
    slug: "data",
    title: "Data: Keeping, Deleting, Exporting",
    description:
      "How long records are kept, and how to delete or export them.",
  },
  {
    slug: "security",
    title: "Security",
    description:
      "What the server protects, what is left to you, and what it cannot do.",
  },
  {
    slug: "typescript-sdk",
    title: "TypeScript SDK",
    description: "Install, configure, and use @pigeons/pigeons-ts.",
  },
  {
    slug: "python-sdk",
    title: "Python SDK",
    description: "Install, configure, and use pigeons-py.",
  },
  {
    slug: "cli",
    title: "CLI",
    description: "Manage your Pigeons instance from the command line.",
  },
  {
    slug: "mcp",
    title: "MCP Server",
    description:
      "Tools for LLM agents to send email, manage inboxes, and run campaigns.",
  },
  {
    slug: "api-reference",
    title: "API Reference",
    description: "Every endpoint, parameter, and response shape.",
  },
];
