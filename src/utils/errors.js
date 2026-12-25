export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new AppError(400, 'requisicao_invalida', message, details);
export const unauthorized = (message = 'Autenticação necessária.') =>
  new AppError(401, 'nao_autenticado', message);
export const forbidden = (message = 'Acesso negado.') => new AppError(403, 'acesso_negado', message);
export const notFound = (message = 'Registro não encontrado.') =>
  new AppError(404, 'nao_encontrado', message);
export const conflict = (message, details) => new AppError(409, 'conflito', message, details);
export const unprocessable = (message, details) => new AppError(422, 'regra_violada', message, details);
export const tooManyRequests = (message = 'Muitas requisições. Tente novamente mais tarde.') =>
  new AppError(429, 'limite_excedido', message);
