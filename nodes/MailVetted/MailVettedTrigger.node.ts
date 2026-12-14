import type { IDataObject, INodeExecutionData, INodeType, INodeTypeDescription, IPollFunctions } from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { apiRequest, finishedBatches, pickNew } from './GenericFunctions';

export class MailVettedTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'MailVetted Trigger',
		name: 'mailVettedTrigger',
		icon: { light: 'file:mailvetted.svg', dark: 'file:mailvetted.dark.svg' },
		group: ['trigger'],
		version: 1,
		description: 'Starts the workflow when a MailVetted bulk verification finishes',
		subtitle: 'Bulk verification finished',
		defaults: { name: 'MailVetted Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'mailVettedApi', required: true }],
		properties: [
			{
				displayName:
					'Triggers when a bulk verification finishes, including the catch-all second check. Use the MailVetted node\'s "Get Results" operation to get per-address results.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const data = await apiRequest.call(this, 'GET', '/batches', { status: 'completed', limit: 100 });
		const rows = finishedBatches((data.batches as IDataObject[]) || []);
		if (this.getMode() === 'manual') {
			// "Fetch Test Event": the most recently finished batch (or nothing)
			return rows.length ? [this.helpers.returnJsonArray([rows[0]])] : null;
		}
		const state = this.getWorkflowStaticData('node') as { seen?: number[] };
		const first = !Array.isArray(state.seen);
		const { fresh, seen } = pickNew(rows, state.seen || []);
		state.seen = seen;
		// On the first run, past batches do not start the workflow; they are only recorded as seen.
		if (first || !fresh.length) return null;
		return [this.helpers.returnJsonArray(fresh.reverse())];
	}
}
