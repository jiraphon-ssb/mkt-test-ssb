// Sales facts and targets are independently retryable. Only the scheduler
// can narrow a run. Public requests always use the complete set.
export const SALES_TASKS = ["crm", "goals", "jk", "jkGoals"];
export function salesTasks(requested) {
  const tasks = SALES_TASKS.filter((task) => Array.isArray(requested) && requested.includes(task));
  return tasks.length ? tasks : [...SALES_TASKS];
}

export function failedSalesTasks(result) {
  if (Array.isArray(result?.retryTasks) && result.retryTasks.length) return salesTasks(result.retryTasks);
  return SALES_TASKS.filter((key) => !!result?.[key]?.error);
}
