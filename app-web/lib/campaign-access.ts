export const LOCAL_HOST = '127.0.0.1:8787';
export const LOCAL_ORIGIN = `http://${LOCAL_HOST}`;

export function acceptsLocalHost(host: string | undefined): boolean {
  return host === LOCAL_HOST;
}

export function acceptsLocalWrite(origin: string | undefined): boolean {
  return origin === LOCAL_ORIGIN;
}
