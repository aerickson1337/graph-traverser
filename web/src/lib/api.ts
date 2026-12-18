// Calls to the server, with the types of internal/server/api.go.
import type * as api from '../api.gen.ts';

/** What GET gives, by path. */
interface Gets {
  info: api.Info;
  graph: api.Snapshot;
  schema: api.Schema;
}

/** What POST takes and gives, by path. */
interface Posts {
  subgraph: [api.SubgraphRequest, api.Snapshot];
  search: [api.Query, api.Found];
  'delete/preview': [Pick<api.Deletion, 'vertices'>, api.DeletePreview];
  delete: [Partial<api.Deletion>, Record<string, never>];
  vertex: [api.NewElement, api.Vertex];
  edge: [api.NewElement, api.Edge];
  update: [api.UpdateRequest, api.Vertex | api.Edge];
  console: [api.ConsoleRequest, api.ScriptResult];
  generate: [api.GenerateRequest, api.Added];
}

/** What uploads give. The body is a file, or the text of one. */
interface Uploads {
  'schema/read': api.Schema;
  import: api.Added;
}

/** A request that failed. body is the server's answer, if it gave one. */
export class ApiError extends Error {
  readonly status: number;
  readonly body: api.Failure | undefined;

  constructor(message: string, status: number, body?: api.Failure) {
    super(message);
    this.status = status;
    this.body = body;
  }

  /** The answer to an edit of something that changed in the meantime. */
  get conflict(): api.ConflictFailure | undefined {
    return this.status === 409 ? this.body as api.ConflictFailure : undefined;
  }
}

// The server sends what api.gen.ts says it does.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the type of the answer is the caller's to name
async function call<T>(method: string, path: string, body?: BodyInit, json = false): Promise<{ data: T; text: string }> {
  let res: Response;
  try {
    res = await fetch(`api/${path}`, { method, body: body ?? null, headers: json ? { 'Content-Type': 'application/json' } : {} });
  } catch {
    throw new ApiError('graph-traverser itself is not answering. Is it still running?', 0);
  }
  const text = await res.text();
  let data: unknown;
  try { data = JSON.parse(text); } catch { data = { error: text || res.statusText }; }
  if (!res.ok) throw new ApiError((data as api.Failure).error, res.status, data as api.Failure);
  return { data: data as T, text };
}

export const get = async <P extends keyof Gets>(path: P) => (await call<Gets[P]>('GET', path)).data;

/** get, and the text of the answer too, to tell whether it changed. */
export const getText = <P extends keyof Gets>(path: P) => call<Gets[P]>('GET', path);

export const post = async <P extends keyof Posts>(path: P, body: Posts[P][0]) => (await call<Posts[P][1]>('POST', path, JSON.stringify(body), true)).data;

export const postText = <P extends keyof Posts>(path: P, body: Posts[P][0]) => call<Posts[P][1]>('POST', path, JSON.stringify(body), true);

/** Sends a file. path may carry a query, as in import?replace=true. */
export const upload = async <P extends keyof Uploads>(path: P | `${P}?${string}`, file: Blob | string) => (await call<Uploads[P]>('POST', path, file)).data;
