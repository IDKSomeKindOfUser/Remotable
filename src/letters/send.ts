/** A mailto link with encoded parts; the address keeps its literal "@" separator. */
export function mailLink(email: string, subject: string, body: string): string {
  const address = email
    .toWellFormed()
    .split("@")
    .map((part) => encodeURIComponent(part))
    .join("@");
  const subjectText = encodeURIComponent(subject.toWellFormed());
  const bodyText = encodeURIComponent(body.toWellFormed().replace(/\r\n|\r|\n/g, "\r\n"));
  return `mailto:${address}?subject=${subjectText}&body=${bodyText}`;
}

/** Gmail answers 400 to a much longer link: 4000 characters open, 5000 do not. */
const MAILTO_MAX = 4000;

/** The link itself, or without the body when a webmail could not open it. */
export function fitMailLink(link: string): string {
  if (link.length <= MAILTO_MAX) return link;
  return link.slice(0, link.indexOf("&body=") + "&body=".length);
}
