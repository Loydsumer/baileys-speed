'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const { createHash } = require('node:crypto');
const utils = require('../lib/Utils');
const media = require('../lib/Utils/messages-media');
const { proto } = require('../WAProto');
const Handlers = require('../lib/Socket/setup');
const { WebSocketClient } = require('../lib/Socket/Client/websocket');
const { BinaryInfo, encodeWAM } = require('../lib/WAM');
const { WEB_EVENTS, WEB_GLOBALS } = require('../lib/WAM/constants');
const jid = '201234567890@s.whatsapp.net';
const group = '12345@g.us';
function handlers() {
    const sent = [];
    const instance = new Handlers(utils, async () => { throw new Error('Unexpected upload'); }, async (...args) => sent.push(args), jid);
    return { instance, sent };
}

test('package imports silently and exposes the public socket', () => {
    const output = execFileSync(process.execPath, ['-e', "const b=require('./lib'); if(typeof b.default !== 'function') process.exit(1)"], { cwd: require('node:path').join(__dirname, '..') });
    assert.equal(output.toString(), '');
});
test('all library JavaScript modules can be loaded', () => {
    const { readdirSync } = require('node:fs');
    const { join } = require('node:path');
    function load(dir) {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const path = join(dir, entry.name);
            if (entry.isDirectory()) load(path);
            else if (path.endsWith('.js')) require(path);
        }
    }
    load(join(__dirname, '../lib'));
});
test('custom content detection is null-safe and includes lists and group stories', () => {
    const { instance } = handlers();
    for (const input of [null, undefined, false, 1, 'text']) assert.equal(instance.detectType(input), null);
    assert.equal(instance.detectType({ listMessage: {} }), 'LIST');
    assert.equal(instance.detectType({ groupStoryMessage: {} }), 'GROUP_STORY');
});
test('list handler generates encodable messages, without mutating caller context', async () => {
    const { instance, sent } = handlers();
    const contextInfo = Object.freeze({ mentionedJid: [jid] });
    const quoted = { key: { id: 'quoted', remoteJid: jid, fromMe: true }, message: { conversation: 'hello' } };
    const message = await instance.handleList({ listMessage: { title: 'Menu', contextInfo, sections: [{ title: 'Section', rows: [{ title: 'Item' }] }] } }, jid, quoted);
    const decoded = proto.Message.decode(proto.Message.encode(message.message).finish());
    assert.equal(decoded.listMessage.sections[0].rows[0].title, 'Item');
    assert.equal(decoded.listMessage.contextInfo.participant, jid);
    assert.equal(contextInfo.stanzaId, undefined);
    assert.equal(sent.length, 1);
});
test('invalid custom list, album, and poll inputs fail before sending', async () => {
    const { instance, sent } = handlers();
    for (const albumMessage of [null, [], {}, [null], [{ text: 'wrong' }]]) await assert.rejects(instance.handleAlbum({ albumMessage }, jid), /albumMessage/);
    await assert.rejects(instance.handlePollResult({ pollResultMessage: {} }, jid), /pollVotes/);
    await assert.rejects(instance.handleList({ listMessage: {} }, jid), /sections/);
    assert.equal(sent.length, 0);
});
test('event timestamps use seconds and do not contain injected forwarding/AI metadata', async () => {
    const { instance, sent } = handlers();
    const result = await instance.handleEvent({ eventMessage: { name: 'Meeting' } }, jid);
    assert.ok(Math.abs(Number(result.message.eventMessage.startTime) - Date.now() / 1000) < 5);
    assert.equal(Number(result.message.eventMessage.endTime) - Number(result.message.eventMessage.startTime), 3600);
    assert.equal(result.message.eventMessage.contextInfo?.forwardedNewsletterMessageInfo, undefined);
    assert.equal(result.message.messageContextInfo?.supportPayload, undefined);
    assert.equal(sent.length, 1);
    await assert.rejects(instance.handleEvent({ eventMessage: { startTime: 20, endTime: 10 } }, jid), /Event times/);
});
test('poll result snapshot serializes counts correctly', async () => {
    const { instance } = handlers();
    const msg = await instance.handlePollResult({ pollResultMessage: { name: 'Poll', pollVotes: [{ optionName: 'A', optionVoteCount: 2 }] } }, jid);
    assert.equal(msg.message.pollResultSnapshotMessage.pollVotes[0].optionVoteCount.toString(), '2');
});
test('group stories use prepared message content and return full message info', async () => {
    const { instance, sent } = handlers();
    const msg = await instance.handleGroupStory({ groupStoryMessage: { caption: 'Story' } }, group);
    assert.ok(msg.key.id);
    assert.equal(msg.message.groupStatusMessageV2.message.extendedTextMessage.text, 'Story');
    assert.equal(sent[0][2].messageId, msg.key.id);
    await assert.rejects(instance.handleGroupStory({ groupStoryMessage: { caption: 'Story' } }, jid), /group JID/);
});
test('LID helpers preserve opaque IDs instead of fabricating phone numbers', () => {
    const binary = require('../lib/WABinary');
    assert.equal(binary.lidToJid('999999@lid'), '999999@lid');
    assert.equal(utils.toJid('999999@lid'), '999999@lid');
    assert.equal(utils.getSenderLid({ key: { remoteJid: jid } }).lid, undefined);
    assert.equal(utils.getSenderLid({ key: { remoteJid: '999999@lid' } }).lid, '999999@lid');
    assert.equal(binary.getBotJid('867051314767696@bot'), '13135550002@s.whatsapp.net');
});
test('numeric status colors, including zero, survive generation', async () => {
    const white = await utils.generateWAMessageContent({ text: 'hello' }, { backgroundColor: -1 });
    assert.equal(white.extendedTextMessage.backgroundArgb, 0xffffffff);
    const black = await utils.generateWAMessageContent({ text: 'hello' }, { backgroundColor: 0, font: 0 });
    assert.equal(black.extendedTextMessage.backgroundArgb, 0);
    assert.equal(black.extendedTextMessage.font, 0);
});
test('media preparation does not inject newsletter annotations', async () => {
    const msg = await utils.prepareWAMessageMedia({ image: Buffer.from('test image'), jpegThumbnail: Buffer.from('thumb') }, {
        upload: async () => ({ mediaUrl: 'https://example.com/image', directPath: '/image' })
    });
    assert.equal(msg.imageMessage.annotations?.length || 0, 0);
});
test('WAM encoder handles valid input and reports unknown globals/events/properties', () => {
    assert.ok(encodeWAM(new BinaryInfo()).subarray(0, 3).equals(Buffer.from('WAM')));
    assert.throws(() => encodeWAM(new BinaryInfo({ events: [{ NoSuchEvent: { props: {}, globals: {} } }] })), /Unknown WAM event/);
    const event = WEB_EVENTS[0];
    assert.throws(() => encodeWAM(new BinaryInfo({ events: [{ [event.name]: { props: {}, globals: { NoSuchGlobal: 1 } } }] })), /Unknown WAM global/);
    assert.throws(() => encodeWAM(new BinaryInfo({ events: [{ [event.name]: { props: { NoSuchProp: 1 }, globals: {} } }] })), /Unknown WAM property/);
    const global = WEB_GLOBALS[0];
    assert.throws(() => encodeWAM(new BinaryInfo({ events: [{ [event.name]: { props: {}, globals: { [global.name]: {} } } }] })), /Unsupported WAM value/);
});
function client(socket) {
    const transport = new WebSocketClient(new URL('ws://example.invalid'), { minSendIntervalMs: 0 });
    transport.socket = socket;
    return transport;
}
test('WebSocket closed sends reject callbacks instead of hanging', async () => {
    const transport = client(null);
    await new Promise(resolve => {
        assert.equal(transport.send('frame', err => { assert.match(err.message, /not open/); resolve(); }), false);
    });
});
test('WebSocket queued synchronous send failures reach callback', async () => {
    const transport = client({ readyState: 1, send() { throw new Error('send failure'); } });
    await new Promise(resolve => transport.send('frame', err => { assert.match(err.message, /send failure/); resolve(); }));
});
test('WebSocket closing drains pending sends and cancels dispatch', async () => {
    let sends = 0;
    const transport = client({ readyState: 1, close() {}, send() { sends++; } });
    const done = new Promise(resolve => transport.send('frame', err => { assert.match(err.message, /closed before queued send/); resolve(); }));
    await transport.close();
    await done;
    assert.equal(sends, 0);
    assert.equal(transport._queue.length, 0);
});
test('WebSocket queued frames never cross into a replacement connection', async () => {
    let sends = 0;
    const transport = client({ readyState: 1 });
    const done = new Promise(resolve => transport.send('frame', err => { assert.match(err.message, /not open/); resolve(); }));
    transport.socket = { readyState: 1, send() { sends++; } };
    await done;
    assert.equal(sends, 0);
});
test('failed Opus conversion preserves bytes from a consumed one-shot stream', async t => {
    t.mock.method(media, 'convertToOpusBuffer', async () => { throw new Error('ffmpeg unavailable'); });
    const bytes = Buffer.from('original audio bytes');
    const result = await media.encryptedStream({ stream: Readable.from([bytes]) }, 'audio', { isPtt: true });
    assert.equal(result.fileLength, bytes.length);
    assert.deepEqual(result.fileSha256, createHash('sha256').update(bytes).digest());
    assert.equal(result.opusConverted, false);
    result.encWriteStream.destroy();
});
test('successful Opus conversion is reported and hashes converted bytes', async t => {
    const bytes = Buffer.from('converted opus bytes');
    t.mock.method(media, 'convertToOpusBuffer', async () => bytes);
    const result = await media.encryptedStream(Buffer.from('raw'), 'audio', { isPtt: true });
    assert.equal(result.opusConverted, true);
    assert.deepEqual(result.fileSha256, createHash('sha256').update(bytes).digest());
    result.encWriteStream.destroy();
});
test('peer data responses do not fall through into message-edit events', async () => {
    const events = [];
    const processMessage = require('../lib/Utils/process-message').default;
    await processMessage({ key: { remoteJid: jid, fromMe: false, id: 'response' }, messageTimestamp: 1, message: { protocolMessage: {
        type: proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_RESPONSE_MESSAGE,
        peerDataOperationRequestResponseMessage: { stanzaId: 'response' }
    } } }, { creds: { me: { id: jid }, accountSettings: {} }, ev: { emit: (...args) => events.push(args) } });
    assert.equal(events.some(([name]) => name === 'messages.update'), false);
});
test('sendMessage validates null input and toggles ephemeral settings without a metadata query', async t => {
    const newsletters = require('../lib/Socket/newsletter');
    const calls = [];
    t.mock.method(newsletters, 'makeNewsletterSocket', () => ({
        authState: { creds: { me: { id: jid } } }, ev: new EventEmitter(),
        groupToggleEphemeral: async (...args) => calls.push(args)
    }));
    const sock = require('../lib/Socket/messages-send').makeMessagesSocket({ logger: {} });
    await assert.rejects(sock.sendMessage(jid, null), /content must be an object/);
    await sock.sendMessage(group, { disappearingMessagesInChat: false });
    assert.deepEqual(calls, [[group, 0]]);
});
test('profile pictures use the current Jimp API and produce square JPEGs', async () => {
    const { Jimp } = require('jimp');
    const image = new Jimp({ width: 40, height: 20, color: 0xff0000ff });
    const source = await image.getBuffer('image/png');
    const result = await media.generateProfilePicture(source);
    const decoded = await Jimp.read(result.img);
    assert.equal(decoded.width, 640);
    assert.equal(decoded.height, 640);
});
test('image thumbnails work without the optional sharp library', () => {
    execFileSync(process.execPath, ['-e', `
        const assert = require('node:assert/strict');
        const Module = require('node:module');
        const load = Module._load;
        Module._load = function(name, ...args) {
            if (name === 'sharp') throw new Error('optional sharp not installed');
            return load.call(this, name, ...args);
        };
        (async () => {
            const { Jimp } = require('jimp');
            const bytes = await new Jimp({ width: 40, height: 20, color: 0xff0000ff }).getBuffer('image/png');
            const thumb = await require('./lib/Utils/messages-media').extractImageThumb(bytes, 16);
            assert.equal(thumb.original.width, 40);
            assert.equal((await Jimp.read(thumb.buffer)).width, 16);
        })().catch(err => { console.error(err); process.exitCode = 1; });
    `], { cwd: require('node:path').join(__dirname, '..') });
});
test('uploadFile supports the patched ESM file-type API without network access', async t => {
    const axios = require('axios');
    t.mock.method(axios, 'post', async () => ({ data: 'https://example.com/upload.png' }));
    const bytes = await new (require('jimp').Jimp)({ width: 2, height: 2, color: 0xff0000ff }).getBuffer('image/png');
    assert.equal(await media.uploadFile(bytes), 'https://example.com/upload.png');
});
test('video thumbnail failures remove temporary video files', async t => {
    const fs = require('node:fs');
    let temporary;
    t.mock.method(media, 'extractVideoThumb', async path => { temporary = path; throw new Error('ffmpeg unavailable'); });
    const result = await media.generateThumbnail(Buffer.from('invalid video'), 'video');
    assert.equal(result.thumbnail, undefined);
    assert.equal(fs.existsSync(temporary), false);
});
test('remote encryption accepts an exact size limit and rejects only excess bytes', async t => {
    const bytes = Buffer.from('1234567890');
    t.mock.method(media, 'getStream', async () => ({ type: 'remote', stream: Readable.from([bytes]) }));
    const result = await media.encryptedStream({}, 'image', { opts: { maxContentLength: bytes.length } });
    assert.equal(result.fileLength, bytes.length);
    result.encWriteStream.destroy();
    await assert.rejects(media.encryptedStream({}, 'image', { opts: { maxContentLength: bytes.length - 1 } }), /content length exceeded/);
});
test('newsletter socket construction has no automatic subscription side effects', t => {
    const groups = require('../lib/Socket/groups');
    let queries = 0;
    let timers = 0;
    t.mock.method(groups, 'makeGroupsSocket', () => ({ query: async () => { queries++; } }));
    t.mock.method(global, 'setTimeout', () => { timers++; });
    const sock = require('../lib/Socket/newsletter').makeNewsletterSocket({});
    assert.equal(typeof sock.newsletterFollow, 'function');
    assert.equal(queries, 0);
    assert.equal(timers, 0);
});
test('link previews enforce a redirect limit and pass only actual HTTP headers', async t => {
    const preview = require('link-preview-js');
    let checked = false;
    t.mock.method(preview, 'getLinkPreview', async (url, opts) => {
        assert.deepEqual(opts.headers, { 'User-Agent': 'test' });
        for (let i = 0; i < 5; i++) assert.equal(opts.handleRedirects(url, url), true);
        assert.equal(opts.handleRedirects(url, url), false);
        checked = true;
        return undefined;
    });
    await require('../lib/Utils/link-preview').getUrlInfo('https://example.com', { fetchOpts: { timeout: 100, headers: { 'User-Agent': 'test' } } });
    assert.equal(checked, true);
});
function mockCoreSocket(t, routingInfo) {
    const { DEFAULT_CONNECTION_CONFIG } = require('../lib/Defaults');
    class Transport extends EventEmitter {
        constructor(url) { super(); this.url = url; this.isOpen = true; this.isClosed = false; this.isClosing = false; }
        connect() {}
        close() { this.isClosed = true; this.isOpen = false; }
        send(bytes, cb) { cb?.(); return true; }
    }
    t.mock.method(require('../lib/Socket/Client/websocket'), 'WebSocketClient', function(url) { return new Transport(url); });
    const creds = { ...utils.initAuthCreds(), routingInfo };
    return require('../lib/Socket/socket').makeSocket({
        ...DEFAULT_CONNECTION_CONFIG,
        waWebSocketUrl: new URL('wss://example.invalid/ws'),
        logger: require('pino')({ level: 'silent' }),
        auth: { creds, keys: { get: async () => ({}), set: async () => {} } },
        makeSignalRepository: () => ({})
    });
}
test('core socket waits reject on transport errors and remove listeners', async t => {
    const socket = mockCoreSocket(t);
    const wait = socket.waitForMessage('tag', 500);
    const rejected = assert.rejects(wait, /transport failure/);
    socket.ws.emit('error', new Error('transport failure'));
    await rejected;
    assert.equal(socket.ws.listenerCount('TAG:tag'), 0);
    assert.equal(socket.ws.listenerCount('error'), 0);
});
test('pairing codes are random by default, custom codes validated, and routing data attached', async t => {
    const socket = mockCoreSocket(t, Buffer.from('route'));
    assert.equal(socket.ws.url.searchParams.get('ED'), Buffer.from('route').toString('base64url'));
    const first = await socket.requestPairingCode('201234567890');
    const second = await socket.requestPairingCode('201234567890');
    assert.equal(first.length, 8);
    assert.notEqual(first, second);
    assert.equal(await socket.requestPairingCode('201234567890', 'ABCD1234'), 'ABCD1234');
    await assert.rejects(socket.requestPairingCode('201234567890', 'bad'), /8 alphanumeric/);
    socket.end();
});
test('interactive media strings and buffers use valid upload shapes', async () => {
    const calls = [];
    const instance = new Handlers({ ...utils, prepareWAMessageMedia: async payload => { calls.push(payload); return { imageMessage: {} }; } }, async () => {}, async () => {});
    await instance.handleInteractive({ interactiveMessage: { thumbnail: 'https://example.com/image.png' } }, jid);
    const buffer = Buffer.from('image');
    await instance.handleInteractive({ interactiveMessage: { image: buffer } }, jid);
    assert.deepEqual(calls[0], { image: { url: 'https://example.com/image.png' } });
    assert.equal(calls[1].image, buffer);
});
