// Delegate to the tab's own click handler so the page still owns selection and URL state.
export function onTabListKeyDown(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
  const current = event.target.closest('[role="tab"]');
  if (!current || current.closest('[role="tablist"]') !== event.currentTarget) return;
  const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]:not(:disabled)')]
    .filter(tab => !tab.hidden && tab.getAttribute("aria-disabled") !== "true" && tab.closest('[role="tablist"]') === event.currentTarget);
  const index = tabs.indexOf(current);
  if (index < 0) return;
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  const tab = tabs[(next + tabs.length) % tabs.length];
  tab.focus();
  if (tab !== current) tab.click();
}
