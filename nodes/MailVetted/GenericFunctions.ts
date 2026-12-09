import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

// package.json sürümüyle aynı olmalı (test kontrol eder). Sunucu bu başlıkla isteği "n8n" kaynağı olarak kaydeder.
export const VERSION = '1.0.1';
export const CLIENT_HEADER = `n8n/${VERSION}`;
export const DEFAULT_BASE_URL = 'https://mailvetted.com';

type Context = IExecuteFunctions | IPollFunctions | ILoadOptionsFunctions;

export async function apiRequest(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	qs: IDataObject = {},
	body?: IDataObject,
): Promise<IDataObject> {
	const credentials = await this.getCredentials('mailVettedApi');
	const base = String(credentials.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
	const options: IHttpRequestOptions = {
		method,
		url: `${base}/api/v1${path}`,
		qs,
		headers: { 'X-Client': CLIENT_HEADER, Accept: 'application/json' },
		json: true,
		ignoreHttpStatusErrors: true,
		returnFullResponse: true,
	};
	if (body !== undefined) options.body = body;
	const response = (await this.helpers.httpRequestWithAuthentication.call(
		this,
		'mailVettedApi',
		options,
	)) as { statusCode: number; body: unknown; headers?: IDataObject };
	const data = (typeof response.body === 'string' ? safeJson(response.body) : response.body) as IDataObject;
	if (response.statusCode >= 400) {
		throw apiError(this, response.statusCode, data);
	}
	return data || {};
}

function safeJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return { raw: text };
	}
}

const HINTS: Record<number, string> = {
	401: 'Check your API key in your MailVetted account (Account > API keys).',
	402: 'Add credits in your MailVetted account.',
	404: 'This feature may not be enabled for your account.',
	429: 'Too many requests: n8n will retry if "Retry On Fail" is on for this node.',
};

export function apiError(ctx: Context, status: number, data: IDataObject | undefined): NodeApiError {
	const err = ((data && data.error) || {}) as IDataObject;
	const message = String(err.message || `Request failed with status ${status}`);
	return new NodeApiError(ctx.getNode(), (data || {}) as JsonObject, {
		message,
		description: HINTS[status] || String(err.code || ''),
		httpCode: String(status),
	});
}

// Adresler dizi, tek metin ya da karışık gelebilir: virgül / satır / noktalı virgül / boşluktan ayır.
export function splitEmails(value: unknown): string[] {
	const items = Array.isArray(value) ? value : [value];
	const out: string[] = [];
	for (const item of items) {
		for (const part of String(item == null ? '' : item).split(/[\s,;]+/)) {
			const e = part.trim();
			if (e) out.push(e);
		}
	}
	return out;
}

// Catch-all ikinci kontrolü bitmemiş batch'in sonuçları değişebilir: tetikleyici onu bir sonraki yoklamaya bırakır.
export function finishedBatches(rows: IDataObject[]): IDataObject[] {
	return rows.filter((b) => b.catch_all_final !== false);
}

// Tetikleyici: daha önce görülmeyen batch'ler (numara sırası değil küme; geç biten catch-all batch'i kaçmasın).
export const SEEN_LIMIT = 500;

export function pickNew(rows: IDataObject[], seen: number[]): { fresh: IDataObject[]; seen: number[] } {
	const known = new Set(seen);
	const fresh = rows.filter((b) => !known.has(Number(b.id)));
	const merged = [...fresh.map((b) => Number(b.id)), ...seen];
	return { fresh, seen: Array.from(new Set(merged)).slice(0, SEEN_LIMIT) };
}
