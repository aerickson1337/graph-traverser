
export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function call(method, path, body, raw) {
  let res;
  try {
    res = await fetch(`api/${path}`, { method, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' } });
  } catch {
    throw new ApiError('graph-traverser itself is not answering. Is it still running?', 0);
  }
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { error: text || res.statusText }; }
  if (!res.ok) throw new ApiError(data.error, res.status, data);
  return { data, text };
}

export const get = async (path) => (await call('GET', path)).data;
export const getText = (path) => call('GET', path);
export const post = async (path, body) => (await call('POST', path, body)).data;
export const postText = (path, body) => call('POST', path, body);
export const upload = async (path, file) => (await call('POST', path, undefined, file)).data;
