/* Unit tests: the n8n execution context is faked; HTTP calls are recorded, no network. */
import * as fs from 'fs';
import * as path from 'path';
import type { IDataObject } from 'n8n-workflow';

import { MailVettedApi } from '../credentials/MailVettedApi.credentials';
import { CLIENT_HEADER, VERSION, finishedBatches, pickNew, splitEmails } from '../nodes/MailVetted/GenericFunctions';
import { MailVetted } from '../nodes/MailVetted/MailVetted.node';
import { MailVettedTrigger } from '../nodes/MailVetted/MailVettedTrigger.node';

type Reply = { statusCode: number; body: unknown };
type Call = { credential: string; options: IDataObject };

const NODE = { id: '1', name: 'MailVetted', type: 'mailVetted', typeVersion: 1, position: [0, 0] as [number, number], parameters: {} };

function context(params: IDataObject[], replies: Reply[], opts: { continueOnFail?: boolean; mode?: string; staticData?: IDataObject } = {}) {
	const calls: Call[] = [];
	const staticData = opts.staticData || {};
	const ctx = {
		calls,
		staticData,
		getInputData: () => params.map(() => ({ json: {} })),
		getNodeParameter: (name: string, i: number, fallback?: unknown) => {
			const v = params[i][name];
			return v === undefined ? fallback : v;
		},
		getNode: () => NODE,
		getCredentials: async () => ({ apiKey: 'ev_test_abc', baseUrl: 'https://mailvetted.com/' }),
		continueOnFail: () => !!opts.continueOnFail,
		getMode: () => opts.mode || 'trigger',
		getWorkflowStaticData: () => staticData,
		helpers: {
			httpRequestWithAuthentication: async (credential: string, options: IDataObject) => {
				calls.push({ credential, options });
				const r = replies.shift();
				if (!r) throw new Error('unexpected request');
				return r;
			},
			returnJsonArray: (rows: IDataObject[]) => rows.map((json) => ({ json })),
		},
	};
	return ctx;
}

const ok = (body: unknown): Reply => ({ statusCode: 200, body });

describe('package', () => {
	it('client header version matches package.json', () => {
		const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
		expect(VERSION).toBe(pkg.version);
		expect(CLIENT_HEADER).toBe(`n8n/${pkg.version}`);
		expect(new MailVettedApi().test.request.headers).toEqual({ 'X-Client': CLIENT_HEADER });
		expect(pkg.keywords).toContain('n8n-community-node-package');
		expect(pkg.dependencies).toBeUndefined(); // verified node: no runtime dependencies
	});

	it('credential sends a bearer token and tests /account', () => {
		const c = new MailVettedApi();
		expect(c.authenticate.properties.headers).toEqual({ Authorization: '=Bearer {{$credentials.apiKey}}' });
		expect(c.test.request.url).toBe('/account');
	});
});

describe('helpers', () => {
	it('splits emails', () => {
		expect(splitEmails('a@x.com, b@x.com\nc@x.com;; ')).toEqual(['a@x.com', 'b@x.com', 'c@x.com']);
		expect(splitEmails(['a@x.com', 'b@x.com c@x.com', null])).toEqual(['a@x.com', 'b@x.com', 'c@x.com']);
	});

	it('skips batches whose catch-all check is not final', () => {
		expect(finishedBatches([{ id: 3, catch_all_final: false }, { id: 2, catch_all_final: true }, { id: 1 }]).map((b) => b.id)).toEqual([2, 1]);
	});

	it('tracks seen batch ids', () => {
		const r = pickNew([{ id: 5 }, { id: 4 }, { id: 2 }], [4, 3]);
		expect(r.fresh.map((b) => b.id)).toEqual([5, 2]);
		expect(r.seen).toEqual([5, 2, 4, 3]);
	});
});

