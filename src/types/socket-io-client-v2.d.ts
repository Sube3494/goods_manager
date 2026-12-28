declare module "socket.io-client" {
  export interface Socket {
    connected: boolean;
    on(event: string, callback: (...args: unknown[]) => void): this;
    emit(event: string, ...args: unknown[]): this;
    connect(): this;
    disconnect(): this;
    removeAllListeners(): this;
  }
  export default function io(url: string, options: {
    autoConnect: boolean; reconnection: boolean; forceNew: boolean; transports: string[];
    timeout: number; query: Record<string, string>;
  }): Socket;
}
