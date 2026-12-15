import {
  buildFilter,
  type FilterBuilder,
  type FilterNode,
} from '@nocobase/repository-input';

/** Internal filter compiler. Client requests are validated and never pass arbitrary filter trees. */
export function where(input: Record<string, unknown>) {
  const visit = (
    f: FilterBuilder,
    value: Record<string, unknown>,
  ): FilterNode =>
    f.and(
      Object.entries(value).map(([key, expected]): FilterNode => {
        if (key === '$or')
          return f.or(
            (expected as Record<string, unknown>[]).map((item) =>
              visit(f, item),
            ),
          );
        if (expected && typeof expected === 'object') {
          const entries = Object.entries(expected);
          return f.and(
            entries.map(([op, operand]): FilterNode => {
              if (op === '$in')
                return f.or(
                  (operand as unknown[]).map((v) =>
                    typeof v === 'number'
                      ? f.number(key).eq(v)
                      : f.string(key).eq(String(v)),
                  ),
                );
              if (op === '$includes')
                return f
                  .string(key)
                  .includes(String(operand), { mode: 'insensitive' });
              if (op === '$lt') return f.date(key).before(String(operand));
              if (op === '$gt') return f.date(key).after(String(operand));
              if (op === '$gte') return f.date(key).notBefore(String(operand));
              if (op === '$lte') return f.date(key).notAfter(String(operand));
              throw new Error('Unsupported internal FMS filter');
            }),
          );
        }
        if (typeof expected === 'boolean')
          return expected ? f.boolean(key).isTrue() : f.boolean(key).isFalse();
        if (typeof expected === 'number') return f.number(key).eq(expected);
        return f
          .string(key)
          .eq(
            expected == null
              ? null
              : typeof expected === 'string'
                ? expected
                : '',
          );
      }),
    );
  return buildFilter((f) => visit(f, input));
}