describe('MailVetted node', () => {
	const node = new MailVetted();

	it('verifies an email with key, client header and trimmed address', async () => {
		const ctx = context([{ resource: 'email', operation: 'verify', email: ' jane@example.com ' }],
			[ok({ email: 'jane@example.com', state: 'deliverable', score: 95 })]);
		const res = await node.execute.call(ctx as never);
		expect(res[0][0].json.state).toBe('deliverable');
		const { credential, options } = ctx.calls[0];
		expect(credential).toBe('mailVettedApi');
		expect(options.url).toBe('https://mailvetted.com/api/v1/verify');
		expect(options.qs).toEqual({ email: 'jane@example.com' });
		expect((options.headers as IDataObject)['X-Client']).toBe(CLIENT_HEADER);
	});

	it('turns API errors into the API message', async () => {
		const ctx = context([{ resource: 'email', operation: 'verify', email: 'a@b.com' }],
			[{ statusCode: 402, body: { error: { code: 'insufficient_credits', message: 'Insufficient credits.' } } }]);
		await expect(node.execute.call(ctx as never)).rejects.toThrow(/Insufficient credits/);
	});

	it('continues on fail when enabled', async () => {
		const ctx = context([{ resource: 'email', operation: 'verify', email: 'a@b.com' }],
			[{ statusCode: 401, body: { error: { code: 'invalid_api_key', message: 'Invalid API key.' } } }], { continueOnFail: true });
		const res = await node.execute.call(ctx as never);
		expect(String(res[0][0].json.error)).toMatch(/Invalid API key/);
	});

	it('finds an email by full name and company name', async () => {
		const ctx = context([{ resource: 'email', operation: 'find', nameMode: 'full', fullName: ' Jane Doe ', companyMode: 'name', company: ' Example ' }],
			[ok({ status: 'valid', email: 'jane.doe@example.com' })]);
		const res = await node.execute.call(ctx as never);
		expect(res[0][0].json.email).toBe('jane.doe@example.com');
		expect(ctx.calls[0].options.url).toBe('https://mailvetted.com/api/v1/find');
		expect(ctx.calls[0].options.qs).toEqual({ full_name: 'Jane Doe', company: 'Example' });
	});

	it('finds an email by first/last name and domain (defaults: full name + domain)', async () => {
		let ctx = context([{ resource: 'email', operation: 'find', nameMode: 'split', firstName: 'Jane', lastName: 'Doe', domain: 'example.com' }],
			[ok({ status: 'valid', email: 'jane.doe@example.com' })]);
		await node.execute.call(ctx as never);
		expect(ctx.calls[0].options.qs).toEqual({ first_name: 'Jane', last_name: 'Doe', domain: 'example.com' });
		ctx = context([{ resource: 'email', operation: 'find', fullName: 'Jane Doe', domain: 'example.com', company: 'ignored' }],
			[ok({ status: 'valid' })]);
		await node.execute.call(ctx as never);
		expect(ctx.calls[0].options.qs).toEqual({ full_name: 'Jane Doe', domain: 'example.com' });
	});

	it('requires a name and a company for find', async () => {
		await expect(node.execute.call(context([{ resource: 'email', operation: 'find', fullName: ' ', domain: 'x.com' }], []) as never))
			.rejects.toThrow(/name/);
		await expect(node.execute.call(context([{ resource: 'email', operation: 'find', fullName: 'Jane', domain: '' }], []) as never))
			.rejects.toThrow(/domain/);
	});

	it('starts a batch from a comma separated text', async () => {
		const ctx = context([{ resource: 'batch', operation: 'start', emails: 'a@x.com, b@x.com\nc@x.com' }],
			[{ statusCode: 201, body: { id: 7, status: 'queued', total: 3 } }]);
		const res = await node.execute.call(ctx as never);
		expect(res[0][0].json.id).toBe(7);
		expect(ctx.calls[0].options.method).toBe('POST');
		expect(ctx.calls[0].options.body).toEqual({ emails: ['a@x.com', 'b@x.com', 'c@x.com'] });
		await expect(node.execute.call(context([{ resource: 'batch', operation: 'start', emails: ' ' }], []) as never))
			.rejects.toThrow(/No email/);
	});

	it('gets batch results split into items or as one item', async () => {
		const batch = { id: 7, status: 'completed', catch_all_final: true, emails: [{ email: 'a@x.com', state: 'deliverable' }, { email: 'b@x.com', state: 'risky' }] };
		let ctx = context([{ resource: 'batch', operation: 'get', batchId: '7' }], [ok(batch)]);
		let res = await node.execute.call(ctx as never);
		expect(ctx.calls[0].options.url).toBe('https://mailvetted.com/api/v1/batch/7');
		expect(res[0].map((r) => r.json.email)).toEqual(['a@x.com', 'b@x.com']);
		expect(res[0][1].json).toMatchObject({ batch_id: 7, batch_status: 'completed', state: 'risky' });
		ctx = context([{ resource: 'batch', operation: 'get', batchId: 7, options: { split: false } }], [ok(batch)]);
		res = await node.execute.call(ctx as never);
		expect(res[0]).toHaveLength(1);
		expect((res[0][0].json.emails as IDataObject[]).length).toBe(2);
	});

	it('lists batches for the dropdown', async () => {
		const ctx = context([], [ok({ batches: [{ id: 9, total: 3, status: 'completed' }] })]);
		const opts = await node.methods.loadOptions.getBatches.call(ctx as never);
		expect(opts).toEqual([{ name: 'Batch 9 (3 addresses, completed)', value: 9 }]);
	});
});

describe('MailVetted trigger', () => {
	const trigger = new MailVettedTrigger();
	const list = (ids: Array<[number, boolean]>) => ok({ batches: ids.map(([id, final]) => ({ id, status: 'completed', catch_all_final: final })) });

	it('polls completed batches, skips history on first run and non-final ones', async () => {
		const staticData: IDataObject = {};
		let ctx = context([], [list([[2, true], [1, true]])], { staticData });
		expect(await trigger.poll.call(ctx as never)).toBeNull();               // first run: history does not trigger
		expect(ctx.calls[0].options.qs).toEqual({ status: 'completed', limit: 100 });
		ctx = context([], [list([[4, false], [3, true], [2, true], [1, true]])], { staticData });
		let res = await trigger.poll.call(ctx as never);
		expect(res![0].map((r) => r.json.id)).toEqual([3]);                     // 4: catch-all check not final
		ctx = context([], [list([[4, true], [3, true], [2, true], [1, true]])], { staticData });
		res = await trigger.poll.call(ctx as never);
		expect(res![0].map((r) => r.json.id)).toEqual([4]);
		ctx = context([], [list([[4, true], [3, true]])], { staticData });
		expect(await trigger.poll.call(ctx as never)).toBeNull();
	});

	it('returns the latest batch as a test event in manual mode', async () => {
		const ctx = context([], [list([[5, true], [4, true]])], { mode: 'manual' });
		const res = await trigger.poll.call(ctx as never);
		expect(res![0].map((r) => r.json.id)).toEqual([5]);
	});
});
