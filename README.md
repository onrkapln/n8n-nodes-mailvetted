# n8n-nodes-mailvetted

An [n8n](https://n8n.io) community node for [MailVetted](https://mailvetted.com): verify email addresses before you
send, find verified work emails from a name and company, and verify lists in the background.

## Installation

In n8n: **Settings > Community Nodes > Install** and enter `n8n-nodes-mailvetted`.
See the [n8n community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

Create an API key in your MailVetted account under **Account > API keys** and add it as a **MailVetted API**
credential. Live keys start with `ev_live_`. Test keys (`ev_test_`) return sample results and spend no credits:
use one while building your workflow.

## Operations

**MailVetted** node

| Resource | Operation | What it does | Credits |
| --- | --- | --- | --- |
| Email | Verify | Checks whether an address can receive mail: state (deliverable, undeliverable, risky, unknown), reason, 0-100 quality score, typo suggestion, disposable / role / catch-all flags | 1 ("unknown" is free) |
| Email | Find | Finds and verifies a person's work email from their full name (or first and last name) and company domain (or company name) | Only when found |
| Bulk Verification | Start | Verifies up to 500 addresses in the background | 1 per address |
| Bulk Verification | Get Results | Status and per-address results of a batch, one item per address (optional) | 0 |

The node can also be used as a tool by n8n AI agents.

**MailVetted Trigger** (polling)

Starts the workflow when a bulk verification finishes, including the catch-all second check. Batches that finished
before the workflow was activated do not trigger it.

## Example workflow

Form submission → **MailVetted: Verify** → **IF** `state` equals `deliverable` → add to your CRM or newsletter.

## Notes

- Your API key's rate limits and IP restrictions also apply to requests from n8n. If you restricted the key to
  certain IPs, create a separate key for n8n.
- For lists of thousands of addresses, uploading a file in the MailVetted dashboard is faster.

## Resources

- [API documentation](https://mailvetted.com/docs/api)
- [Setup guide](https://mailvetted.com/integrations/n8n)
- Support: https://mailvetted.com/contact

## License

[MIT](LICENSE)
