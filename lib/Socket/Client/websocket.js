"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebSocketClient = void 0;
const ws_1 = __importDefault(require("ws"));
const Defaults_1 = require("../../Defaults");
const types_1 = require("./types");
class WebSocketClient extends types_1.AbstractSocketClient {
    constructor() {
        super(...arguments);
        this.socket = null;
        // queue & dispatch variables for throttling outgoing messages to avoid rate limits
        this._queue = [];
        this._isDispatching = false;
        this._lastDispatch = 0;
        this._minSendIntervalMs = this.config.minSendIntervalMs ?? 50;
        this._dispatchTimer = undefined;
    }
    get isOpen() {
        var _a;
        return ((_a = this.socket) === null || _a === void 0 ? void 0 : _a.readyState) === ws_1.default.OPEN;
    }
    get isClosed() {
        var _a;
        return this.socket === null || ((_a = this.socket) === null || _a === void 0 ? void 0 : _a.readyState) === ws_1.default.CLOSED;
    }
    get isClosing() {
        var _a;
        return this.socket === null || ((_a = this.socket) === null || _a === void 0 ? void 0 : _a.readyState) === ws_1.default.CLOSING;
    }
    get isConnecting() {
        var _a;
        return ((_a = this.socket) === null || _a === void 0 ? void 0 : _a.readyState) === ws_1.default.CONNECTING;
    }
    async connect() {
        var _a, _b;
        if (this.socket) {
            return;
        }
        this.socket = new ws_1.default(this.url, {
            origin: Defaults_1.DEFAULT_ORIGIN,
            headers: (_a = this.config.options) === null || _a === void 0 ? void 0 : _a.headers,
            handshakeTimeout: this.config.connectTimeoutMs,
            timeout: this.config.connectTimeoutMs,
            agent: this.config.agent,
        });
        const socket = this.socket;
        socket.once('close', () => {
            if (this.socket === socket) this._cancelQueue();
        });
        this.socket.setMaxListeners(0);
        const events = ['close', 'error', 'upgrade', 'message', 'open', 'ping', 'pong', 'unexpected-response'];
        for (const event of events) {
            (_b = this.socket) === null || _b === void 0 ? void 0 : _b.on(event, (...args) => this.emit(event, ...args));
        }
    }
    async close() {
        this._cancelQueue();
        if (!this.socket) {
            return;
        }
        this.socket.close();
        this.socket = null;
    }
    async restart() {
        this._cancelQueue();
        if (this.socket) {
            await new Promise(resolve => {
                this.socket.once('close', resolve);
                this.socket.terminate();
            });
            this.socket = null;
        }
        await this.connect();
    }
    send(str, cb) {
        if (!this.isOpen) {
            if (cb) queueMicrotask(() => cb(new Error('WebSocket is not open')));
            return false;
        }
        // Capture the transport: never send an old queued frame on a new connection.
        this._queue.push({ socket: this.socket, str, cb });
        this._dispatch();
        return true;
    }

    _cancelQueue() {
        clearTimeout(this._dispatchTimer);
        this._dispatchTimer = undefined;
        this._isDispatching = false;
        for (const { cb } of this._queue.splice(0)) {
            if (cb) queueMicrotask(() => cb(new Error('WebSocket closed before queued send')));
        }
    }

    _dispatch() {
        if (this._isDispatching || !this._queue.length) return;
        this._isDispatching = true;
        const wait = Math.max(0, this._minSendIntervalMs - (Date.now() - this._lastDispatch));
        this._dispatchTimer = setTimeout(() => {
            this._dispatchTimer = undefined;
            const task = this._queue.shift();
            this._isDispatching = false;
            this._lastDispatch = Date.now();
            if (task) {
                let completed = false;
                const done = err => {
                    if (completed) return;
                    completed = true;
                    task.cb?.(err);
                };
                try {
                    if (task.socket !== this.socket || !this.isOpen) throw new Error('WebSocket is not open');
                    task.socket.send(task.str, done);
                } catch (err) {
                    done(err);
                }
            }
            this._dispatch();
        }, wait);
    }
}
exports.WebSocketClient = WebSocketClient;
