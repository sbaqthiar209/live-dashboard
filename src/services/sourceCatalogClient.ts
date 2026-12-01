import type { ApiResult, SourceCatalog } from '../types/api.ts';
import { parseSourceCatalog } from '../utils/validate.ts';
import { getJson, type GetOptions } from './httpClient.ts';

export const SOURCE_CATALOG_URL = '/api/sources.json';

/** Reference data describing the systems that report events. */
export const fetchSourceCatalog = (options?: GetOptions): Promise<ApiResult<SourceCatalog>> =>
  getJson(SOURCE_CATALOG_URL, parseSourceCatalog, options);
