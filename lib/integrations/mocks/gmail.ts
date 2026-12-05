export type MailCategory = "important" | "brand_deal" | "needs_reply" | "newsletter" | "other";

export interface MailMessage {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  body: string;
  messageIdHeader?: string;
  referencesHeader?: string;
  unread: boolean;
}

export interface MailThreadSummary {
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  unread: boolean;
  messageCount: number;
  category: MailCategory;
}

export interface MailThreadDetail {
  threadId: string;
  subject: string;
  messages: MailMessage[];
}

export const DEMO_THREADS: MailThreadDetail[] = [
  {
    threadId: "demo-thread-1",
    subject: "Q2 Creator Partnership — Notion AI x Your Channel",
    messages: [
      {
        id: "demo-msg-1a",
        threadId: "demo-thread-1",
        from: "Riya Sharma <riya@notion-partners.example.com>",
        to: "me@example.com",
        subject: "Q2 Creator Partnership — Notion AI x Your Channel",
        date: new Date(Date.now() - 2 * 3600_000).toISOString(),
        snippet: "Hi! We loved your latest AI workflow breakdown and would love to sponsor a dedicated segment...",
        body: "Hi!\n\nWe loved your latest AI workflow breakdown and would love to sponsor a dedicated 60-second segment in an upcoming video.\n\nOur budget for Q2 is ₹1,80,000 ($2,200) for one integration + 2 Shorts. Are you available for a quick call this Friday at 4 PM IST?",
        messageIdHeader: "<msg-1a@notion-partners.example.com>",
        unread: true,
      },
    ],
  },
  {
    threadId: "demo-thread-2",
    subject: "URGENT: Tax invoice & TDS certificate needed before Friday",
    messages: [
      {
        id: "demo-msg-2a",
        threadId: "demo-thread-2",
        from: "Ankit Verma (CA) <ankit@vermaconsulting.example.com>",
        to: "me@example.com",
        subject: "URGENT: Tax invoice & TDS certificate needed before Friday",
        date: new Date(Date.now() - 5 * 3600_000).toISOString(),
        snippet: "Please share your Q1 brand deal invoices and Form 16A so we can file before the deadline...",
        body: "Hi,\n\nPlease share your Q1 brand deal invoices and Form 16A so we can file before the Friday deadline. Let me know if you need any help pulling them.",
        messageIdHeader: "<msg-2a@vermaconsulting.example.com>",
        unread: true,
      },
    ],
  },
  {
    threadId: "demo-thread-3",
    subject: "Re: Podcast guest invite — Tech & Creators",
    messages: [
      {
        id: "demo-msg-3a",
        threadId: "demo-thread-3",
        from: "Kabir Mehta <kabir@techcreatorspod.example.com>",
        to: "me@example.com",
        subject: "Re: Podcast guest invite — Tech & Creators",
        date: new Date(Date.now() - 24 * 3600_000).toISOString(),
        snippet: "Hey! Following up on whether next Tuesday 11 AM works for recording...",
        body: "Hey!\n\nFollowing up on whether next Tuesday 11 AM works for recording the 45-minute episode. We can send the Riverside link once confirmed.",
        messageIdHeader: "<msg-3a@techcreatorspod.example.com>",
        unread: true,
      },
    ],
  },
  {
    threadId: "demo-thread-4",
    subject: "TLDR AI: Gemini 2.5 updates, open-weights benchmarks & creator tools",
    messages: [
      {
        id: "demo-msg-4a",
        threadId: "demo-thread-4",
        from: "TLDR AI <dan@tldrnewsletter.example.com>",
        to: "me@example.com",
        subject: "TLDR AI: Gemini 2.5 updates, open-weights benchmarks & creator tools",
        date: new Date(Date.now() - 10 * 3600_000).toISOString(),
        snippet: "Top stories today: new multimodal benchmarks, faster voice synthesis, and...",
        body: "Top stories today:\n- New multimodal benchmarks\n- Faster voice synthesis\n- Creator workflow automation trends.",
        messageIdHeader: "<msg-4a@tldrnewsletter.example.com>",
        unread: true,
      },
    ],
  },
];

export function demoClassify(subject: string, from: string): MailCategory {
  const text = `${subject} ${from}`.toLowerCase();
  if (text.includes("sponsor") || text.includes("partnership") || text.includes("brand") || text.includes("notion")) {
    return "brand_deal";
  }
  if (text.includes("urgent") || text.includes("tax") || text.includes("deadline") || text.includes("invoice")) {
    return "important";
  }
  if (text.includes("newsletter") || text.includes("tldr") || text.includes("digest")) {
    return "newsletter";
  }
  if (text.includes("re:") || text.includes("invite") || text.includes("follow")) {
    return "needs_reply";
  }
  return "other";
}
