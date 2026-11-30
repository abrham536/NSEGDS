const { errorResponse } = require('../utils/response');

/**
 * Formats Zod validation issues into a clean array of { field, message }.
 * @param {import('zod').ZodError} zodError
 * @param {string} source - 'body' | 'params' | 'query'
 */
const formatZodIssues = (zodError, source) => {
  return zodError.issues.map(issue => ({
    field: issue.path.length > 0 ? issue.path.join('.') : source,
    message: issue.message
  }));
};

/**
 * Express middleware factory for centralized Zod schema validation.
 * Validates req.params, req.query, and req.body in order, replacing each
 * validated section with the sanitized/parsed Zod output.
 *
 * @param {{
 *   params?: import('zod').ZodTypeAny,
 *   query?: import('zod').ZodTypeAny,
 *   body?: import('zod').ZodTypeAny
 * }} schemas
 */
const validate = (schemas = {}) => {
  return (req, res, next) => {
    const sections = [
      ['params', schemas.params],
      ['query', schemas.query],
      ['body', schemas.body]
    ];

    for (const [key, schema] of sections) {
      if (!schema) continue;
      const result = schema.safeParse(req[key] || {});
      if (!result.success) {
        const errors = formatZodIssues(result.error, key);
        const message = errors[0]?.message || 'Validation failed';
        return errorResponse(res, message, 400, errors);
      }
      req[key] = result.data;
    }

    return next();
  };
};

module.exports = {
  validate,
  formatZodIssues
};
