interface WorkerGlobalScope {
  readonly clients: Clients;
  readonly registration: ServiceWorkerRegistration;
  skipWaiting(): Promise<void>;
  addEventListener(tipo: 'install' | 'activate' | 'periodicsync', oyente: (evento: ExtendableEvent) => void): void;
  addEventListener(tipo: 'message', oyente: (evento: ExtendableMessageEvent) => void): void;
  addEventListener(tipo: 'fetch', oyente: (evento: FetchEvent) => void): void;
}
