/** Every state a remote resource can be in. Narrow on `status` before reading data. */
export type Resource<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly data: T }
  | { readonly status: 'empty' }
  | { readonly status: 'error'; readonly error: ApiErrorCode };

export type ApiErrorCode = 'network' | 'timeout' | 'unauthorised' | 'server' | 'invalid';

export type ApiResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: ApiErrorCode };

export interface SourceInfo {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export type SourceCatalog = ReadonlyMap<string, SourceInfo>;
