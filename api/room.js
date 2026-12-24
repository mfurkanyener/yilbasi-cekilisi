import { createHandler } from '../lib/handler.js';
import { defaultStore } from '../lib/store.js';

const handler = () => createHandler({ store: defaultStore(), setupCode: process.env.SETUP_CODE, openCreate: process.env.OPEN_CREATE === '1' });

export const GET = (request) => handler().GET(request);
export const POST = (request) => handler().POST(request);
