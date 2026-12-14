import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { apiRequest, splitEmails } from './GenericFunctions';

export class MailVetted implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'MailVetted',
		name: 'mailVetted',
		icon: { light: 'file:mailvetted.svg', dark: 'file:mailvetted.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Verify email addresses, find work emails and run bulk verification',
		defaults: { name: 'MailVetted' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'mailVettedApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Email', value: 'email' },
					{ name: 'Bulk Verification', value: 'batch' },
				],
				default: 'email',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['email'] } },
				options: [
					{
						name: 'Verify',
						value: 'verify',
						action: 'Verify an email',
						description: 'Check whether an address can receive mail (1 credit; "unknown" results are free)',
					},
					{
						name: 'Find',
						value: 'find',
						action: 'Find an email',
						description: "Find and verify a person's work email from their name and company (charged only when found)",
					},
				],
				default: 'verify',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['batch'] } },
				options: [
					{
						name: 'Start',
						value: 'start',
						action: 'Start a bulk verification',
						description: 'Verify up to 500 addresses in the background (1 credit per address)',
					},
					{
						name: 'Get Results',
						value: 'get',
						action: 'Get bulk verification results',
						description: 'Get the status and per-address results of a batch (no credits)',
					},
				],
				default: 'start',
			},
			// --- email: verify
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				placeholder: 'name@example.com',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['email'], operation: ['verify'] } },
				description: 'The address to verify',
			},
			// --- email: find
			{
				displayName: 'Search By Name',
				name: 'nameMode',
				type: 'options',
				noDataExpression: true,
				required: true,
				options: [
					{ name: 'Full Name', value: 'full' },
					{ name: 'First and Last Name', value: 'split' },
				],
				default: 'full',
				displayOptions: { show: { resource: ['email'], operation: ['find'] } },
				description: 'How the person\'s name is given',
			},
			{
				displayName: 'Full Name',
				name: 'fullName',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'Jane Doe',
				displayOptions: { show: { resource: ['email'], operation: ['find'], nameMode: ['full'] } },
				description: 'The person\'s full name',
			},
			{
				displayName: 'First Name',
				name: 'firstName',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'Jane',
				displayOptions: { show: { resource: ['email'], operation: ['find'], nameMode: ['split'] } },
			},
			{
				displayName: 'Last Name',
				name: 'lastName',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'Doe',
				displayOptions: { show: { resource: ['email'], operation: ['find'], nameMode: ['split'] } },
			},
			{
				displayName: 'Search By Company',
				name: 'companyMode',
				type: 'options',
				noDataExpression: true,
				required: true,
				options: [
					{ name: 'Company Domain', value: 'domain' },
					{ name: 'Company Name', value: 'name' },
				],
				default: 'domain',
				displayOptions: { show: { resource: ['email'], operation: ['find'] } },
				description: 'Whether to search by the company website domain or by the company name',
			},
			{
				displayName: 'Company Domain',
				name: 'domain',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'example.com',
				displayOptions: { show: { resource: ['email'], operation: ['find'], companyMode: ['domain'] } },
				description: 'The company website domain',
			},
			{
				displayName: 'Company Name',
				name: 'company',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'Example Inc.',
				displayOptions: { show: { resource: ['email'], operation: ['find'], companyMode: ['name'] } },
				description: 'Used to look up the company domain',
			},
			// --- batch: start
			{
				displayName: 'Emails',
				name: 'emails',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				default: '',
				displayOptions: { show: { resource: ['batch'], operation: ['start'] } },
				description:
					'Addresses separated by commas or new lines, or an expression returning an array. Up to 500 per batch.',
			},
			// --- batch: get
			{
				displayName: 'Batch Name or ID',
				name: 'batchId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getBatches' },
				required: true,
				default: '',
				displayOptions: { show: { resource: ['batch'], operation: ['get'] } },
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { resource: ['batch'], operation: ['get'] } },
				options: [
					{
						displayName: 'Split Into Items',
						name: 'split',
						type: 'boolean',
						default: true,
						description: 'Whether to output one item per address (otherwise one item with an "emails" array)',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getBatches(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const data = await apiRequest.call(this, 'GET', '/batches', { limit: 50 });
				const rows = (data.batches as IDataObject[]) || [];
				return rows.map((b) => ({
					name: `Batch ${b.id} (${b.total} addresses, ${b.status})`,
					value: Number(b.id),
				}));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const rows = await run.call(this, resource, operation, i);
				for (const json of rows) out.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// Re-throw our own operation errors as they are (with the item index); anything else is treated as an API error.
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}
		return [out];
	}
}

async function run(this: IExecuteFunctions, resource: string, operation: string, i: number): Promise<IDataObject[]> {
	if (resource === 'email' && operation === 'verify') {
		const email = String(this.getNodeParameter('email', i) || '').trim();
		if (!email) throw new NodeOperationError(this.getNode(), 'Email is empty.', { itemIndex: i });
		return [await apiRequest.call(this, 'GET', '/verify', { email })];
	}
	if (resource === 'email' && operation === 'find') {
		const qs: IDataObject = {};
		const byFullName = this.getNodeParameter('nameMode', i, 'full') === 'full';
		const byDomain = this.getNodeParameter('companyMode', i, 'domain') === 'domain';
		const fields: Array<[string, unknown]> = byFullName
			? [['full_name', this.getNodeParameter('fullName', i, '')]]
			: [
					['first_name', this.getNodeParameter('firstName', i, '')],
					['last_name', this.getNodeParameter('lastName', i, '')],
				];
		fields.push(
			byDomain ? ['domain', this.getNodeParameter('domain', i, '')] : ['company', this.getNodeParameter('company', i, '')],
		);
		for (const [key, value] of fields) {
			const v = String(value ?? '').trim();
			if (v) qs[key] = v;
		}
		if (!qs.full_name && !qs.first_name && !qs.last_name) {
			throw new NodeOperationError(this.getNode(), 'Enter a full name, or a first and last name.', { itemIndex: i });
		}
		if (!qs.domain && !qs.company) {
			throw new NodeOperationError(this.getNode(), 'Enter the company domain or the company name.', { itemIndex: i });
		}
		return [await apiRequest.call(this, 'GET', '/find', qs)];
	}
	if (resource === 'batch' && operation === 'start') {
		const emails = splitEmails(this.getNodeParameter('emails', i));
		if (!emails.length) throw new NodeOperationError(this.getNode(), 'No email addresses were given.', { itemIndex: i });
		return [await apiRequest.call(this, 'POST', '/batch', {}, { emails })];
	}
	if (resource === 'batch' && operation === 'get') {
		const id = parseInt(String(this.getNodeParameter('batchId', i)), 10);
		if (!(id >= 0)) throw new NodeOperationError(this.getNode(), 'Batch ID must be a number.', { itemIndex: i });
		const batch = await apiRequest.call(this, 'GET', `/batch/${id}`);
		const emails = (batch.emails as IDataObject[]) || [];
		const options = this.getNodeParameter('options', i, {}) as IDataObject;
		if (options.split === false) return [{ ...batch, emails }];
		const { emails: _drop, ...info } = batch;
		void _drop;
		return emails.map((e) => ({ ...e, batch_id: info.id, batch_status: info.status, catch_all_final: info.catch_all_final }));
	}
	throw new NodeOperationError(this.getNode(), `Unknown operation: ${resource}/${operation}`, { itemIndex: i });
}
