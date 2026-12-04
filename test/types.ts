import makeWASocket, { initAuthCreds, getSenderLid } from '../lib';
import { makeSocket } from '../lib/Socket/socket';
import Handlers = require('../lib/Socket/setup');
import { convertToOpusBuffer } from '../lib/Utils/messages-media';
import { SocketConfig } from '../lib/Types';
const check = (config: SocketConfig) => {
    const socket = makeSocket(config);
    socket.requestPairingCode('201234567890');
    socket.query({ tag: 'iq', attrs: {} });
    socket.ev.on('connection.update', update => void update.connection);
    const full = makeWASocket(config);
    full.sendMessage('201234567890@s.whatsapp.net', { text: 'Hello' });
};
void check;
void initAuthCreds;
void getSenderLid;
void convertToOpusBuffer;
void Handlers;

import * as utils from '../lib/Utils';
new Handlers(utils, async () => ({ mediaUrl: 'https://example.com', directPath: '/media' }));
