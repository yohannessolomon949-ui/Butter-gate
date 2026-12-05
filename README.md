# ScopeGate — AI Permission Firewall

**ScopeGate** is an AI permission firewall and human-in-the-loop guardrail designed to keep AI agents (such as customer support, finance, or server/infrastructure agents) from overspending, executing risky commands, or deleting critical data without oversight.

## Core Features

* **Policies:** Define which actions AI agents can execute automatically (**Allow**), which ones require human sign-off (**Approval**), which ones are strictly blocked (**Deny**), and daily spend or call limits.
* **Live Sandbox:** Test agent prompts and watch how the system pauses sensitive or approval-required actions until you choose **Approve & Execute** or **Reject**.
* **Audit Log:** Track every action requested by an agent, including timestamps and allow/approval/deny reasons, with **CSV export** support.
* **TypeScript SDK:** Export ready-to-use TypeScript code so developers can plug configured permission policies directly into their own applications.

## Use Cases

* **Finance & Billing Agents:** Prevent unauthorized refunds, transfers, or API/token budget overruns.
* **Server & DevOps Agents:** Block destructive commands and require approval for production changes.
* **Customer Support Agents:** Restrict sensitive account updates or data deletions.

## Getting Started

```bash
npm install
npm run dev
