// Containers, services and the machine itself.
let ctx;
export function init(c) {
  ctx = c;
}

/** The answer, or undefined when the path is not one of ours. */
export async function handle(method, path, query, readBody) {
  return undefined;
}
