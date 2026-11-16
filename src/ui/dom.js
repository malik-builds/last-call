/**
 * Tiny element builder. Text always goes in as text nodes, never as HTML,
 * so nothing a person types can turn into markup.
 * @param {string} tag
 * @param {Record<string, unknown>} [props]
 * @param {...(Node|string|null|undefined|false)} children
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = String(value);
    else if (key === 'text') node.textContent = String(value);
    else if (key === 'data') Object.assign(node.dataset, value);
    else if (key === 'vars') {
      for (const [name, amount] of Object.entries(value)) node.style.setProperty(name, String(amount));
    } else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export const STATUS_LABELS = Object.freeze({
  'on-time': 'On time',
  boarding: 'Boarding',
  'last-call': 'Last call',
  late: 'Running late',
  missed: 'Missed',
  'in-progress': 'In progress',
  done: 'Departed',
});

export const statusChip = (status) =>
  el('span', { class: `status is-${status}`, text: STATUS_LABELS[status] ?? status });
