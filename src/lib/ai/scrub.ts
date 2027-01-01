/** Takes private things out of a text before it leaves the app. Used in the browser, and once more on the server. Pure. */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function scrub(text: string, names: string[] = [], max = 260): string {
  // Emails first: a name inside one would break it apart.
  let out = text.replace(/\s+/g, ' ').replace(/[\w.+-]+@[\w-]+\.[\w-]+(?:\.[\w-]+)*/g, '(email)');
  for (const n of names) out = out.replace(new RegExp(`(?<![\\w])${escape(n.trim())}(?![\\w])`, 'gi'), '(name)');
  return out
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]?\d{4}\b/g, '(phone)')
    .replace(/\b\d{8,}\b/g, '(number)')
    .replace(/\b\d{1,6} (?:[NSEW]\.? )?(?:[A-Z][\w'-]* ){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Blvd|Ln|Lane|Ct|Way|Pkwy|Hwy)\b\.?/g, '(address)')
    .trim().slice(0, max);
}
