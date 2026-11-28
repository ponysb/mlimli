export function contextLabel(tokens) {
  return tokens % 1048576 === 0 ? `${tokens / 1048576}M` : tokens % 1024 === 0 ? `${tokens / 1024}K` : `${tokens} tokens`;
}
export function contextChoices(models) {
  const max = Math.min(2147483647, ...models.map(model => model.maxContext || 2147483647));
  return [...new Set(models.flatMap(model => model.contexts || []))].filter(n => n <= max).sort((a, b) => a - b);
}
export function validateContext(value, models = []) {
  const context = Number(value);
  if (!Number.isSafeInteger(context) || context < 1024 || context > 2147483647) throw new Error('上下文长度必须是 1024 或以上的整数 token 数');
  for (const model of models) {
    if (model.maxContext && context > model.maxContext) throw new Error(`${model.familyTitle} 最多支持 ${contextLabel(model.maxContext)} 上下文`);
  }
  return context;
}
