// What the browser and contract suites read as JSON, typed by the caller. Nothing is validated: `T` names the fields a suite reads, and its
// own assertions are what checks them.

/** `JSON.parse` of `text`, typed as the shape the suite reads. */
export function parseJson<T>(text: string): T {
  return JSON.parse(text) as T
}

/** The JSON body of a response (Playwright's or `fetch`'s), typed as the shape the suite reads. */
export async function jsonOf<T>(response: { json: () => Promise<unknown> }): Promise<T> {
  return await response.json() as T
}
