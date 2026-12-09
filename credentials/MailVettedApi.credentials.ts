import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class MailVettedApi implements ICredentialType {
	name = 'mailVettedApi';

	displayName = 'MailVetted API';

	icon: Icon = { light: 'file:mailvetted.svg', dark: 'file:mailvetted.dark.svg' };

	documentationUrl = 'https://mailvetted.com/docs/api';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Create a key in your MailVetted account under Account > API keys. Live keys start with ev_live_; test keys (ev_test_) return sample results and spend no credits.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://mailvetted.com',
			description: 'Leave as is unless MailVetted support gives you another address',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}/api/v1',
			url: '/account',
			headers: { 'X-Client': 'n8n/1.0.2' },
		},
	};
}
