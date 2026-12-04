import { BaileysEventEmitter, BaileysEventMap, AuthenticationCreds, SignalKeyStoreWithTransaction, SignalRepository, SocketConfig, Contact } from '../Types';
import { BinaryNode } from '../WABinary';
import { WebSocketClient } from './Client';
import { bindWaitForConnectionUpdate } from '../Utils/generics';

/** Low-level WhatsApp transport, authentication and query socket. */
export declare const makeSocket: (config: SocketConfig) => {
    type: string;
    ws: WebSocketClient;
    ev: BaileysEventEmitter & {
        process(handler: (events: Partial<BaileysEventMap>) => void | Promise<void>): () => void;
        buffer(): void;
        createBufferedFunction<A extends unknown[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T>;
        flush(force?: boolean): boolean;
        isBuffering(): boolean;
    };
    authState: { creds: AuthenticationCreds; keys: SignalKeyStoreWithTransaction };
    signalRepository: SignalRepository;
    readonly user: Contact | undefined;
    generateMessageTag(): string;
    query(node: BinaryNode, timeoutMs?: number): Promise<BinaryNode>;
    waitForMessage(msgId: string, timeoutMs?: number): Promise<BinaryNode>;
    waitForSocketOpen(): Promise<void>;
    sendRawMessage(data: Uint8Array): Promise<void>;
    sendNode(frame: BinaryNode): Promise<void>;
    logout(msg?: string): Promise<void>;
    end(error: Error | undefined): void;
    onUnexpectedError(err: Error, msg: string): void;
    uploadPreKeys(count?: number): Promise<void>;
    uploadPreKeysToServerIfRequired(): Promise<void>;
    requestPairingCode(phoneNumber: string, pairKey?: string): Promise<string>;
    waitForConnectionUpdate: ReturnType<typeof bindWaitForConnectionUpdate>;
    sendWAMBuffer(wamBuffer: Buffer): Promise<BinaryNode>;
};
