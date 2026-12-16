/**
 * 统一 API 错误：`ApiError`（status / code / message / fields）+ 兜底 error middleware。
 * 失败响应形状：`{ error: { code, message, fields? } }`（contracts/api.md §1.3）。
 * 兜底 500 不向客户端返回堆栈。
 */

import type { ErrorRequestHandler } from 'express';
import type { FieldErrors } from '../shared/types.js';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: FieldErrors;

  constructor(status: number, code: string, message: string, fields?: FieldErrors) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (fields !== undefined) this.fields = fields;
  }
}

export function quoteNotFound(): ApiError {
  return new ApiError(404, 'QUOTE_NOT_FOUND', '报价不存在');
}

export function shareNotFound(): ApiError {
  return new ApiError(404, 'SHARE_NOT_FOUND', '分享链接不存在');
}

export function quoteAccepted(): ApiError {
  return new ApiError(409, 'QUOTE_ACCEPTED', '报价已确认，不能再修改');
}

export function validationError(message: string, fields: FieldErrors): ApiError {
  return new ApiError(422, 'VALIDATION_ERROR', message, fields);
}

type BodyParserLikeError = Error & { type?: string; status?: number };

/** 抛给 Express 的最后一层错误处理：永远是 JSON，不泄漏内部细节。 */
export const apiErrorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  let apiError: ApiError;
  if (err instanceof ApiError) {
    apiError = err;
  } else {
    const candidate = err as BodyParserLikeError | null | undefined;
    const type = candidate?.type;
    const status = candidate?.status;
    if (type === 'entity.too.large' || status === 413) {
      apiError = new ApiError(413, 'PAYLOAD_TOO_LARGE', '请求体不能超过 100 KB');
    } else if (
      type === 'entity.parse.failed' ||
      (err instanceof SyntaxError && (status === 400 || status === undefined))
    ) {
      apiError = new ApiError(400, 'BAD_JSON', '请求体不是合法的 JSON');
    } else if (type === 'charset.unsupported' || type === 'encoding.unsupported') {
      apiError = new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求体编码不受支持');
    } else {
      // 不打印请求体、邮箱、完整 slug 或堆栈；只留一行错误类别。
      const message = err instanceof Error ? err.message : '未知错误';
      console.error(`[error] ${req.method} ${err instanceof Error ? err.name : 'Error'}: ${message}`);
      apiError = new ApiError(500, 'INTERNAL_ERROR', '服务器内部错误');
    }
  }

  const body: { error: { code: string; message: string; fields?: FieldErrors } } = {
    error: { code: apiError.code, message: apiError.message },
  };
  if (apiError.fields !== undefined) body.error.fields = apiError.fields;
  res.status(apiError.status).json(body);
};
